/*
 * 양도 시점 비교기 — 화면 조작
 * 계산은 assets/yangdo-core.js 의 순수 함수가 담당하고,
 * 이 파일은 입력 파싱·검증·결과 렌더링만 한다. 서버 전송은 없다.
 */
(function () {
  'use strict';

  var core = window.YangdoCore;
  var form = document.getElementById('yangdo-form');
  if (!core || !form) return;

  var resultsEl = document.getElementById('yangdo-results');
  var cardsEl = document.getElementById('year-cards');
  var tableBody = document.getElementById('compare-body');
  var summaryEl = document.getElementById('summary-line');
  var notesEl = document.getElementById('calc-notes');
  var errorEl = document.getElementById('form-error');

  var moneyFields = ['salePrice', 'acquisitionPrice', 'expenses'];
  var won = function (n) { return Math.round(n).toLocaleString('ko-KR'); };
  var lastInput = null;
  var lastResult = null;

  /* ---------- 금액 입력: 콤마 자동 ---------- */
  moneyFields.forEach(function (id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('input', function () {
      var digits = el.value.replace(/[^0-9]/g, '').slice(0, 15);
      el.value = digits ? Number(digits).toLocaleString('ko-KR') : '';
      updateMoneyHint(el);
    });
    el.addEventListener('focus', function () { el.select(); });
  });

  function readMoney(id) {
    var el = document.getElementById(id);
    if (!el) return 0;
    return Number((el.value || '').replace(/[^0-9]/g, '')) || 0;
  }

  function updateMoneyHint(el) {
    var hint = document.querySelector('[data-money-hint="' + el.id + '"]');
    if (!hint) return;
    var v = Number((el.value || '').replace(/[^0-9]/g, '')) || 0;
    hint.textContent = v > 0 ? '= ' + describe(v) : '';
  }

  /* 억/만 단위 요약 */
  function describe(n) {
    if (n <= 0) return '0원';
    if (n >= 100000000) {
      var eok = Math.floor(n / 100000000);
      var man = Math.round((n % 100000000) / 10000);
      return man ? '약 ' + eok.toLocaleString('ko-KR') + '억 ' + man.toLocaleString('ko-KR') + '만 원'
                 : '약 ' + eok.toLocaleString('ko-KR') + '억 원';
    }
    if (n >= 10000) return '약 ' + Math.round(n / 10000).toLocaleString('ko-KR') + '만 원';
    return n.toLocaleString('ko-KR') + '원';
  }

  /* ---------- 입력 수집 ---------- */
  function collect() {
    return {
      salePrice: readMoney('salePrice'),
      acquisitionPrice: readMoney('acquisitionPrice'),
      expenses: readMoney('expenses'),
      holdingYears: Number(document.getElementById('holdingYears').value) || 0,
      residenceYears: Number(document.getElementById('residenceYears').value) || 0,
      houseCount: Number(document.getElementById('houseCount').value) || 1,
      adjustedArea: document.getElementById('adjustedArea').checked,
      exemptEligible: document.getElementById('exemptEligible').checked,
      age60: document.getElementById('age60').checked,
      relocation: document.getElementById('relocation').checked
    };
  }

  function validate(input) {
    if (input.salePrice <= 0) return '예상 양도가액을 입력해 주세요.';
    if (input.acquisitionPrice <= 0) return '취득가액을 입력해 주세요.';
    if (input.holdingYears < 0 || input.holdingYears > 80) return '보유기간은 0~80년 사이로 입력해 주세요.';
    if (input.residenceYears > input.holdingYears) return '거주기간은 보유기간보다 길 수 없습니다.';
    return '';
  }

  /* ---------- 렌더링 ---------- */
  function render(result) {
    var y = {};
    result.years.forEach(function (r) { y[r.year] = r; });
    var years = result.years;

    /* 요약 */
    if (result.allExempt) {
      summaryEl.innerHTML = '<strong>세 시점 모두 양도소득세가 0원</strong>입니다. 1세대 1주택 비과세 요건을 갖추고 양도가액이 12억 원 이하인 경우로 계산되었습니다.';
    } else {
      var cheapest = y[result.cheapestYear];
      var text = '입력한 가정을 그대로 두면 총 세액(지방소득세 포함)은 <strong>' +
        cheapest.year + '년 ' + won(cheapest.total) + '원</strong>으로 가장 낮고, ' +
        result.mostExpensiveYear + '년 ' + won(y[result.mostExpensiveYear].total) + '원과는 <strong>' +
        won(result.spread) + '원</strong> 차이가 납니다. 세 시점의 집값·보유기간이 같다고 가정한 결과이며, 매도 시점에 대한 권유가 아닙니다.';
      summaryEl.innerHTML = text;
    }

    /* 연도 카드 */
    cardsEl.innerHTML = years.map(function (r) {
      var cls = 'year-card';
      if (!result.allExempt) {
        if (r.year === result.cheapestYear) cls += ' year-card--best';
        if (r.year === result.mostExpensiveYear && result.spread > 0) cls += ' year-card--worst';
      }
      var diffCls = r.diffFrom2027 > 0 ? 'diff--plus' : (r.diffFrom2027 < 0 ? 'diff--minus' : 'diff--zero');
      var diffText = r.year === 2027 ? '기준' :
        (r.diffFrom2027 === 0 ? '2027년과 같음' :
          (r.diffFrom2027 > 0 ? '+' : '−') + won(Math.abs(r.diffFrom2027)) + '원');
      var rows = [
        ['과세대상 양도차익', won(r.taxableGain) + '원'],
        ['공제율', r.deductionRate + '%'],
        ['공제액', won(r.deduction) + '원'],
        ['기본공제', won(r.basicApplied) + '원'],
        ['과세표준', won(r.taxBase) + '원'],
        ['적용세율', r.rateLabel || '—'],
        ['산출세액', won(r.calculatedTax) + '원'],
        ['감면', r.reduction ? '−' + won(r.reduction) + '원' : '—'],
        ['양도소득세', won(r.incomeTax) + '원'],
        ['지방소득세', won(r.localTax) + '원']
      ];
      return '<article class="' + cls + '">' +
        '<h3><span>' + r.year + '년 양도</span><span class="diff ' + diffCls + '">' + diffText + '</span></h3>' +
        '<span class="regime">' + r.regime + '</span>' +
        '<div class="big">' + won(r.total) + '원</div>' +
        '<div class="big-sub">' + describe(r.total) + ' · 양도소득세 ' + won(r.incomeTax) + '원</div>' +
        '<dl>' + rows.map(function (row) {
          return '<dt>' + row[0] + '</dt><dd>' + row[1] + '</dd>';
        }).join('') + '</dl>' +
        '</article>';
    }).join('');

    /* 비교 표 */
    var lines = [
      ['양도가액', function (r) { return won(r.salePrice); }],
      ['양도차익', function (r) { return won(r.grossGain); }],
      ['12억 초과 과세비율', function (r) { return r.taxableRatio === 1 ? '전액 과세' : (Math.round(r.taxableRatio * 1000) / 10 + '%'); }],
      ['과세대상 양도차익', function (r) { return won(r.taxableGain); }],
      ['장기보유·거주 공제율', function (r) { return r.deductionRate + '%' + (r.isSingleHomeOwner && r.year < 2029 ? ' (보유 ' + r.holdRate + '% + 거주 ' + r.resRate + '%)' : ''); }],
      ['공제액', function (r) { return won(r.deduction); }],
      ['기본공제', function (r) { return won(r.basicApplied); }],
      ['과세표준', function (r) { return won(r.taxBase); }],
      ['중과 가산', function (r) { return r.surcharge ? '+' + r.surcharge + '%p' : '—'; }],
      ['산출세액', function (r) { return won(r.calculatedTax); }],
      ['감면', function (r) { return r.reduction ? '−' + won(r.reduction) : '—'; }],
      ['양도소득세', function (r) { return won(r.incomeTax); }],
      ['지방소득세(10%)', function (r) { return won(r.localTax); }]
    ];
    tableBody.innerHTML = lines.map(function (line) {
      var isTotal = line[0] === '양도소득세' || line[0] === '지방소득세(10%)';
      return '<tr' + (isTotal ? ' class="total"' : '') + '><th scope="row">' + line[0] + '</th>' +
        years.map(function (r) { return '<td>' + line[1](r) + '</td>'; }).join('') + '</tr>';
    }).join('') +
      '<tr class="total"><th scope="row">총 세액(지방세 포함)</th>' +
      years.map(function (r) { return '<td>' + won(r.total) + '원</td>'; }).join('') + '</tr>';

    /* 계산 메모 — 같은 내용은 연도를 묶어 한 번만 표시 */
    var grouped = {};
    years.forEach(function (r) {
      r.notes.forEach(function (n) {
        (grouped[n] = grouped[n] || []).push(r.year);
      });
    });
    notesEl.innerHTML = Object.keys(grouped).map(function (n) {
      return '<li>' + grouped[n].join('·') + '년 · ' + n + '</li>';
    }).join('') || '<li>특별히 적용된 예외 없이 기본 규칙으로 계산되었습니다.</li>';

    resultsEl.hidden = false;
    resultsEl.setAttribute('aria-hidden', 'false');
  }

  /* ---------- 이벤트 ---------- */
  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var input = collect();
    var err = validate(input);
    if (err) {
      errorEl.textContent = err;
      errorEl.hidden = false;
      return;
    }
    errorEl.hidden = true;
    errorEl.textContent = '';
    var result = core.computeAll(input);
    lastInput = input;
    lastResult = result;
    render(result);
    if (window.matchMedia('(max-width: 720px)').matches) {
      resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  });

  form.addEventListener('reset', function () {
    setTimeout(function () {
      moneyFields.forEach(function (id) {
        var el = document.getElementById(id);
        if (el) { el.value = ''; updateMoneyHint(el); }
      });
      errorEl.hidden = true;
      resultsEl.hidden = true;
      resultsEl.setAttribute('aria-hidden', 'true');
      lastInput = null;
      lastResult = null;
      if (copyStatus) copyStatus.hidden = true;
    }, 0);
  });

  /* 예제 값 채우기 */
  var sampleBtn = document.getElementById('fill-sample');
  if (sampleBtn) {
    sampleBtn.addEventListener('click', function () {
      var sample = {
        salePrice: 1500000000,
        acquisitionPrice: 800000000,
        expenses: 20000000,
        holdingYears: 15,
        residenceYears: 5,
        houseCount: 1,
        adjustedArea: false,
        exemptEligible: true,
        age60: false,
        relocation: false
      };
      moneyFields.forEach(function (id) {
        var el = document.getElementById(id);
        el.value = sample[id] ? Number(sample[id]).toLocaleString('ko-KR') : '';
        updateMoneyHint(el);
      });
      document.getElementById('holdingYears').value = sample.holdingYears;
      document.getElementById('residenceYears').value = sample.residenceYears;
      document.getElementById('houseCount').value = sample.houseCount;
      document.getElementById('adjustedArea').checked = sample.adjustedArea;
      document.getElementById('exemptEligible').checked = sample.exemptEligible;
      document.getElementById('age60').checked = sample.age60;
      document.getElementById('relocation').checked = sample.relocation;
      form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
    });
  }

  /* 결과 인쇄(PDF 저장) */
  var printBtn = document.getElementById('print-result');
  if (printBtn) {
    printBtn.addEventListener('click', function () {
      if (typeof window.print === 'function') window.print();
    });
  }

  /* ---------- 결과 요약 복사 ---------- */
  var copyBtn = document.getElementById('copy-result');
  var copyStatus = document.getElementById('copy-status');

  function summaryText() {
    if (!lastResult || !lastInput) return '';
    var r = lastResult;
    var i = lastInput;
    var y = {};
    r.years.forEach(function (x) { y[x.year] = x; });
    var houseLabel = i.houseCount >= 3 ? '3주택 이상' : i.houseCount + '주택';
    var lines = [];
    lines.push('[하우징택스] 양도 시점 비교기 — 2027·2028·2029년 양도소득세 비교');
    lines.push('양도가액 ' + describe(i.salePrice) + ' · 취득가액 ' + describe(i.acquisitionPrice) + ' · 필요경비 ' + describe(i.expenses));
    lines.push('보유 ' + i.holdingYears + '년 · 거주 ' + i.residenceYears + '년 · ' + houseLabel +
      (i.adjustedArea ? ' · 조정대상지역' : '') + (i.exemptEligible ? ' · 1세대 1주택 비과세 요건 충족' : ''));
    r.years.forEach(function (x) {
      lines.push(x.year + '년 양도 ' + won(x.total) + '원 (지방소득세 포함)');
    });
    if (r.allExempt) {
      lines.push('→ 세 시점 모두 양도소득세 0원 (1세대 1주택 비과세 요건 + 양도가액 12억 원 이하)');
    } else {
      lines.push('→ 가장 낮은 시점 ' + r.cheapestYear + '년 ' + won(y[r.cheapestYear].total) + '원, ' +
        r.mostExpensiveYear + '년과 ' + won(r.spread) + '원 차이');
    }
    lines.push('※ 입력한 가정에 따른 참고용 모의 계산. 법적·세무적 효력이 없으며 매도 시점을 권유하지 않습니다.');
    lines.push('https://tax.songha85.com/yangdo/');
    return lines.join('\n');
  }

  function showCopyStatus(msg, isError) {
    if (!copyStatus) return;
    copyStatus.textContent = msg;
    copyStatus.hidden = false;
    if (isError) { copyStatus.className = 'copy-status copy-status--error'; }
    else { copyStatus.className = 'copy-status'; }
    if (typeof setTimeout === 'function') {
      setTimeout(function () { copyStatus.hidden = true; }, 4000);
    }
  }

  function copyText(text, onOk, onFail) {
    var fallback = function () {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        var done = document.execCommand && document.execCommand('copy');
        document.body.removeChild(ta);
        if (done) onOk(); else onFail();
      } catch (e) { onFail(); }
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(onOk, fallback);
        return;
      }
    } catch (e) { /* 아래 fallback 로 진행 */ }
    fallback();
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', function () {
      var text = summaryText();
      if (!text) { showCopyStatus('먼저 세 시점을 계산해 주세요.', true); return; }
      copyText(text,
        function () { showCopyStatus('복사되었습니다.'); },
        function () { showCopyStatus('복사하지 못했습니다. 결과 영역을 선택해 복사해 주세요.', true); });
    });
  }

  /* 이주 감면 체크는 만 60세 이상일 때만 의미가 있다 */
  var age60 = document.getElementById('age60');
  var relocation = document.getElementById('relocation');
  function syncRelocation() {
    relocation.disabled = !age60.checked;
    if (!age60.checked) relocation.checked = false;
    document.getElementById('relocation-wrap').style.opacity = age60.checked ? '1' : '.55';
  }
  if (age60) { age60.addEventListener('change', syncRelocation); syncRelocation(); }
})();
