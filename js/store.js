/* TM·CM 영업 실적 현황판 - 클라이언트 암호화 저장소 v2 (이중 래핑 + 서버 쓰기 잠금)
 *
 * 저장 구조 (Firebase RTDB /tm_cm_dashboard_v1.json):
 *   data      : AES-256-GCM(DEK)로 암호화한 실적 JSON  (DEK = 무작위 256비트 키)
 *   viewWrap  : 조회용 비밀번호(PBKDF2-SHA256 → AES-256-GCM)로 DEK만 래핑
 *   adminWrap : 관리자 비밀번호로 { dek, fbEmail, fbPassword }를 래핑
 *
 * 쓰기(PUT)는 Firebase Auth REST 로그인으로 받은 idToken이 있어야 서버 규칙을 통과합니다.
 * 비밀번호와 Firebase Auth 계정은 코드에 들어가지 않으며 암호문으로만 서버에 저장됩니다.
 */
(function (global) {
  'use strict';

  var DB_URL = 'https://mong-muse-office-default-rtdb.asia-southeast1.firebasedatabase.app/tm_cm_dashboard_v1.json';
  var FORMAT = 'tm-cm-enc-v2';
  var PBKDF2_ITERATIONS = 210000;
  var DEK_BYTES = 32;
  var AAD_DATA = 'tm-cm-v2:data';
  var AAD_VIEW = 'tm-cm-v2:viewWrap';
  var AAD_ADMIN = 'tm-cm-v2:adminWrap';

  /* Firebase 웹 API 키(공개 식별자). 계정/비밀번호는 저장하지 않습니다. */
  var FB_API_KEY = 'AIzaSyAq8tEYSNiv2Wc-a7IuFFshWMdoOd1tIyI';
  var FB_SIGNIN_URL = 'https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + FB_API_KEY;
  var FB_TOKEN_URL = 'https://securetoken.googleapis.com/v1/token?key=' + FB_API_KEY;

  function bytesToB64(buf) {
    var bytes = new Uint8Array(buf);
    var bin = '';
    var CHUNK = 0x8000;
    for (var i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
  }

  function b64ToBytes(str) {
    var bin = atob(str);
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function subtle() {
    if (!global.crypto || !global.crypto.subtle) {
      throw makeError('WEB_CRYPTO_UNAVAILABLE');
    }
    return global.crypto.subtle;
  }

  function makeError(code) {
    var e = new Error(code);
    e.code = code;
    return e;
  }

  function randomBytes(n) {
    var arr = new Uint8Array(n);
    global.crypto.getRandomValues(arr);
    return arr;
  }

  async function deriveKey(password, saltBytes, iterations) {
    var enc = new TextEncoder();
    var baseKey = await subtle().importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return subtle().deriveKey(
      { name: 'PBKDF2', salt: saltBytes, iterations: iterations, hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  }

  async function aesEncrypt(key, plainBytes, aadStr) {
    var iv = randomBytes(12);
    var cipher = await subtle().encrypt(
      { name: 'AES-GCM', iv: iv, additionalData: new TextEncoder().encode(aadStr) },
      key,
      plainBytes
    );
    return { iv: bytesToB64(iv), ciphertext: bytesToB64(cipher) };
  }

  async function aesDecrypt(key, ivB64, ctB64, aadStr) {
    var plain = await subtle().decrypt(
      { name: 'AES-GCM', iv: b64ToBytes(ivB64), additionalData: new TextEncoder().encode(aadStr) },
      key,
      b64ToBytes(ctB64)
    );
    return new Uint8Array(plain);
  }

  /** 비밀번호로 임의 바이트(DEK 또는 관리자 정보 JSON)를 래핑 */
  async function wrapWithPassword(secretBytes, password, aadStr) {
    if (!password) throw makeError('PASSWORD_REQUIRED');
    var salt = randomBytes(16);
    var key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
    var enc = await aesEncrypt(key, secretBytes, aadStr);
    return {
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToB64(salt),
      iv: enc.iv,
      ciphertext: enc.ciphertext
    };
  }

  async function unwrapWithPassword(wrap, password, aadStr) {
    if (!wrap || !wrap.salt || !wrap.iv || !wrap.ciphertext) throw makeError('INVALID_BLOB');
    var key = await deriveKey(password, b64ToBytes(wrap.salt), wrap.iterations || PBKDF2_ITERATIONS);
    try {
      return await aesDecrypt(key, wrap.iv, wrap.ciphertext, aadStr);
    } catch (e) {
      throw makeError('WRONG_PASSWORD');
    }
  }

  function isV2(blob) {
    return !!(blob && blob.format === FORMAT &&
      blob.data && blob.data.iv && blob.data.ciphertext &&
      blob.viewWrap && blob.adminWrap);
  }

  /* ---------------- DEK & 실적 데이터 ---------------- */

  function generateDekBytes() { return randomBytes(DEK_BYTES); }

  async function importDataKey(dekBytes) {
    return subtle().importKey('raw', dekBytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }

  async function encryptData(payload, dataKey) {
    var plain = new TextEncoder().encode(JSON.stringify(payload));
    var enc = await aesEncrypt(dataKey, plain, AAD_DATA);
    return { iv: enc.iv, ciphertext: enc.ciphertext };
  }

  async function decryptData(blob, dataKey) {
    if (!isV2(blob)) throw makeError('INVALID_BLOB');
    try {
      var bytes = await aesDecrypt(dataKey, blob.data.iv, blob.data.ciphertext, AAD_DATA);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      throw makeError('DECRYPT_FAILED');
    }
  }

  /** 새 DEK 생성 → 데이터 암호화 → viewWrap / adminWrap 래핑 (초기 시드·재생성용) */
  async function createBlob(payload, viewPassword, adminPassword, fbCreds) {
    if (!fbCreds || !fbCreds.fbEmail || !fbCreds.fbPassword) throw makeError('FB_CREDS_REQUIRED');
    var dekBytes = generateDekBytes();
    var dataKey = await importDataKey(dekBytes);
    var data = await encryptData(payload, dataKey);
    var viewWrap = await wrapWithPassword(dekBytes, viewPassword, AAD_VIEW);
    var adminObj = { dek: bytesToB64(dekBytes), fbEmail: fbCreds.fbEmail, fbPassword: fbCreds.fbPassword };
    var adminWrap = await wrapWithPassword(new TextEncoder().encode(JSON.stringify(adminObj)), adminPassword, AAD_ADMIN);
    return {
      format: FORMAT,
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      data: data,
      viewWrap: viewWrap,
      adminWrap: adminWrap,
      updatedAt: new Date().toISOString()
    };
  }

  /** 조회용 비밀번호로 DEK 풀기 (실패 시 WRONG_PASSWORD) */
  async function unwrapView(blob, password) {
    if (!isV2(blob)) throw makeError('INVALID_BLOB');
    return unwrapWithPassword(blob.viewWrap, password, AAD_VIEW);
  }

  /** 관리자용 비밀번호로 { dekBytes, fbEmail, fbPassword } 풀기 */
  async function unwrapAdmin(blob, password) {
    if (!isV2(blob)) throw makeError('INVALID_BLOB');
    var raw = await unwrapWithPassword(blob.adminWrap, password, AAD_ADMIN);
    var obj;
    try { obj = JSON.parse(new TextDecoder().decode(raw)); } catch (e) { throw makeError('INVALID_BLOB'); }
    if (!obj || !obj.dek || !obj.fbEmail || !obj.fbPassword) throw makeError('INVALID_BLOB');
    return { dekBytes: b64ToBytes(obj.dek), fbEmail: obj.fbEmail, fbPassword: obj.fbPassword };
  }

  /** viewWrap만 새 조회용 비밀번호로 다시 래핑 (데이터·adminWrap 유지) */
  async function rewrapView(blob, dekBytes, newViewPassword) {
    if (!isV2(blob)) throw makeError('INVALID_BLOB');
    var out = JSON.parse(JSON.stringify(blob));
    out.viewWrap = await wrapWithPassword(dekBytes, newViewPassword, AAD_VIEW);
    out.updatedAt = new Date().toISOString();
    return out;
  }

  /** adminWrap만 새 관리자 비밀번호로 다시 래핑 (데이터·viewWrap 유지) */
  async function rewrapAdmin(blob, adminInfo, newAdminPassword) {
    if (!isV2(blob)) throw makeError('INVALID_BLOB');
    var out = JSON.parse(JSON.stringify(blob));
    var adminObj = { dek: bytesToB64(adminInfo.dekBytes), fbEmail: adminInfo.fbEmail, fbPassword: adminInfo.fbPassword };
    out.adminWrap = await wrapWithPassword(new TextEncoder().encode(JSON.stringify(adminObj)), newAdminPassword, AAD_ADMIN);
    out.updatedAt = new Date().toISOString();
    return out;
  }

  /** 암호화된 data 부분만 교체한 새 봉투 */
  function replaceData(blob, dataPart) {
    var out = JSON.parse(JSON.stringify(blob));
    out.data = dataPart;
    out.updatedAt = new Date().toISOString();
    return out;
  }

  /* ---------------- 서버 읽기/쓰기 ---------------- */

  async function fetchBlob() {
    var res = await fetch(DB_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) {
      var e1 = makeError('DB_READ_FAILED');
      e1.status = res.status;
      throw e1;
    }
    var data = await res.json();
    if (isV2(data)) return data;
    return null;
  }

  /* ---------------- Firebase Auth REST (idToken) ---------------- */
  var fbAuth = { creds: null, idToken: null, refreshToken: null, expiresAt: 0, busy: null };

  function setAuthCreds(creds) {
    if (!creds || !creds.fbEmail || !creds.fbPassword) { clearAuth(); return; }
    if (!fbAuth.creds || fbAuth.creds.fbEmail !== creds.fbEmail || fbAuth.creds.fbPassword !== creds.fbPassword) {
      fbAuth.idToken = null;
      fbAuth.refreshToken = null;
      fbAuth.expiresAt = 0;
    }
    fbAuth.creds = { fbEmail: creds.fbEmail, fbPassword: creds.fbPassword };
  }

  function clearAuth() {
    fbAuth.creds = null;
    fbAuth.idToken = null;
    fbAuth.refreshToken = null;
    fbAuth.expiresAt = 0;
    fbAuth.busy = null;
  }

  async function fbSignIn() {
    if (!fbAuth.creds) throw makeError('AUTH_REQUIRED');
    var res = await fetch(FB_SIGNIN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: fbAuth.creds.fbEmail, password: fbAuth.creds.fbPassword, returnSecureToken: true })
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok || !data.idToken) {
      var e = makeError('AUTH_SIGNIN_FAILED');
      e.status = res.status;
      e.detail = (data && data.error && data.error.message) || '';
      throw e;
    }
    fbAuth.idToken = data.idToken;
    fbAuth.refreshToken = data.refreshToken || null;
    fbAuth.expiresAt = Date.now() + (parseInt(data.expiresIn, 10) || 3600) * 1000;
    return fbAuth.idToken;
  }

  async function fbRefresh() {
    if (!fbAuth.refreshToken) return fbSignIn();
    var res = await fetch(FB_TOKEN_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(fbAuth.refreshToken)
    });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok || !data.id_token) return fbSignIn();
    fbAuth.idToken = data.id_token;
    if (data.refresh_token) fbAuth.refreshToken = data.refresh_token;
    fbAuth.expiresAt = Date.now() + (parseInt(data.expires_in, 10) || 3600) * 1000;
    return fbAuth.idToken;
  }

  /** 유효한 idToken 반환. 만료(1분 여유) 시 refreshToken으로 재발급, 실패 시 비밀번호로 재로그인 */
  function getIdToken(force) {
    if (!force && fbAuth.idToken && Date.now() < fbAuth.expiresAt - 60000) {
      return Promise.resolve(fbAuth.idToken);
    }
    if (fbAuth.busy) return fbAuth.busy;
    fbAuth.busy = (async function () {
      try {
        if (!force && fbAuth.refreshToken) {
          try { return await fbRefresh(); } catch (e) { /* 아래에서 재로그인 */ }
        }
        return await fbSignIn();
      } finally {
        fbAuth.busy = null;
      }
    })();
    return fbAuth.busy;
  }

  /** 관리자 모드 진입 시 인증 상태 확인(미리 로그인) */
  async function warmAuth(creds) {
    setAuthCreds(creds);
    return getIdToken(true);
  }

  /** 관리자 인증 토큰으로 서버에 암호문 봉투 저장 */
  async function putBlob(blob, creds) {
    if (creds) setAuthCreds(creds);
    if (!fbAuth.creds) throw makeError('AUTH_REQUIRED');
    var token = await getIdToken(false);
    function put(tk) {
      return fetch(DB_URL + '?auth=' + encodeURIComponent(tk), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(blob)
      });
    }
    var res = await put(token);
    if (res.status === 401 || res.status === 403) {
      token = await getIdToken(true);
      res = await put(token);
    }
    if (!res.ok) {
      var e2 = makeError(res.status === 401 || res.status === 403 ? 'DB_WRITE_UNAUTHORIZED' : 'DB_WRITE_FAILED');
      e2.status = res.status;
      throw e2;
    }
    try { return await res.json(); } catch (e) { return blob; }
  }

  global.TMStore = {
    DB_URL: DB_URL,
    FORMAT: FORMAT,
    PBKDF2_ITERATIONS: PBKDF2_ITERATIONS,
    bytesToB64: bytesToB64,
    b64ToBytes: b64ToBytes,
    isV2: isV2,
    generateDekBytes: generateDekBytes,
    importDataKey: importDataKey,
    encryptData: encryptData,
    decryptData: decryptData,
    createBlob: createBlob,
    unwrapView: unwrapView,
    unwrapAdmin: unwrapAdmin,
    rewrapView: rewrapView,
    rewrapAdmin: rewrapAdmin,
    replaceData: replaceData,
    fetchBlob: fetchBlob,
    putBlob: putBlob,
    warmAuth: warmAuth,
    clearAuth: clearAuth,
    getIdToken: getIdToken
  };
})(typeof window !== 'undefined' ? window : globalThis);
