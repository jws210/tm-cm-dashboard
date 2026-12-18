/* TM·CM 영업 실적 현황판 - 샘플 데이터 생성기 (결정적 난수로 항상 같은 시연 데이터) */
(function (global) {
  'use strict';

  var AGENTS = [
    { name: '김민수', goal: 6000000, bias: 1.18 },
    { name: '이서연', goal: 5500000, bias: 1.12 },
    { name: '박지훈', goal: 5000000, bias: 1.05 },
    { name: '최유진', goal: 4500000, bias: 0.99 },
    { name: '정대현', goal: 4000000, bias: 0.95 },
    { name: '강하늘', goal: 4000000, bias: 0.91 },
    { name: '윤지아', goal: 3500000, bias: 0.86 },
    { name: '오세훈', goal: 3000000, bias: 0.82 }
  ];

  var DEFAULT_SETTINGS = {
    teamMonthlyGoal: 700000000, // 7억 원
    tmSharePct: 30             // 팀 목표 중 TM 목표 비중 30%
  };

  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  function parseUTC(dateStr) {
    var p = dateStr.split('-');
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2], 12, 0, 0));
  }

  function formatUTC(d) {
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  /** 기준일(포함)부터 거꾸로 최근 N영업일(월~금)을 오름차순으로 반환 */
  function lastBusinessDays(baseDateStr, count) {
    var d = parseUTC(baseDateStr);
    var days = [];
    while (days.length < count) {
      var dow = d.getUTCDay();
      if (dow >= 1 && dow <= 5) days.push(formatUTC(d));
      d.setUTCDate(d.getUTCDate() - 1);
    }
    return days.reverse();
  }

  function round10k(n) { return Math.round(n / 10000) * 10000; }

  function buildSample(baseDateStr) {
    var base = baseDateStr || kstToday();
    var days = lastBusinessDays(base, 10);
    var rng = mulberry32(20261218);
    var records = [];

    days.forEach(function (date, dayIdx) {
      // 최근으로 갈수록 실적이 조금씩 오르는 추세
      var trend = 0.88 + dayIdx * 0.020;
      AGENTS.forEach(function (agent, ai) {
        var noise = 0.72 + rng() * 0.60;                     // 0.72 ~ 1.32
        var factor = agent.bias * trend * noise;

        var tmCount = Math.max(1, Math.round((agent.goal / 2500000) * factor * (0.72 + rng() * 0.55)));
        var tmUnit = 450000 + Math.round(rng() * 45) * 10000;   // 45만 ~ 90만 원
        var tmAmount = round10k(tmCount * tmUnit);

        var cmBase = Math.round((agent.goal / 3600000) * factor * (0.72 + rng() * 0.55));
        var cmCount = Math.max(0, cmBase);
        var cmUnit = 1400000 + Math.round(rng() * 22) * 100000; // 140만 ~ 360만 원
        var cmAmount = round10k(cmCount * cmUnit);

        records.push({
          id: 'smp-' + date + '-' + (ai + 1),
          date: date,
          agent: agent.name,
          tmCount: tmCount,
          tmAmount: tmAmount,
          cmCount: cmCount,
          cmAmount: cmAmount,
          goal: agent.goal
        });
      });
    });

    return {
      version: 1,
      settings: {
        teamMonthlyGoal: DEFAULT_SETTINGS.teamMonthlyGoal,
        tmSharePct: DEFAULT_SETTINGS.tmSharePct
      },
      records: records,
      updatedAt: new Date().toISOString(),
      source: 'sample'
    };
  }

  function kstToday() {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
      }).format(new Date());
    } catch (e) {
      var n = new Date();
      return n.getFullYear() + '-' + pad2(n.getMonth() + 1) + '-' + pad2(n.getDate());
    }
  }

  global.TMSample = {
    AGENTS: AGENTS,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    buildSample: buildSample,
    lastBusinessDays: lastBusinessDays,
    kstToday: kstToday
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.TMSample;
  }
})(typeof window !== 'undefined' ? window : globalThis);
