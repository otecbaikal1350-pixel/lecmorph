(function () {
  const STORAGE_KEY = 'lecmorph_eval_runs';

  function normalizeText(s) {
    if (s == null) return [];
    const cleaned = String(s)
      .toLowerCase()
      .replace(/ё/g, 'е')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return cleaned ? cleaned.split(' ') : [];
  }

  function computeWer(ref, hyp) {
    const r = normalizeText(ref);
    const h = normalizeText(hyp);
    const n = r.length;
    const m = h.length;
    if (n === 0) {
      return { wer: null, subs: 0, dels: 0, ins: m, refWords: 0, hypWords: m };
    }

    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    const op = Array.from({ length: n + 1 }, () => new Uint8Array(m + 1)); // 0: match, 1: sub, 2: del, 3: ins

    for (let i = 1; i <= n; i++) {
      dp[i][0] = i;
      op[i][0] = 2;
    }
    for (let j = 1; j <= m; j++) {
      dp[0][j] = j;
      op[0][j] = 3;
    }

    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        if (r[i - 1] === h[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1];
          op[i][j] = 0;
        } else {
          const sub = dp[i - 1][j - 1] + 1;
          const del = dp[i - 1][j] + 1;
          const ins = dp[i][j - 1] + 1;
          if (sub <= del && sub <= ins) {
            dp[i][j] = sub;
            op[i][j] = 1;
          } else if (del <= ins) {
            dp[i][j] = del;
            op[i][j] = 2;
          } else {
            dp[i][j] = ins;
            op[i][j] = 3;
          }
        }
      }
    }

    let subs = 0;
    let dels = 0;
    let ins = 0;
    let i = n;
    let j = m;
    while (i > 0 || j > 0) {
      const code = op[i][j];
      if (code === 0) {
        i--;
        j--;
      } else if (code === 1) {
        subs++;
        i--;
        j--;
      } else if (code === 2) {
        dels++;
        i--;
      } else {
        ins++;
        j--;
      }
    }

    return {
      wer: (subs + dels + ins) / n,
      subs,
      dels,
      ins,
      refWords: n,
      hypWords: m,
    };
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { normalizeText, computeWer };
  }

  if (typeof document === 'undefined') return;

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function loadRuns() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function saveRuns(runs) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(runs));
    } catch (e) {}
  }

  function fmtPct(val) {
    if (val == null || !Number.isFinite(val)) return '—';
    return `${(val * 100).toFixed(1)}%`;
  }

  function fmtNum(val, digits = 1) {
    if (val == null || !Number.isFinite(val)) return '—';
    return val.toFixed(digits);
  }

  function parseOptionalNonNegInt(input) {
    if (!input) return null;
    const raw = String(input.value || '').trim();
    if (raw === '') return null;
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n);
  }

  function csvCell(val) {
    let s = String(val == null ? '' : val);
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    return `"${s.replace(/"/g, '""')}"`;
  }

  function initEvalUi() {
    const btnOpen = document.getElementById('btn-open-eval');
    const overlay = document.getElementById('eval-modal-overlay');
    const btnClose = document.getElementById('eval-close-btn');
    const btnCancel = document.getElementById('eval-cancel-btn');
    const btnCalcSave = document.getElementById('eval-calc-save-btn');
    const btnExportCsv = document.getElementById('eval-export-csv-btn');
    const btnClearAll = document.getElementById('eval-clear-all-btn');

    const nameInput = document.getElementById('eval-name');
    const condSelect = document.getElementById('eval-condition');
    const refInput = document.getElementById('eval-ref-text');
    const hypInput = document.getElementById('eval-hyp-text');
    const boardTotalInput = document.getElementById('eval-formulas-board');
    const foundInput = document.getElementById('eval-formulas-found');
    const correctInput = document.getElementById('eval-formulas-correct');
    const resultBox = document.getElementById('eval-last-result');
    const runsBody = document.getElementById('eval-runs-tbody');
    const runsFoot = document.getElementById('eval-runs-tfoot');
    const sttHint = document.getElementById('eval-stt-stats-hint');

    if (!overlay) return;

    function getEvalApi() {
      return window.LecMorphEval || {
        getTranscript: () => '',
        getSttStats: () => null,
        getFormulaCount: () => 0,
      };
    }

    function openModal() {
      const fabDropdown = document.getElementById('fab-dropdown');
      if (fabDropdown) fabDropdown.classList.remove('show');
      const api = getEvalApi();
      const transcript = api.getTranscript();
      const stats = api.getSttStats();
      const formulasCount = api.getFormulaCount();

      if (hypInput) hypInput.value = transcript || '';
      if (foundInput && (foundInput.value === '' || foundInput.dataset.auto === '1')) {
        foundInput.value = String(formulasCount);
        foundInput.dataset.auto = '1';
      }
      if (sttHint) {
        if (stats && Number.isFinite(stats.audioSec) && Number.isFinite(stats.processingMs) && stats.processingMs > 0) {
          const procSec = stats.processingMs / 1000;
          const speed = stats.audioSec / procSec;
          sttHint.textContent = `Последнее распознавание: аудио ${fmtNum(stats.audioSec)} с, обработка ${fmtNum(procSec)} с (в ${fmtNum(speed)} раза быстрее реального времени), фрагментов: ${stats.chunks || 1}.`;
        } else {
          sttHint.textContent = 'Статистика скорости STT: пока нет (запишите урок или загрузите аудиофайл).';
        }
      }

      renderTable();
      overlay.classList.remove('hidden');
    }

    function closeModal() {
      overlay.classList.add('hidden');
    }

    function renderSummaryBox(run) {
      if (!resultBox) return;
      if (!run) {
        resultBox.hidden = true;
        resultBox.innerHTML = '';
        return;
      }
      const werStr = fmtPct(run.wer);
      const accStr = run.wer != null ? fmtPct(Math.max(0, 1 - run.wer)) : '—';
      const precStr = fmtPct(run.formulaPrecision);
      const recStr = fmtPct(run.formulaRecall);
      const speedText = run.speedX != null
        ? `в ${fmtNum(run.speedX)} раза быстрее реального времени`
        : '—';

      resultBox.innerHTML = `
        <div class="eval-result-grid">
          <div class="eval-kpi">
            <span class="eval-kpi-label">WER</span>
            <strong class="eval-kpi-value">${werStr}</strong>
            <span class="eval-kpi-sub">Точность слов: ${accStr}</span>
          </div>
          <div class="eval-kpi">
            <span class="eval-kpi-label">Ошибки (S / D / I)</span>
            <strong class="eval-kpi-value">${run.wer != null ? `${run.subs} / ${run.dels} / ${run.ins}` : '—'}</strong>
            <span class="eval-kpi-sub">Слов в эталоне: ${run.refWords || 0}</span>
          </div>
          <div class="eval-kpi">
            <span class="eval-kpi-label">Точность формул</span>
            <strong class="eval-kpi-value">${precStr}</strong>
            <span class="eval-kpi-sub">Полнота: ${recStr}</span>
          </div>
          <div class="eval-kpi">
            <span class="eval-kpi-label">Скорость STT</span>
            <strong class="eval-kpi-value">${run.procSec != null ? `${fmtNum(run.procSec)} с` : '—'}</strong>
            <span class="eval-kpi-sub">${speedText}</span>
          </div>
        </div>
      `;
      resultBox.hidden = false;
    }

    function avg(arr) {
      const valid = arr.filter((v) => v != null && Number.isFinite(v));
      if (!valid.length) return null;
      return valid.reduce((a, b) => a + b, 0) / valid.length;
    }

    function renderTable() {
      const runs = loadRuns();
      if (!runsBody || !runsFoot) return;

      if (!runs.length) {
        runsBody.innerHTML = '<tr><td colspan="9" class="eval-empty-cell">Пока нет сохранённых прогонов.</td></tr>';
        runsFoot.innerHTML = '';
        return;
      }

      runsBody.innerHTML = runs
        .map((r, idx) => `
          <tr>
            <td>${escapeHtml(r.dateStr || '')}</td>
            <td>${escapeHtml(r.name || 'Без названия')}</td>
            <td>${escapeHtml(r.condition || '')}</td>
            <td>${r.audioSec != null ? `${fmtNum(r.audioSec)} с` : '—'}</td>
            <td>${fmtPct(r.wer)}</td>
            <td>${fmtPct(r.formulaPrecision)}</td>
            <td>${fmtPct(r.formulaRecall)}</td>
            <td>${r.procSec != null ? `${fmtNum(r.procSec)} с` : '—'}</td>
            <td><button type="button" class="eval-row-del" data-del-idx="${idx}" title="Удалить прогон">&times;</button></td>
          </tr>
        `)
        .join('');

      runsBody.querySelectorAll('[data-del-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-del-idx'));
          const next = loadRuns();
          next.splice(i, 1);
          saveRuns(next);
          renderTable();
        });
      });

      const avgAudio = avg(runs.map((r) => r.audioSec));
      const avgWer = avg(runs.map((r) => r.wer));
      const avgPrec = avg(runs.map((r) => r.formulaPrecision));
      const avgRec = avg(runs.map((r) => r.formulaRecall));
      const avgProc = avg(runs.map((r) => r.procSec));

      runsFoot.innerHTML = `
        <tr class="eval-avg-row">
          <td colspan="3"><strong>Среднее (${runs.length})</strong></td>
          <td>${avgAudio != null ? `${fmtNum(avgAudio)} с` : '—'}</td>
          <td>${fmtPct(avgWer)}</td>
          <td>${fmtPct(avgPrec)}</td>
          <td>${fmtPct(avgRec)}</td>
          <td>${avgProc != null ? `${fmtNum(avgProc)} с` : '—'}</td>
          <td></td>
        </tr>
      `;
    }

    function handleCalcAndSave() {
      const api = getEvalApi();
      const refText = refInput ? refInput.value.trim() : '';
      const hypText = hypInput ? hypInput.value.trim() : '';
      const werRes = computeWer(refText, hypText);

      const boardTotal = parseOptionalNonNegInt(boardTotalInput);
      const found = parseOptionalNonNegInt(foundInput);
      const correct = parseOptionalNonNegInt(correctInput);

      if (!refText && boardTotal == null && found == null && correct == null) {
        alert('Введите эталонный текст или количество формул для расчёта.');
        return;
      }
      if (correct != null && found != null && correct > found) {
        alert('Число верных формул не может быть больше числа найденных.');
        return;
      }
      if (correct != null && boardTotal != null && correct > boardTotal) {
        alert('Число верных формул не может быть больше числа формул на доске.');
        return;
      }

      const formulaPrecision = (correct != null && found != null && found > 0) ? (correct / found) : null;
      const formulaRecall = (correct != null && boardTotal != null && boardTotal > 0) ? (correct / boardTotal) : null;

      const stats = api.getSttStats();
      const audioSec = stats && Number.isFinite(stats.audioSec) ? stats.audioSec : null;
      const procSec = stats && Number.isFinite(stats.processingMs) && stats.processingMs > 0 ? stats.processingMs / 1000 : null;
      const speedX = (audioSec != null && procSec != null && procSec > 0) ? (audioSec / procSec) : null;

      const now = new Date();
      const dateStr = `${String(now.getDate()).padStart(2, '0')}.${String(now.getMonth() + 1).padStart(2, '0')}.${now.getFullYear()}`;

      const run = {
        id: Date.now(),
        dateStr,
        name: (nameInput && nameInput.value.trim()) || `Запись ${loadRuns().length + 1}`,
        condition: (condSelect && condSelect.value) || 'Тихий класс',
        refWords: werRes.refWords,
        subs: werRes.subs,
        dels: werRes.dels,
        ins: werRes.ins,
        wer: werRes.wer,
        boardTotal,
        found,
        correct,
        formulaPrecision,
        formulaRecall,
        audioSec,
        procSec,
        speedX,
      };

      const runs = loadRuns();
      runs.push(run);
      saveRuns(runs);
      renderSummaryBox(run);
      renderTable();
    }

    function handleExportCsv() {
      const runs = loadRuns();
      if (!runs.length) {
        alert('Нет прогонов для экспорта.');
        return;
      }
      const header = [
        'Дата',
        'Название',
        'Условия',
        'Длительность (с)',
        'WER (%)',
        'Точность слов (%)',
        'S',
        'D',
        'I',
        'Слов в эталоне',
        'Формул на доске',
        'Найдено',
        'Верных',
        'Точность формул (%)',
        'Полнота формул (%)',
        'Обработка (с)',
        'Скорость (x)',
      ];
      const lines = [header.map(csvCell).join(';')];
      runs.forEach((r) => {
        lines.push([
          r.dateStr,
          r.name,
          r.condition,
          r.audioSec != null ? r.audioSec.toFixed(1) : '',
          r.wer != null ? (r.wer * 100).toFixed(1) : '',
          r.wer != null ? (Math.max(0, 1 - r.wer) * 100).toFixed(1) : '',
          r.subs,
          r.dels,
          r.ins,
          r.refWords,
          r.boardTotal != null ? r.boardTotal : '',
          r.found != null ? r.found : '',
          r.correct != null ? r.correct : '',
          r.formulaPrecision != null ? (r.formulaPrecision * 100).toFixed(1) : '',
          r.formulaRecall != null ? (r.formulaRecall * 100).toFixed(1) : '',
          r.procSec != null ? r.procSec.toFixed(1) : '',
          r.speedX != null ? r.speedX.toFixed(2) : '',
        ].map(csvCell).join(';'));
      });

      const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'lecmorph_eval_runs.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    if (foundInput) {
      foundInput.addEventListener('input', () => { foundInput.dataset.auto = '0'; });
    }
    if (btnOpen) btnOpen.addEventListener('click', openModal);
    if (btnClose) btnClose.addEventListener('click', closeModal);
    if (btnCancel) btnCancel.addEventListener('click', closeModal);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !overlay.classList.contains('hidden')) {
        e.stopImmediatePropagation();
        closeModal();
      }
    });
    if (btnCalcSave) btnCalcSave.addEventListener('click', handleCalcAndSave);
    if (btnExportCsv) btnExportCsv.addEventListener('click', handleExportCsv);
    if (btnClearAll) {
      btnClearAll.addEventListener('click', () => {
        if (!loadRuns().length) return;
        if (window.confirm('Удалить все сохранённые прогоны проверки качества?')) {
          saveRuns([]);
          renderSummaryBox(null);
          renderTable();
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initEvalUi);
  } else {
    initEvalUi();
  }
})();
