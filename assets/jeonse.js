/*
 * 전월세 갱신·전환 법정상한 판정기 — 화면 조작
 * 계산은 assets/jeonse-core.js 의 순수 함수가 담당하고,
 * 이 파일은 입력 파싱·검증·결과 렌더링만 한다. 서버 전송은 없다.
 */
(function () {
  'use strict';

  var core = window.JeonseCore;
  var form = document.getElementById('jeonse-form');
  if (!core || !form) return;

  var resultsEl = document.getElementById('jeonse-results');
  var cardsEl = document.getElementById('verdict-cards');
  var detailBody = document.getElementById('detail-body');
  var summaryEl = document.getElementById('summary-line');
  var notesEl = document.getElementById('calc-notes');
  var errorEl = document.getElementById('form-error');

  var moneyFields = ['oldDeposit', 'oldMonthly', 'newDeposit', 'newMonthly'];
  var won = function (n) { return Math.round(n).toLocaleString('ko-KR'); };
  var lastInput = null;
  var lastResult = null;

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

  function rateText(r) { return core.fmtRate(r); }

  function collect() {
    return {
      contractDate: document.getElementById('contractDate').value,
      expiryDate: document.getElementById('expiryDate').value,
      region: document.getElementById('region').value,
      isRenewal: document.getElementById('isRenewal').checked,
      oldDeposit: readMoney('oldDeposit'),
      oldMonthly: readMoney('oldMonthly'),
      newDeposit: readMoney('newDeposit'),
      newMonthly: readMoney('newMonthly')
    };
  }

  function validate(input) {
    if (!core.parseDate(input.contractDate)) return '계약(갱신)일을 입력해 주세요.';
    if (input.oldDeposit <= 0 && input.oldMonthly <= 0) return '기존 보증금 또는 월세를 입력해 주세요.';
    if (input.newDeposit <= 0 && input.newMonthly <= 0) return '신규 보증금 또는 월세를 입력해 주세요.';
    if (input.expiryDate && core.parseDate(input.expiryDate)) {
      if (core.parseDate(input.expiryDate) < core.parseDate(input.contractDate)) {
        return '기존 계약 만료일은 계약일 이후여야 합니다.';
      }
    }
    return '';
  }

  var STATUS_LABEL = {
    within: '법정 상한 이내',
    over: '법정 상한 초과',
    reverse: '월세→보증금 전환',
    na: '적용 대상 아님(신규 계약)'
  };

  function render(r) {
    var over = r.status === 'over';

    summaryEl.innerHTML = r.status === 'na'
      ? '신규 계약으로 계산했습니다. <strong>' + r.headline + '</strong>'
      : '<strong>' + r.headline + '</strong> ' +
        '계약일 ' + r.input.contractDate + '의 기준금리는 연 ' + r.baseRate.rate.toFixed(2) + '%' +
        '(' + r.baseRate.since + ' 공시분)이고, 법정 전환율 상한은 <strong>연 ' + r.upper + '%</strong>입니다.' +
        (r.conversion.applies
          ? ' 실제 전환율은 <strong>' + rateText(r.conversion.actualRate) + '</strong>입니다.'
          : ' 이번 조건은 보증금을 줄이지 않아 전환율 규정 대신 5% 증액 상한으로 판정했습니다.');

    /* --- 카드 3개 --- */
    var gapValue = r.conversion.rateGap === null ? null : Math.round(r.conversion.rateGap * 100) / 100;
    var gapText = gapValue === null ? '—' : (gapValue > 0 ? '+' + gapValue + '%p' : gapValue + '%p');
    var cards = [
      {
        tag: '법정 전환율 상한',
        regime: '한국은행 기준금리 + 연 2% (시행령 §9)',
        big: '연 ' + r.upper + '%',
        sub: '기준금리 연 ' + r.baseRate.rate.toFixed(2) + '% · ' + r.baseRate.since + '부터',
        rows: [['적용 지역', r.region || '—'], ['계약일', r.input.contractDate], ['5% 증액 상한', r.increaseCap + '%']],
        cls: ''
      },
      {
        tag: '실제 전환율',
        regime: r.conversion.applies ? '줄어든 보증금에 대한 연이율' : '전환 없음(보증금 유지)',
        big: r.conversion.applies ? rateText(r.conversion.actualRate) : '—',
        sub: r.conversion.applies
          ? '전환금액 ' + won(r.conversion.amount) + '원 · 월세 증가 ' + won(r.conversion.addedMonthly) + '원'
          : '보증금을 월세로 돌린 금액이 없습니다.',
        rows: [['상한 대비', gapText], ['허용 최대 월세', won(r.conversion.maxMonthly) + '원']],
        cls: over ? ' year-card--worst' : (r.status === 'within' ? ' year-card--best' : '')
      },
      {
        tag: over ? '초과 월세' : '판정',
        regime: STATUS_LABEL[r.status],
        big: over ? won(r.over.monthly) + '원' : STATUS_LABEL[r.status],
        sub: over ? '연간 ' + won(r.over.yearly) + '원' : '법정 상한을 넘는 금액이 없습니다.',
        rows: [
          ['5% 보증금 한도', won(r.cap5.depositCap) + '원'],
          ['5% 월세 한도', won(r.cap5.monthlyCap) + '원']
        ],
        cls: over ? ' year-card--worst' : (r.status === 'within' ? ' year-card--best' : '')
      }
    ];
    cardsEl.innerHTML = cards.map(function (c) {
      return '<article class="year-card' + c.cls + '">' +
        '<h3><span>' + c.tag + '</span></h3>' +
        '<span class="regime">' + c.regime + '</span>' +
        '<div class="big">' + c.big + '</div>' +
        '<div class="big-sub">' + c.sub + '</div>' +
        '<dl>' + c.rows.map(function (row) {
          return '<dt>' + row[0] + '</dt><dd>' + row[1] + '</dd>';
        }).join('') + '</dl>' +
        '</article>';
    }).join('');

    /* --- 상세 표 --- */
    var rows = [];
    function line(label, value, total) {
      rows.push('<tr' + (total ? ' class="total"' : '') + '><th scope="row">' + label + '</th><td>' + value + '</td></tr>');
    }
    line('계약 유형', r.input.isRenewal ? '갱신(재계약)' : '신규 계약');
    line('적용 기준금리', '연 ' + r.baseRate.rate.toFixed(2) + '% (' + r.baseRate.since + ' 공시)');
    line('법정 전환율 상한', '연 ' + r.upper + '% (연 10%와 비교해 낮은 값)');
    line('전환금액(기존 − 신규 보증금)', won(r.conversion.amount) + '원');
    line('월세 증가분', won(r.conversion.addedMonthly) + '원');
    line('실제 전환율', r.conversion.applies ? rateText(r.conversion.actualRate) : '— (전환 없음)');
    line('허용 최대 월세', won(r.conversion.maxMonthly) + '원');
    line('초과 월세', won(r.over.monthly) + '원');
    line('연간 초과액', won(r.over.yearly) + '원');
    line('5% 상한 — 최대 보증금', won(r.cap5.depositCap) + '원');
    line('5% 상한 — 최대 월세', won(r.cap5.monthlyCap) + '원');
    line('5% 상한 초과 보증금', won(r.over.deposit) + '원');
    line('신규 월세 기준 최대 보증금', won(r.cap5.maxDeposit) + '원');
    if (r.renewal.hasExpiry) {
      line('갱신요구권 행사 기간', r.renewal.windowStart + ' ~ ' + r.renewal.windowEnd +
        (r.renewal.inWindow ? ' (계약일이 기간 안)' : ' (계약일이 기간 밖)'));
    } else {
      line('갱신요구권 행사 기간', '만료일을 입력하면 계산합니다.');
    }
    line('판정', STATUS_LABEL[r.status] +
      (r.conversion.applies && r.conversion.actualRate !== null
        ? ' · 전환율 ' + rateText(r.conversion.actualRate) + ' / 상한 ' + r.upper + '%'
        : ''), true);
    detailBody.innerHTML = rows.join('');

    notesEl.innerHTML = r.notes.map(function (n) { return '<li>' + n + '</li>'; }).join('') ||
      '<li>특별히 적용된 예외 없이 기본 규칙으로 판정했습니다.</li>';

    resultsEl.hidden = false;
    resultsEl.setAttribute('aria-hidden', 'false');
  }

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
    var r;
    try {
      r = core.compute(input);
    } catch (ex) {
      errorEl.textContent = ex.message || '계산할 수 없습니다.';
      errorEl.hidden = false;
      return;
    }
    render(r);
    lastInput = input;
    lastResult = r;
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
      document.getElementById('contractDate').value = '';
      document.getElementById('expiryDate').value = '';
      document.getElementById('isRenewal').checked = true;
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
      document.getElementById('contractDate').value = '2026-12-05';
      document.getElementById('expiryDate').value = '2027-12-04';
      document.getElementById('region').value = 'seoul';
      document.getElementById('isRenewal').checked = true;
      var sample = { oldDeposit: 200000000, oldMonthly: 400000, newDeposit: 100000000, newMonthly: 1000000 };
      Object.keys(sample).forEach(function (id) {
        var el = document.getElementById(id);
        el.value = Number(sample[id]).toLocaleString('ko-KR');
        updateMoneyHint(el);
      });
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
    var lines = [];
    lines.push('[하우징택스] 전월세 갱신·전환 법정상한 판정기');
    lines.push('계약일 ' + i.contractDate + ' · ' + (r.region || '지역 미선택') + ' · ' + (i.isRenewal ? '갱신(재계약)' : '신규 계약'));
    lines.push('기존 보증금 ' + describe(i.oldDeposit) + ' / 월세 ' + describe(i.oldMonthly) + ' → 신규 보증금 ' + describe(i.newDeposit) + ' / 월세 ' + describe(i.newMonthly));
    lines.push('기준금리 연 ' + r.baseRate.rate.toFixed(2) + '% · 법정 전환율 상한 연 ' + r.upper + '% · 5% 증액 상한 ' + r.increaseCap + '%');
    if (r.conversion.applies) {
      lines.push('실제 전환율 ' + rateText(r.conversion.actualRate) + ' (전환금액 ' + won(r.conversion.amount) + '원, 월세 증가분 ' + won(r.conversion.addedMonthly) + '원)');
    }
    lines.push('허용 최대 월세 ' + won(r.conversion.maxMonthly) + '원 · 5% 한도 월세 ' + won(r.cap5.monthlyCap) + '원 · 5% 한도 보증금 ' + won(r.cap5.depositCap) + '원');
    lines.push('판정: ' + STATUS_LABEL[r.status]);
    if (r.status === 'over') {
      lines.push('초과 월세 ' + won(r.over.monthly) + '원 · 연간 초과액 ' + won(r.over.yearly) + '원');
    }
    if (r.renewal.hasExpiry) {
      lines.push('갱신요구권 행사 기간 ' + r.renewal.windowStart + ' ~ ' + r.renewal.windowEnd + (r.renewal.inWindow ? ' (계약일이 기간 안)' : ' (계약일이 기간 밖)'));
    }
    lines.push('※ 입력한 계약 조건에 따른 참고용 사실 판정. 법적 효력이 없으며 계약의 위법 여부를 단정하지 않습니다.');
    lines.push('https://tax.songha85.com/jeonse/');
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
      if (!text) { showCopyStatus('먼저 조건을 판정해 주세요.', true); return; }
      copyText(text,
        function () { showCopyStatus('복사되었습니다.'); },
        function () { showCopyStatus('복사하지 못했습니다. 결과 영역을 선택해 복사해 주세요.', true); });
    });
  }
})();
