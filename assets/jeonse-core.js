/*
 * 전월세 갱신·전환 법정상한 판정기 — 계산 엔진 (순수 함수, 외부 의존성 없음)
 * ------------------------------------------------------------------
 * 근거
 *  - 월차임 전환율 상한: 주택임대차보호법 §7의2, 시행령 §9
 *      (연 10%와 「한국은행 기준금리 + 연 2%」 중 낮은 비율)
 *  - 증액 상한(5%): 주택임대차보호법 §7①·②, 시행령 §8 (시·도 조례로 5% 이내에서 달리 정할 수 있음)
 *  - 계약갱신 요구: 주택임대차보호법 §6의3 (만료 6개월 전~2개월 전)
 *  - 초과 차임 반환청구: 주택임대차보호법 §10의2, 강행규정 §10
 * 확인일: 2026-12-08
 * 브라우저에서는 window.JeonseCore, Node.js에서는 module.exports 로 노출된다.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.JeonseCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- 한국은행 기준금리 (공시일 기준) ---------- */
  var BASE_HISTORY = [
    { from: '2023-01-13', rate: 3.50 },
    { from: '2024-10-11', rate: 3.25 },
    { from: '2024-11-28', rate: 3.00 },
    { from: '2025-02-25', rate: 2.75 },
    { from: '2025-05-29', rate: 2.50 },
    { from: '2026-07-16', rate: 2.75 },
    { from: '2026-08-27', rate: 3.00 },
    { from: '2026-11-26', rate: 3.25 }
  ];
  var STATUTORY_MAX_RATE = 10;   // 시행령 §9①: 연 1할
  var SPREAD = 2;                // 시행령 §9②: 기준금리 + 연 2%
  var INCREASE_CAP = 5;          // §7②: 약정한 차임·보증금의 20분의 1

  /* ---------- 시·도 (조례로 5% 이내에서 상한을 낮출 수 있음) ---------- */
  var REGIONS = [
    { code: 'seoul', name: '서울특별시' },
    { code: 'busan', name: '부산광역시' },
    { code: 'daegu', name: '대구광역시' },
    { code: 'incheon', name: '인천광역시' },
    { code: 'gwangju', name: '광주광역시' },
    { code: 'daejeon', name: '대전광역시' },
    { code: 'ulsan', name: '울산광역시' },
    { code: 'sejong', name: '세종특별자치시' },
    { code: 'gyeonggi', name: '경기도' },
    { code: 'gangwon', name: '강원특별자치도' },
    { code: 'chungbuk', name: '충청북도' },
    { code: 'chungnam', name: '충청남도' },
    { code: 'jeonbuk', name: '전북특별자치도' },
    { code: 'jeonnam', name: '전라남도' },
    { code: 'gyeongbuk', name: '경상북도' },
    { code: 'gyeongnam', name: '경상남도' },
    { code: 'jeju', name: '제주특별자치도' }
  ];
  // 확인일 기준 5%보다 낮은 상한을 정한 시·도 조례는 확인되지 않았다.
  // 조례가 확인되면 해당 지역의 capRate 를 5 이하 값으로 바꾼다.
  var REGION_CAP = {};
  REGIONS.forEach(function (r) { REGION_CAP[r.code] = INCREASE_CAP; });

  /* ---------- 날짜 유틸 ---------- */
  function parseDate(s) {
    if (!s) return null;
    var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (isNaN(d.getTime())) return null;
    if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
    return d;
  }
  function fmtDate(d) {
    if (!d) return '';
    var mm = String(d.getMonth() + 1);
    var dd = String(d.getDate());
    return d.getFullYear() + '-' + (mm.length < 2 ? '0' + mm : mm) + '-' + (dd.length < 2 ? '0' + dd : dd);
  }
  function addMonthsClamped(d, months) {
    if (!d) return null;
    var y = d.getFullYear();
    var m = d.getMonth() + months;
    var targetY = y + Math.floor(m / 12);
    var targetM = ((m % 12) + 12) % 12;
    var lastDay = new Date(targetY, targetM + 1, 0).getDate();
    var day = Math.min(d.getDate(), lastDay);
    return new Date(targetY, targetM, day);
  }
  function daysBetween(a, b) {
    if (!a || !b) return null;
    return Math.round((b.getTime() - a.getTime()) / 86400000);
  }

  /* ---------- 기준금리 조회 ---------- */
  function rateOn(date) {
    var d = parseDate(date);
    if (!d) return null;
    var picked = BASE_HISTORY[0];
    var beforeFirst = true;
    for (var i = 0; i < BASE_HISTORY.length; i++) {
      if (parseDate(BASE_HISTORY[i].from) <= d) {
        picked = BASE_HISTORY[i];
        beforeFirst = false;
      }
    }
    return {
      rate: picked.rate,
      since: picked.from,
      beforeFirst: beforeFirst && fmtDate(d) < BASE_HISTORY[0].from,
      upper: Math.min(STATUTORY_MAX_RATE, picked.rate + SPREAD)
    };
  }

  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v == null ? '' : v).replace(/[,\s원]/g, ''));
    return isFinite(n) ? n : 0;
  }

  /**
   * 판정 계산
   * @param {Object} raw
   *   contractDate 'YYYY-MM-DD', oldDeposit, oldMonthly, newDeposit, newMonthly,
   *   region(코드), expiryDate('YYYY-MM-DD', 선택), isRenewal(true면 갱신 계약)
   */
  function compute(raw) {
    var input = {
      contractDate: String(raw.contractDate || ''),
      oldDeposit: Math.max(0, num(raw.oldDeposit)),
      oldMonthly: Math.max(0, num(raw.oldMonthly)),
      newDeposit: Math.max(0, num(raw.newDeposit)),
      newMonthly: Math.max(0, num(raw.newMonthly)),
      region: raw.region || '',
      expiryDate: String(raw.expiryDate || ''),
      isRenewal: raw.isRenewal !== false
    };

    var notes = [];
    var rateInfo = rateOn(input.contractDate);
    if (!rateInfo) {
      throw new Error('계약일을 YYYY-MM-DD 형식으로 입력해 주세요.');
    }
    if (rateInfo.beforeFirst) {
      notes.push('계약일이 이 계산기의 기준금리 이력 시작(' + BASE_HISTORY[0].from + ')보다 앞섭니다. 가장 이른 기준금리로 계산했습니다.');
    }

    var regionObj = null;
    for (var i = 0; i < REGIONS.length; i++) {
      if (REGIONS[i].code === input.region) regionObj = REGIONS[i];
    }
    var regionCap = REGION_CAP[input.region] || INCREASE_CAP;
    var increaseCap = Math.min(INCREASE_CAP, regionCap);

    /* ---- 1) 전환 (보증금 → 월세) ---- */
    var conversionAmount = Math.max(0, input.oldDeposit - input.newDeposit);
    var addedMonthly = Math.max(0, input.newMonthly - input.oldMonthly);
    var reverseConversion = input.newDeposit > input.oldDeposit && input.newMonthly < input.oldMonthly;
    var conversionApplies = conversionAmount > 0 && input.isRenewal;

    var actualRate = conversionAmount > 0 ? (addedMonthly * 12 / conversionAmount) * 100 : null;
    var upper = rateInfo.upper;
    var conversionMonthlyCap = conversionAmount * upper / 100 / 12;

    /* ---- 2) 5% 증액 상한 ---- */
    var depositCap = input.oldDeposit * (1 + increaseCap / 100);
    var monthlyCap5 = input.oldMonthly * (1 + increaseCap / 100);
    var depositOver = Math.max(0, input.newDeposit - depositCap);

    /* ---- 3) 두 규정을 함께 적용한 최대치 ---- */
    // 기존 차임은 5%까지, 보증금을 줄여 전환한 부분은 법정 전환율까지
    var maxMonthly = input.oldMonthly * (1 + increaseCap / 100) + conversionMonthlyCap;
    var monthlyOver = Math.max(0, input.newMonthly - maxMonthly);
    var monthlyOver5 = Math.max(0, input.newMonthly - monthlyCap5);

    // 신규 월세가 정해졌을 때 허용되는 최대 보증금
    var maxDeposit;
    if (input.newMonthly <= monthlyCap5) {
      maxDeposit = depositCap;
    } else {
      var needReduction = (input.newMonthly - monthlyCap5) * 12 / (upper / 100);
      maxDeposit = Math.max(0, Math.min(depositCap, input.oldDeposit - needReduction));
    }

    /* ---- 4) 판정 ---- */
    var status, headline;
    if (!input.isRenewal) {
      status = 'na';
      headline = '신규 계약 — 5% 증액 상한과 전환율 상한이 적용되지 않습니다.';
      notes.push('5% 증액 상한(§7②)은 이미 약정한 차임·보증금을 갱신하며 올릴 때 적용됩니다. 새 임차인과 처음 맺는 계약에는 적용되지 않습니다.');
      if (conversionAmount > 0) {
        notes.push('보증금을 월세로 바꾸는 전환 자체는 신규 계약에서도 §7의2의 적용 여부가 다툼이 될 수 있습니다. 이 계산은 신규 계약에는 전환율 상한을 적용하지 않았습니다.');
      }
    } else if (conversionApplies) {
      if (monthlyOver > 0.5) {
        status = 'over';
        headline = '법정 상한 초과 — 월 ' + Math.floor(monthlyOver).toLocaleString('ko-KR') + '원이 초과입니다.';
      } else {
        status = 'within';
        headline = '법정 상한 이내 — 전환율 ' + fmtRate(actualRate) + ', 상한 ' + upper + '%입니다.';
      }
    } else if (depositOver > 0.5 || monthlyOver5 > 0.5) {
      status = 'over';
      headline = '법정 상한 초과 — 5% 증액 상한을 넘습니다.';
    } else if (reverseConversion) {
      status = 'reverse';
      headline = '월세 → 보증금 전환 — 5% 상한만 확인했습니다.';
      notes.push('§7의2는 보증금을 월세로 바꾸는 경우를 정하고 있어, 반대 방향(월세를 보증금으로) 전환에는 법정 전환율 상한이 직접 적용되지 않습니다. 보증금 증액 5% 상한만 확인했습니다.');
    } else {
      status = 'within';
      headline = addedMonthly === 0 && depositOver === 0
        ? '증액 없음 — 법정 상한과 관계없습니다.'
        : '법정 상한 이내 — 5% 증액 상한 안입니다.';
    }

    if (conversionApplies && actualRate !== null && actualRate > upper) {
      notes.push('실제 전환율 ' + fmtRate(actualRate) + '가 법정 상한 ' + upper + '%를 넘습니다. 넘는 부분의 차임은 §10의2에 따라 반환을 청구할 수 있습니다.');
    }
    if (conversionApplies && input.newMonthly === input.oldMonthly && conversionAmount > 0) {
      notes.push('보증금만 낮추고 월세를 올리지 않았습니다. 전환율은 0%로 계산됩니다.');
    }
    if (increaseCap < INCREASE_CAP) {
      notes.push('선택한 지역의 조례 상한 ' + increaseCap + '%를 적용했습니다(법정 상한 5% 이하).');
    } else {
      notes.push('시·도 조례로 5%보다 낮게 정할 수 있습니다. 확인일 기준 5%보다 낮춘 조례는 확인되지 않아 법정 상한 5%를 적용했습니다.');
    }

    /* ---- 5) 갱신요구권 기간 ---- */
    var renewal = { hasExpiry: false, windowStart: '', windowEnd: '', inWindow: false, daysToExpiry: null };
    var expiry = parseDate(input.expiryDate);
    var contract = parseDate(input.contractDate);
    if (expiry) {
      var start = addMonthsClamped(expiry, -6);
      var end = addMonthsClamped(expiry, -2);
      renewal.hasExpiry = true;
      renewal.windowStart = fmtDate(start);
      renewal.windowEnd = fmtDate(end);
      renewal.inWindow = contract ? (contract >= start && contract <= end) : false;
      renewal.daysToExpiry = contract ? daysBetween(contract, expiry) : null;
      renewal.expiry = fmtDate(expiry);
    }

    return {
      input: input,
      region: regionObj ? regionObj.name : '',
      increaseCap: increaseCap,
      baseRate: rateInfo,
      upper: upper,
      conversion: {
        applies: conversionApplies,
        reverse: reverseConversion,
        amount: conversionAmount,
        addedMonthly: addedMonthly,
        actualRate: actualRate,
        rateGap: actualRate === null ? null : actualRate - upper,
        monthlyCap: conversionMonthlyCap,
        maxMonthly: maxMonthly,
        monthlyOver: monthlyOver,
        monthlyOver5: monthlyOver5
      },
      cap5: {
        rate: increaseCap,
        depositCap: depositCap,
        monthlyCap: monthlyCap5,
        depositOver: depositOver,
        maxDeposit: maxDeposit
      },
      status: status,
      headline: headline,
      over: {
        monthly: monthlyOver,
        yearly: monthlyOver * 12,
        deposit: depositOver
      },
      renewal: renewal,
      notes: notes
    };
  }

  function fmtRate(r) {
    if (r === null || r === undefined || !isFinite(r)) return '—';
    return (Math.round(r * 100) / 100).toFixed(2).replace(/\.?0+$/, '') + '%';
  }

  return {
    BASE_HISTORY: BASE_HISTORY,
    REGIONS: REGIONS,
    REGION_CAP: REGION_CAP,
    STATUTORY_MAX_RATE: STATUTORY_MAX_RATE,
    SPREAD: SPREAD,
    INCREASE_CAP: INCREASE_CAP,
    parseDate: parseDate,
    fmtDate: fmtDate,
    addMonthsClamped: addMonthsClamped,
    rateOn: rateOn,
    fmtRate: fmtRate,
    compute: compute
  };
});
