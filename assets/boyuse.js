/*
 * 2027 보유세 3종 계산기 — 화면 조작
 * 계산은 assets/boyuse-core.js 의 순수 함수가 담당하고,
 * 이 파일은 입력 파싱·검증·결과 렌더링만 한다. 서버 전송은 없다.
 */
(function () {
  'use strict';

  var core = window.BoyuseCore;
  var form = document.getElementById('boyuse-form');
  if (!core || !form) return;

  var resultsEl = document.getElementById('boyuse-results');
  var cardsEl = document.getElementById('year-cards');
  var tableBody = document.getElementById('compare-body');
  var summaryEl = document.getElementById('summary-line');
  var notesEl = document.getElementById('calc-notes');
  var errorEl = document.getElementById('form-error');

  var moneyFields = ['pubPrice', 'income'];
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

  function pct(r) { return (Math.round(r * 1000) / 10) + '%'; }

  /* ---------- 입력 수집 ---------- */
  function collect() {
    return {
      pubPrice: readMoney('pubPrice'),
      houseCount: Number(document.getElementById('houseCount').value) || 1,
      reside: document.getElementById('reside').value === 'yes',
      joint: document.getElementById('joint').checked,
      age: Number(document.getElementById('age').value) || 0,
      holdYears: Number(document.getElementById('holdYears').value) || 0,
      resideYears: Number(document.getElementById('resideYears').value) || 0,
      income: readMoney('income'),
      incomeEval: Number(document.getElementById('incomeEval').value) || 1,
      special2027: document.getElementById('special2027').value
    };
  }

  function validate(input) {
    if (input.pubPrice <= 0) return '공시가격을 입력해 주세요.';
    if (input.pubPrice > 1000000000000) return '공시가격은 1조 원 이하로 입력해 주세요.';
    if (input.age < 0 || input.age > 120) return '만 나이는 0~120세 사이로 입력해 주세요.';
    if (input.holdYears < 0 || input.holdYears > 80) return '보유기간은 0~80년 사이로 입력해 주세요.';
    if (input.resideYears > input.holdYears) return '거주기간은 보유기간보다 길 수 없습니다.';
    return '';
  }

  /* ---------- 렌더링 ---------- */
  function render(result) {
    var chosen = result.y2027;
    var isEnd = result.input.special2027 === 'end';

    /* --- 요약 --- */
    var diff = result.diffRegional;
    var diffText = diff === 0 ? '차이가 없습니다' :
      (diff > 0 ? '연 ' + won(diff) + '원 늘어납니다' : '연 ' + won(-diff) + '원 줄어듭니다');
    summaryEl.innerHTML =
      '<strong>' + (chosen.property.rateType === 'special' ? '2027년 특례 유지' : '2027년 특례 종료') +
      '</strong> 시나리오에서 2027년 보유 부담(지역가입자 기준)은 <strong>' + won(chosen.regionalTotal) +
      '원</strong>으로, 2026년 ' + won(result.y2026.regionalTotal) + '원보다 ' + diffText + '. ' +
      '같은 해를 특례 ' + (isEnd ? '유지' : '종료') + '로 보면 ' +
      won(isEnd ? result.y2027keep.regionalTotal : result.y2027end.regionalTotal) +
      '원입니다(두 시나리오 차이 ' + won(Math.abs(result.scenarioDiff)) + '원).';

    /* --- 카드 --- */
    cardsEl.innerHTML = [result.y2026, chosen].map(function (r) {
      var is2026 = r.year === 2026;
      var h = r.holding;
      var rows = [
        ['재산세', won(r.property.total) + '원'],
        ['종부세(농특 포함)', h.liable ? won(h.total) + '원' : '0원 (대상 아님)'],
        ['건보료(월)', won(r.health.monthlyTotal) + '원'],
        ['피부양자', r.dependent.status + (r.dependent.eligible ? ' (건보료 0원)' : '')],
        ['피부양자 유지 시 합계', won(r.dependentTotal) + '원']
      ];
      var tag = is2026 ? '2026년' :
        (r.keepSpecial ? '2027년 · 특례 유지' : '2027년 · 특례 종료');
      return '<article class="year-card' + (is2026 ? '' : (r.keepSpecial ? ' year-card--best' : ' year-card--worst')) + '">' +
        '<h3><span>' + tag + '</span></h3>' +
        '<span class="regime">재산세 비율 ' + pct(r.property.ratio) + ' · ' +
          (r.property.rateType === 'special' ? '특례세율' : '표준세율') +
          (h.liable ? ' · 종부세 대상' : ' · 종부세 0원') + '</span>' +
        '<div class="big">' + won(r.regionalTotal) + '원</div>' +
        '<div class="big-sub">연간 합계(지역가입자 기준, 재산세+종부세+건보료 12개월) · ' + describe(r.regionalTotal) + '</div>' +
        '<dl>' + rows.map(function (row) {
          return '<dt>' + row[0] + '</dt><dd>' + row[1] + '</dd>';
        }).join('') + '</dl>' +
        '</article>';
    }).join('');

    /* --- 상세 표 --- */
    var cols = [result.y2026, result.y2027keep, result.y2027end];
    var html = '';
    function group(name) {
      html += '<tr class="group"><th scope="rowgroup" colspan="4">' + name + '</th></tr>';
    }
    function line(label, fn, total, cls) {
      var attr = total ? ' class="total"' : (cls ? ' class="' + cls + '"' : '');
      html += '<tr' + attr + '><th scope="row">' + label + '</th>' +
        cols.map(function (r) { return '<td' + (cls === 'txt-row' ? ' class="txt"' : '') + '>' + fn(r) + '</td>'; }).join('') + '</tr>';
    }

    group('재산세');
    line('공정시장가액비율', function (r) { return pct(r.property.ratio); });
    line('세율 종류', function (r) { return r.property.rateType === 'special' ? '특례세율' : '표준세율'; });
    line('과세표준', function (r) { return won(r.property.base); });
    line('본세', function (r) { return won(r.property.main); });
    line('도시지역분(0.14%)', function (r) { return won(r.property.city); });
    line('지방교육세(본세 20%)', function (r) { return won(r.property.edu); });
    line('재산세 합계', function (r) { return won(r.property.total) + '원'; }, true);
    line('7월 납부', function (r) { return won(r.property.july); });
    line('9월 납부', function (r) { return r.property.oneTime ? '—(7월 일시납)' : won(r.property.september); });

    group('종합부동산세 (농특세 포함)');
    line('납세의무 기준', function (r) { return describe(r.holding.threshold) + (r.holding.joint ? ' (1인당)' : ''); });
    line('기본공제', function (r) { return describe(r.holding.deduction) + (r.holding.joint ? ' (1인당)' : ''); });
    line('공정시장가액비율', function (r) { return pct(r.holding.ratio); });
    line('과세표준', function (r) { return won(r.holding.taxable); });
    line('산출세액', function (r) { return won(r.holding.calculated); });
    line('재산세 본세 공제', function (r) {
      return r.holding.propCreditApplied ? '−' + won(r.holding.propCreditApplied) : '—';
    });
    line('1주택 세액공제', function (r) {
      if (!r.holding.creditAmount) return '—';
      return '−' + won(r.holding.creditAmount) + ' (' + r.holding.creditRate + '%)';
    });
    line('종부세액', function (r) { return won(r.holding.tax); });
    line('농어촌특별세(20%)', function (r) { return won(r.holding.agri); });
    line('종부세 합계', function (r) { return won(r.holding.total) + '원'; }, true);

    group('지역가입자 건강보험료');
    line('재산 과세표준', function (r) { return won(r.health.propertyBase); });
    line('재산 점수(1억 원 공제 후)', function (r) {
      return r.health.points ? r.health.points + '점' : '0점';
    });
    line('재산분(월)', function (r) { return won(r.health.propertyPart); });
    line('소득분(월)', function (r) { return won(r.health.incomePart); });
    line('건강보험료(월)', function (r) { return won(r.health.premium); });
    line('장기요양보험료(월)', function (r) { return won(r.health.care); });
    line('월 합계', function (r) { return won(r.health.monthlyTotal) + '원'; });
    line('연 합계(12개월)', function (r) { return won(r.health.yearlyTotal) + '원'; }, true);

    group('피부양자 · 총액');
    line('피부양자 판정', function (r) { return r.dependent.eligible ? '유지' : '탈락'; });
    line('판정 사유', function (r) { return r.dependent.reasons.join(' '); }, false, 'txt-row');
    line('합계(지역가입자 기준)', function (r) { return won(r.regionalTotal) + '원'; }, true);
    line('합계(피부양자 유지 기준)', function (r) { return won(r.dependentTotal) + '원'; });
    line('2026년 대비 차액', function (r) {
      if (r === result.y2026) return '기준';
      var d = r.regionalTotal - result.y2026.regionalTotal;
      return (d > 0 ? '+' : (d < 0 ? '−' : '')) + won(Math.abs(d)) + '원';
    });

    tableBody.innerHTML = html;

    /* --- 계산 메모 --- */
    var notes = [];
    var input = result.input;
    if (input.houseCount === 1) {
      notes.push('2026년 재산세는 1세대 1주택 특례(공시 3억 이하 43%·6억 이하 44%·6억 초과 45%, 공시 9억 이하 0.05%p 인하)를 적용했습니다.');
    } else {
      notes.push('다주택자는 재산세 공정시장가액비율 60%와 표준세율(0.1~0.4%)을 적용했습니다.');
    }
    notes.push('2027년 재산세 특례는 아직 확정되지 않았습니다. 유지안(의안 2221926)이 통과되지 않으면 비율 60%·표준세율이 적용됩니다.');
    if (isEnd) {
      notes.push('선택한 시나리오(특례 종료)에서는 재산세 과세표준이 커지고, 같은 과세표준을 쓰는 건강보험료 재산분도 함께 올라갑니다.');
    }
    if (input.joint) {
      notes.push('공동명의 1주택은 1인 지분 50%로 각자 계산해 두 사람 몫을 합산했습니다. 2027년 기본공제는 ' +
        (input.reside ? '9억 원' : '6억 원') + ', 납세의무 기준은 1인당 9억 원입니다.');
      notes.push('공동명의는 부부 각자의 나이·보유·거주기간이 같다고 보고, 1세대 1주택 세액공제는 적용하지 않았습니다. 실제로는 신청에 따라 두 계산 방식 중 적은 세액으로 결정될 수 있습니다(§10의2).');
    } else if (input.houseCount === 1) {
      notes.push(input.reside
        ? '2027년 종부세는 실거주 1세대 1주택으로 보고 기본공제 14억 원, 납세의무 기준 14억 원을 적용했습니다.'
        : '2027년 종부세는 비거주 1세대 1주택으로 보고 기본공제 12억 원, 납세의무 기준 14억 원을 적용했습니다.');
    } else {
      notes.push('2주택 이상은 2027년 기본공제를 4억 원(거주주택 가액 비율 0으로 가정)으로 계산했습니다. 실제로는 거주주택 비율에 따라 최대 9억 원까지 공제됩니다.');
    }
    notes.push('2027년 종부세 공정시장가액비율은 법정 하한 70%를 가정했습니다. 실제 비율은 시행령으로 정해집니다(70~100%).');
    notes.push('종부세는 산출세액에서 재산세 본세를 먼저 공제하고, 1세대 1주택 세액공제(공제율 합계 80%, 2027년은 금액 800만 원 한도)를 적용했습니다.');
    if (result.y2026.holding.liable && result.y2026.holding.tax === 0) {
      notes.push('2026년은 재산세 본세 공제만으로 종부세액이 0원이 되었습니다. 재산세가 오르면 종부세는 그만큼 줄어드는 구조입니다.');
    } else if (result.y2027.holding.liable && result.y2027.holding.tax === 0) {
      notes.push('2027년은 재산세 본세 공제만으로 종부세액이 0원이 되었습니다.');
    }
    if (input.income > 0) {
      notes.push('건강보험료 소득분은 연 소득의 ' + (input.incomeEval === 0.5 ? '50%(근로·연금)' : '100%') +
        '를 소득월액으로 나누어 반영했습니다. 1~10월분은 전전년도, 11~12월분은 전년도 소득 자료가 쓰입니다.');
    }
    if (result.y2026.dependent.eligible) {
      notes.push('피부양자로 유지되면 건강보험료는 0원입니다. 지역가입자로 전환되면 위 금액을 냅니다.');
    } else {
      notes.push('피부양자 요건을 충족하지 못해 지역가입자 보험료를 합계에 넣었습니다. 자격 판정은 공단 심사 사항입니다.');
    }
    notes.push('2026년과 2027년의 공시가격이 같다고 가정했습니다. 공시가격이 오르면 재산세·종부세·건강보험료가 함께 늘어납니다.');
    notes.push('건강보험료 재산분은 6월 1일 재산세 과세자료가 그해 11월부터 다음 연도 10월까지 반영됩니다. 이 계산은 해당 연도 과세표준을 그해 12개월에 적용했으므로, 제도가 바뀐 직후에는 실제 고지에 시차가 생길 수 있습니다.');
    notes.push('재산 과세표준은 입력한 주택 기준입니다. 토지·건축물 등 다른 재산이 있으면 건강보험료 재산분과 피부양자 판정이 달라집니다.');
    notes.push('재산세 세부담상한·과세표준상한제, 지역자원시설세(소방분), 종부세 세부담상한, 특례주택·감면은 반영하지 않았습니다.');
    notesEl.innerHTML = notes.map(function (n) { return '<li>' + n + '</li>'; }).join('');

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
    var result = core.compute(input);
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

  var sampleBtn = document.getElementById('fill-sample');
  if (sampleBtn) {
    sampleBtn.addEventListener('click', function () {
      document.getElementById('pubPrice').value = Number(900000000).toLocaleString('ko-KR');
      updateMoneyHint(document.getElementById('pubPrice'));
      document.getElementById('income').value = Number(24000000).toLocaleString('ko-KR');
      updateMoneyHint(document.getElementById('income'));
      document.getElementById('houseCount').value = '1';
      document.getElementById('reside').value = 'yes';
      document.getElementById('joint').checked = false;
      document.getElementById('age').value = '65';
      document.getElementById('holdYears').value = '15';
      document.getElementById('resideYears').value = '10';
      document.getElementById('incomeEval').value = '0.5';
      document.getElementById('special2027').value = 'end';
      form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
    });
  }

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
    var chosen = r.y2027;
    var keep = i.special2027 === 'keep';
    var otherTotal = keep ? r.y2027end.regionalTotal : r.y2027keep.regionalTotal;
    var diff = r.diffRegional;
    var houseLabel = i.houseCount >= 3 ? '3주택 이상' : i.houseCount + '주택';
    var lines = [];
    lines.push('[하우징택스] 2027 보유세 3종 계산기 — 재산세·종부세·지역가입자 건강보험료');
    lines.push('공시가격 ' + describe(i.pubPrice) + ' · ' + houseLabel + ' · ' + (i.reside ? '실거주' : '비거주') +
      (i.joint ? ' · 부부 공동명의' : ''));
    lines.push('만 ' + i.age + '세 · 보유 ' + i.holdYears + '년 · 거주 ' + i.resideYears + '년 · 세대 연간 소득 ' + describe(i.income));
    lines.push('2026년 연간 합계 ' + won(r.y2026.regionalTotal) + '원');
    lines.push('2027년(' + (keep ? '특례 유지' : '특례 종료') + ') 연간 합계 ' + won(chosen.regionalTotal) + '원 — 2026년 대비 ' +
      (diff === 0 ? '차이 없음' : (diff > 0 ? '연 ' + won(diff) + '원 증가' : '연 ' + won(-diff) + '원 감소')));
    lines.push('같은 해 ' + (keep ? '특례 종료' : '특례 유지') + ' 시나리오 ' + won(otherTotal) + '원 (두 시나리오 차이 ' + won(Math.abs(r.scenarioDiff)) + '원)');
    lines.push('2027년 ' + (keep ? '특례 유지' : '특례 종료') + ' 기준 재산세 ' + won(chosen.property.total) + '원 · 종부세(농특세 포함) ' +
      won(chosen.holding.total) + '원 · 지역가입자 건보료 월 ' + won(chosen.health.monthlyTotal) + '원 · 피부양자 ' +
      (chosen.dependent.eligible ? '유지(건보료 0원)' : '탈락'));
    lines.push('※ 입력한 가정에 따른 참고용 모의 계산. 2027년 재산세 1주택 특례는 미확정이며, 법적·세무적 효력이 없습니다.');
    lines.push('https://tax.songha85.com/boyuse/');
    return lines.join('\n');
  }

  function showCopyStatus(msg, isError) {
    if (!copyStatus) return;
    copyStatus.textContent = msg;
    copyStatus.hidden = false;
    copyStatus.className = isError ? 'copy-status copy-status--error' : 'copy-status';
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
      if (!text) { showCopyStatus('먼저 2026년·2027년을 계산해 주세요.', true); return; }
      copyText(text,
        function () { showCopyStatus('복사되었습니다.'); },
        function () { showCopyStatus('복사하지 못했습니다. 결과 영역을 선택해 복사해 주세요.', true); });
    });
  }

  /* 공동명의는 1주택일 때만 의미가 있다 */
  var houseCount = document.getElementById('houseCount');
  var joint = document.getElementById('joint');
  function syncJoint() {
    var isSingle = houseCount.value === '1';
    joint.disabled = !isSingle;
    if (!isSingle) joint.checked = false;
    joint.closest('.checkline').style.opacity = isSingle ? '1' : '.55';
  }
  if (houseCount) { houseCount.addEventListener('change', syncJoint); syncJoint(); }
})();
