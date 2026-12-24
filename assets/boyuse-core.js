/*
 * 2027 보유세 3종 계산기 — 계산 엔진 (순수 함수, 외부 의존성 없음)
 * ------------------------------------------------------------------
 * 대상: ① 재산세(본세+도시지역분+지방교육세) ② 종합부동산세(농특세 포함)
 *       ③ 지역가입자 건강보험료(소득분+재산분+장기요양) ④ 피부양자 판정
 *
 * 기준
 *  - 재산세: 지방세법 §110·§111·§111의2·§112·§151, 시행령 §109 (2026년 납세의무 성립분)
 *  - 종부세: 2026년 현행법 + 2026-12-22 공포 개정법(법률 제22153호, 2027년 성립분부터)
 *  - 건보료: 국민건강보험법 §69·§71·§73, 시행령 §41·§42·§44·별표4, 2026년 고시
 * 확인일: 2026-12-08
 * 브라우저에서는 window.BoyuseCore, Node.js에서는 module.exports 로 노출된다.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BoyuseCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var EOK = 100000000;              // 1억 원
  var MAN = 10000;                  // 1만 원

  /* ================================================================
   * 1. 재산세 (지방세법 §111·§111의2, 시행령 §109)
   * ================================================================ */
  var PROP_BRACKETS = {
    // 표준세율 (그 밖의 주택·다주택·공시 9억 초과)
    standard: [
      { limit: 60000000,  rate: 0.001,  ded: 0 },
      { limit: 150000000, rate: 0.0015, ded: 30000 },
      { limit: 300000000, rate: 0.0025, ded: 180000 },
      { limit: Infinity,  rate: 0.004,  ded: 630000 }
    ],
    // 1세대 1주택 특례세율 (공시 9억 이하, 과표구간별 0.05%p 인하)
    special: [
      { limit: 60000000,  rate: 0.0005, ded: 0 },
      { limit: 150000000, rate: 0.001,  ded: 30000 },
      { limit: 300000000, rate: 0.002,  ded: 180000 },
      { limit: Infinity,  rate: 0.0035, ded: 630000 }
    ]
  };
  var RATIO_STANDARD = 0.60;        // 주택 공정시장가액비율 원칙
  var RATIO_1HH = [                 // 1세대 1주택 특례 비율 (2026년 성립분)
    { limit: 300000000, ratio: 0.43 },
    { limit: 600000000, ratio: 0.44 },
    { limit: Infinity,  ratio: 0.45 }
  ];
  var SPECIAL_RATE_PUB_LIMIT = 900000000;   // 특례세율은 공시 9억 이하만
  var CITY_AREA_RATE = 0.0014;              // 도시지역분 = 과세표준 × 0.14%
  var EDU_RATE = 0.20;                      // 지방교육세 = 재산세 본세 × 20%
  var SPLIT_ONE_TIME_LIMIT = 100000;        // 본세+도시지역분 10만원 이하면 7월 일시납

  function propRatio(pubPrice, isSingle, keepSpecial) {
    if (!keepSpecial || !isSingle) return RATIO_STANDARD;
    for (var i = 0; i < RATIO_1HH.length; i++) {
      if (pubPrice <= RATIO_1HH[i].limit) return RATIO_1HH[i].ratio;
    }
    return RATIO_1HH[RATIO_1HH.length - 1].ratio;
  }

  function bracketTax(base, brackets) {
    if (base <= 0) return 0;
    for (var i = 0; i < brackets.length; i++) {
      if (base <= brackets[i].limit) {
        return Math.max(0, Math.floor(base * brackets[i].rate - brackets[i].ded));
      }
    }
    var last = brackets[brackets.length - 1];
    return Math.max(0, Math.floor(base * last.rate - last.ded));
  }

  /**
   * 재산세 한 해치
   * @param {number} pubPrice 공시가격(원)
   * @param {boolean} isSingle 1세대 1주택 여부
   * @param {boolean} keepSpecial 1주택 특례(세율 0.05%p 인하 + 43~45% 비율) 적용 여부
   */
  function propertyTax(pubPrice, isSingle, keepSpecial) {
    var pub = Math.max(0, pubPrice);
    var ratio = propRatio(pub, isSingle, keepSpecial);
    var base = Math.floor(pub * ratio);
    var useSpecialRate = keepSpecial && isSingle && pub <= SPECIAL_RATE_PUB_LIMIT;
    var brackets = useSpecialRate ? PROP_BRACKETS.special : PROP_BRACKETS.standard;
    var main = bracketTax(base, brackets);
    var city = Math.floor(base * CITY_AREA_RATE);
    var edu = Math.floor(main * EDU_RATE);
    var total = main + city + edu;

    var oneTime = (main + city) <= SPLIT_ONE_TIME_LIMIT;
    var july = oneTime ? total : Math.round(total / 2);
    var september = oneTime ? 0 : total - july;

    return {
      pubPrice: pub,
      ratio: ratio,
      rateType: useSpecialRate ? 'special' : 'standard',
      base: base,
      main: main,
      city: city,
      edu: edu,
      total: total,
      oneTime: oneTime,
      july: july,
      september: september
    };
  }

  /* ================================================================
   * 2. 종합부동산세 (종합부동산세법 §7·§8·§9, 농어촌특별세법 §4)
   * ================================================================ */
  // 세율 구간 [상한, 세율]
  var JB_BANDS = {
    // 2026년 현행: 2주택 이하
    y2026_two:   [[300000000, 0.005], [600000000, 0.007], [1200000000, 0.010], [2500000000, 0.013], [5000000000, 0.015], [9400000000, 0.020], [Infinity, 0.027]],
    // 2026년 현행: 3주택 이상
    y2026_three: [[300000000, 0.005], [600000000, 0.007], [1200000000, 0.010], [2500000000, 0.020], [5000000000, 0.030], [9400000000, 0.040], [Infinity, 0.050]],
    // 2027년 성립분: 2주택 이하(경과 세율)
    y2027_two:   [[300000000, 0.005], [600000000, 0.007], [1200000000, 0.013], [2500000000, 0.015], [5000000000, 0.020], [9400000000, 0.027], [Infinity, 0.035]],
    // 2027년 성립분 3주택 이상 / 2028년 이후 전부(주택 수 구분 없음)
    y2028_plus:  [[300000000, 0.005], [600000000, 0.007], [1200000000, 0.013], [2500000000, 0.020], [5000000000, 0.030], [9400000000, 0.040], [Infinity, 0.050]]
  };

  // 누진공제 = 직전 구간 상한 × 이번 구간 세율 − 직전 구간 상한까지의 누적세액
  function buildBands(bands) {
    var out = [];
    var cumulative = 0;   // 직전 상한까지의 세액
    var prevLimit = 0;
    for (var i = 0; i < bands.length; i++) {
      var limit = bands[i][0];
      var rate = bands[i][1];
      var ded = prevLimit * rate - cumulative;
      out.push({ limit: limit, rate: rate, ded: ded });
      if (i < bands.length - 1) {
        cumulative = cumulative + (limit - prevLimit) * rate;
        prevLimit = limit;
      }
    }
    return out;
  }

  var JB_TABLE = {};
  Object.keys(JB_BANDS).forEach(function (k) { JB_TABLE[k] = buildBands(JB_BANDS[k]); });

  var JB_RATIO = { 2026: 0.60, 2027: 0.70 };   // 2027년은 법정 하한 70% 가정
  var AGRI_RATE = 0.20;                        // 농어촌특별세 = 종부세액 × 20%

  function ageCreditRate(age) {
    if (age >= 70) return 40;
    if (age >= 65) return 30;
    if (age >= 60) return 20;
    return 0;
  }
  function periodCreditRate(years) {
    if (years >= 15) return 50;
    if (years >= 10) return 40;
    if (years >= 5) return 20;
    return 0;
  }
  function periodCreditRate2027(years) {   // 2027년 경과: 보유기간 공제율 절반
    if (years >= 15) return 25;
    if (years >= 10) return 20;
    if (years >= 5) return 10;
    return 0;
  }

  /**
   * 종부세 한 해치
   * @param {Object} ctx
   *   year 2026|2027, pubPrice, houseCount, isSingle, reside, joint,
   *   age, holdYears, resideYears, propMainTax(주택분 재산세 본세)
   */
  function holdingTax(ctx) {
    var year = ctx.year;
    var pub = Math.max(0, ctx.pubPrice);
    var count = ctx.houseCount;
    var joint = ctx.joint === true && count === 1;
    var isSingle = count === 1 && ctx.isSingle && !joint;
    var reside = ctx.reside === true;

    /* --- 1인당(공동명의는 지분 50%) 계산 --- */
    var share = joint ? 0.5 : 1;
    var pubPer = pub * share;
    var propCreditPer = Math.max(0, ctx.propMainTax || 0) * share;

    var threshold, deduction;
    if (year === 2026) {
      threshold = isSingle ? 12 * EOK : 9 * EOK;
      deduction = threshold;
    } else {
      if (isSingle) {
        threshold = 14 * EOK;
        deduction = reside ? 14 * EOK : 12 * EOK;
      } else if (joint) {
        threshold = 9 * EOK;
        deduction = reside ? 9 * EOK : 6 * EOK;
      } else {
        threshold = 9 * EOK;
        deduction = 4 * EOK;   // 거주주택 가액 비율 0 가정(보수적)
      }
    }

    var liable = pubPer > threshold;
    var ratio = JB_RATIO[year];
    var taxable = liable ? Math.max(0, Math.floor((pubPer - deduction) * ratio)) : 0;

    var tableKey;
    if (year === 2026) tableKey = count >= 3 ? 'y2026_three' : 'y2026_two';
    else tableKey = count >= 3 ? 'y2028_plus' : 'y2027_two';

    var calculated = bracketTax(taxable, JB_TABLE[tableKey]);
    var afterPropCredit = Math.max(0, calculated - Math.floor(propCreditPer));

    /* --- 1세대 1주택자 세액공제 (§9⑤~⑨) --- */
    var ageRate = 0, periodRate = 0, creditRate = 0, creditAmount = 0, creditCap = 0;
    if (isSingle && !joint) {
      ageRate = ageCreditRate(ctx.age);
      if (year === 2026) {
        periodRate = periodCreditRate(ctx.holdYears);
        creditRate = Math.min(80, ageRate + periodRate);
      } else {
        var resRate = periodCreditRate(ctx.resideYears);
        var holdRate = periodCreditRate2027(ctx.holdYears);
        periodRate = Math.max(resRate, holdRate);
        creditRate = Math.min(80, ageRate + periodRate);
        creditCap = 8000000;   // 2027년 성립분 한도 800만 원
      }
      creditAmount = Math.floor(afterPropCredit * creditRate / 100);
      if (creditCap && creditAmount > creditCap) creditAmount = creditCap;
    }

    var propCreditAppliedPer = Math.min(Math.floor(propCreditPer), calculated);
    var taxPer = Math.max(0, afterPropCredit - creditAmount);
    var agriPer = Math.floor(taxPer * AGRI_RATE);
    var persons = joint ? 2 : 1;

    var tax = taxPer * persons;
    var agri = agriPer * persons;
    var calculatedTotal = calculated * persons;
    var propCredit = Math.floor(propCreditPer) * persons;
    var creditTotal = creditAmount * persons;

    return {
      year: year,
      liable: liable,
      joint: joint,
      share: share,
      threshold: threshold,
      deduction: deduction,
      ratio: ratio,
      taxable: taxable,
      tableKey: tableKey,
      calculated: calculatedTotal,
      propCredit: propCredit,
      propCreditApplied: propCreditAppliedPer * persons,
      ageRate: ageRate,
      periodRate: periodRate,
      creditRate: creditRate,
      creditAmount: creditTotal,
      creditCap: creditCap * persons,
      tax: tax,
      agri: agri,
      total: tax + agri
    };
  }

  /* ================================================================
   * 3. 지역가입자 건강보험료 (국민건강보험법 §69·§71·§73, 시행령 §41·§42·§44)
   * ================================================================ */
  var HEALTH = {
    rate: 0.0719,              // 2026년 건강보험료율
    pointValue: 211.5,         // 재산 점수당 금액
    careRate: 0.009448,        // 노인장기요양보험료율(2026, 소득 대비) — 연도별 값은 CARE_RATE
    propertyDeduction: EOK,    // 재산 기본공제 1억 원
    minMonthly: 20160,
    maxMonthly: 4591740
  };

  // 소득 대비 장기요양보험료율 (연도별)
  //  2026: 0.9448% (건보료 대비 약 13.14%)
  //  2027: 0.9994% (건보료 대비 13.90%) — 2026-10-30 제5차 장기요양위원회 의결
  //  2027년 건강보험료율 7.19%·점수당 211.5원은 2026-09-08 건정심에서 동결 결정
  //  월 보험료 상·하한(minMonthly·maxMonthly)은 2026년 고시값 — 2027년 고시 후 갱신
  var CARE_RATE = { 2026: 0.009448, 2027: 0.009994 };

  // 재산등급별 점수 (시행령 별표4) — [등급 상한(만원), 점수]
  var PROPERTY_POINTS = [
    [450, 22], [900, 44], [1350, 66], [1800, 97], [2250, 122], [2700, 146],
    [3150, 171], [3600, 195], [4050, 219], [4500, 244], [5020, 268], [5590, 294],
    [6220, 320], [6930, 344], [7710, 365], [8590, 386], [9570, 412], [10700, 439],
    [11900, 465], [13300, 490], [14800, 516], [16400, 535], [18300, 559], [20400, 586],
    [22700, 611], [25300, 637], [28100, 659], [31300, 681], [34900, 706], [38800, 731],
    [43200, 757], [48100, 785], [53600, 812], [59700, 841], [66500, 881], [74000, 921],
    [82400, 961], [91800, 1001], [103000, 1041], [114000, 1091], [127000, 1141], [142000, 1191],
    [158000, 1241], [176000, 1291], [196000, 1341], [218000, 1391], [242000, 1451], [270000, 1511],
    [300000, 1571], [330000, 1641], [363000, 1711], [399300, 1781], [439230, 1851], [483153, 1921],
    [531468, 1991], [584615, 2061], [643077, 2131], [707385, 2201], [778124, 2271], [Infinity, 2341]
  ];

  function pointsForProperty(value) {
    if (value <= 0) return 0;
    var man = value / MAN;
    for (var i = 0; i < PROPERTY_POINTS.length; i++) {
      if (man <= PROPERTY_POINTS[i][0]) return PROPERTY_POINTS[i][1];
    }
    return PROPERTY_POINTS[PROPERTY_POINTS.length - 1][1];
  }

  /**
   * 지역가입자 건강보험료(월)
   * @param {number} propertyBase 재산세 과세표준 합계(원)
   * @param {number} income 세대 연간 소득(원)
   * @param {number} incomeEval 소득 평가율(1 또는 0.5)
   * @param {number} [year] 2026|2027 (생략 시 2026)
   */
  function healthPremium(propertyBase, income, incomeEval, year) {
    var careRate = CARE_RATE[year] || HEALTH.careRate;
    var afterDeduction = Math.max(0, propertyBase - HEALTH.propertyDeduction);
    var points = pointsForProperty(afterDeduction);
    var propertyPart = Math.floor(points * HEALTH.pointValue);

    var incomeMonthly = Math.floor(Math.max(0, income) * (incomeEval || 1) / 12);
    var incomePart = Math.floor(incomeMonthly * HEALTH.rate);

    var raw = incomePart + propertyPart;
    var premium = Math.floor(raw / 10) * 10;
    if (premium < HEALTH.minMonthly) premium = HEALTH.minMonthly;
    if (premium > HEALTH.maxMonthly) premium = HEALTH.maxMonthly;

    var care = Math.floor(premium * careRate / HEALTH.rate);

    return {
      propertyBase: propertyBase,
      afterDeduction: afterDeduction,
      points: points,
      propertyPart: propertyPart,
      incomeMonthly: incomeMonthly,
      incomePart: incomePart,
      premium: premium,
      care: care,
      careRate: careRate,
      monthlyTotal: premium + care,
      yearlyTotal: (premium + care) * 12
    };
  }

  /* ================================================================
   * 4. 피부양자 판정 (국민건강보험법 시행규칙 §2, 별표1의2)
   * ================================================================ */
  var DEP = {
    incomeLimit: 20000000,        // 소득 합계 연 2,000만 원
    propertyLimit: 540000000,     // 재산 과세표준 5억 4천만 원
    propertyUpperLimit: 900000000,// 5.4억 초과 9억 이하 구간
    incomeStrict: 10000000        // 그 구간에서는 연 소득 1,000만 원 이하
  };

  function dependentStatus(income, propertyBase) {
    var reasons = [];
    var eligible = true;

    if (income > DEP.incomeLimit) {
      eligible = false;
      reasons.push('소득 합계가 연 2,000만 원을 넘습니다.');
    }
    if (propertyBase > DEP.propertyUpperLimit) {
      eligible = false;
      reasons.push('재산세 과세표준 합계가 9억 원을 넘어 재산요건을 충족하지 못합니다.');
    } else if (propertyBase > DEP.propertyLimit) {
      if (income > DEP.incomeStrict) {
        eligible = false;
        reasons.push('재산세 과세표준 합계가 5억 4천만 원을 넘는 경우에는 연 소득 1,000만 원 이하여야 하는데, ' +
          (income / MAN).toLocaleString('ko-KR') + '만 원입니다.');
      } else {
        reasons.push('재산세 과세표준 합계가 5억 4천만 원을 넘지만 연 소득이 1,000만 원 이하이므로 재산요건을 충족합니다.');
      }
    } else {
      reasons.push('재산세 과세표준 합계가 5억 4천만 원 이하입니다.');
    }
    if (eligible && reasons.length === 0) reasons.push('소득·재산 요건을 모두 충족합니다.');

    return {
      eligible: eligible,
      status: eligible ? '유지' : '탈락',
      reasons: reasons
    };
  }

  /* ================================================================
   * 5. 종합 계산
   * ================================================================ */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    var n = parseFloat(String(v == null ? '' : v).replace(/[,\s원]/g, ''));
    return isFinite(n) ? n : 0;
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }

  function normalize(raw) {
    var count = num(raw.houseCount);
    count = count >= 3 ? 3 : (count === 2 ? 2 : 1);
    var holdYears = clamp(num(raw.holdYears), 0, 80);
    var resideYears = clamp(num(raw.resideYears), 0, 80);
    if (resideYears > holdYears) resideYears = holdYears;
    return {
      pubPrice: Math.max(0, num(raw.pubPrice)),
      houseCount: count,
      isSingle: count === 1 ? raw.isSingle !== false : false,
      reside: raw.reside === true,
      joint: count === 1 ? raw.joint === true : false,
      age: clamp(num(raw.age), 0, 120),
      holdYears: holdYears,
      resideYears: resideYears,
      income: Math.max(0, num(raw.income)),
      incomeEval: num(raw.incomeEval) === 0.5 ? 0.5 : 1,
      special2027: raw.special2027 === 'end' ? 'end' : 'keep'
    };
  }

  function computeScenario(input, year, keepSpecial) {
    var prop = propertyTax(input.pubPrice, input.isSingle, keepSpecial);
    var hold = holdingTax({
      year: year,
      pubPrice: input.pubPrice,
      houseCount: input.houseCount,
      isSingle: input.isSingle,
      reside: input.reside,
      joint: input.joint,
      age: input.age,
      holdYears: input.holdYears,
      resideYears: input.resideYears,
      propMainTax: prop.main
    });
    var health = healthPremium(prop.base, input.income, input.incomeEval, year);
    var dependent = dependentStatus(input.income, prop.base);
    var regionalTotal = prop.total + hold.total + health.yearlyTotal;
    var dependentTotal = prop.total + hold.total;
    return {
      year: year,
      keepSpecial: keepSpecial,
      property: prop,
      holding: hold,
      health: health,
      dependent: dependent,
      regionalTotal: regionalTotal,
      dependentTotal: dependentTotal
    };
  }

  function compute(raw) {
    var input = normalize(raw || {});
    var y2026 = computeScenario(input, 2026, true);
    var y2027keep = computeScenario(input, 2027, true);
    var y2027end = computeScenario(input, 2027, false);
    var chosen = input.special2027 === 'end' ? y2027end : y2027keep;

    return {
      input: input,
      y2026: y2026,
      y2027: chosen,
      y2027keep: y2027keep,
      y2027end: y2027end,
      scenarioDiff: y2027end.regionalTotal - y2027keep.regionalTotal,
      diffRegional: chosen.regionalTotal - y2026.regionalTotal,
      diffDependent: chosen.dependentTotal - y2026.dependentTotal
    };
  }

  return {
    EOK: EOK,
    MAN: MAN,
    PROP_BRACKETS: PROP_BRACKETS,
    RATIO_1HH: RATIO_1HH,
    RATIO_STANDARD: RATIO_STANDARD,
    SPECIAL_RATE_PUB_LIMIT: SPECIAL_RATE_PUB_LIMIT,
    CITY_AREA_RATE: CITY_AREA_RATE,
    EDU_RATE: EDU_RATE,
    JB_TABLE: JB_TABLE,
    JB_RATIO: JB_RATIO,
    AGRI_RATE: AGRI_RATE,
    HEALTH: HEALTH,
    CARE_RATE: CARE_RATE,
    PROPERTY_POINTS: PROPERTY_POINTS,
    DEP: DEP,
    buildBands: buildBands,
    bracketTax: bracketTax,
    propertyTax: propertyTax,
    holdingTax: holdingTax,
    pointsForProperty: pointsForProperty,
    healthPremium: healthPremium,
    dependentStatus: dependentStatus,
    ageCreditRate: ageCreditRate,
    periodCreditRate: periodCreditRate,
    periodCreditRate2027: periodCreditRate2027,
    compute: compute
  };
});
