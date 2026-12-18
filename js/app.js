/* ==========================================================================
   TM·CM 영업 실적 현황판 — app.js
   잠금(Web Crypto) · KPI · 순위표 · Chart.js · 직접입력 · 엑셀(SheetJS)
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ *
   *  기본 상수 / 유틸
   * ------------------------------------------------------------------ */
  var MAN = 10000;
  var FONT_STACK = "'Pretendard Variable', Pretendard, -apple-system, 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";
  var TM_COLOR = '#14b8a6';
  var CM_COLOR = '#818cf8';
  var PERIOD_LABEL = { today: '오늘', week: '이번 주', month: '이번 달', all: '전체' };

  var $ = function (id) { return document.getElementById(id); };
  var pad2 = function (n) { return n < 10 ? '0' + n : '' + n; };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function uid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') return 'rec-' + window.crypto.randomUUID();
    return 'rec-' + Date.now() + '-' + Math.random().toString(36).slice(2, 9);
  }
  function isFiniteNum(v) { return typeof v === 'number' && isFinite(v); }
  function toNum(v, fallback) {
    var n = parseFloat(v);
    return isFinite(n) ? n : (fallback || 0);
  }
  function nonNegNum(v) { var n = toNum(v, 0); return n < 0 ? 0 : n; }
  function nonNegInt(v) { var n = Math.round(toNum(v, 0)); return n < 0 ? 0 : n; }

  function kstToday() { return TMSample.kstToday(); }

  function parseYMD(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    var dim = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    if (mo < 1 || mo > 12 || d < 1 || d > dim) return null;
    return { y: y, m: mo, d: d };
  }
  function isDateStr(s) { return !!parseYMD(s); }
  function dateToUTC(s) { var p = parseYMD(s); return new Date(Date.UTC(p.y, p.m - 1, p.d, 12)); }
  function utcToDateStr(dt) { return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate()); }
  function addDays(s, n) { var dt = dateToUTC(s); dt.setUTCDate(dt.getUTCDate() + n); return utcToDateStr(dt); }
  function daysInMonth(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function dowOf(s) { return dateToUTC(s).getUTCDay(); }
  function weekRange(todayStr) {
    var diffToMon = (dowOf(todayStr) + 6) % 7;
    var start = addDays(todayStr, -diffToMon);
    return { start: start, end: addDays(start, 6) };
  }
  function weekdaysInMonth(y, m) {
    var dim = daysInMonth(y, m), c = 0;
    for (var d = 1; d <= dim; d++) {
      var w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      if (w >= 1 && w <= 5) c++;
    }
    return c;
  }
  function weekdaysInRange(start, end) {
    var c = 0, cur = start;
    while (cur <= end) { var w = dowOf(cur); if (w >= 1 && w <= 5) c++; cur = addDays(cur, 1); }
    return c;
  }

  var DOW_KR = ['일', '월', '화', '수', '목', '금', '토'];
  function fmtDateKR(s) {
    var p = parseYMD(s); if (!p) return s || '';
    return p.y + '.' + pad2(p.m) + '.' + pad2(p.d) + ' (' + DOW_KR[dowOf(s)] + ')';
  }
  function fmtMD(s) { var p = parseYMD(s); return p ? pad2(p.m) + '.' + pad2(p.d) : ''; }
  function fmtMan(won) { return Math.round((won || 0) / MAN).toLocaleString('ko-KR'); }
  function fmtManUnit(won) { return fmtMan(won) + '만원'; }
  function fmtSignedMan(won) {
    var sign = won > 0 ? '+' : won < 0 ? '-' : '';
    return sign + fmtMan(Math.abs(won)) + '만원';
  }
  function fmtPct(rate, digits) {
    if (rate == null || !isFinite(rate)) return '—';
    return rate.toFixed(digits == null ? 1 : digits) + '%';
  }
  function fmtPctSigned(rate) {
    if (rate == null || !isFinite(rate)) return '—';
    return (rate > 0 ? '+' : '') + rate.toFixed(1) + '%';
  }
  function fmtTime(dt) {
    if (!dt) return '-';
    try { return dt.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); }
    catch (e) { return pad2(dt.getHours()) + ':' + pad2(dt.getMinutes()); }
  }
  function barW(rate) {
    if (rate == null || !isFinite(rate)) return 0;
    return Math.max(0, Math.min(100, rate));
  }
  function agentColorClass(name) {
    var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    return 'a' + ((h % 5) + 1);
  }
  function firstChar(name) { return String(name || '?').trim().charAt(0) || '?'; }

  /* ------------------------------------------------------------------ *
   *  아이콘 (인라인 SVG)
   * ------------------------------------------------------------------ */
  var ICON = {
    total: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 15 4-4 4 3 5-6"/></svg>',
    tm: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.5 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.2a2 2 0 0 1 2.1-.5c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg>',
    cm: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
    delta: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="m7 8 5-5 5 5"/><path d="m7 16 5 5 5-5"/></svg>',
    calendar: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>',
    edit: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
    trash: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>'
  };

  /* ------------------------------------------------------------------ *
   *  상태
   * ------------------------------------------------------------------ */
  var state = {
    mode: null,            // 'view' | 'admin'
    sessionPassword: null, // 현재 모드를 연 비밀번호 (관리자 모드 비밀번호 변경 확인용)
    dataKey: null,         // AES-GCM CryptoKey (DEK)
    dekBytes: null,        // 관리자 모드에서만 보관 (viewWrap 재래핑용)
    adminCreds: null,      // { fbEmail, fbPassword } (관리자 모드에서만)
    data: null,
    blob: null,
    period: 'month',
    rankSort: 'total',
    rankQuery: '',
    editingId: null,
    charts: { trend: null, donut: null, compare: null },
    lastSavedAt: null,
    saveChain: Promise.resolve(),
    pendingSaves: 0
  };

  /* ------------------------------------------------------------------ *
   *  데이터 정규화
   * ------------------------------------------------------------------ */
  function normalizeRecord(r) {
    if (!r || typeof r !== 'object') return null;
    var date = isDateStr(r.date) ? r.date : null;
    var agent = String(r.agent == null ? '' : r.agent).trim();
    if (!date || !agent) return null;
    return {
      id: (typeof r.id === 'string' && r.id) ? r.id : uid(),
      date: date,
      agent: agent,
      tmCount: nonNegInt(r.tmCount),
      tmAmount: Math.round(nonNegNum(r.tmAmount)),
      cmCount: nonNegInt(r.cmCount),
      cmAmount: Math.round(nonNegNum(r.cmAmount)),
      goal: Math.round(nonNegNum(r.goal))
    };
  }

  function normalizeData(raw) {
    var data = (raw && typeof raw === 'object') ? raw : {};
    var s = (data.settings && typeof data.settings === 'object') ? data.settings : {};
    var goal = toNum(s.teamMonthlyGoal, TMSample.DEFAULT_SETTINGS.teamMonthlyGoal);
    var share = toNum(s.tmSharePct, TMSample.DEFAULT_SETTINGS.tmSharePct);
    var records = Array.isArray(data.records) ? data.records.map(normalizeRecord).filter(Boolean) : [];
    return {
      version: 1,
      settings: {
        teamMonthlyGoal: goal > 0 ? Math.round(goal) : TMSample.DEFAULT_SETTINGS.teamMonthlyGoal,
        tmSharePct: Math.max(0, Math.min(100, Math.round(share * 10) / 10))
      },
      records: records,
      updatedAt: data.updatedAt || new Date().toISOString()
    };
  }

  /* ------------------------------------------------------------------ *
   *  기간 / 집계 로직
   * ------------------------------------------------------------------ */
  function periodBounds(period) {
    var today = kstToday();
    var p = parseYMD(today);
    if (period === 'today') return { start: today, end: today };
    if (period === 'week') return weekRange(today);
    if (period === 'month') return { start: p.y + '-' + pad2(p.m) + '-01', end: p.y + '-' + pad2(p.m) + '-' + pad2(daysInMonth(p.y, p.m)) };
    return null;
  }

  function getFilteredRecords() {
    var b = periodBounds(state.period);
    var recs = state.data.records;
    if (!b) return recs.slice();
    return recs.filter(function (r) { return r.date >= b.start && r.date <= b.end; });
  }

  function emptyTotals() {
    return { tmCount: 0, tmAmount: 0, cmCount: 0, cmAmount: 0, goal: 0, totalAmount: 0, totalCount: 0 };
  }
  function summarize(records) {
    var t = emptyTotals();
    records.forEach(function (r) {
      t.tmCount += r.tmCount; t.tmAmount += r.tmAmount;
      t.cmCount += r.cmCount; t.cmAmount += r.cmAmount;
      t.goal += r.goal;
      t.totalAmount += r.tmAmount + r.cmAmount;
      t.totalCount += r.tmCount + r.cmCount;
    });
    return t;
  }

  function computePeriodGoal(period, filtered) {
    var g = state.data.settings.teamMonthlyGoal;
    var today = kstToday();
    var p = parseYMD(today);
    var wdMonth = weekdaysInMonth(p.y, p.m) || 20;
    if (period === 'today') return { total: g / wdMonth, basis: '월 목표 ÷ ' + wdMonth + '영업일' };
    if (period === 'week') {
      var w = weekRange(today);
      var wdWeek = weekdaysInRange(w.start, w.end) || 5;
      return { total: g * wdWeek / wdMonth, basis: '월 목표 × ' + wdWeek + '일 ÷ ' + wdMonth + '영업일' };
    }
    if (period === 'month') return { total: g, basis: '월 목표' };
    var months = {};
    filtered.forEach(function (r) { months[r.date.slice(0, 7)] = true; });
    var n = Math.max(1, Object.keys(months).length);
    return { total: g * n, basis: '월 목표 × ' + n + '개월' };
  }

  function periodText(period) {
    var today = kstToday();
    var p = parseYMD(today);
    if (period === 'today') return '오늘 (' + fmtDateKR(today) + ')';
    if (period === 'week') { var w = weekRange(today); return '이번 주 (' + fmtMD(w.start) + '~' + fmtMD(w.end) + ')'; }
    if (period === 'month') return '이번 달 (' + p.y + '년 ' + p.m + '월)';
    return '전체 기간';
  }

  function computeDelta(filtered) {
    if (!filtered.length) return null;
    var dateSet = {};
    filtered.forEach(function (r) { dateSet[r.date] = true; });
    var dates = Object.keys(dateSet).sort();
    var lastDate = dates[dates.length - 1];
    var last = summarize(filtered.filter(function (r) { return r.date === lastDate; }));

    var allDatesSet = {};
    state.data.records.forEach(function (r) { if (r.date < lastDate) allDatesSet[r.date] = true; });
    var prevDates = Object.keys(allDatesSet).sort();
    if (!prevDates.length) return { lastDate: lastDate, prevDate: null, last: last, prev: null, deltaAmount: null, deltaPct: null };
    var prevDate = prevDates[prevDates.length - 1];
    var prev = summarize(state.data.records.filter(function (r) { return r.date === prevDate; }));
    var dAmt = last.totalAmount - prev.totalAmount;
    return {
      lastDate: lastDate, prevDate: prevDate, last: last, prev: prev,
      deltaAmount: dAmt,
      deltaPct: prev.totalAmount > 0 ? dAmt / prev.totalAmount * 100 : null,
      tmDelta: last.tmAmount - prev.tmAmount,
      cmDelta: last.cmAmount - prev.cmAmount
    };
  }

  /* ------------------------------------------------------------------ *
   *  렌더: KPI 카드
   * ------------------------------------------------------------------ */
  function renderKpis() {
    var filtered = getFilteredRecords();
    var tot = summarize(filtered);
    var goal = computePeriodGoal(state.period, filtered);
    var share = state.data.settings.tmSharePct;
    var tmGoal = goal.total * share / 100;
    var cmGoal = goal.total - tmGoal;
    var tmRate = tmGoal > 0 ? tot.tmAmount / tmGoal * 100 : null;
    var cmRate = cmGoal > 0 ? tot.cmAmount / cmGoal * 100 : null;
    var totalRate = goal.total > 0 ? tot.totalAmount / goal.total * 100 : null;
    var delta = computeDelta(filtered);
    var tmAvg = tot.tmCount > 0 ? tot.tmAmount / tot.tmCount : null;
    var cmAvg = tot.cmCount > 0 ? tot.cmAmount / tot.cmCount : null;

    var deltaCls = 'flat', deltaIcon = '▬', deltaMain = '—', deltaPctTxt = '—';
    if (delta && delta.deltaAmount != null) {
      if (delta.deltaAmount > 0) { deltaCls = 'up'; deltaIcon = '▲'; }
      else if (delta.deltaAmount < 0) { deltaCls = 'down'; deltaIcon = '▼'; }
      deltaMain = fmtSignedMan(delta.deltaAmount);
      deltaPctTxt = (delta.deltaPct == null ? '—' : (delta.deltaPct > 0 ? '+' : '') + delta.deltaPct.toFixed(1) + '%');
    }

    var deltaMini = '';
    if (delta && delta.prev) {
      deltaMini =
        '<div class="kpi-split">' +
          '<div class="kpi-mini"><div class="lbl">TM 증감</div><div class="val num" style="color:' + (delta.tmDelta > 0 ? 'var(--up)' : delta.tmDelta < 0 ? 'var(--down)' : 'var(--ink-2)') + '">' + fmtSignedMan(delta.tmDelta) + '</div></div>' +
          '<div class="kpi-mini"><div class="lbl">CM 증감</div><div class="val num" style="color:' + (delta.cmDelta > 0 ? 'var(--up)' : delta.cmDelta < 0 ? 'var(--down)' : 'var(--ink-2)') + '">' + fmtSignedMan(delta.cmDelta) + '</div></div>' +
        '</div>';
    }

    var html =
      /* 총합 실적 */
      '<div class="kpi-card primary">' +
        '<div class="kpi-top">' +
          '<span class="kpi-label"><span class="kpi-chip">' + ICON.total + '</span>총합 실적</span>' +
          '<span class="kpi-badge">' + esc(PERIOD_LABEL[state.period]) + '</span>' +
        '</div>' +
        '<div class="kpi-value num">' + fmtMan(tot.totalAmount) + '<small>만원</small></div>' +
        '<div class="kpi-meta">' +
          '<span>TM+CM <b>' + tot.totalCount + '건</b></span>' +
          '<span>TM <b>' + fmtMan(tot.tmAmount) + '</b> · CM <b>' + fmtMan(tot.cmAmount) + '</b></span>' +
        '</div>' +
        '<div class="kpi-bar-row"><span>기간 목표 ' + fmtMan(goal.total) + '만원 · ' + esc(goal.basis) + '</span><b>' + fmtPct(totalRate) + '</b></div>' +
        '<div class="progress"><i style="width:' + barW(totalRate) + '%"></i></div>' +
      '</div>' +

      /* TM 실적 */
      '<div class="kpi-card">' +
        '<div class="kpi-top">' +
          '<span class="kpi-label"><span class="kpi-chip tm">' + ICON.tm + '</span>TM 실적</span>' +
          '<span class="kpi-badge">목표 ' + fmtMan(tmGoal) + '만원</span>' +
        '</div>' +
        '<div class="kpi-value num tm-color">' + fmtMan(tot.tmAmount) + '<small>만원</small></div>' +
        '<div class="kpi-meta"><span><b>' + tot.tmCount + '건</b></span><span>건당 평균 <b>' + (tmAvg == null ? '—' : fmtMan(tmAvg) + '만원') + '</b></span></div>' +
        '<div class="kpi-bar-row"><span>TM 목표 달성률</span><b>' + fmtPct(tmRate) + '</b></div>' +
        '<div class="progress tm"><i style="width:' + barW(tmRate) + '%"></i></div>' +
      '</div>' +

      /* CM 실적 */
      '<div class="kpi-card">' +
        '<div class="kpi-top">' +
          '<span class="kpi-label"><span class="kpi-chip cm">' + ICON.cm + '</span>CM 실적</span>' +
          '<span class="kpi-badge">목표 ' + fmtMan(cmGoal) + '만원</span>' +
        '</div>' +
        '<div class="kpi-value num cm-color">' + fmtMan(tot.cmAmount) + '<small>만원</small></div>' +
        '<div class="kpi-meta"><span><b>' + tot.cmCount + '건</b></span><span>건당 평균 <b>' + (cmAvg == null ? '—' : fmtMan(cmAvg) + '만원') + '</b></span></div>' +
        '<div class="kpi-bar-row"><span>CM 목표 달성률</span><b>' + fmtPct(cmRate) + '</b></div>' +
        '<div class="progress cm"><i style="width:' + barW(cmRate) + '%"></i></div>' +
      '</div>' +

      /* 전일 대비 */
      '<div class="kpi-card delta-card">' +
        '<div class="kpi-top">' +
          '<span class="kpi-label"><span class="kpi-chip delta">' + ICON.delta + '</span>전일 대비 증감</span>' +
          '<span class="kpi-badge">' + (delta && delta.prevDate ? fmtMD(delta.prevDate) + ' → ' + fmtMD(delta.lastDate) : '비교 데이터 없음') + '</span>' +
        '</div>' +
        '<div class="kpi-value num" style="color:' + (deltaCls === 'up' ? 'var(--up)' : deltaCls === 'down' ? 'var(--down)' : 'var(--ink)') + '">' +
          (delta && delta.deltaAmount != null ? (delta.deltaAmount > 0 ? '+' : delta.deltaAmount < 0 ? '-' : '') + fmtMan(Math.abs(delta.deltaAmount)) + '<small>만원</small>' : '—') +
        '</div>' +
        '<div><span class="kpi-delta big ' + deltaCls + '">' + deltaIcon + ' ' + esc(deltaPctTxt) + '</span></div>' +
        (delta && delta.prev
          ? deltaMini
          : '<div class="kpi-meta"><span>' + (filtered.length ? '이전 영업일 실적 데이터가 없어 비교할 수 없습니다.' : '선택한 기간에 실적이 없습니다.') + '</span></div>') +
      '</div>';

    $('kpiGrid').innerHTML = html;
  }

  /* ------------------------------------------------------------------ *
   *  렌더: 설계사별 순위표
   * ------------------------------------------------------------------ */
  function buildAgentRows(filtered, periodGoal) {
    var map = {};
    filtered.forEach(function (r) {
      var a = map[r.agent];
      if (!a) {
        a = { agent: r.agent, tmCount: 0, tmAmount: 0, cmCount: 0, cmAmount: 0, goalSum: 0, totalAmount: 0, totalCount: 0 };
        map[r.agent] = a;
      }
      a.tmCount += r.tmCount; a.tmAmount += r.tmAmount;
      a.cmCount += r.cmCount; a.cmAmount += r.cmAmount;
      a.goalSum += r.goal;
      a.totalAmount += r.tmAmount + r.cmAmount;
      a.totalCount += r.tmCount + r.cmCount;
    });
    var rows = Object.keys(map).map(function (k) { return map[k]; });
    var agentCount = rows.length || 1;
    var teamShareGoal = periodGoal.total / agentCount;
    rows.forEach(function (a) {
      if (a.goalSum > 0) {
        a.rate = a.totalAmount / a.goalSum * 100;
        a.rateBasis = '개인 목표 ' + fmtMan(a.goalSum) + '만원 기준';
      } else {
        a.rate = teamShareGoal > 0 ? a.totalAmount / teamShareGoal * 100 : null;
        a.rateBasis = '팀 목표 균등분담(' + agentCount + '명) 기준';
      }
      a.teamContrib = periodGoal.total > 0 ? a.totalAmount / periodGoal.total * 100 : null;
    });
    return rows;
  }

  function sortAgentRows(rows, sortKey) {
    var cmpName = function (a, b) { return String(a.agent).localeCompare(String(b.agent), 'ko'); };
    return rows.sort(function (a, b) {
      var d = 0;
      if (sortKey === 'tm') d = b.tmAmount - a.tmAmount;
      else if (sortKey === 'cm') d = b.cmAmount - a.cmAmount;
      else if (sortKey === 'rate') d = (b.rate == null ? -1 : b.rate) - (a.rate == null ? -1 : a.rate);
      else d = b.totalAmount - a.totalAmount;
      if (d === 0 && sortKey !== 'total') d = b.totalAmount - a.totalAmount;
      return d || cmpName(a, b);
    });
  }

  function rateClass(rate) {
    if (rate == null) return 'mid';
    if (rate >= 100) return 'high';
    if (rate >= 80) return 'mid';
    return 'low';
  }

  function renderRanking() {
    var filtered = getFilteredRecords();
    var periodGoal = computePeriodGoal(state.period, filtered);
    var rows = sortAgentRows(buildAgentRows(filtered, periodGoal), state.rankSort);

    var totalAgents = rows.length;
    var q = state.rankQuery.trim().toLowerCase();
    var visible = q ? rows.filter(function (a) { return a.agent.toLowerCase().indexOf(q) !== -1; }) : rows;

    $('rankSub').textContent = periodText(state.period) + ' · ' + totalAgents + '명' + (q ? ' (검색 ' + visible.length + '명)' : '');
    $('recordsCaption').textContent = periodText(state.period) + (state.mode === 'admin'
      ? ' · 선택한 기간의 실적 내역을 직접 수정·삭제하거나 엑셀로 일괄 반영할 수 있습니다'
      : ' · 선택한 기간의 실적 내역을 조회하고 엑셀로 내보낼 수 있습니다');

    if (!visible.length) {
      $('rankBody').innerHTML = '<tr class="empty-row"><td colspan="8">' + (q ? '검색 결과가 없습니다.' : '선택한 기간에 실적 데이터가 없습니다. 상단의 <b>실적 입력</b> 또는 <b>엑셀 업로드</b>로 데이터를 추가해 보세요.') + '</td></tr>';
      return;
    }

    var html = visible.map(function (a, idx) {
      // 순위는 정렬된 전체 기준
      var rank = rows.indexOf(a) + 1;
      var rankCls = rank === 1 ? 'r1' : rank === 2 ? 'r2' : rank === 3 ? 'r3' : '';
      var trCls = rank <= 3 ? ' class="top' + rank + '"' : '';
      return '<tr' + trCls + '>' +
        '<td class="rank-cell"><span class="rank-badge ' + rankCls + '">' + rank + '</span></td>' +
        '<td><div class="agent-cell">' +
          '<span class="avatar ' + agentColorClass(a.agent) + '">' + esc(firstChar(a.agent)) + '</span>' +
          '<div><div class="agent-name">' + esc(a.agent) + '</div><div class="agent-team">총 ' + a.totalCount + '건</div></div>' +
        '</div></td>' +
        '<td class="num cell-strong">' + a.tmCount + '건</td>' +
        '<td class="num cell-strong tm-color">' + fmtMan(a.tmAmount) + '만원</td>' +
        '<td class="num cell-strong">' + a.cmCount + '건</td>' +
        '<td class="num cell-strong cm-color">' + fmtMan(a.cmAmount) + '만원</td>' +
        '<td class="num total-cell">' + fmtMan(a.totalAmount) + '만원</td>' +
        '<td class="goal-cell" title="' + esc(a.rateBasis) + '">' +
          '<div class="goal-top"><span class="goal-rate ' + rateClass(a.rate) + '">' + fmtPct(a.rate) + '</span>' +
          '<span class="goal-note">팀 기여 ' + fmtPct(a.teamContrib) + '</span></div>' +
          '<div class="progress"><i style="width:' + barW(a.rate) + '%"></i></div>' +
          '<div class="cell-sub" style="margin-top:4px">' + esc(a.rateBasis) + '</div>' +
        '</td>' +
      '</tr>';
    }).join('');
    $('rankBody').innerHTML = html;
  }

  /* ------------------------------------------------------------------ *
   *  렌더: 실적 내역 표
   * ------------------------------------------------------------------ */
  function renderRecords() {
    var filtered = getFilteredRecords();
    var sorted = filtered.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return String(a.agent).localeCompare(String(b.agent), 'ko');
    });

    var isAdmin = state.mode === 'admin';
    $('recordsCount').textContent = sorted.length + '건 · 합계 ' + fmtManUnit(summarize(sorted).totalAmount);
    if (!sorted.length) {
      $('recordsBody').innerHTML = '<tr class="empty-row"><td colspan="' + (isAdmin ? 9 : 8) + '">선택한 기간에 실적 내역이 없습니다.</td></tr>';
      updateAgentDatalist();
      return;
    }

    $('recordsBody').innerHTML = sorted.map(function (r) {
      var total = r.tmAmount + r.cmAmount;
      return '<tr>' +
        '<td><span class="date-pill">' + ICON.calendar + fmtDateKR(r.date) + '</span></td>' +
        '<td><b>' + esc(r.agent) + '</b></td>' +
        '<td class="num">' + r.tmCount + '건</td>' +
        '<td class="num">' + fmtMan(r.tmAmount) + '만원</td>' +
        '<td class="num">' + r.cmCount + '건</td>' +
        '<td class="num">' + fmtMan(r.cmAmount) + '만원</td>' +
        '<td class="num"><b>' + fmtMan(total) + '만원</b></td>' +
        '<td class="num">' + (r.goal > 0 ? fmtMan(r.goal) + '만원' : '—') + '</td>' +
        (isAdmin
          ? '<td class="r"><div class="row-actions">' +
              '<button type="button" class="row-btn" data-edit="' + esc(r.id) + '" title="수정" aria-label="수정">' + ICON.edit + '</button>' +
              '<button type="button" class="row-btn danger" data-del="' + esc(r.id) + '" title="삭제" aria-label="삭제">' + ICON.trash + '</button>' +
            '</div></td>'
          : '') +
      '</tr>';
    }).join('');
    updateAgentDatalist();
  }

  function updateAgentDatalist() {
    var names = {};
    state.data.records.forEach(function (r) { names[r.agent] = true; });
    var list = Object.keys(names).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    $('agentList').innerHTML = list.map(function (n) { return '<option value="' + esc(n) + '"></option>'; }).join('');
  }

  /* ------------------------------------------------------------------ *
   *  차트 (Chart.js)
   * ------------------------------------------------------------------ */
  var centerTextPlugin = {
    id: 'tmcmCenterText',
    afterDraw: function (chart, args, opts) {
      if (chart.config.type !== 'doughnut' || !opts || !opts.active) return;
      var meta = chart.getDatasetMeta(0);
      if (!meta || !meta.data || !meta.data.length) return;
      var area = chart.chartArea;
      if (!area) return;
      var x = (area.left + area.right) / 2;
      var y = (area.top + area.bottom) / 2 - 2;
      var ctx = chart.ctx;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#6c7b92';
      ctx.font = '700 11px ' + FONT_STACK;
      ctx.fillText('총 실적', x, y - 24);
      ctx.fillStyle = '#0d1b33';
      ctx.font = '800 18px ' + FONT_STACK;
      ctx.fillText(opts.main || '', x, y - 2);
      ctx.fillStyle = '#6c7b92';
      ctx.font = '600 11px ' + FONT_STACK;
      ctx.fillText(opts.sub || '', x, y + 20);
      ctx.restore();
    }
  };

  function initChartDefaults() {
    if (!window.Chart) return;
    Chart.defaults.font.family = FONT_STACK;
    Chart.defaults.font.size = 11.5;
    Chart.defaults.color = '#6c7b92';
    Chart.register(centerTextPlugin);
  }

  function destroyCharts() {
    ['trend', 'donut', 'compare'].forEach(function (k) {
      if (state.charts[k]) { try { state.charts[k].destroy(); } catch (e) {} state.charts[k] = null; }
    });
  }

  function setChartEmpty(key, empty) {
    var canvas = $(key + 'Chart');
    var emptyEl = $(key + 'Empty');
    if (canvas) canvas.style.display = empty ? 'none' : '';
    if (emptyEl) emptyEl.classList.toggle('hidden', !empty);
  }

  function renderCharts() {
    if (!window.Chart) return;
    destroyCharts();
    var filtered = getFilteredRecords();

    // TM/CM 합계
    var tot = summarize(filtered);
    $('trendSub').textContent = periodText(state.period) + ' · 일별 TM·CM 금액 (만원)';
    $('donutSub').textContent = periodText(state.period) + ' · 실적 금액 기준 구성비';
    $('compareSub').textContent = periodText(state.period) + ' · 설계사별 TM·CM 합계 (만원)';

    /* 1) 일별 추이 */
    var byDate = {};
    filtered.forEach(function (r) {
      var e = byDate[r.date] || (byDate[r.date] = { tm: 0, cm: 0 });
      e.tm += r.tmAmount; e.cm += r.cmAmount;
    });
    var dates = Object.keys(byDate).sort();
    if (!dates.length) {
      setChartEmpty('trend', true);
    } else {
      setChartEmpty('trend', false);
      var labels = dates.map(function (d) { var p = parseYMD(d); return p.m + '/' + p.d; });
      state.charts.trend = new Chart($('trendChart'), {
        type: 'bar',
        data: {
          labels: labels,
          datasets: [
            {
              label: 'TM 금액',
              data: dates.map(function (d) { return Math.round(byDate[d].tm / MAN); }),
              backgroundColor: TM_COLOR, hoverBackgroundColor: '#0d9488',
              borderRadius: 7, borderSkipped: false, maxBarThickness: 30, categoryPercentage: 0.72, barPercentage: 0.86
            },
            {
              label: 'CM 금액',
              data: dates.map(function (d) { return Math.round(byDate[d].cm / MAN); }),
              backgroundColor: CM_COLOR, hoverBackgroundColor: '#5b5bd6',
              borderRadius: 7, borderSkipped: false, maxBarThickness: 30, categoryPercentage: 0.72, barPercentage: 0.86
            }
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'top', align: 'end', labels: { usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 9, boxHeight: 9, padding: 16, font: { weight: '700', size: 11.5 } } },
            tooltip: {
              backgroundColor: '#0f2346', padding: 11, cornerRadius: 9, displayColors: true, boxPadding: 4,
              titleFont: { weight: '700', size: 12 }, bodyFont: { size: 12 },
              callbacks: {
                title: function (items) { return items.length ? fmtDateKR(dates[items[0].dataIndex]) : ''; },
                label: function (ctx) { return ' ' + ctx.dataset.label + ': ' + ctx.parsed.y.toLocaleString('ko-KR') + '만원'; },
                afterBody: function (items) {
                  if (!items.length) return '';
                  var e = byDate[dates[items[0].dataIndex]];
                  return '합계: ' + Math.round((e.tm + e.cm) / MAN).toLocaleString('ko-KR') + '만원';
                }
              }
            }
          },
          scales: {
            x: { grid: { display: false }, border: { display: false }, ticks: { font: { size: 11, weight: '600' }, maxRotation: 0, autoSkipPadding: 10 } },
            y: {
              beginAtZero: true, border: { display: false }, grid: { color: '#eef2f8' },
              ticks: { callback: function (v) { return Number(v).toLocaleString('ko-KR') + '만'; }, padding: 6 }
            }
          }
        }
      });
    }

    /* 2) 도넛 */
    if (tot.totalAmount <= 0) {
      setChartEmpty('donut', true);
    } else {
      setChartEmpty('donut', false);
      var tmPct = tot.tmAmount / tot.totalAmount * 100;
      var cmPct = 100 - tmPct;
      state.charts.donut = new Chart($('donutChart'), {
        type: 'doughnut',
        data: {
          labels: ['TM', 'CM'],
          datasets: [{
            data: [Math.round(tot.tmAmount / MAN), Math.round(tot.cmAmount / MAN)],
            backgroundColor: [TM_COLOR, CM_COLOR],
            hoverBackgroundColor: ['#0d9488', '#5b5bd6'],
            borderColor: '#ffffff', borderWidth: 3, hoverOffset: 6
          }]
        },
        options: {
          responsive: true, maintainAspectRatio: false, cutout: '68%',
          layout: { padding: 4 },
          plugins: {
            legend: { position: 'bottom', labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 9, boxHeight: 9, padding: 16, font: { weight: '700', size: 11.5 } } },
            tmcmCenterText: { active: true, main: fmtMan(tot.totalAmount) + '만원', sub: 'TM ' + tmPct.toFixed(0) + '% · CM ' + cmPct.toFixed(0) + '%' },
            tooltip: {
              backgroundColor: '#0f2346', padding: 11, cornerRadius: 9,
              callbacks: {
                label: function (ctx) {
                  var pct = (ctx.parsed / tot.totalAmount * 100);
                  return ' ' + ctx.label + ': ' + ctx.parsed.toLocaleString('ko-KR') + '만원 (' + pct.toFixed(1) + '%)';
                }
              }
            }
          }
        }
      });
    }

    /* 3) 설계사별 비교 */
    var agentMap = {};
    filtered.forEach(function (r) {
      var a = agentMap[r.agent] || (agentMap[r.agent] = { tm: 0, cm: 0, total: 0 });
      a.tm += r.tmAmount; a.cm += r.cmAmount; a.total += r.tmAmount + r.cmAmount;
    });
    var agents = Object.keys(agentMap).map(function (k) { return { agent: k, tm: agentMap[k].tm, cm: agentMap[k].cm, total: agentMap[k].total }; })
      .sort(function (a, b) { return b.total - a.total; });

    if (!agents.length) {
      setChartEmpty('compare', true);
    } else {
      setChartEmpty('compare', false);
      state.charts.compare = new Chart($('compareChart'), {
        type: 'bar',
        data: {
          labels: agents.map(function (a) { return a.agent; }),
          datasets: [
            {
              label: 'TM 금액',
              data: agents.map(function (a) { return Math.round(a.tm / MAN); }),
              backgroundColor: TM_COLOR, hoverBackgroundColor: '#0d9488', borderRadius: 5, borderSkipped: false, maxBarThickness: 22
            },
            {
              label: 'CM 금액',
              data: agents.map(function (a) { return Math.round(a.cm / MAN); }),
              backgroundColor: CM_COLOR, hoverBackgroundColor: '#5b5bd6', borderRadius: 5, borderSkipped: false, maxBarThickness: 22
            }
          ]
        },
        options: {
          indexAxis: 'y', responsive: true, maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
            legend: { position: 'top', align: 'end', labels: { usePointStyle: true, pointStyle: 'rectRounded', boxWidth: 9, boxHeight: 9, padding: 16, font: { weight: '700', size: 11.5 } } },
            tooltip: {
              backgroundColor: '#0f2346', padding: 11, cornerRadius: 9,
              callbacks: {
                label: function (ctx) { return ' ' + ctx.dataset.label + ': ' + ctx.parsed.x.toLocaleString('ko-KR') + '만원'; },
                footer: function (items) {
                  if (!items.length) return '';
                  var a = agents[items[0].dataIndex];
                  return '합계: ' + Math.round(a.total / MAN).toLocaleString('ko-KR') + '만원';
                }
              }
            }
          },
          scales: {
            x: {
              stacked: true, beginAtZero: true, border: { display: false }, grid: { color: '#eef2f8' },
              ticks: { callback: function (v) { return Number(v).toLocaleString('ko-KR') + '만'; }, padding: 6 }
            },
            y: {
              stacked: true, grid: { display: false }, border: { display: false },
              ticks: { font: { size: 12, weight: '700' }, color: '#33445e', padding: 8 }
            }
          }
        }
      });
    }
  }

  /* ------------------------------------------------------------------ *
   *  전체 렌더
   * ------------------------------------------------------------------ */
  function updateHeader() {
    $('headerSub').textContent = '보험설계사 영업관리팀 · ' + fmtDateKR(kstToday()) + ' 기준';
    Array.prototype.forEach.call(document.querySelectorAll('#periodTabs button'), function (b) {
      b.classList.toggle('active', b.getAttribute('data-period') === state.period);
      b.setAttribute('aria-selected', b.getAttribute('data-period') === state.period ? 'true' : 'false');
    });
  }

  function renderAll() {
    if (!state.data) return;
    updateHeader();
    renderKpis();
    renderRanking();
    renderRecords();
    renderCharts();
    updateDataStats();
  }

  /* ------------------------------------------------------------------ *
   *  저장 (암호화 → RTDB)
   * ------------------------------------------------------------------ */
  function setSync(kind, text) {
    var el = $('syncStatus');
    el.classList.remove('saving', 'error');
    if (kind) el.classList.add(kind);
    $('syncText').textContent = text;
  }

  function requireAdmin() {
    if (state.mode === 'admin') return true;
    toast('관리자 모드에서만 사용할 수 있습니다.', 'error');
    return false;
  }

  function persist() {
    if (state.mode !== 'admin' || !state.dataKey || !state.data || !state.blob) return Promise.resolve();
    state.pendingSaves++;
    setSync('saving', '암호화 저장 중…');
    state.saveChain = state.saveChain.then(function () {
      var payload = JSON.parse(JSON.stringify(state.data));
      return TMStore.encryptData(payload, state.dataKey).then(function (dataPart) {
        var nextBlob = TMStore.replaceData(state.blob, dataPart);
        return TMStore.putBlob(nextBlob, state.adminCreds).then(function () {
          state.blob = nextBlob;
          state.lastSavedAt = new Date();
        });
      });
    }).catch(function (err) {
      console.error('save failed', err);
      setSync('error', '저장 실패');
      if (err && (err.code === 'DB_WRITE_UNAUTHORIZED' || err.code === 'AUTH_SIGNIN_FAILED' || err.code === 'AUTH_REQUIRED')) {
        toast('서버 쓰기 인증에 실패해 저장하지 못했습니다. 관리자 계정 연결을 확인해 주세요.', 'error');
      } else {
        toast('저장에 실패했습니다. 네트워크를 확인해 주세요.', 'error');
      }
    }).then(function () {
      state.pendingSaves = Math.max(0, state.pendingSaves - 1);
      if (state.pendingSaves === 0 && state.mode === 'admin') {
        setSync('', '암호화 저장됨 ' + fmtTime(state.lastSavedAt));
        updateDataStats();
      }
    });
    return state.saveChain;
  }

  function mutate(fn) {
    if (state.mode !== 'admin') return;
    fn(state.data);
    state.data.updatedAt = new Date().toISOString();
    renderAll();
    persist();
  }

  /* ------------------------------------------------------------------ *
   *  잠금 화면 · 접근 모드 (조회용 / 관리자)
   * ------------------------------------------------------------------ */
  function showLockError(msg) { $('lockError').textContent = msg || ''; }
  function setLockBusy(busy) {
    var btn = $('lockSubmit');
    btn.disabled = !!busy;
    btn.textContent = busy ? '확인 중…' : '잠금 해제';
  }
  function shakeLock() {
    var card = $('lockCard');
    card.classList.remove('shake');
    void card.offsetWidth;
    card.classList.add('shake');
  }

  /** 읽기 전용 모드에서는 입력·수정·삭제·업로드·설정 UI를 숨긴다 */
  function applyMode() {
    var admin = state.mode === 'admin';
    document.body.classList.toggle('mode-admin', admin);
    document.body.classList.toggle('mode-view', !admin);
    var badge = $('modeBadge');
    if (badge) {
      badge.textContent = admin ? '관리자 모드' : '읽기 전용';
      badge.className = 'mode-badge ' + (admin ? 'admin' : 'view');
    }
    ['btnAddRecord', 'btnSettings', 'btnAddRecord2', 'btnExcelUpload', 'btnTemplate', 'btnSampleReset', 'btnClearAll'].forEach(function (id) {
      var el = $(id);
      if (el) el.classList.toggle('hidden', !admin);
    });
    var th = $('recordsManageTh');
    if (th) th.classList.toggle('hidden', !admin);
    var rt = $('recordsCardTitle');
    if (rt) rt.textContent = admin ? '실적 데이터 입력 · 엑셀 관리' : '실적 데이터 내역 · 엑셀 내보내기';
  }

  function enterApp() {
    $('lockScreen').classList.add('hidden');
    $('app').classList.remove('hidden');
    $('lockPassword').value = '';
    showLockError('');
    state.period = 'month';
    state.rankQuery = '';
    state.rankSort = 'total';
    $('rankSearch').value = '';
    $('rankSort').value = 'total';
    applyMode();
    if (state.mode === 'admin') setSync('', '암호화 저장됨 ' + fmtTime(state.lastSavedAt));
    else setSync('', '읽기 전용 · 조회만 가능');
    renderAll();
    window.scrollTo(0, 0);
  }

  function lockApp() {
    destroyCharts();
    state.mode = null;
    state.sessionPassword = null;
    state.dataKey = null;
    state.dekBytes = null;
    state.adminCreds = null;
    state.data = null;
    state.blob = null;
    state.editingId = null;
    state.pendingSaves = 0;
    state.saveChain = Promise.resolve();
    TMStore.clearAuth();
    document.body.classList.remove('mode-admin', 'mode-view');
    ['recordModal', 'settingsModal', 'excelModal', 'confirmModal'].forEach(function (id) { $(id).classList.add('hidden'); });
    $('app').classList.add('hidden');
    $('lockScreen').classList.remove('hidden');
    $('lockPassword').value = '';
    showLockError('');
    setLockBusy(false);
    document.body.style.overflow = '';
    setTimeout(function () { $('lockPassword').focus(); }, 40);
  }

  function handleUnlock(e) {
    if (e) e.preventDefault();
    var pw = $('lockPassword').value.trim();
    if (!pw) { showLockError('비밀번호를 입력하세요.'); shakeLock(); return; }
    setLockBusy(true);
    showLockError('');
    (async function () {
      try {
        var blob = await TMStore.fetchBlob();
        if (!blob) {
          var nerr = new Error('NO_DATA'); nerr.code = 'NO_DATA'; throw nerr;
        }
        var mode = null, dekBytes = null, adminInfo = null, adminAuthOk = true;
        try {
          adminInfo = await TMStore.unwrapAdmin(blob, pw);
          mode = 'admin';
          dekBytes = adminInfo.dekBytes;
        } catch (err1) {
          if (!err1 || err1.code !== 'WRONG_PASSWORD') throw err1;
          dekBytes = await TMStore.unwrapView(blob, pw);
          mode = 'view';
        }
        var dataKey = await TMStore.importDataKey(dekBytes);
        var data = await TMStore.decryptData(blob, dataKey);

        state.mode = mode;
        state.sessionPassword = pw;
        state.dataKey = dataKey;
        state.dekBytes = mode === 'admin' ? dekBytes : null;
        state.adminCreds = mode === 'admin' ? { fbEmail: adminInfo.fbEmail, fbPassword: adminInfo.fbPassword } : null;
        state.data = normalizeData(data);
        state.blob = blob;
        state.lastSavedAt = blob.updatedAt ? new Date(blob.updatedAt) : new Date();

        if (mode === 'admin') {
          try {
            await TMStore.warmAuth(state.adminCreds);
          } catch (authErr) {
            adminAuthOk = false;
            console.error('admin auth failed', authErr);
          }
        } else {
          TMStore.clearAuth();
        }
        enterApp();
        if (mode === 'admin' && !adminAuthOk) {
          toast('서버 인증에 실패했습니다. 실적 저장·변경이 제한됩니다.', 'error');
        }
      } catch (err) {
        state.mode = null;
        var msg = '비밀번호가 올바르지 않습니다.';
        if (err && (err.message === 'DB_READ_FAILED' || err.message === 'DB_WRITE_FAILED')) msg = '데이터 저장소에 연결할 수 없습니다. 잠시 후 다시 시도해 주세요.';
        else if (err && err.message === 'WEB_CRYPTO_UNAVAILABLE') msg = '암호화 기능을 사용할 수 없습니다. HTTPS 주소로 접속해 주세요.';
        else if (err && (err.message === 'INVALID_BLOB' || err.code === 'INVALID_BLOB')) msg = '저장된 데이터 형식을 인식할 수 없습니다.';
        else if (err && (err.message === 'NO_DATA' || err.code === 'NO_DATA')) msg = '저장된 데이터가 없습니다. 관리자에게 문의해 주세요.';
        else if (err && err.code === 'DECRYPT_FAILED') msg = '저장된 데이터를 복호화할 수 없습니다. 관리자에게 문의해 주세요.';
        showLockError(msg);
        shakeLock();
        $('lockPassword').select();
      } finally {
        setLockBusy(false);
      }
    })();
  }

  /* ------------------------------------------------------------------ *
   *  모달 / 확인 / 토스트
   * ------------------------------------------------------------------ */
  function openModal(id) {
    $(id).classList.remove('hidden');
    document.body.style.overflow = 'hidden';
  }
  function closeModal(id) {
    $(id).classList.add('hidden');
    var anyOpen = document.querySelector('.modal-backdrop:not(.hidden)');
    if (!anyOpen) document.body.style.overflow = '';
    if (id === 'recordModal') state.editingId = null;
    if (id === 'excelModal') resetExcelModal();
  }

  var confirmCb = null;
  function openConfirm(opts) {
    $('confirmTitle').textContent = opts.title || '확인';
    $('confirmMsg').textContent = opts.message || '';
    $('confirmOk').textContent = opts.okText || '확인';
    $('confirmOk').className = 'btn ' + (opts.danger ? 'btn-danger-solid' : 'btn-primary');
    $('confirmIcon').className = 'confirm-icon' + (opts.danger ? ' danger' : '');
    confirmCb = opts.onOk || null;
    openModal('confirmModal');
  }
  function closeConfirm() {
    $('confirmModal').classList.add('hidden');
    confirmCb = null;
    if (!document.querySelector('.modal-backdrop:not(.hidden)')) document.body.style.overflow = '';
  }

  function toast(msg, type) {
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' ' + type : '');
    el.textContent = msg;
    $('toastWrap').appendChild(el);
    setTimeout(function () {
      el.classList.add('out');
      setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }, 2800);
  }

  /* ------------------------------------------------------------------ *
   *  실적 직접 입력 / 수정 / 삭제
   * ------------------------------------------------------------------ */
  function openRecordModal(recordId) {
    if (!requireAdmin()) return;
    state.editingId = recordId || null;
    $('recordForm').reset();
    $('recError').textContent = '';
    $('recDate').value = kstToday();
    $('recTmCount').value = 0;
    $('recCmCount').value = 0;

    if (recordId) {
      var r = null;
      for (var i = 0; i < state.data.records.length; i++) {
        if (state.data.records[i].id === recordId) { r = state.data.records[i]; break; }
      }
      if (!r) { state.editingId = null; return; }
      $('recordModalTitle').textContent = '실적 수정';
      $('recDelete').classList.remove('hidden');
      $('recDate').value = r.date;
      $('recAgent').value = r.agent;
      $('recTmCount').value = r.tmCount;
      $('recTmAmount').value = Math.round(r.tmAmount / MAN);
      $('recCmCount').value = r.cmCount;
      $('recCmAmount').value = Math.round(r.cmAmount / MAN);
      $('recGoal').value = r.goal > 0 ? Math.round(r.goal / MAN) : '';
    } else {
      $('recordModalTitle').textContent = '실적 직접 입력';
      $('recDelete').classList.add('hidden');
      $('recAgent').value = '';
      $('recTmAmount').value = '';
      $('recCmAmount').value = '';
      $('recGoal').value = '';
    }
    openModal('recordModal');
    setTimeout(function () {
      if (recordId) $('recAgent').focus(); else $('recDate').focus();
    }, 40);
  }

  function readNonNeg(inputEl, label, isInt) {
    var raw = String(inputEl.value == null ? '' : inputEl.value).trim();
    if (raw === '') return { ok: true, value: 0 };
    var n = Number(raw);
    if (!isFinite(n) || n < 0) return { ok: false, msg: label + '은(는) 0 이상의 숫자로 입력하세요.' };
    if (isInt && Math.floor(n) !== n) return { ok: false, msg: label + '은(는) 정수로 입력하세요.' };
    return { ok: true, value: n };
  }

  function handleRecordSubmit(e) {
    e.preventDefault();
    if (!requireAdmin()) { closeModal('recordModal'); return; }
    var errEl = $('recError');
    errEl.textContent = '';

    var date = $('recDate').value;
    var agent = $('recAgent').value.trim();
    if (!isDateStr(date)) { errEl.textContent = '날짜를 입력하세요.'; $('recDate').focus(); return; }
    if (!agent) { errEl.textContent = '설계사명을 입력하세요.'; $('recAgent').focus(); return; }

    var tc = readNonNeg($('recTmCount'), 'TM 건수', true);
    var ta = readNonNeg($('recTmAmount'), 'TM 금액', false);
    var cc = readNonNeg($('recCmCount'), 'CM 건수', true);
    var ca = readNonNeg($('recCmAmount'), 'CM 금액', false);
    var gl = readNonNeg($('recGoal'), '개인 목표액', false);
    var bad = [tc, ta, cc, ca, gl].filter(function (x) { return !x.ok; })[0];
    if (bad) { errEl.textContent = bad.msg; return; }

    var tmCount = Math.round(tc.value);
    var tmAmount = Math.round(ta.value * MAN);
    var cmCount = Math.round(cc.value);
    var cmAmount = Math.round(ca.value * MAN);
    var goal = Math.round(gl.value * MAN);
    if (tmCount + tmAmount + cmCount + cmAmount <= 0) {
      errEl.textContent = '실적 값을 하나 이상 입력하세요 (건수 또는 금액).';
      return;
    }

    var editingId = state.editingId;
    var rec = {
      id: editingId || uid(),
      date: date, agent: agent,
      tmCount: tmCount, tmAmount: tmAmount,
      cmCount: cmCount, cmAmount: cmAmount,
      goal: goal
    };

    mutate(function (d) {
      if (editingId) {
        var idx = -1;
        for (var i = 0; i < d.records.length; i++) if (d.records[i].id === editingId) { idx = i; break; }
        if (idx >= 0) d.records[idx] = rec; else d.records.push(rec);
      } else {
        d.records.push(rec);
      }
    });
    closeModal('recordModal');
    toast(editingId ? '실적이 수정되었습니다.' : '실적이 저장되었습니다.', 'success');
  }

  function confirmDeleteRecord(id) {
    if (!requireAdmin()) return;
    var rec = null;
    for (var i = 0; i < state.data.records.length; i++) if (state.data.records[i].id === id) { rec = state.data.records[i]; break; }
    if (!rec) return;
    openConfirm({
      title: '실적 삭제',
      message: fmtDateKR(rec.date) + ' · ' + rec.agent + '\nTM ' + rec.tmCount + '건 ' + fmtMan(rec.tmAmount) + '만원 / CM ' + rec.cmCount + '건 ' + fmtMan(rec.cmAmount) + '만원\n\n이 실적을 삭제할까요?',
      okText: '삭제',
      danger: true,
      onOk: function () {
        mutate(function (d) { d.records = d.records.filter(function (r) { return r.id !== id; }); });
        toast('실적이 삭제되었습니다.', 'success');
      }
    });
  }

  /* ------------------------------------------------------------------ *
   *  샘플 초기화 / 전체 비우기
   * ------------------------------------------------------------------ */
  function confirmSampleReset() {
    if (!requireAdmin()) return;
    openConfirm({
      title: '샘플 데이터 초기화',
      message: '현재 실적 데이터를 모두 지우고\n샘플 데이터(설계사 8명 · 최근 10영업일 · 팀 월 목표 7억 원)로 초기화합니다.\n계속할까요?',
      okText: '초기화',
      danger: true,
      onOk: function () {
        state.data = normalizeData(TMSample.buildSample(kstToday()));
        renderAll();
        persist();
        closeModal('settingsModal');
        toast('샘플 데이터로 초기화되었습니다.', 'success');
      }
    });
  }

  function confirmClearAll() {
    if (!requireAdmin()) return;
    openConfirm({
      title: '데이터 전체 비우기',
      message: '모든 실적 데이터(' + state.data.records.length + '건)를 비웁니다.\n이 작업은 되돌릴 수 없습니다. 계속할까요?',
      okText: '전체 비우기',
      danger: true,
      onOk: function () {
        mutate(function (d) { d.records = []; });
        closeModal('settingsModal');
        toast('모든 실적 데이터가 비워졌습니다.', 'success');
      }
    });
  }

  /* ------------------------------------------------------------------ *
   *  설정 (목표 / 비밀번호)
   * ------------------------------------------------------------------ */
  function updateDataStats() {
    if (!state.data) return;
    var el = $('dataStatRecords');
    if (el) el.textContent = state.data.records.length + '건';
    var saved = $('dataStatSaved');
    if (saved) saved.textContent = state.lastSavedAt ? fmtTime(state.lastSavedAt) : '-';
  }

  function openSettings() {
    if (!requireAdmin()) return;
    $('setTeamGoal').value = Math.round(state.data.settings.teamMonthlyGoal / MAN);
    $('setTmShare').value = state.data.settings.tmSharePct;
    $('setCmShareText').textContent = (100 - state.data.settings.tmSharePct) + '%';
    $('setGoalError').textContent = '';
    $('pwViewNew').value = ''; $('pwViewConfirm').value = ''; $('pwViewError').textContent = '';
    $('pwAdminCurrent').value = ''; $('pwAdminNew').value = ''; $('pwAdminConfirm').value = ''; $('pwAdminError').textContent = '';
    updateDataStats();
    openModal('settingsModal');
  }

  function handleSaveGoal() {
    if (!requireAdmin()) return;
    var errEl = $('setGoalError');
    errEl.textContent = '';
    var goalMan = Number($('setTeamGoal').value);
    var share = Number($('setTmShare').value);
    if (!isFinite(goalMan) || goalMan <= 0) { errEl.textContent = '팀 월 목표액을 1만원 이상의 숫자(만원)로 입력하세요.'; return; }
    if (!isFinite(share) || share < 0 || share > 100) { errEl.textContent = 'TM 목표 비중은 0~100 사이로 입력하세요.'; return; }
    mutate(function (d) {
      d.settings.teamMonthlyGoal = Math.round(goalMan * MAN);
      d.settings.tmSharePct = Math.round(share * 10) / 10;
    });
    toast('목표 설정이 저장되었습니다.', 'success');
  }

  /** 비밀번호 변경 결과에 맞는 오류 문구 */
  function pwChangeErrorText(err) {
    if (err && err.message === 'SAME_AS_ADMIN') return '관리자용 비밀번호와 다른 비밀번호를 입력하세요.';
    if (err && err.message === 'SAME_AS_VIEW') return '조회용 비밀번호와 다른 비밀번호를 입력하세요.';
    if (err && err.message === 'WRONG_CURRENT') return '현재 관리자 비밀번호가 올바르지 않습니다.';
    if (err && (err.code === 'AUTH_SIGNIN_FAILED' || err.code === 'DB_WRITE_UNAUTHORIZED' || err.code === 'AUTH_REQUIRED')) {
      return '서버 쓰기 인증에 실패해 변경하지 못했습니다.';
    }
    return '비밀번호 변경에 실패했습니다. 네트워크를 확인해 주세요.';
  }

  /** 조회용 비밀번호 변경 — viewWrap만 새 비밀번호로 다시 래핑 */
  function handleChangeViewPassword() {
    if (!requireAdmin()) return;
    var errEl = $('pwViewError');
    errEl.textContent = '';
    var nw = $('pwViewNew').value.trim();
    var cf = $('pwViewConfirm').value.trim();

    if (!/^\d{4,12}$/.test(nw)) { errEl.textContent = '새 조회용 비밀번호는 숫자 4~12자리로 입력하세요.'; return; }
    if (nw !== cf) { errEl.textContent = '새 조회용 비밀번호 확인이 일치하지 않습니다.'; return; }
    if (nw === state.sessionPassword) { errEl.textContent = '관리자용 비밀번호와 다른 비밀번호를 입력하세요.'; return; }

    var btn = $('btnChangeViewPw');
    btn.disabled = true;
    var prevText = btn.textContent;
    btn.textContent = '변경 중…';

    state.saveChain = state.saveChain.then(function () {
      // 새 비밀번호가 관리자용 비밀번호와 같으면 adminWrap이 열리므로 거부
      return TMStore.unwrapAdmin(state.blob, nw).then(function () {
        throw new Error('SAME_AS_ADMIN');
      }, function (e) {
        if (e && e.code === 'WRONG_PASSWORD') return null;
        throw e;
      });
    }).then(function () {
      return TMStore.rewrapView(state.blob, state.dekBytes, nw);
    }).then(function (nextBlob) {
      return TMStore.putBlob(nextBlob, state.adminCreds).then(function () {
        state.blob = nextBlob;
        state.lastSavedAt = new Date();
        $('pwViewNew').value = ''; $('pwViewConfirm').value = '';
        setSync('', '암호화 저장됨 ' + fmtTime(state.lastSavedAt));
        updateDataStats();
        toast('조회용 비밀번호가 변경되었습니다.', 'success');
      });
    }).catch(function (err) {
      errEl.textContent = pwChangeErrorText(err);
    }).then(function () {
      btn.disabled = false;
      btn.textContent = prevText;
    });
  }

  /** 관리자용 비밀번호 변경 — adminWrap만 새 비밀번호로 다시 래핑 (데이터·Firebase 계정 유지) */
  function handleChangeAdminPassword() {
    if (!requireAdmin()) return;
    var errEl = $('pwAdminError');
    errEl.textContent = '';
    var cur = $('pwAdminCurrent').value.trim();
    var nw = $('pwAdminNew').value.trim();
    var cf = $('pwAdminConfirm').value.trim();

    if (!cur) { errEl.textContent = '현재 관리자 비밀번호를 입력하세요.'; return; }
    if (!/^\d{4,12}$/.test(nw)) { errEl.textContent = '새 관리자 비밀번호는 숫자 4~12자리로 입력하세요.'; return; }
    if (nw !== cf) { errEl.textContent = '새 관리자 비밀번호 확인이 일치하지 않습니다.'; return; }
    if (nw === cur) { errEl.textContent = '현재 비밀번호와 다른 비밀번호를 입력하세요.'; return; }

    var btn = $('btnChangeAdminPw');
    btn.disabled = true;
    var prevText = btn.textContent;
    btn.textContent = '변경 중…';

    state.saveChain = state.saveChain.then(function () {
      return TMStore.unwrapAdmin(state.blob, cur).then(function (info) { return info; }, function (e) {
        if (e && e.code === 'WRONG_PASSWORD') throw new Error('WRONG_CURRENT');
        throw e;
      });
    }).then(function (info) {
      // 새 비밀번호가 조회용 비밀번호와 같으면 viewWrap도 열리므로 거부
      return TMStore.unwrapView(state.blob, nw).then(function () {
        throw new Error('SAME_AS_VIEW');
      }, function (e) {
        if (e && e.code === 'WRONG_PASSWORD') return info;
        throw e;
      });
    }).then(function (info) {
      return TMStore.rewrapAdmin(state.blob, info, nw);
    }).then(function (nextBlob) {
      return TMStore.putBlob(nextBlob, state.adminCreds).then(function () {
        state.blob = nextBlob;
        state.sessionPassword = nw;
        state.lastSavedAt = new Date();
        $('pwAdminCurrent').value = ''; $('pwAdminNew').value = ''; $('pwAdminConfirm').value = '';
        setSync('', '암호화 저장됨 ' + fmtTime(state.lastSavedAt));
        updateDataStats();
        toast('관리자 비밀번호가 변경되었습니다.', 'success');
      });
    }).catch(function (err) {
      errEl.textContent = pwChangeErrorText(err);
    }).then(function () {
      btn.disabled = false;
      btn.textContent = prevText;
    });
  }

  /* ------------------------------------------------------------------ *
   *  엑셀: 양식 다운로드 / 내보내기 / 업로드
   * ------------------------------------------------------------------ */
  function downloadTemplate() {
    if (!window.XLSX) { toast('엑셀 라이브러리를 불러오지 못했습니다.', 'error'); return; }
    var today = kstToday();
    var days = TMSample.lastBusinessDays(today, 3);
    var rows = [
      ['날짜', '설계사명', 'TM건수', 'TM금액(만원)', 'CM건수', 'CM금액(만원)', '목표액(만원)'],
      [days[0], '김민수', 3, 185, 2, 520, 600],
      [days[0], '이서연', 2, 130, 2, 460, 550],
      [days[1], '박지훈', 4, 240, 1, 280, 500],
      [days[2], '최유진', 2, 150, 2, 410, 450]
    ];
    var ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [{ wch: 13 }, { wch: 13 }, { wch: 10 }, { wch: 15 }, { wch: 10 }, { wch: 15 }, { wch: 13 }];

    var guide = XLSX.utils.aoa_to_sheet([
      ['TM·CM 영업 실적 입력 양식 안내'],
      [''],
      ['컬럼', '설명'],
      ['날짜', '필수 · 예: 2026-12-18 (또는 2026.12.18, 2026/12/18, 엑셀 날짜 셀)'],
      ['설계사명', '필수 · 예: 김민수'],
      ['TM건수', '건수 (숫자)'],
      ['TM금액(만원)', '만원 단위 금액 · 예: 185 → 185만원'],
      ['CM건수', '건수 (숫자)'],
      ['CM금액(만원)', '만원 단위 금액 · 예: 520 → 520만원'],
      ['목표액(만원)', '선택 · 개인 일일 목표액(총합 기준)'],
      [''],
      ['※ 금액을 "원" 단위로 입력한 파일은 업로드 화면에서 금액 단위를 "원"으로 바꿔 주세요.'],
      ['※ 첫 번째 시트를 읽으며, 업로드 후 미리보기 화면에서 컬럼 매핑을 조정할 수 있습니다.']
    ]);
    guide['!cols'] = [{ wch: 22 }, { wch: 78 }];

    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '실적입력');
    XLSX.utils.book_append_sheet(wb, guide, '입력안내');
    XLSX.writeFile(wb, 'TM_CM_실적_입력양식.xlsx');
    toast('샘플 엑셀 양식을 다운로드했습니다.', 'success');
  }

  function exportExcel() {
    if (!window.XLSX) { toast('엑셀 라이브러리를 불러오지 못했습니다.', 'error'); return; }
    var records = state.data.records.slice().sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      return String(a.agent).localeCompare(String(b.agent), 'ko');
    });
    if (!records.length) { toast('내보낼 실적 데이터가 없습니다.', 'error'); return; }

    var aoa = [['날짜', '설계사명', 'TM건수', 'TM금액(만원)', 'CM건수', 'CM금액(만원)', '목표액(만원)']];
    records.forEach(function (r) {
      aoa.push([r.date, r.agent, r.tmCount, Math.round(r.tmAmount / MAN), r.cmCount, Math.round(r.cmAmount / MAN), r.goal > 0 ? Math.round(r.goal / MAN) : '']);
    });
    var ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = [{ wch: 13 }, { wch: 13 }, { wch: 10 }, { wch: 15 }, { wch: 10 }, { wch: 15 }, { wch: 13 }];

    // 설계사별 요약 시트
    var map = {};
    records.forEach(function (r) {
      var a = map[r.agent] || (map[r.agent] = { tmCount: 0, tmAmount: 0, cmCount: 0, cmAmount: 0, goal: 0 });
      a.tmCount += r.tmCount; a.tmAmount += r.tmAmount; a.cmCount += r.cmCount; a.cmAmount += r.cmAmount; a.goal += r.goal;
    });
    var summary = Object.keys(map).map(function (k) { var a = map[k]; a.agent = k; a.total = a.tmAmount + a.cmAmount; return a; })
      .sort(function (a, b) { return b.total - a.total; });
    var sumAoa = [['순위', '설계사명', 'TM건수', 'TM금액(만원)', 'CM건수', 'CM금액(만원)', '합계(만원)', '목표액 합계(만원)', '달성률(%)']];
    summary.forEach(function (a, i) {
      sumAoa.push([i + 1, a.agent, a.tmCount, Math.round(a.tmAmount / MAN), a.cmCount, Math.round(a.cmAmount / MAN), Math.round(a.total / MAN), a.goal > 0 ? Math.round(a.goal / MAN) : '', a.goal > 0 ? Math.round(a.total / a.goal * 1000) / 10 : '']);
    });
    var ws2 = XLSX.utils.aoa_to_sheet(sumAoa);
    ws2['!cols'] = [{ wch: 6 }, { wch: 13 }, { wch: 10 }, { wch: 15 }, { wch: 10 }, { wch: 15 }, { wch: 13 }, { wch: 16 }, { wch: 11 }];

    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, '실적데이터');
    XLSX.utils.book_append_sheet(wb, ws2, '설계사별 요약');
    XLSX.writeFile(wb, 'TM_CM_실적_' + kstToday() + '.xlsx');
    toast('현재 데이터를 엑셀로 내보냈습니다.', 'success');
  }

  /* ---------- 엑셀 업로드 ---------- */
  var excel = { fileName: '', headerIdx: 0, headers: [], rows: [], parsed: null };

  function resetExcelModal() {
    excel = { fileName: '', headerIdx: 0, headers: [], rows: [], parsed: null };
    $('excelFile').value = '';
    $('excelStep2').classList.add('hidden');
    $('excelApply').disabled = true;
    $('excelDrop').classList.remove('has-file');
    $('excelDzMain').textContent = '엑셀 파일(.xlsx / .xls / .csv)을 선택하거나 여기로 끌어다 놓으세요';
    $('excelDzSub').textContent = '첫 번째 시트를 읽습니다 · 컬럼은 자동으로 인식됩니다';
    $('excelInfo').innerHTML = '';
    $('excelErrors').classList.add('hidden');
    $('excelPreview').innerHTML = '';
  }

  function normHeader(h) {
    return String(h == null ? '' : h).toLowerCase().replace(/\s+/g, '').replace(/[()[\]{}_\-./·:]/g, '');
  }

  function detectHeaderRow(aoa) {
    var best = 0, bestScore = 0;
    var limit = Math.min(aoa.length, 12);
    for (var i = 0; i < limit; i++) {
      var row = aoa[i] || [];
      var score = 0;
      for (var j = 0; j < row.length; j++) {
        var n = normHeader(row[j]);
        if (!n) continue;
        if (/날짜|일자|일시|date|영업일/.test(n)) score++;
        if (/설계사|담당|성명|이름|agent|name|영업사원|팀원/.test(n)) score++;
        if (/tm/.test(n)) score++;
        if (/cm/.test(n)) score++;
        if (/목표|goal|target/.test(n)) score++;
      }
      if (score > bestScore) { bestScore = score; best = i; }
    }
    return bestScore >= 2 ? best : 0;
  }

  function detectColumns(headers) {
    var map = { date: -1, agent: -1, tmCount: -1, tmAmount: -1, cmCount: -1, cmAmount: -1, goal: -1 };
    var used = {};
    var H = headers.map(function (h) { return { n: normHeader(h), raw: String(h) }; });
    function pick(field, test) {
      for (var i = 0; i < H.length; i++) {
        if (used[i]) continue;
        if (test(H[i].n, H[i].raw)) { map[field] = i; used[i] = true; return true; }
      }
      return false;
    }
    pick('date', function (n) { return /날짜|일자|일시|date|영업일/.test(n); });
    pick('agent', function (n) { return /설계사|담당|성명|이름|agent|name|영업사원|팀원/.test(n); });

    // 건수 컬럼을 먼저, 그다음 금액 컬럼
    pick('tmCount', function (n) { return /tm/.test(n) && /건수|건|count|cnt/.test(n) && !/금액|amount|매출|실적|원/.test(n.replace(/건수|건/g, '')); });
    pick('tmAmount', function (n) { return /tm/.test(n) && /금액|amount|매출|실적|원|목표|goal/.test(n); });
    pick('tmAmount', function (n) { return /^tm$/.test(n); });

    pick('cmCount', function (n) { return /cm/.test(n) && /건수|건|count|cnt/.test(n) && !/금액|amount|매출|실적|원/.test(n.replace(/건수|건/g, '')); });
    pick('cmAmount', function (n) { return /cm/.test(n) && /금액|amount|매출|실적|원|목표|goal/.test(n); });
    pick('cmAmount', function (n) { return /^cm$/.test(n); });

    pick('goal', function (n) { return /목표|goal|target/.test(n); });
    return map;
  }

  function detectUnit(headers, map) {
    var idx = [map.tmAmount, map.cmAmount, map.goal].filter(function (i) { return i >= 0; });
    for (var k = 0; k < idx.length; k++) {
      var raw = String(headers[idx[k]] || '');
      if (/만원/.test(raw)) return '10000';
    }
    return '1';
  }

  function fillMappingSelects() {
    var fields = ['mapDate', 'mapAgent', 'mapTmCount', 'mapTmAmount', 'mapCmCount', 'mapCmAmount', 'mapGoal'];
    var keys = ['date', 'agent', 'tmCount', 'tmAmount', 'cmCount', 'cmAmount', 'goal'];
    var detected = detectColumns(excel.headers);

    fields.forEach(function (id, idx) {
      var sel = $(id);
      var opts = '<option value="-1">— 없음 —</option>';
      excel.headers.forEach(function (h, i) {
        opts += '<option value="' + i + '">' + esc(String(h).slice(0, 24)) + '</option>';
      });
      sel.innerHTML = opts;
      sel.value = String(detected[keys[idx]]);
    });
    $('mapUnit').value = detectUnit(excel.headers, detected);
  }

  function getMapping() {
    return {
      date: +$('mapDate').value, agent: +$('mapAgent').value,
      tmCount: +$('mapTmCount').value, tmAmount: +$('mapTmAmount').value,
      cmCount: +$('mapCmCount').value, cmAmount: +$('mapCmAmount').value,
      goal: +$('mapGoal').value
    };
  }

  function parseNumberCell(v) {
    if (v == null || v === '') return 0;
    if (typeof v === 'number') return isFinite(v) ? v : null;
    var s = String(v).trim().replace(/,/g, '').replace(/\s+/g, '');
    if (s === '' || s === '-') return 0;
    s = s.replace(/건$|원$|만원$/, '');
    if (s === '') return 0;
    var n = Number(s);
    return isFinite(n) ? n : null;
  }

  function parseExcelDate(v) {
    if (v == null || v === '') return null;
    if (v instanceof Date && !isNaN(v.getTime())) {
      // SheetJS cellDates: 로컬 자정 기준 Date → 로컬 성분 사용
      var y = v.getFullYear(), m = v.getMonth() + 1, d = v.getDate();
      var s1 = y + '-' + pad2(m) + '-' + pad2(d);
      return isDateStr(s1) ? s1 : null;
    }
    if (typeof v === 'number' && isFinite(v)) {
      if (v > 20000 && v < 80000 && window.XLSX && XLSX.SSF) {
        var dc = XLSX.SSF.parse_date_code(v);
        if (dc && dc.y) {
          var s2 = dc.y + '-' + pad2(dc.m) + '-' + pad2(dc.d);
          return isDateStr(s2) ? s2 : null;
        }
      }
      return null;
    }
    var str = String(v).trim();
    var m1 = /^(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(str);
    if (m1) { var c1 = m1[1] + '-' + pad2(+m1[2]) + '-' + pad2(+m1[3]); return isDateStr(c1) ? c1 : null; }
    var m2 = /^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/.exec(str);
    if (m2) { var c2 = m2[1] + '-' + pad2(+m2[2]) + '-' + pad2(+m2[3]); return isDateStr(c2) ? c2 : null; }
    var m3 = /^(\d{4})(\d{2})(\d{2})$/.exec(str);
    if (m3) { var c3 = m3[1] + '-' + m3[2] + '-' + m3[3]; return isDateStr(c3) ? c3 : null; }
    var m4 = /^(\d{1,2})[-./](\d{1,2})$/.exec(str);
    if (m4) {
      var today = kstToday(); var yr = today.slice(0, 4);
      var c4 = yr + '-' + pad2(+m4[1]) + '-' + pad2(+m4[2]);
      return isDateStr(c4) ? c4 : null;
    }
    return null;
  }

  function parseExcelRows() {
    var m = getMapping();
    var unit = Number($('mapUnit').value) || 1;
    var out = [], errors = [];
    excel.rows.forEach(function (row, idx) {
      var sheetRow = excel.headerIdx + 2 + idx;
      if (!row || !row.some(function (c) { return c !== '' && c != null; })) return;
      var dateVal = m.date >= 0 ? row[m.date] : '';
      var agentVal = m.agent >= 0 ? row[m.agent] : '';
      var date = parseExcelDate(dateVal);
      var agent = String(agentVal == null ? '' : agentVal).trim();
      if (!date) { errors.push(sheetRow + '행: 날짜 인식 불가 (' + String(dateVal == null ? '' : dateVal).slice(0, 16) + ')'); return; }
      if (!agent) { errors.push(sheetRow + '행: 설계사명 없음'); return; }

      var tcRaw = parseNumberCell(m.tmCount >= 0 ? row[m.tmCount] : 0);
      var taRaw = parseNumberCell(m.tmAmount >= 0 ? row[m.tmAmount] : 0);
      var ccRaw = parseNumberCell(m.cmCount >= 0 ? row[m.cmCount] : 0);
      var caRaw = parseNumberCell(m.cmAmount >= 0 ? row[m.cmAmount] : 0);
      var glRaw = m.goal >= 0 ? parseNumberCell(row[m.goal]) : 0;

      if ([tcRaw, taRaw, ccRaw, caRaw, glRaw].some(function (x) { return x === null; }) ||
          [tcRaw, taRaw, ccRaw, caRaw, glRaw].some(function (x) { return x < 0; })) {
        errors.push(sheetRow + '행: 숫자 형식 오류');
        return;
      }
      out.push({
        date: date, agent: agent,
        tmCount: Math.round(tcRaw),
        tmAmount: Math.round(taRaw * unit),
        cmCount: Math.round(ccRaw),
        cmAmount: Math.round(caRaw * unit),
        goal: Math.round(glRaw * unit)
      });
    });
    return { out: out, errors: errors };
  }

  function updateExcelPreview() {
    var m = getMapping();
    var unit = Number($('mapUnit').value) || 1;
    var res = parseExcelRows();
    excel.parsed = res;

    var missing = [];
    if (m.date < 0) missing.push('날짜');
    if (m.agent < 0) missing.push('설계사명');
    if (m.tmAmount < 0 && m.tmCount < 0 && m.cmAmount < 0 && m.cmCount < 0) missing.push('TM/CM 실적');

    var info = '<span>파일 <b>' + esc(excel.fileName) + '</b></span>' +
      '<span>전체 <b>' + excel.rows.length + '행</b></span>' +
      '<span>반영 가능 <b>' + res.out.length + '건</b></span>' +
      (res.errors.length ? '<span class="warn">오류 ' + res.errors.length + '건 (건너뜀)</span>' : '') +
      (missing.length ? '<span class="warn">필수 컬럼 미지정: ' + esc(missing.join(', ')) + '</span>' : '');
    $('excelInfo').innerHTML = info;

    if (res.errors.length) {
      $('excelErrors').classList.remove('hidden');
      $('excelErrors').innerHTML = res.errors.slice(0, 8).map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') +
        (res.errors.length > 8 ? '<li>… 외 ' + (res.errors.length - 8) + '건</li>' : '');
    } else {
      $('excelErrors').classList.add('hidden');
      $('excelErrors').innerHTML = '';
    }

    var previewRows = res.out.slice(0, 10);
    if (!previewRows.length) {
      $('excelPreview').innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--muted);padding:20px">미리보기 데이터가 없습니다. 컬럼 매핑을 확인해 주세요.</td></tr>';
    } else {
      $('excelPreview').innerHTML = previewRows.map(function (r) {
        return '<tr>' +
          '<td>' + esc(r.date) + '</td>' +
          '<td><b>' + esc(r.agent) + '</b></td>' +
          '<td>' + r.tmCount + '건</td>' +
          '<td>' + fmtMan(r.tmAmount) + '만원</td>' +
          '<td>' + r.cmCount + '건</td>' +
          '<td>' + fmtMan(r.cmAmount) + '만원</td>' +
          '<td>' + (r.goal > 0 ? fmtMan(r.goal) + '만원' : '—') + '</td>' +
        '</tr>';
      }).join('') + (res.out.length > 10 ? '<tr><td colspan="7" style="text-align:center;color:var(--muted)">… 외 ' + (res.out.length - 10) + '건</td></tr>' : '');
    }

    $('excelApply').disabled = !(res.out.length > 0 && !missing.length);
  }

  function readWorkbookFromBuffer(buf, fileName) {
    if (/\.csv$/i.test(fileName)) {
      // CSV는 UTF-8 우선, 실패하면 EUC-KR/CP949(한국 엑셀 기본 CSV)로 디코딩
      var text;
      try { text = new TextDecoder('utf-8', { fatal: true }).decode(buf); }
      catch (e1) {
        try { text = new TextDecoder('euc-kr').decode(buf); }
        catch (e2) { text = new TextDecoder('utf-8').decode(buf); }
      }
      if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
      return XLSX.read(text, { type: 'string', cellDates: true });
    }
    return XLSX.read(new Uint8Array(buf), { type: 'array', cellDates: true });
  }

  function handleExcelFile(file) {
    if (!requireAdmin()) return;
    if (!file) return;
    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      toast('지원하지 않는 파일 형식입니다. .xlsx / .xls / .csv 파일을 선택해 주세요.', 'error');
      return;
    }
    $('excelFile').value = '';
    var fileName = file.name;
    var reader = new FileReader();
    reader.onload = function (ev) {
      try {
        var wb = readWorkbookFromBuffer(ev.target.result, fileName);
        if (!wb.SheetNames || !wb.SheetNames.length) throw new Error('시트가 없습니다.');
        var ws = wb.Sheets[wb.SheetNames[0]];
        var aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '', raw: true, blankrows: false });
        if (!aoa.length) throw new Error('파일에 데이터가 없습니다.');
        var headerIdx = detectHeaderRow(aoa);
        var headers = (aoa[headerIdx] || []).map(function (h, i) {
          var t = String(h == null ? '' : h).trim();
          return t || ('컬럼 ' + (i + 1));
        });
        var rows = aoa.slice(headerIdx + 1);
        excel = { fileName: fileName, headerIdx: headerIdx, headers: headers, rows: rows, parsed: null };

        $('excelStep2').classList.remove('hidden');
        $('excelDrop').classList.add('has-file');
        $('excelDzMain').textContent = '다른 파일을 선택하려면 클릭하거나 끌어다 놓으세요';
        $('excelDzSub').textContent = '첫 번째 시트 · ' + wb.SheetNames[0] + ' · 헤더 ' + (headerIdx + 1) + '행';
        fillMappingSelects();
        updateExcelPreview();
      } catch (err) {
        console.error(err);
        toast('엑셀 파일을 읽을 수 없습니다: ' + (err.message || ''), 'error');
        resetExcelModal();
      }
    };
    reader.onerror = function () { toast('파일을 읽는 중 오류가 발생했습니다.', 'error'); };
    reader.readAsArrayBuffer(file);
  }

  function applyExcelImport() {
    if (!requireAdmin()) return;
    if (!excel.parsed || !excel.parsed.out.length) return;
    var modeInput = document.querySelector('input[name="importMode"]:checked');
    var mode = modeInput ? modeInput.value : 'overwrite';
    var rows = excel.parsed.out;

    function doApply() {
      if (mode === 'overwrite') {
        mutate(function (d) {
          d.records = rows.map(function (r) {
            return { id: uid(), date: r.date, agent: r.agent, tmCount: r.tmCount, tmAmount: r.tmAmount, cmCount: r.cmCount, cmAmount: r.cmAmount, goal: r.goal };
          });
        });
      } else {
        mutate(function (d) {
          var index = {};
          d.records.forEach(function (rec, i) { index[rec.date + '|' + rec.agent] = i; });
          rows.forEach(function (r) {
            var key = r.date + '|' + r.agent;
            if (index[key] != null) {
              var old = d.records[index[key]];
              d.records[index[key]] = { id: old.id, date: r.date, agent: r.agent, tmCount: r.tmCount, tmAmount: r.tmAmount, cmCount: r.cmCount, cmAmount: r.cmAmount, goal: r.goal > 0 ? r.goal : (old.goal || 0) };
            } else {
              index[key] = d.records.length;
              d.records.push({ id: uid(), date: r.date, agent: r.agent, tmCount: r.tmCount, tmAmount: r.tmAmount, cmCount: r.cmCount, cmAmount: r.cmAmount, goal: r.goal });
            }
          });
        });
      }
      closeModal('excelModal');
      toast(rows.length + '건 반영 완료 (' + (mode === 'overwrite' ? '덮어쓰기' : '병합') + ')', 'success');
    }

    if (mode === 'overwrite') {
      openConfirm({
        title: '엑셀 덮어쓰기 반영',
        message: '기존 실적 ' + state.data.records.length + '건을 모두 지우고\n업로드한 ' + rows.length + '건으로 대체합니다. 계속할까요?',
        okText: '덮어쓰기',
        danger: true,
        onOk: doApply
      });
    } else {
      doApply();
    }
  }

  /* ------------------------------------------------------------------ *
   *  이벤트 연결
   * ------------------------------------------------------------------ */
  function bindEvents() {
    // 잠금
    $('lockForm').addEventListener('submit', handleUnlock);
    $('btnLock').addEventListener('click', lockApp);

    // 기간 탭
    $('periodTabs').addEventListener('click', function (e) {
      var btn = e.target.closest('button[data-period]');
      if (!btn) return;
      state.period = btn.getAttribute('data-period');
      updateHeader();
      renderKpis();
      renderRanking();
      renderRecords();
      renderCharts();
    });

    // 상단 버튼
    $('btnAddRecord').addEventListener('click', function () { openRecordModal(null); });
    $('btnAddRecord2').addEventListener('click', function () { openRecordModal(null); });
    $('btnSettings').addEventListener('click', openSettings);
    $('btnExcelUpload').addEventListener('click', function () { if (!requireAdmin()) return; resetExcelModal(); openModal('excelModal'); });
    $('btnTemplate').addEventListener('click', downloadTemplate);
    $('btnExport').addEventListener('click', exportExcel);
    $('btnSampleReset').addEventListener('click', confirmSampleReset);
    $('btnClearAll').addEventListener('click', confirmClearAll);
    $('btnSampleResetSettings').addEventListener('click', confirmSampleReset);
    $('btnClearAllSettings').addEventListener('click', confirmClearAll);

    // 순위표 검색/정렬
    $('rankSearch').addEventListener('input', function () { state.rankQuery = $('rankSearch').value; renderRanking(); });
    $('rankSort').addEventListener('change', function () { state.rankSort = $('rankSort').value; renderRanking(); });

    // 실적 내역 수정/삭제
    $('recordsBody').addEventListener('click', function (e) {
      var editBtn = e.target.closest('[data-edit]');
      if (editBtn) { openRecordModal(editBtn.getAttribute('data-edit')); return; }
      var delBtn = e.target.closest('[data-del]');
      if (delBtn) { confirmDeleteRecord(delBtn.getAttribute('data-del')); }
    });

    // 실적 입력 모달
    $('recordForm').addEventListener('submit', handleRecordSubmit);
    $('recDelete').addEventListener('click', function () {
      var id = state.editingId;
      if (!id) return;
      closeModal('recordModal');
      confirmDeleteRecord(id);
    });

    // 설정 모달
    $('setTmShare').addEventListener('input', function () {
      var v = Number($('setTmShare').value);
      $('setCmShareText').textContent = (isFinite(v) ? Math.max(0, Math.min(100, 100 - v)) : '—') + '%';
    });
    $('btnSaveGoal').addEventListener('click', handleSaveGoal);
    $('btnChangeViewPw').addEventListener('click', handleChangeViewPassword);
    $('btnChangeAdminPw').addEventListener('click', handleChangeAdminPassword);

    // 엑셀 모달
    $('excelFile').addEventListener('change', function (e) {
      if (e.target.files && e.target.files[0]) handleExcelFile(e.target.files[0]);
    });
    $('excelDrop').addEventListener('dragover', function (e) { e.preventDefault(); $('excelDrop').classList.add('dragover'); });
    $('excelDrop').addEventListener('dragleave', function () { $('excelDrop').classList.remove('dragover'); });
    $('excelDrop').addEventListener('drop', function (e) {
      e.preventDefault();
      $('excelDrop').classList.remove('dragover');
      if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0]) handleExcelFile(e.dataTransfer.files[0]);
    });
    ['mapDate', 'mapAgent', 'mapTmCount', 'mapTmAmount', 'mapCmCount', 'mapCmAmount', 'mapGoal', 'mapUnit'].forEach(function (id) {
      $(id).addEventListener('change', updateExcelPreview);
    });
    $('excelApply').addEventListener('click', applyExcelImport);
    Array.prototype.forEach.call(document.querySelectorAll('input[name="importMode"]'), function (radio) {
      radio.addEventListener('change', function () {
        $('modeCardOverwrite').classList.toggle('selected', $('modeCardOverwrite').querySelector('input').checked);
        $('modeCardMerge').classList.toggle('selected', $('modeCardMerge').querySelector('input').checked);
      });
    });

    // 모달 공통: 닫기 / 바깥 클릭 / ESC
    Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (btn) {
      btn.addEventListener('click', function () { closeModal(btn.getAttribute('data-close')); });
    });
    Array.prototype.forEach.call(document.querySelectorAll('.modal-backdrop'), function (bd) {
      bd.addEventListener('mousedown', function (e) {
        if (e.target === bd) {
          if (bd.id === 'confirmModal') closeConfirm(); else closeModal(bd.id);
        }
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      var open = Array.prototype.filter.call(document.querySelectorAll('.modal-backdrop'), function (b) { return !b.classList.contains('hidden'); });
      if (!open.length) return;
      var top = open[open.length - 1];
      if (top.id === 'confirmModal') closeConfirm(); else closeModal(top.id);
    });

    // 확인 모달
    $('confirmCancel').addEventListener('click', closeConfirm);
    $('confirmOk').addEventListener('click', function () {
      var cb = confirmCb;
      closeConfirm();
      if (cb) cb();
    });
  }

  /* ------------------------------------------------------------------ *
   *  시작
   * ------------------------------------------------------------------ */
  function init() {
    initChartDefaults();
    bindEvents();
    setTimeout(function () { $('lockPassword').focus(); }, 60);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
