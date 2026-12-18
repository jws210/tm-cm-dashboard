/* TM·CM 영업 실적 현황판 - 클라이언트 암호화 저장소
 * Web Crypto API: PBKDF2-SHA256(210,000회) -> AES-256-GCM
 * Firebase RTDB에는 암호문(ciphertext)과 솔트/IV/반복수만 저장하며 평문 데이터는 전송하지 않습니다.
 */
(function (global) {
  'use strict';

  var DB_URL = 'https://mong-muse-office-default-rtdb.asia-southeast1.firebasedatabase.app/tm_cm_dashboard_v1.json';
  var FORMAT = 'tm-cm-enc-v1';
  var PBKDF2_ITERATIONS = 210000;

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
      throw new Error('WEB_CRYPTO_UNAVAILABLE');
    }
    return global.crypto.subtle;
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

  /** 평문 payload(객체) -> 암호문 봉투(객체). 매번 새 솔트와 IV를 생성합니다. */
  async function encryptPayload(payload, password) {
    if (!password) throw new Error('PASSWORD_REQUIRED');
    var salt = global.crypto.getRandomValues(new Uint8Array(16));
    var iv = global.crypto.getRandomValues(new Uint8Array(12));
    var key = await deriveKey(password, salt, PBKDF2_ITERATIONS);
    var plain = new TextEncoder().encode(JSON.stringify(payload));
    var cipherBuf = await subtle().encrypt({ name: 'AES-GCM', iv: iv }, key, plain);
    return {
      format: FORMAT,
      alg: 'AES-256-GCM',
      kdf: 'PBKDF2-SHA256',
      iterations: PBKDF2_ITERATIONS,
      salt: bytesToB64(salt),
      iv: bytesToB64(iv),
      ciphertext: bytesToB64(cipherBuf),
      updatedAt: new Date().toISOString()
    };
  }

  /** 암호문 봉투 + 비밀번호 -> 평문 payload(객체). 실패 시 WRONG_PASSWORD */
  async function decryptPayload(blob, password) {
    if (!blob || blob.format !== FORMAT || !blob.salt || !blob.iv || !blob.ciphertext) {
      var invalid = new Error('INVALID_BLOB');
      invalid.code = 'INVALID_BLOB';
      throw invalid;
    }
    var key = await deriveKey(password, b64ToBytes(blob.salt), blob.iterations || PBKDF2_ITERATIONS);
    try {
      var plainBuf = await subtle().decrypt(
        { name: 'AES-GCM', iv: b64ToBytes(blob.iv) },
        key,
        b64ToBytes(blob.ciphertext)
      );
      return JSON.parse(new TextDecoder().decode(plainBuf));
    } catch (e) {
      var err = new Error('WRONG_PASSWORD');
      err.code = 'WRONG_PASSWORD';
      throw err;
    }
  }

  async function fetchBlob() {
    var res = await fetch(DB_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) {
      var e1 = new Error('DB_READ_FAILED');
      e1.status = res.status;
      throw e1;
    }
    var data = await res.json();
    if (data && data.format === FORMAT) return data;
    return null;
  }

  async function putBlob(blob) {
    var res = await fetch(DB_URL, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(blob)
    });
    if (!res.ok) {
      var e2 = new Error('DB_WRITE_FAILED');
      e2.status = res.status;
      throw e2;
    }
    try { return await res.json(); } catch (e) { return blob; }
  }

  /** 기존 데이터를 새 비밀번호로 재암호화 (호출 전 최신 blob을 복호화해 확인) */
  async function reencryptWithNewPassword(currentPassword, newPassword) {
    var blob = await fetchBlob();
    if (!blob) throw new Error('NO_DATA');
    var payload = await decryptPayload(blob, currentPassword);
    payload.updatedAt = new Date().toISOString();
    var newBlob = await encryptPayload(payload, newPassword);
    await putBlob(newBlob);
    return { blob: newBlob, payload: payload };
  }

  global.TMStore = {
    DB_URL: DB_URL,
    FORMAT: FORMAT,
    PBKDF2_ITERATIONS: PBKDF2_ITERATIONS,
    bytesToB64: bytesToB64,
    b64ToBytes: b64ToBytes,
    encryptPayload: encryptPayload,
    decryptPayload: decryptPayload,
    fetchBlob: fetchBlob,
    putBlob: putBlob,
    reencryptWithNewPassword: reencryptWithNewPassword
  };
})(typeof window !== 'undefined' ? window : globalThis);
