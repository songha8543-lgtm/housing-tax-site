/*
 * 양도 시점 비교기 — 계산 엔진 (순수 함수, 외부 의존성 없음)
 * ------------------------------------------------------------------
 * 기준: 2026-12-02 국회 본회의 통과·2026-12-22 공포된 소득세법·조세특례제한법 개정법(법률 제22151·22152호)
 *       + 현행(2026년) 소득세법
 * 확인일: 2026-12-08
 * 브라우저에서는 window.YangdoCore, Node.js에서는 module.exports 로 노출된다.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.YangdoCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- 단위 ---------- */
  var EOK = 100000000;          // 1억 원
  var HIGH_PRICE = 12 * EOK;    // 1세대 1주택 비과세 기준선(양도가액)
  var DEDUCTION_MAX_TOTAL = 30 * EOK; // 기본공제 2,500만 원 적용 요건(양도가액 30억 이하)

  /* ---------- 소득세법 §55① 기본세율 8구간 (2023년 이후 양도분) ---------- */
  var BASIC_RATE = [
    { limit: 14000000,   rate: 0.06, deduction: 0 },
    { limit: 50000000,   rate: 0.15, deduction: 1260000 },
    { limit: 88000000,   rate: 0.24, deduction: 5760000 },
    { limit: 150000000,  rate: 0.35, deduction: 15440000 },
    { limit: 300000000,  rate: 0.38, deduction: 19940000 },
    { limit: 500000000,  rate: 0.40, deduction: 25940000 },
    { limit: 1000000000, rate: 0.42, deduction: 35940000 },
    { limit: Infinity,   rate: 0.45, deduction: 65940000 }
  ];

  /* ---------- 공제율 표 (소득세법 §95, 단위 %) ---------- */
  // 현행 장기보유특별공제 표1 — 보유기간별 (주택이 아닌 자산, 그리고 1세대 1주택이 아닌 주택의 2027년)
  var HOLD_FULL = [
    [3, 6], [4, 8], [5, 10], [6, 12], [7, 14], [8, 16], [9, 18], [10, 20],
    [11, 22], [12, 24], [13, 26], [14, 28], [15, 30]
  ];
  // 현행 표2 보유기간별 (1세대 1주택, 최대 40%)
  var HOLD_1HH = [
    [3, 12], [4, 16], [5, 20], [6, 24], [7, 28], [8, 32], [9, 36], [10, 40]
  ];
  // 2028년 한시 보유기간별 공제율 — 종전의 절반 (그 밖의 주택, 최대 15%)
  var HOLD_HALF = [
    [3, 3], [4, 4], [5, 5], [6, 6], [7, 7], [8, 8], [9, 9], [10, 10],
    [11, 11], [12, 12], [13, 13], [14, 14], [15, 15]
  ];
  // 2028년 한시 보유기간별 공제율 — 종전의 절반 (1세대 1주택, 최대 20%)
  var HOLD_1HH_2028 = [
    [3, 6], [4, 8], [5, 10], [6, 12], [7, 14], [8, 16], [9, 18], [10, 20]
  ];
  // 현행 표2 거주기간별 (1세대 1주택, 최대 40%)
  var RES_1HH_2027 = [
    [2, 8], [3, 12], [4, 16], [5, 20], [6, 24], [7, 28], [8, 32], [9, 36], [10, 40]
  ];
  // 2028년 거주기간별 (1세대 1주택, 최대 60%)
  var RES_1HH_2028 = [
    [2, 12], [3, 18], [4, 24], [5, 30], [6, 36], [7, 42], [8, 48], [9, 54], [10, 60]
  ];
  // 2029년 이후 거주기간별 (1세대 1주택, 최대 80%)
  var RES_1HH_2029 = [
    [2, 16], [3, 24], [4, 32], [5, 40], [6, 48], [7, 56], [8, 64], [9, 72], [10, 80]
  ];
  // 그 밖의 주택 거주기간별 (2028·2029년, 최대 30%)
  var RES_OTHER = [
    [2, 4], [3, 6], [4, 8], [5, 10], [6, 12], [7, 14], [8, 16], [9, 18], [10, 20],
    [11, 22], [12, 24], [13, 26], [14, 28], [15, 30]
  ];

  /* ---------- 연도별 제도 ---------- */
  var YEAR_RULES = {
    2027: {
      label: '2027년 양도',
      regime: '현행 장기보유특별공제 유지',
      deductionCap: Infinity,          // 공제 한도 없음
      surcharge: { two: 5, three: 10 }, // 기본세율에 더하는 %p
      surchargeNote: '다주택 중과 한시 완화(§104⑧)',
      reduction: { rate: 0.5, cap: 500000000 }, // 조특법 §71의3① (2027년 양도분)
      basicDeduction10yr: 25000000
    },
    2028: {
      label: '2028년 양도',
      regime: '장기거주 소득공제(경과 규정)',
      deductionCap: 20 * EOK,
      surcharge: { two: 10, three: 15 },
      surchargeNote: '다주택 중과 한시 완화(§104⑧)',
      reduction: { rate: 0.3, cap: 300000000 },
      basicDeduction10yr: 25000000
    },
    2029: {
      label: '2029년 양도',
      regime: '장기거주 소득공제(거주 단일)',
      deductionCap: 10 * EOK,
      surcharge: { two: 20, three: 30 },
      surchargeNote: '중과 가산세율 원복(§104⑦ 본문)',
      reduction: null,
      basicDeduction10yr: 25000000
    }
  };

  /* ---------- 유틸 ---------- */
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : parseFloat(String(v == null ? '' : v).replace(/[,\s원]/g, ''));
    if (!isFinite(n)) return fallback === undefined ? 0 : fallback;
    return n;
  }

  function clamp(n, lo, hi) {
    return Math.min(hi, Math.max(lo, n));
  }

  // 표에서 해당 년수 이상인 마지막 구간의 공제율(%)을 찾는다.
  function rateOf(table, years) {
    var rate = 0;
    for (var i = 0; i < table.length; i++) {
      if (years >= table[i][0]) rate = table[i][1];
    }
    return rate;
  }

  function bracketOf(base) {
    for (var i = 0; i < BASIC_RATE.length; i++) {
      if (base <= BASIC_RATE[i].limit) return BASIC_RATE[i];
    }
    return BASIC_RATE[BASIC_RATE.length - 1];
  }

  /* 기본세율(누진) + 가산세율(%p) → 산출세액 */
  function progressiveTax(base, addPct) {
    if (base <= 0) return 0;
    var b = bracketOf(base);
    var rate = b.rate + (addPct || 0) / 100;
    return Math.max(0, Math.round(base * rate - b.deduction));
  }

  /* 보유기간 2년 미만 주택의 단기 세율 (§104①2호·3호) */
  function shortTermTax(base, holdingYears) {
    if (base <= 0) return 0;
    var rate = holdingYears < 1 ? 0.70 : 0.60;
    return Math.max(Math.round(base * rate), progressiveTax(base, 0));
  }

  /* 비과세·고가주택 안분 비율 */
  function taxableRatio(exemptEligible, salePrice) {
    if (!exemptEligible) return 1;          // 비과세 요건 미충족 → 전액 과세
    if (salePrice <= HIGH_PRICE) return 0;  // 12억 이하 → 전액 비과세
    return (salePrice - HIGH_PRICE) / salePrice;
  }

  /* 1세대 1주택 공제표(표2) 대상 여부: 1주택 + 보유기간 중 거주 2년 이상 */
  function isSingleHomeOwner(input) {
    return input.houseCount === 1 && input.residenceYears >= 2;
  }

  /* 다주택 중과 대상 여부: 2주택 이상 + 조정대상지역 + 2년 이상 보유 */
  function isHeavyTaxed(input) {
    return input.houseCount >= 2 && input.adjustedArea === true && input.holdingYears >= 2;
  }

  /**
   * 연도별 세액 계산
   * @param {Object} raw 입력값
   * @param {number} year 2027 | 2028 | 2029
   */
  function computeYear(raw, year) {
    var rules = YEAR_RULES[year];
    if (!rules) throw new Error('지원하지 않는 연도: ' + year);

    var input = {
      salePrice: Math.max(0, num(raw.salePrice)),
      acquisitionPrice: Math.max(0, num(raw.acquisitionPrice)),
      expenses: Math.max(0, num(raw.expenses)),
      holdingYears: clamp(num(raw.holdingYears), 0, 80),
      residenceYears: clamp(num(raw.residenceYears), 0, 80),
      houseCount: num(raw.houseCount) >= 3 ? 3 : (num(raw.houseCount) === 2 ? 2 : 1),
      adjustedArea: raw.adjustedArea === true,
      exemptEligible: raw.exemptEligible === true,
      age60: raw.age60 === true,
      relocation: raw.relocation === true
    };
    // 거주기간은 보유기간을 넘을 수 없다.
    if (input.residenceYears > input.holdingYears) input.residenceYears = input.holdingYears;

    var notes = [];
    var grossGain = input.salePrice - input.acquisitionPrice - input.expenses;
    if (grossGain < 0) grossGain = 0;

    var ratio = taxableRatio(input.exemptEligible, input.salePrice);
    var taxableGain = Math.round(grossGain * ratio);

    var is1HH = isSingleHomeOwner(input);
    var heavy = isHeavyTaxed(input);

    /* ---- 1) 공제율 ---- */
    var holdRate = 0;
    var resRate = 0;
    var dedRate = 0;

    if (input.holdingYears >= 3) {
      if (year === 2027) {
        holdRate = is1HH ? rateOf(HOLD_1HH, input.holdingYears) : rateOf(HOLD_FULL, input.holdingYears);
        resRate = is1HH ? rateOf(RES_1HH_2027, input.residenceYears) : 0;
        dedRate = holdRate + resRate;
      } else if (year === 2028) {
        holdRate = is1HH ? rateOf(HOLD_1HH_2028, input.holdingYears) : rateOf(HOLD_HALF, input.holdingYears);
        resRate = rateOf(is1HH ? RES_1HH_2028 : RES_OTHER, input.residenceYears);
        dedRate = is1HH ? holdRate + resRate : Math.max(holdRate, resRate);
      } else {
        holdRate = 0;
        resRate = rateOf(is1HH ? RES_1HH_2029 : RES_OTHER, input.residenceYears);
        dedRate = resRate;
      }
      if (input.residenceYears < 2 && year >= 2028) {
        notes.push(year === 2029
          ? '거주기간이 2년 미만이라 2029년 장기거주 소득공제율이 0%입니다(§95② 표1·표2).'
          : '거주기간이 2년 미만이라 2028년 거주기간 공제율이 0%입니다(§95② 표1·표2).');
      }
    } else {
      notes.push('보유기간이 3년 미만이라 장기거주(장기보유) 소득공제가 적용되지 않습니다(§95②).');
    }

    if (heavy) {
      dedRate = 0;
      holdRate = 0;
      resRate = 0;
      notes.push('조정대상지역 다주택 중과 대상 주택은 장기보유특별공제·장기거주 소득공제가 배제됩니다(§95④2호).');
      if (year < 2029) {
        notes.push('2027·2028년 완화 가산세율은 시행령으로 정할 주택에만 적용되며, 이 계산은 중과 대상 전체에 완화 세율이 적용된다고 가정했습니다.');
      }
    }

    /* ---- 2) 공제액과 한도 ---- */
    var rawDeduction = Math.round(taxableGain * dedRate / 100);
    var deduction = Math.min(rawDeduction, Math.round(taxableGain));
    if (isFinite(rules.deductionCap) && deduction > rules.deductionCap) {
      notes.push('공제액이 ' + (rules.deductionCap / EOK) + '억 원 한도를 넘어 한도까지만 반영했습니다(§95⑤).');
      deduction = rules.deductionCap;
    }

    var gainAfterDeduction = Math.max(0, taxableGain - deduction);

    /* ---- 3) 기본공제 ---- */
    var longResidentHouse = input.houseCount === 1 && input.residenceYears >= 10 && input.salePrice <= DEDUCTION_MAX_TOTAL;
    var basicDeduction = longResidentHouse ? rules.basicDeduction10yr : 2500000;
    if (longResidentHouse) {
      notes.push('1세대 1주택 · 거주 10년 이상 · 양도가액 30억 원 이하로 기본공제 2,500만 원을 적용했습니다(§103① 단서, 2027.1.1. 이후 양도분).');
    } else if (input.houseCount === 1 && input.residenceYears >= 10) {
      notes.push('양도가액이 30억 원을 넘어 기본공제는 250만 원으로 계산했습니다(§103① 단서 요건).');
    }

    var basicApplied = Math.min(basicDeduction, gainAfterDeduction);
    var taxBase = Math.max(0, gainAfterDeduction - basicApplied);

    /* ---- 4) 세율 ---- */
    var surcharge = 0;
    var calculatedTax = 0;
    var rateLabel = '';

    if (input.holdingYears < 2) {
      surcharge = heavy ? (input.houseCount >= 3 ? rules.surcharge.three : rules.surcharge.two) : 0;
      calculatedTax = shortTermTax(taxBase, input.holdingYears);
      rateLabel = (input.holdingYears < 1 ? '70%' : '60%') + ' 단기세율' + (heavy ? ' (중과 비교과세)' : '');
      notes.push('보유기간이 2년 미만인 주택은 단기 세율(1년 미만 70%·1~2년 60%)과 기본세율 중 큰 금액으로 계산합니다(§104①2호·3호).');
    } else if (taxBase > 0) {
      if (heavy) {
        surcharge = input.houseCount >= 3 ? rules.surcharge.three : rules.surcharge.two;
      }
      var b = bracketOf(taxBase);
      calculatedTax = progressiveTax(taxBase, surcharge);
      rateLabel = Math.round((b.rate + surcharge / 100) * 100) + '%' +
        (surcharge ? ' (기본 ' + Math.round(b.rate * 100) + '% + 중과 ' + surcharge + '%p)' : '') +
        ' · 누진공제 ' + (b.deduction / 10000) + '만 원';
    }

    /* ---- 5) 감면 (§71의3) ---- */
    var reduction = 0;
    if (input.age60 && input.relocation) {
      if (!rules.reduction) {
        notes.push('고령 1주택자 이주 감면은 2027·2028년 양도분에만 적용되어 ' + year + '년에는 반영되지 않습니다(조특법 §71의3①).');
      } else if (input.houseCount !== 1 || !input.exemptEligible) {
        notes.push('이주 감면은 수도권 주택 1채만 보유한 1세대 1주택이 대상이라, 주택 수·비과세 요건상 감면을 반영하지 않았습니다(조특법 §71의3①2).');
      } else {
        reduction = Math.min(Math.round(calculatedTax * rules.reduction.rate), rules.reduction.cap);
        if (reduction > 0) {
          notes.push('조특법 §71의3① 고령 1주택자 이주 감면(한도 ' + (rules.reduction.cap / EOK) + '억 원) ' +
            Math.round(rules.reduction.rate * 100) + '%를 반영했습니다. 이주·계속거주 요건과 사후관리(5년)에 유의하세요.');
        }
      }
    } else if (input.age60 && !input.relocation && input.houseCount === 1 && rules.reduction) {
      notes.push('만 60세 이상이지만 이주 감면 요건(수도권 주택 → 수도권 밖 이주)을 체크하지 않아 감면을 반영하지 않았습니다.');
    }

    var incomeTax = Math.max(0, calculatedTax - reduction);
    var localTax = Math.round(incomeTax * 0.1);
    var total = incomeTax + localTax;

    return {
      year: year,
      label: rules.label,
      regime: rules.regime,
      salePrice: input.salePrice,
      grossGain: grossGain,
      taxableRatio: ratio,
      taxableGain: taxableGain,
      holdRate: holdRate,
      resRate: resRate,
      deductionRate: dedRate,
      deduction: deduction,
      deductionCap: rules.deductionCap,
      gainAfterDeduction: gainAfterDeduction,
      basicDeduction: basicDeduction,
      basicApplied: basicApplied,
      taxBase: taxBase,
      surcharge: surcharge,
      rateLabel: rateLabel,
      calculatedTax: calculatedTax,
      reduction: reduction,
      incomeTax: incomeTax,
      localTax: localTax,
      total: total,
      exempt: ratio === 0,
      heavy: heavy,
      isSingleHomeOwner: is1HH,
      notes: notes
    };
  }

  /**
   * 3개년 비교
   */
  function computeAll(raw) {
    var years = [2027, 2028, 2029].map(function (y) { return computeYear(raw, y); });
    var baseline = years[0].total;
    years.forEach(function (r) {
      r.diffFrom2027 = r.total - baseline;
      r.diffFrom2027Rate = baseline > 0 ? (r.total - baseline) / baseline : 0;
    });

    var cheapest = years[0];
    years.forEach(function (r) { if (r.total < cheapest.total) cheapest = r; });
    var mostExpensive = years[0];
    years.forEach(function (r) { if (r.total > mostExpensive.total) mostExpensive = r; });

    return {
      input: raw,
      years: years,
      baselineTotal: baseline,
      cheapestYear: cheapest.year,
      mostExpensiveYear: mostExpensive.year,
      spread: mostExpensive.total - cheapest.total,
      allExempt: years.every(function (r) { return r.exempt; })
    };
  }

  return {
    EOK: EOK,
    HIGH_PRICE: HIGH_PRICE,
    BASIC_RATE: BASIC_RATE,
    YEAR_RULES: YEAR_RULES,
    HOLD_FULL: HOLD_FULL,
    HOLD_1HH: HOLD_1HH,
    HOLD_HALF: HOLD_HALF,
    HOLD_1HH_2028: HOLD_1HH_2028,
    RES_1HH_2027: RES_1HH_2027,
    RES_1HH_2028: RES_1HH_2028,
    RES_1HH_2029: RES_1HH_2029,
    RES_OTHER: RES_OTHER,
    rateOf: rateOf,
    progressiveTax: progressiveTax,
    computeYear: computeYear,
    computeAll: computeAll
  };
});
