document.addEventListener('DOMContentLoaded', () => {

  const state = {
    isRecording: false,
    isRecordingTransitioning: false,
    isAudioTranscribing: false,
    activeVideoJobId: null,
    videoJobPollTimer: null,
    clientTranscribeCancelled: false,
    timerSeconds: 0,
    timerInterval: null,
    audioStream: null,
    audioContext: null,
    analyserNode: null,
    mediaRecorder: null,
    recordedAudioChunks: [],
    animFrameId: null,
    pendingAudioSeek: null,

    totalWords: 0,
    totalPhotos: 0,
    totalRadarHits: 0,
    speechItems: [],
    lessonSessionId: 0,
    segmentSeq: 0,
    demoTimers: [],

    recordingStartTimerSec: 0,
    mediaRecorderStopPromise: null,
    lessonAnalyzeTimer: null,
    isAnalyzingLesson: false,
    activeAnalysisToken: 0,
    aiQueue: [],
    isAiQueueRunning: false,
    pendingLessonAnalyze: false,
    lastCheatsheet: [],
    lastSummary: null,
    lessonAudioUrl: null,
    lessonAudioOffsetSec: 0,
    playingCardId: null,
    lastSttStats: null,
    mediaRunToken: 0,
    currentUser: null,
    authToken: localStorage.getItem('lecmorph_auth_token') || '',
    guestId: '',
    currentLessonId: null,
    currentLessonTitle: '',
    isLessonTitleAuto: true,
    lessonsHistory: [],
    lessonSaveTimer: null,
    isSavingLesson: false,
    pendingLessonSave: false,
    authMode: 'register',
    serverHealth: null,
    serverStatus: window.location.protocol === 'file:' ? 'file_protocol' : 'checking',
    savedKeys: null,
    apiVerification: { yandex: null, gigachat: null },
    isVerifyingKeys: false,
    verifyRequestSeq: 0,

    activeMobileView: 'feed',
  };

  const btnToggleRecord = document.getElementById('btn-toggle-record');
  const recordIcon = document.getElementById('record-icon');
  const recordBtnText = document.getElementById('record-btn-text');
  const recordingBadge = document.getElementById('recording-badge');
  const recordingStatusText = document.getElementById('recording-status-text');
  const timerDisplay = document.getElementById('timer-display');
  const btnLoadDemo = document.getElementById('btn-load-demo');
  const btnEmptyDemo = document.getElementById('btn-empty-demo');
  const btnEmptyRecord = document.getElementById('btn-empty-record');
  const btnAuthProfile = document.getElementById('btn-auth-profile');
  const authProfileLabel = document.getElementById('auth-profile-label');

  const mobileNavBtns = document.querySelectorAll('.mobile-nav-btn');
  const viewPanes = document.querySelectorAll('.view-pane');
  const mBadgeWords = document.getElementById('m-badge-words');
  const mBadgeRadar = document.getElementById('m-badge-radar');

  const audioFileInput = document.getElementById('audio-file-input');
  const mediaDropZone = document.getElementById('media-drop-zone');
  const whisperCardEl = document.querySelector('.whisper-control-card');
  const videoUrlInput = document.getElementById('video-url-input');
  const btnVideoUrlStart = document.getElementById('btn-video-url-start');
  const videoUrlHint = document.getElementById('video-url-hint');
  const mediaProgressBox = document.getElementById('media-progress-box');
  const mediaProgressTitle = document.getElementById('media-progress-title');
  const mediaProgressFill = document.getElementById('media-progress-fill');
  const mediaProgressStatus = document.getElementById('media-progress-status');
  const btnCancelMediaJob = document.getElementById('btn-cancel-media-job');

  const btnGigaChatAnalyze = document.getElementById('btn-gigachat-analyze');
  const topicFormulaInput = document.getElementById('topic-formula-input');
  const btnTopicFormulas = document.getElementById('btn-topic-formulas');

  const btnSnapBoard = document.getElementById('btn-snap-board');
  const boardFileInput = document.getElementById('board-file-input');
  const dspStatus = document.getElementById('dsp-status');

  const statWords = document.getElementById('stat-words');
  const statPhotos = document.getElementById('stat-photos');
  const statExamRadar = document.getElementById('stat-exam-radar');
  const statDuration = document.getElementById('stat-duration');

  const timelineFeed = document.getElementById('timeline-feed');
  const lessonAudioBar = document.getElementById('lesson-audio-bar');
  const lessonAudioEl = document.getElementById('lesson-audio');
  const emptyFeed = document.getElementById('empty-feed');
  const voiceSearchInput = document.getElementById('voice-search-input');
  const searchClearBtn = document.getElementById('search-clear-btn');
  const liveIndicator = document.getElementById('live-indicator');

  const radarList = document.getElementById('radar-list');
  const radarCountBadge = document.getElementById('radar-count-badge');
  const tabButtons = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');
  const cheatsheetItems = document.getElementById('cheatsheet-items');
  const summaryBody = document.getElementById('summary-body');
  const btnCopyCheat = document.getElementById('btn-copy-cheat');
  const btnCopySummary = document.getElementById('btn-copy-summary');

  const fabMenuBtn = document.getElementById('fab-menu-btn');
  const fabDropdown = document.getElementById('fab-dropdown');
  const menuApiKeys = document.getElementById('menu-api-keys');
  const menuPrivacy = document.getElementById('menu-privacy');
  const menuTerms = document.getElementById('menu-terms');
  const menuExportPdf = document.getElementById('menu-export-pdf');
  const menuAbout = document.getElementById('menu-about');

  const whisperBadge = document.getElementById('whisper-badge');
  const yandexCardDesc = document.getElementById('yandex-card-desc');
  const yandexServerNotice = document.getElementById('yandex-server-notice');
  const yandexApiInlineBox = document.getElementById('yandex-api-inline-box');
  const sectionYandex = document.getElementById('section-yandex');
  const yandexInlineLinks = document.getElementById('yandex-inline-links');
  const inlineYandexApiKeyInput = document.getElementById('inline-yandex-api-key');
  const btnInlineYandexSave = document.getElementById('btn-inline-yandex-save');
  const btnInlineYandexGuide = document.getElementById('btn-inline-yandex-guide');
  const btnYandexChangeKey = document.getElementById('btn-yandex-change-key');
  const btnYandexGuideLink = document.getElementById('btn-yandex-guide-link');

  const gigachatSlotCard = document.getElementById('gigachat-slot-card');
  const gigachatSlotPill = document.getElementById('gigachat-slot-pill');
  const gigachatSlotText = document.getElementById('gigachat-slot-text');
  const gigachatServerNotice = document.getElementById('gigachat-server-notice');
  const gigachatApiInlineBox = document.getElementById('gigachat-api-inline-box');
  const gigachatReadyControls = document.getElementById('gigachat-ready-controls');
  const inlineGigaChatAuthKeyInput = document.getElementById('inline-gigachat-auth-key');
  const btnInlineGigaChatSave = document.getElementById('btn-inline-gigachat-save');
  const btnInlineGigaChatGuide = document.getElementById('btn-inline-gigachat-guide');
  const btnGigaChatChangeKey = document.getElementById('btn-gigachat-change-key');
  const btnGigaChatGuideLink = document.getElementById('btn-gigachat-guide-link');

  const apiKeysModalOverlay = document.getElementById('api-keys-modal-overlay');
  const apiKeysCloseBtn = document.getElementById('api-keys-close-btn');
  const btnApiKeysCancel = document.getElementById('btn-api-keys-cancel');
  const btnApiKeysVerify = document.getElementById('btn-api-keys-verify');
  const btnApiKeysSave = document.getElementById('btn-api-keys-save');
  const btnApiKeysClear = document.getElementById('btn-api-keys-clear');
  const customYandexApiKeyInput = document.getElementById('custom-yandex-api-key');
  const customYandexFolderIdInput = document.getElementById('custom-yandex-folder-id');
  const customGigaChatAuthKeyInput = document.getElementById('custom-gigachat-auth-key');
  const customGigaChatScopeSelect = document.getElementById('custom-gigachat-scope');
  const keyStatusYandex = document.getElementById('key-status-yandex');
  const keyStatusGigaChat = document.getElementById('key-status-gigachat');
  const settingsGroupYandex = document.getElementById('settings-group-yandex');
  const settingsGroupGigaChat = document.getElementById('settings-group-gigachat');
  const guideDetailsYandex = document.getElementById('guide-details-yandex');
  const guideDetailsGigaChat = document.getElementById('guide-details-gigachat');
  const settingsGroupBackend = document.getElementById('settings-group-backend');
  const customBackendUrlInput = document.getElementById('custom-backend-url');
  const btnBackendUrlApply = document.getElementById('btn-backend-url-apply');
  const btnBackendUrlReset = document.getElementById('btn-backend-url-reset');
  const keyStatusBackend = document.getElementById('key-status-backend');

  const authModalOverlay = document.getElementById('auth-modal-overlay');
  const authModalTitle = document.getElementById('auth-modal-title');
  const authCloseBtn = document.getElementById('auth-close-btn');
  const authGuestBody = document.getElementById('auth-guest-body');
  const authProfileBody = document.getElementById('auth-profile-body');
  const authGuestFooter = document.getElementById('auth-guest-footer');
  const authProfileFooter = document.getElementById('auth-profile-footer');
  const authTabBtns = document.querySelectorAll('.auth-tab-btn');
  const authPaneRegister = document.getElementById('auth-pane-register');
  const authPaneLogin = document.getElementById('auth-pane-login');
  const authRegName = document.getElementById('auth-reg-name');
  const authRegGroup = document.getElementById('auth-reg-group');
  const authRegEmail = document.getElementById('auth-reg-email');
  const authRegPassword = document.getElementById('auth-reg-password');
  const authAcceptPrivacy = document.getElementById('auth-accept-privacy');
  const authAcceptTerms = document.getElementById('auth-accept-terms');
  const authLoginEmail = document.getElementById('auth-login-email');
  const authLoginPassword = document.getElementById('auth-login-password');
  const btnAuthSkip = document.getElementById('btn-auth-skip');
  const btnAuthSubmit = document.getElementById('btn-auth-submit');
  const btnAuthLogout = document.getElementById('btn-auth-logout');
  const btnAuthDone = document.getElementById('btn-auth-done');
  const profileAvatarLetter = document.getElementById('profile-avatar-letter');
  const profileDisplayName = document.getElementById('profile-display-name');
  const profileDisplaySub = document.getElementById('profile-display-sub');
  const btnOpenPrivacyFromAuth = document.getElementById('btn-open-privacy-from-auth');
  const btnOpenTermsFromAuth = document.getElementById('btn-open-terms-from-auth');
  const btnOpenPrivacyFromProfile = document.getElementById('btn-open-privacy-from-profile');
  const btnOpenTermsFromProfile = document.getElementById('btn-open-terms-from-profile');

  const privacyModalOverlay = document.getElementById('privacy-modal-overlay');
  const privacyCloseBtn = document.getElementById('privacy-close-btn');
  const btnPrivacyClose = document.getElementById('btn-privacy-close');
  const btnPrivacyAccept = document.getElementById('btn-privacy-accept');

  const termsModalOverlay = document.getElementById('terms-modal-overlay');
  const termsCloseBtn = document.getElementById('terms-close-btn');
  const btnTermsClose = document.getElementById('btn-terms-close');
  const btnTermsAccept = document.getElementById('btn-terms-accept');

  const btnToggleHistory = document.getElementById('btn-toggle-history');
  const historyDrawer = document.getElementById('history-drawer');
  const historyDrawerBackdrop = document.getElementById('history-drawer-backdrop');
  const btnCloseHistory = document.getElementById('btn-close-history');
  const btnNewLesson = document.getElementById('btn-new-lesson');
  const historyList = document.getElementById('history-list');
  const historyCountPill = document.getElementById('history-count-pill');

  createWaveformBars();

  if (btnEmptyRecord) {
    btnEmptyRecord.addEventListener('click', () => {
      if (btnToggleRecord) btnToggleRecord.click();
    });
  }

  function setMobileView(viewName) {
    const validViews = ['feed', 'tools', 'summary'];
    const safeView = validViews.includes(viewName) ? viewName : 'feed';
    state.activeMobileView = safeView;

    mobileNavBtns.forEach(btn => {
      if (btn.getAttribute('data-view') === safeView) {
        btn.classList.add('active');
      } else {
        btn.classList.remove('active');
      }
    });

    viewPanes.forEach(pane => {
      pane.classList.remove('active');
    });

    if (safeView === 'feed') {
      const feedPane = document.getElementById('pane-feed');
      if (feedPane) feedPane.classList.add('active');
    } else if (safeView === 'tools') {
      const toolsPane = document.getElementById('pane-tools');
      if (toolsPane) toolsPane.classList.add('active');
    } else if (safeView === 'summary') {
      const summaryPane = document.getElementById('pane-summary');
      if (summaryPane) summaryPane.classList.add('active');
    }
  }

  mobileNavBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const targetView = btn.getAttribute('data-view');
      setMobileView(targetView);
    });
  });

  if (btnGigaChatAnalyze) {
    btnGigaChatAnalyze.addEventListener('click', () => runGigaChatLessonAnalysis(true));
  }
  if (btnTopicFormulas) {
    btnTopicFormulas.addEventListener('click', () => {
      const topic = topicFormulaInput ? topicFormulaInput.value.trim() : '';
      if (!topic) {
        showToast('Введите тему, например: Термодинамика или Электростатика.');
        if (topicFormulaInput) topicFormulaInput.focus();
        return;
      }
      runGigaChatLessonAnalysis(true, topic);
    });
  }
  if (topicFormulaInput) {
    topicFormulaInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (btnTopicFormulas) btnTopicFormulas.click();
      }
    });
  }

  async function audioBufferTo16kMonoFloat32(arrayBuffer) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const actx = new AudioCtx();
    try {
      const decoded = await actx.decodeAudioData(arrayBuffer);

      const targetSampleRate = 16000;
      const offlineCtx = new OfflineCtx(1, Math.max(1, Math.ceil(decoded.duration * targetSampleRate)), targetSampleRate);
      const source = offlineCtx.createBufferSource();
      source.buffer = decoded;
      source.connect(offlineCtx.destination);
      source.start(0);
      const renderedBuffer = await offlineCtx.startRendering();
      return renderedBuffer.getChannelData(0);
    } finally {
      try { await actx.close(); } catch (e) {}
    }
  }

  function showMediaProgress(title, statusText, percent) {
    if (!mediaProgressBox) return;
    mediaProgressBox.classList.remove('hidden');
    if (mediaProgressTitle && title !== undefined) mediaProgressTitle.textContent = title;
    if (mediaProgressStatus && statusText !== undefined) mediaProgressStatus.textContent = statusText;
    if (mediaProgressFill && Number.isFinite(percent)) {
      mediaProgressFill.style.width = `${Math.max(0, Math.min(100, percent))}%`;
    }
  }

  function hideMediaProgress() {
    if (!mediaProgressBox) return;
    mediaProgressBox.classList.add('hidden');
    if (mediaProgressFill) mediaProgressFill.style.width = '0%';
  }

  function setMediaBusy(busy) {
    state.isAudioTranscribing = Boolean(busy);
    if (btnVideoUrlStart) {
      btnVideoUrlStart.disabled = Boolean(busy);
      btnVideoUrlStart.textContent = busy ? 'Идёт...' : 'Взять';
    }
    if (videoUrlInput) videoUrlInput.disabled = Boolean(busy);
  }

  function ensureYandexReadyForMedia() {
    if (state.serverStatus === 'file_protocol') {
      showToast('Откройте сайт через http://localhost:8080/ (file:// не поддерживается).');
      return false;
    }
    if (state.serverStatus === 'offline') {
      showToast('Локальный сервер server.py не отвечает.');
      return false;
    }
    const yCheck = state.apiVerification.yandex;
    if (yCheck && yCheck.status === 'invalid') {
      showToast(yCheck.error || 'API-ключ Yandex SpeechKit недействителен. Вставьте рабочий ключ.');
      setMobileView('tools');
      if (inlineYandexApiKeyInput) inlineYandexApiKeyInput.focus();
      return false;
    }
    const yConfigured = Boolean(
      (state.savedKeys && state.savedKeys.yandex && state.savedKeys.yandex.configured) ||
      (state.serverHealth && (state.serverHealth.yandex_configured || state.serverHealth.yandex_api_key_configured))
    );
    if (!yConfigured) {
      showToast('Сначала вставьте API-ключ Yandex SpeechKit в блоке «Распознавание речи».');
      setMobileView('tools');
      if (inlineYandexApiKeyInput) inlineYandexApiKeyInput.focus();
      return false;
    }
    return true;
  }

  function normalizeVideoUrlInput(raw) {
    let val = String(raw || '').trim();
    if (!val) return '';
    if (!/^https?:\/\//i.test(val) && /^[a-z0-9.-]+\.[a-z]{2,}(\/|\?|$)/i.test(val)) {
      val = 'https://' + val;
    }
    return val;
  }

  async function cancelActiveMediaTranscription(silent = false) {
    state.clientTranscribeCancelled = true;
    state.mediaRunToken++;
    const jobId = state.activeVideoJobId;
    if (state.videoJobPollTimer) {
      clearTimeout(state.videoJobPollTimer);
      state.videoJobPollTimer = null;
    }
    state.activeVideoJobId = null;
    if (jobId) {
      try {
        await fetch(`${getApiBaseUrl()}/api/video/jobs/${encodeURIComponent(jobId)}`, {
          method: 'DELETE',
          headers: buildAuthHeaders(),
        });
      } catch (e) {}
    }
    setMediaBusy(false);
    hideMediaProgress();
    if (!state.isRecording && liveIndicator && liveIndicator.textContent === 'ВИДЕО') {
      liveIndicator.textContent = 'Готов';
    }
    if (!silent) {
      showToast('Распознавание видео остановлено.');
    }
  }

  if (btnCancelMediaJob) {
    btnCancelMediaJob.addEventListener('click', () => cancelActiveMediaTranscription(false));
  }

  async function pollVideoJobUntilDone(jobId, sessionId, labelTitle, runToken = state.mediaRunToken) {
    const t0 = performance.now();
    let afterSeq = 0;
    let appliedTitle = false;
    let gotAnySpeech = false;
    let pollRetries = 0;

    return new Promise((resolve, reject) => {
      const step = async () => {
        if (sessionId !== state.lessonSessionId || state.activeVideoJobId !== jobId || runToken !== state.mediaRunToken) {
          resolve(false);
          return;
        }
        try {
          const data = await apiFetch(`/api/video/jobs/${encodeURIComponent(jobId)}?after=${afterSeq}`);
          pollRetries = 0;
          if (sessionId !== state.lessonSessionId || state.activeVideoJobId !== jobId || runToken !== state.mediaRunToken) {
            resolve(false);
            return;
          }

          if (data.title && !appliedTitle) {
            appliedTitle = true;
            if (state.isLessonTitleAuto || !state.currentLessonTitle) {
              state.currentLessonTitle = data.title;
            }
          }
          if (data.durationSec > 0 && !state.isRecording) {
            state.timerSeconds = Math.max(state.timerSeconds, data.durationSec);
            const durStr = formatTime(state.timerSeconds);
            if (timerDisplay) timerDisplay.textContent = durStr;
            if (statDuration) statDuration.textContent = durStr;
          }

          showMediaProgress(
            data.title || labelTitle || 'Видеоурок',
            data.phaseText || 'Обработка...',
            typeof data.progress === 'number' ? data.progress : 10
          );

          if (Array.isArray(data.segments) && data.segments.length > 0) {
            data.segments.forEach((seg) => {
              afterSeq = Math.max(afterSeq, (seg.seq ?? afterSeq) + 1);
              const clean = cleanRepeatedText((seg.text || '').trim());
              if (clean) {
                addSpeechSegment(clean, Number(seg.timestampSec) || 0, null, {
                  deferLessonAnalyze: true,
                });
                gotAnySpeech = true;
              }
            });
          }

          if (data.status === 'done') {
            state.activeVideoJobId = null;
            if (gotAnySpeech) {
              state.lastSttStats = {
                audioSec: Number(data.durationSec) || 0,
                processingMs: performance.now() - t0,
                chunks: Number(data.totalChunks || data.recognizedChunks || afterSeq) || 1,
                failed: 0,
                at: Date.now(),
              };
              scheduleLessonAnalysis();
              showToast(`Видео распознано! Фрагментов: ${data.recognizedChunks || afterSeq}.`);
            } else {
              showToast(data.phaseText || 'В видео не обнаружено разборчивой речи.');
            }
            resolve(true);
            return;
          }
          if (data.status === 'cancelled') {
            state.activeVideoJobId = null;
            resolve(false);
            return;
          }
          if (data.status === 'error') {
            state.activeVideoJobId = null;
            reject(new Error(data.error || data.phaseText || 'Не удалось обработать видео.'));
            return;
          }

          state.videoJobPollTimer = setTimeout(step, 900);
        } catch (err) {
          if (pollRetries < 3 && (!err.status || err.status >= 500 || err.status === 429)) {
            pollRetries++;
            state.videoJobPollTimer = setTimeout(step, 1500 * pollRetries);
            return;
          }
          state.activeVideoJobId = null;
          reject(err);
        }
      };
      step();
    });
  }

  async function startVideoUrlTranscription(rawUrl) {
    if (state.isAudioTranscribing) {
      showToast('Дождитесь окончания текущей расшифровки аудио или видео.');
      return;
    }
    if (state.isRecording) {
      showToast('Сначала завершите текущую запись с микрофона.');
      return;
    }
    const url = normalizeVideoUrlInput(rawUrl);
    if (!url) {
      showToast('Вставьте ссылку на видеоурок (Rutube, YouTube, VK и др.).');
      if (videoUrlInput) videoUrlInput.focus();
      return;
    }
    if (!ensureYandexReadyForMedia()) return;

    const sessionId = state.lessonSessionId;
    const runToken = ++state.mediaRunToken;
    state.clientTranscribeCancelled = false;
    clearLessonAudio();
    setMediaBusy(true);
    showMediaProgress('Загрузка видеопотока...', 'Подключаемся к источнику видео...', 4);
    if (!state.isRecording && liveIndicator) {
      liveIndicator.textContent = 'Видео';
      liveIndicator.className = 'live-pill';
    }

    try {
      const res = await apiFetch('/api/video/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url, lang: 'ru-RU', topic: 'general' }),
      });
      if (sessionId !== state.lessonSessionId || runToken !== state.mediaRunToken) {
        if (res && res.jobId) {
          fetch(`${getApiBaseUrl()}/api/video/jobs/${encodeURIComponent(res.jobId)}`, {
            method: 'DELETE',
            headers: buildAuthHeaders(),
          }).catch(() => {});
        }
        return;
      }
      state.activeVideoJobId = res.jobId;
      showToast('Загрузка видеоурока по ссылке началась...');
      setMobileView('feed');
      await pollVideoJobUntilDone(res.jobId, sessionId, url, runToken);
    } catch (err) {
      console.error('Video URL transcription error:', err);
      showToast('Видео по ссылке: ' + err.message);
    } finally {
      if (runToken === state.mediaRunToken) {
        if (state.videoJobPollTimer) {
          clearTimeout(state.videoJobPollTimer);
          state.videoJobPollTimer = null;
        }
        state.activeVideoJobId = null;
        setMediaBusy(false);
        hideMediaProgress();
        if (!state.isRecording && liveIndicator) {
          liveIndicator.textContent = state.speechItems.length ? 'Завершено' : 'Готов';
        }
      }
    }
  }

  async function uploadMediaFileToServer(file, sessionId, runToken = state.mediaRunToken) {
    if (file.size > 512 * 1024 * 1024) {
      throw new Error('Файл слишком большой (максимум 512 МБ).');
    }
    showMediaProgress(file.name, 'Отправляем видео на сервер для декодирования...', 10);
    const resp = await fetch(`${getApiBaseUrl()}/api/video/upload`, {
      method: 'POST',
      headers: buildAuthHeaders({
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name || 'video.mp4'),
      }),
      body: file,
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error_message || `HTTP ${resp.status}`);
    }
    if (sessionId !== state.lessonSessionId || runToken !== state.mediaRunToken) {
      if (data && data.jobId) {
        fetch(`${getApiBaseUrl()}/api/video/jobs/${encodeURIComponent(data.jobId)}`, {
          method: 'DELETE',
          headers: buildAuthHeaders(),
        }).catch(() => {});
      }
      return;
    }
    state.activeVideoJobId = data.jobId;
    setMobileView('feed');
    await pollVideoJobUntilDone(data.jobId, sessionId, file.name, runToken);
  }

  async function handleMediaFileSelected(file) {
    if (!file) return;
    if (state.isAudioTranscribing) {
      showToast('Дождитесь окончания текущей расшифровки аудио или видео.');
      return;
    }
    if (state.isRecording) {
      showToast('Сначала завершите текущую запись с микрофона.');
      return;
    }
    if (!ensureYandexReadyForMedia()) return;

    const sessionId = state.lessonSessionId;
    const runToken = ++state.mediaRunToken;
    state.clientTranscribeCancelled = false;
    setMediaBusy(true);
    showMediaProgress(file.name, 'Декодирование звуковой дорожки...', 5);
    if (!state.isRecording && liveIndicator) {
      liveIndicator.textContent = 'Видео';
      liveIndicator.className = 'live-pill';
    }

    const playableInBrowser = /\.(mp3|wav|ogg|m4a|aac|flac|opus|mp4|webm|mov|m4v)$/i.test(file.name || '');

    try {
      const BROWSER_DECODE_LIMIT_BYTES = 95 * 1024 * 1024;
      const serverVideoReady = Boolean(state.serverHealth && state.serverHealth.video_file_server_supported);

      if (file.size <= BROWSER_DECODE_LIMIT_BYTES) {
        try {
          showToast(`Извлекаем аудио из «${file.name}»...`);
          const arrayBuffer = await file.arrayBuffer();
          if (runToken !== state.mediaRunToken || sessionId !== state.lessonSessionId) return;
          const audioData = await audioBufferTo16kMonoFloat32(arrayBuffer);
          if (runToken !== state.mediaRunToken || sessionId !== state.lessonSessionId) return;
          const durSec = Math.max(1, Math.round(audioData.length / 16000));
          if (!state.isRecording) {
            state.timerSeconds = Math.max(state.timerSeconds, durSec);
            const durStr = formatTime(state.timerSeconds);
            if (timerDisplay) timerDisplay.textContent = durStr;
            if (statDuration) statDuration.textContent = durStr;
          }
          if (state.isLessonTitleAuto || !state.currentLessonTitle) {
            state.currentLessonTitle = file.name.replace(/\.[^/.]+$/, '').slice(0, 64);
          }
          if (sessionId === state.lessonSessionId && runToken === state.mediaRunToken) {
            setLessonAudio(file, 0);
          }
          await recognizeFloat32WithYandexSpeechKit(audioData, 0, sessionId, { showProgress: true, label: file.name, runToken });
          if (sessionId === state.lessonSessionId && runToken === state.mediaRunToken) {
            setMobileView('feed');
          }
          return;
        } catch (decodeErr) {
          if (runToken !== state.mediaRunToken || sessionId !== state.lessonSessionId) return;
          if (!serverVideoReady) {
            throw new Error(
              'Браузер не смог декодировать этот видеоформат. Для серверного декодирования .mkv/.avi установите imageio-ffmpeg.'
            );
          }
          console.info('Browser decode fallback to server FFmpeg:', decodeErr.message);
          showToast('Передаём видео на сервер для извлечения звука через FFmpeg...');
        }
      }

      if (!serverVideoReady) {
        throw new Error('Файл больше 95 МБ — для обработки на сервере установите FFmpeg (pip install imageio-ffmpeg).');
      }
      if (playableInBrowser) {
        setLessonAudio(file, 0);
      } else {
        clearLessonAudio();
      }
      await uploadMediaFileToServer(file, sessionId, runToken);
    } catch (err) {
      console.error('Media file transcription error:', err);
      showToast('Распознавание файла: ' + err.message);
    } finally {
      if (runToken === state.mediaRunToken) {
        if (state.videoJobPollTimer) {
          clearTimeout(state.videoJobPollTimer);
          state.videoJobPollTimer = null;
        }
        state.activeVideoJobId = null;
        setMediaBusy(false);
        hideMediaProgress();
        if (!state.isRecording && liveIndicator) {
          liveIndicator.textContent = state.speechItems.length ? 'Завершено' : 'Готов';
        }
      }
    }
  }

  audioFileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (file) {
      await handleMediaFileSelected(file);
    }
  });

  if (btnVideoUrlStart) {
    btnVideoUrlStart.addEventListener('click', () => {
      startVideoUrlTranscription(videoUrlInput ? videoUrlInput.value : '');
    });
  }
  if (videoUrlInput) {
    videoUrlInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        startVideoUrlTranscription(videoUrlInput.value);
      }
    });
  }

  if (whisperCardEl) {
    ['dragenter', 'dragover'].forEach((evtName) => {
      whisperCardEl.addEventListener(evtName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        whisperCardEl.classList.add('drag-over');
        if (mediaDropZone) mediaDropZone.classList.add('drag-over');
      });
    });
    ['dragleave', 'drop'].forEach((evtName) => {
      whisperCardEl.addEventListener(evtName, (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (evtName === 'drop' || !whisperCardEl.contains(e.relatedTarget)) {
          whisperCardEl.classList.remove('drag-over');
          if (mediaDropZone) mediaDropZone.classList.remove('drag-over');
        }
      });
    });
    whisperCardEl.addEventListener('drop', async (e) => {
      const files = e.dataTransfer && e.dataTransfer.files;
      if (files && files.length > 0) {
        await handleMediaFileSelected(files[0]);
        return;
      }
      const droppedText =
        (e.dataTransfer && (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain'))) || '';
      if (droppedText.trim() && /^https?:\/\//i.test(droppedText.trim())) {
        if (videoUrlInput) videoUrlInput.value = droppedText.trim();
        await startVideoUrlTranscription(droppedText.trim());
      }
    });
  }

  function formatTime(totalSec) {
    const mins = Math.floor(totalSec / 60).toString().padStart(2, '0');
    const secs = (totalSec % 60).toString().padStart(2, '0');
    return `${mins}:${secs}`;
  }

  function startTimer() {
    state.timerInterval = setInterval(() => {
      state.timerSeconds++;
      const timeStr = formatTime(state.timerSeconds);
      timerDisplay.textContent = timeStr;
      statDuration.textContent = timeStr;
    }, 1000);
  }

  function stopTimer() {
    clearInterval(state.timerInterval);
    state.timerInterval = null;
  }

  async function requestMicrophoneAccess() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      dspStatus.textContent = 'Mic Off';
      dspStatus.style.background = 'rgba(239, 68, 68, 0.2)';
      dspStatus.style.color = '#ef4444';
      if (window.location.protocol === 'file:') {
        alert('Браузер блокирует микрофон на file://.\nОткройте сайт через http://localhost:8080/');
      } else {
        showToast('Доступ к микрофону требует localhost или HTTPS. Можно загрузить аудиофайл.');
      }
      return false;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      state.audioStream = stream;

      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        state.audioContext = new AudioCtx();
        const source = state.audioContext.createMediaStreamSource(stream);
        state.analyserNode = state.audioContext.createAnalyser();
        state.analyserNode.fftSize = 64;
        source.connect(state.analyserNode);
      }

      state.recordedAudioChunks = [];
      state.mediaRecorderStopPromise = null;
      try {
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus') ? 'audio/webm;codecs=opus' : (MediaRecorder.isTypeSupported('audio/ogg;codecs=opus') ? 'audio/ogg;codecs=opus' : '');
        state.mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
        state.mediaRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) state.recordedAudioChunks.push(e.data);
        };
        state.mediaRecorderStopPromise = new Promise((resolve) => {
          state.mediaRecorder.addEventListener('stop', () => resolve(), { once: true });
        });
        state.mediaRecorder.start(2500);
      } catch (e) {
        console.warn('MediaRecorder error:', e);
      }

      dspStatus.textContent = 'Mic Live';
      dspStatus.style.background = 'rgba(16, 185, 129, 0.2)';
      dspStatus.style.color = '#10b981';
      return true;

    } catch (err) {
      console.warn('Microphone permission error:', err);
      dspStatus.textContent = 'Mic Off';
      dspStatus.style.background = 'rgba(239, 68, 68, 0.2)';
      dspStatus.style.color = '#ef4444';

      if (window.location.protocol === 'file:') {
        alert('Браузер блокирует микрофон на file://.\nОткройте сайт через http://localhost:8080/');
      } else {
        showToast('Пожалуйста, разрешите доступ к микрофону в браузере.');
      }
      return false;
    }
  }

  async function stopMicrophoneAccess() {
    if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
      try {
        state.mediaRecorder.stop();
        if (state.mediaRecorderStopPromise) {
          await Promise.race([
            state.mediaRecorderStopPromise,
            new Promise((resolve) => setTimeout(resolve, 1500))
          ]);
        }
      } catch (e) {}
    }
    state.mediaRecorderStopPromise = null;
    if (state.audioStream) {
      state.audioStream.getTracks().forEach(t => t.stop());
      state.audioStream = null;
    }
    if (state.audioContext && state.audioContext.state !== 'closed') {
      try { await state.audioContext.close(); } catch (e) {}
      state.audioContext = null;
    }
    state.analyserNode = null;
    if (state.animFrameId) {
      cancelAnimationFrame(state.animFrameId);
      state.animFrameId = null;
    }
    document.querySelectorAll('#waveform-bars .bar').forEach(bar => {
      bar.style.height = '';
    });
    dspStatus.textContent = 'Idle';
    dspStatus.style.background = '';
    dspStatus.style.color = '';
  }

  btnToggleRecord.addEventListener('click', async () => {
    if (state.isRecordingTransitioning) return;
    state.isRecordingTransitioning = true;
    try {
      if (!state.isRecording) {
        await startLessonRecording();
      } else {
        await stopLessonRecording();
      }
    } finally {
      state.isRecordingTransitioning = false;
    }
  });

  async function startLessonRecording() {
    if (state.serverStatus === 'file_protocol') {
      alert('Браузер блокирует микрофон на file://.\nЗапустите start_lecmorph.bat и откройте http://localhost:8080/');
      return;
    }
    if (state.isAudioTranscribing) {
      showToast('Дождитесь окончания текущей расшифровки медиафайла или отмените её.');
      return;
    }
    if (state.serverStatus !== 'online') {
      showToast('Для записи с микрофона нужен локальный сервер (start_lecmorph.bat). В офлайн-режиме доступен Демо-урок.');
      return;
    }
    if (state.serverStatus === 'online') {
      const yCheck = state.apiVerification.yandex;
      if (yCheck && yCheck.status === 'invalid') {
        showToast(yCheck.error || 'API-ключ Yandex SpeechKit недействителен. Вставьте рабочий ключ.');
        setMobileView('tools');
        if (inlineYandexApiKeyInput) inlineYandexApiKeyInput.focus();
        return;
      }
      const yConfigured = Boolean(
        (state.savedKeys && state.savedKeys.yandex && state.savedKeys.yandex.configured) ||
        (state.serverHealth && (state.serverHealth.yandex_configured || state.serverHealth.yandex_api_key_configured))
      );
      if (!yConfigured) {
        showToast('Сначала вставьте API-ключ Yandex SpeechKit в блоке «Распознавание речи».');
        setMobileView('tools');
        if (inlineYandexApiKeyInput) inlineYandexApiKeyInput.focus();
        return;
      }
    }

    const micGranted = await requestMicrophoneAccess();
    if (!micGranted) return;

    state.isRecording = true;
    state.recordingStartTimerSec = state.timerSeconds;
    btnToggleRecord.classList.add('recording');
    recordBtnText.textContent = 'Завершить урок';
    recordingBadge.classList.add('active');
    recordingStatusText.textContent = 'Идёт запись урока';
    liveIndicator.textContent = 'LIVE';
    liveIndicator.className = 'live-pill recording';

    if (emptyFeed) emptyFeed.style.display = 'none';
    startRealWaveform();
    startTimer();

    showToast('Урок начался! Аудио записывается для Yandex SpeechKit.');
  }

  async function stopLessonRecording(options = {}) {
    state.isRecording = false;
    btnToggleRecord.classList.remove('recording');
    recordBtnText.textContent = 'Начать урок';
    recordingBadge.classList.remove('active');
    recordingStatusText.textContent = 'Урок завершен';
    liveIndicator.textContent = 'ЗАВЕРШЕНО';
    liveIndicator.className = 'live-pill';

    stopTimer();
    await stopMicrophoneAccess();

    if (!options.skipTranscription && state.recordedAudioChunks.length > 0) {
      processRecordedVoiceAfterLesson();
    } else {
      state.recordedAudioChunks = [];
    }
  }

  async function processRecordedVoiceAfterLesson() {
    showToast('Отправка аудио в Yandex SpeechKit API...');
    sendAudioToYandexSpeechKit();
  }

  function float32ToInt16PcmBuffer(float32Slice) {
    const int16 = new Int16Array(float32Slice.length);
    for (let i = 0; i < float32Slice.length; i++) {
      const clamped = Math.max(-1, Math.min(1, float32Slice[i]));
      int16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7FFF;
    }
    return int16.buffer;
  }

  function getYandexSttEndpoint() {
    const params = new URLSearchParams({
      topic: 'general',
      lang: 'ru-RU',
      format: 'lpcm',
      sampleRateHertz: '16000',
      literature_text: 'true',
    });
    return `${getApiBaseUrl()}/api/yandex/stt?${params.toString()}`;
  }

  function findBestSplitIndex(float32Data, start, maxSamples, sampleRate) {
    const hardEnd = Math.min(float32Data.length, start + maxSamples);
    if (hardEnd >= float32Data.length) return float32Data.length;

    const windowSamples = Math.floor(0.08 * sampleRate);
    const searchStart = Math.max(start + Math.floor(18 * sampleRate), hardEnd - Math.floor(4 * sampleRate));
    if (searchStart + windowSamples >= hardEnd) return hardEnd;

    let bestEnd = hardEnd;
    let lowestEnergy = Infinity;
    for (let pos = searchStart; pos + windowSamples <= hardEnd; pos += windowSamples) {
      let sumSq = 0;
      for (let i = 0; i < windowSamples; i++) {
        const s = float32Data[pos + i];
        sumSq += s * s;
      }
      if (sumSq < lowestEnergy) {
        lowestEnergy = sumSq;
        bestEnd = pos + Math.floor(windowSamples / 2);
      }
    }
    return bestEnd;
  }

  async function postSttChunkWithRetry(endpoint, pcmBuffer) {
    const retryDelays = [1200, 2500];
    const reqHeaders = buildAuthHeaders({
      'Content-Type': 'application/octet-stream',
    });

    let lastErr = null;
    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
      try {
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: reqHeaders,
          body: pcmBuffer,
        });

        if (response.status === 404 || response.status === 501) {
          const fatal = new Error('Локальный прокси /api/yandex/stt не найден. Запустите сервер через python server.py');
          fatal.isFatal = true;
          throw fatal;
        }

        const rawText = await response.text();
        let data = {};
        try {
          data = rawText ? JSON.parse(rawText) : {};
        } catch (e) {
          data = {};
        }

        if (!response.ok) {
          const msg = data.error_message || data.message || `${response.status} ${response.statusText}`;
          const err = new Error(msg.startsWith('Не задан') ? msg : `Ошибка Yandex API: ${msg}`);
          if (response.status >= 400 && response.status < 500 && response.status !== 429) {
            err.isFatal = true;
            throw err;
          }
          if ((response.status === 429 || response.status >= 500) && attempt < retryDelays.length) {
            lastErr = err;
            await new Promise((r) => setTimeout(r, retryDelays[attempt]));
            continue;
          }
          throw err;
        }
        return data;
      } catch (err) {
        if (err && err.isFatal) throw err;
        lastErr = err;
        if (attempt < retryDelays.length) {
          await new Promise((r) => setTimeout(r, retryDelays[attempt]));
          continue;
        }
        throw lastErr;
      }
    }
    throw lastErr || new Error('Не удалось отправить фрагмент аудио');
  }

  async function recognizeFloat32WithYandexSpeechKit(float32Data, baseTimestampSec = 0, sessionId = state.lessonSessionId, options = {}) {
    const t0 = performance.now();
    const SAMPLE_RATE = 16000;
    const MAX_CHUNK_SAMPLES = 25 * SAMPLE_RATE;
    const endpoint = getYandexSttEndpoint();

    if (sessionId !== state.lessonSessionId) return;

    if (!float32Data || float32Data.length < 3200) {
      showToast('Запись слишком короткая для распознавания.');
      return;
    }

    const chunks = [];
    let cursor = 0;
    while (cursor < float32Data.length) {
      const end = findBestSplitIndex(float32Data, cursor, MAX_CHUNK_SAMPLES, SAMPLE_RATE);
      const slice = float32Data.subarray(cursor, end);
      if (slice.length >= 3200) {
        let maxAmp = 0;
        for (let i = 0; i < slice.length; i++) {
          const v = Math.abs(slice[i]);
          if (v > maxAmp) maxAmp = v;
        }
        if (maxAmp >= 0.002) {
          chunks.push({ start: cursor, slice });
        }
      }
      if (end <= cursor) break;
      cursor = end;
    }

    if (chunks.length === 0) {
      showToast('Yandex SpeechKit: в записи обнаружена только тишина.');
      return;
    }

    let recognizedSegments = 0;
    let failedChunks = 0;
    let lastErrorMsg = '';

    const runToken = options.runToken != null ? options.runToken : state.mediaRunToken;
    for (let idx = 0; idx < chunks.length; idx++) {
      if (sessionId !== state.lessonSessionId || runToken !== state.mediaRunToken) return;
      const { start, slice } = chunks[idx];
      const offsetSec = Math.floor(start / SAMPLE_RATE);
      const pct = Math.round(((idx + 1) / chunks.length) * 95);
      if (options.showProgress) {
        showMediaProgress(
          options.label || 'Распознавание медиа',
          `SpeechKit: фрагмент ${idx + 1} из ${chunks.length} (${formatTime(baseTimestampSec + offsetSec)})`,
          pct
        );
      } else if (chunks.length > 1) {
        showToast(`SpeechKit: распознаём фрагмент ${idx + 1} из ${chunks.length} (${formatTime(baseTimestampSec + offsetSec)})...`);
      }

      const pcmBuffer = float32ToInt16PcmBuffer(slice);
      try {
        const data = await postSttChunkWithRetry(endpoint, pcmBuffer);
        if (sessionId !== state.lessonSessionId || runToken !== state.mediaRunToken) return;
        if (data && data.result && data.result.trim()) {
          addSpeechSegment(cleanRepeatedText(data.result.trim()), baseTimestampSec + offsetSec, null, {
            deferLessonAnalyze: true,
          });
          recognizedSegments++;
        }
      } catch (err) {
        if (err && err.isFatal) throw err;
        failedChunks++;
        lastErrorMsg = err ? err.message : 'ошибка сети';
        console.warn(`Yandex SpeechKit chunk ${idx + 1}/${chunks.length} failed at ${offsetSec}s:`, err);
      }
    }

    if (sessionId !== state.lessonSessionId || runToken !== state.mediaRunToken) return;

    if (recognizedSegments > 0) {
      state.lastSttStats = {
        audioSec: float32Data.length / SAMPLE_RATE,
        processingMs: performance.now() - t0,
        chunks: chunks.length,
        failed: failedChunks,
        at: Date.now(),
      };
      scheduleLessonAnalysis();
    }

    if (failedChunks > 0 && recognizedSegments > 0) {
      showToast(`Распознано фрагментов: ${recognizedSegments} из ${chunks.length} (сбоев: ${failedChunks}: ${lastErrorMsg}).`);
    } else if (failedChunks > 0 && recognizedSegments === 0) {
      throw new Error(lastErrorMsg || 'Не удалось распознать речь');
    } else if (recognizedSegments > 0) {
      showToast(`Yandex SpeechKit успешно распознал речь (фрагментов: ${recognizedSegments})!`);
    } else {
      showToast('Yandex SpeechKit не обнаружил разборчивой речи в записи.');
    }
  }

  async function sendAudioToYandexSpeechKit() {
    if (!state.recordedAudioChunks.length) {
      showToast('Нет записанного аудио для отправки в Yandex SpeechKit.');
      return;
    }
    if (state.isAudioTranscribing) {
      showToast('Дождитесь окончания текущей расшифровки аудио.');
      return;
    }

    const chunksSnapshot = state.recordedAudioChunks.slice();
    const mime = (state.mediaRecorder && state.mediaRecorder.mimeType) || 'audio/webm';
    const baseSec = state.recordingStartTimerSec || 0;
    const sessionId = state.lessonSessionId;
    const runToken = ++state.mediaRunToken;
    state.clientTranscribeCancelled = false;
    state.recordedAudioChunks = [];
    state.isAudioTranscribing = true;

    try {
      const audioBlob = new Blob(chunksSnapshot, { type: mime });
      const arrayBuffer = await audioBlob.arrayBuffer();
      const audioData = await audioBufferTo16kMonoFloat32(arrayBuffer);
      if (sessionId === state.lessonSessionId && runToken === state.mediaRunToken) {
        setLessonAudio(audioBlob, baseSec);
      }
      await recognizeFloat32WithYandexSpeechKit(audioData, baseSec, sessionId, { runToken });
    } catch (err) {
      console.warn('Yandex SpeechKit error:', err);
      showToast('Yandex SpeechKit: ' + err.message);
    } finally {
      state.isAudioTranscribing = false;
    }
  }

  const EXAM_TRIGGER_PATTERNS = [
    /контрольн/i,
    /проверочн/i,
    /самостоятельн/i,
    /экзамен/i,
    /зач[её]т/i,
    /\bтест(?:а|у|ом|е|ы|ов)?\b/i,
    /запомн(?:и|ите)/i,
    /запиш(?:и|ите)/i,
    /главн(?:ый|ая|ое)\s+(?:закон|формула|правило|мысль)/i,
    /в\s+билет/i,
    /типичн(?:ая|ой|ую)\s+ошибк/i,
    /особое\s+внимание/i,
    /обратите\s+внимание/i,
    /это\s+спрошу/i,
    /важнейш(?:ий|ее|ая)\s+момент/i,
    /обязательно\s+(?:знать|выучить|повторить)/i
  ];

  function checkExamRadar(text) {
    const raw = String(text || '');
    return EXAM_TRIGGER_PATTERNS.some((re) => re.test(raw));
  }

  function cleanRepeatedText(text) {
    if (!text) return '';
    return String(text).replace(/([\p{L}\d-]+)(?:,\s*\1){2,}/giu, '$1');
  }

  function sanitizeAndValidateApiKey(raw, prefixRegex, label, options = {}) {
    let val = typeof raw === 'string' ? raw.trim() : '';
    if (prefixRegex) {
      val = val.replace(prefixRegex, '').trim();
    }
    if (!val) {
      if (options.allowEmpty) return { ok: true, value: '' };
      return { ok: false, error: `Введите ${label}.` };
    }
    const upper = val.toUpperCase();
    const badPrefixes = ['YOUR_', 'INSERT_', 'REPLACE_', 'CHANGE_ME', 'EXAMPLE_', 'ВАШ_', 'ВСТАВЬТЕ_'];
    if (
      badPrefixes.some(p => upper.startsWith(p)) ||
      (val.startsWith('<') && val.endsWith('>')) ||
      val === '...' ||
      val === 'AQVN...' ||
      val === 'b1g...' ||
      val.toLowerCase() === 'placeholder'
    ) {
      return { ok: false, error: `${label}: вставьте настоящий ключ, а не пример.` };
    }
    if (/[^\x21-\x7E]/.test(val)) {
      return { ok: false, error: `${label}: допустимы только латинские символы/цифры без пробелов и кириллицы.` };
    }
    return { ok: true, value: val };
  }

  function setWhisperBadgeStyle(text, mode) {
    if (!whisperBadge) return;
    whisperBadge.textContent = text;
    whisperBadge.classList.remove('status-ready', 'status-error', 'status-warn');
    if (mode === 'ready') {
      whisperBadge.classList.add('status-ready');
    } else if (mode === 'error') {
      whisperBadge.classList.add('status-error');
    } else {
      whisperBadge.classList.add('status-warn');
    }
  }

  function formatKeySourceLabel(source) {
    if (source === 'db') return 'в БД';
    if (source === 'custom') return 'свой ключ';
    if (source === 'file') return 'api_keys.txt';
    if (source === 'env') return 'переменные среды';
    return '';
  }

  function setModalKeyIndicator(el, verification, savedInfo) {
    if (!el) return;
    el.classList.remove('ready', 'error', 'warn');
    if (state.serverStatus === 'file_protocol' || state.serverStatus === 'offline') {
      el.textContent = 'НЕТ СЕРВЕРА';
      el.classList.add('warn');
      return;
    }
    if (state.isVerifyingKeys && !verification) {
      el.textContent = 'ПРОВЕРКА...';
      el.classList.add('warn');
      return;
    }
    const configured = Boolean(savedInfo && savedInfo.configured);
    const status = verification ? verification.status : (configured ? 'checking' : 'missing');
    const src = verification ? verification.source : ((savedInfo && savedInfo.source) || 'none');
    const srcTag =
      src === 'db' ? 'В БД' :
      src === 'custom' ? 'СВОЙ КЛЮЧ' :
      src === 'file' ? 'API_KEYS.TXT' :
      src === 'env' ? 'ENV' : '';
    if (status === 'ok') {
      el.textContent = srcTag ? `ПРОВЕРЕН · ${srcTag}` : 'ПРОВЕРЕН';
      el.classList.add('ready');
    } else if (status === 'invalid') {
      el.textContent = srcTag ? `ОШИБКА КЛЮЧА · ${srcTag}` : 'ОШИБКА КЛЮЧА';
      el.classList.add('error');
    } else if (status === 'network_error') {
      el.textContent = srcTag ? `НЕТ СЕТИ · ${srcTag}` : 'НЕТ СЕТИ';
      el.classList.add('warn');
    } else if (status === 'checking') {
      el.textContent = 'ПРОВЕРКА...';
      el.classList.add('warn');
    } else {
      el.textContent = 'НЕ ЗАДАН';
    }
  }

  function setBackendStatusIndicator(status) {
    if (!keyStatusBackend) return;
    keyStatusBackend.classList.remove('ready', 'error', 'warn');
    if (status === 'online') {
      keyStatusBackend.textContent = 'ПОДКЛЮЧЕН';
      keyStatusBackend.classList.add('ready');
    } else if (status === 'checking') {
      keyStatusBackend.textContent = 'ПРОВЕРКА...';
      keyStatusBackend.classList.add('warn');
    } else {
      keyStatusBackend.textContent = 'НЕ ДОСТУПЕН';
      keyStatusBackend.classList.add('error');
    }
  }

  function updateApiStatusBadges() {
    const health = state.serverHealth || {};
    const status = state.serverStatus;
    const savedY = state.savedKeys && state.savedKeys.yandex ? state.savedKeys.yandex : null;
    const savedG = state.savedKeys && state.savedKeys.gigachat ? state.savedKeys.gigachat : null;

    setBackendStatusIndicator(status);

    if (status === 'file_protocol' || status === 'offline') {
      const isFile = status === 'file_protocol';
      const isLocalHost = isFile || window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
      const apiBase = getApiBaseUrl();
      const hasExternalBackend = isGitHubPagesHost() || Boolean(getConfiguredApiBaseUrl());
      const noticeHtml = isFile
        ? 'Страница открыта как файл (<code>file://</code>) — микрофон и сервер недоступны. Запустите <code>start_lecmorph.bat</code> и перейдите на <a href="http://localhost:8080/">http://localhost:8080/</a>.'
        : ((isLocalHost || hasExternalBackend)
            ? `Сервер бэкенда (<code>${escapeHtml(apiBase || window.location.origin)}</code>) не отвечает. Запустите <code>start_lecmorph.bat</code> (или <code>start_lecmorph_network.bat</code> для сети) на ПК и обновите страницу — или <a href="#backend" data-open-backend-settings="1">укажите адрес сервера</a>.`
            : 'Сервер временно недоступен. Попробуйте обновить страницу чуть позже.');

      setWhisperBadgeStyle(isFile ? 'Нужен localhost' : 'Нет сервера', 'warn');
      if (yandexCardDesc) yandexCardDesc.textContent = 'Облачное распознавание речи через Yandex SpeechKit API:';
      if (yandexServerNotice) {
        yandexServerNotice.innerHTML = noticeHtml;
        yandexServerNotice.classList.remove('hidden');
      }
      if (yandexApiInlineBox) yandexApiInlineBox.classList.add('hidden');
      if (sectionYandex) sectionYandex.classList.add('hidden');

      if (gigachatSlotCard && gigachatSlotPill) {
        gigachatSlotCard.classList.remove('ready', 'error');
        gigachatSlotPill.classList.remove('ready', 'error');
        gigachatSlotPill.textContent = isFile ? 'Нужен localhost' : 'Нет сервера';
      }
      if (gigachatSlotText) gigachatSlotText.textContent = 'Требуется подключение к серверу LecMorph.';
      if (gigachatServerNotice) {
        gigachatServerNotice.innerHTML = noticeHtml;
        gigachatServerNotice.classList.remove('hidden');
      }
      if (gigachatApiInlineBox) gigachatApiInlineBox.classList.add('hidden');
      if (gigachatReadyControls) gigachatReadyControls.classList.add('hidden');

      setModalKeyIndicator(keyStatusYandex, null, savedY);
      setModalKeyIndicator(keyStatusGigaChat, null, savedG);
      return;
    }

    if (yandexServerNotice) yandexServerNotice.classList.add('hidden');
    if (gigachatServerNotice) gigachatServerNotice.classList.add('hidden');

    if (videoUrlHint && state.serverHealth) {
      if (state.serverHealth.video_url_supported) {
        videoUrlHint.textContent = 'Поддерживаются Rutube, YouTube, VK Видео, Dzen, Vimeo и прямые ссылки.';
        videoUrlHint.classList.remove('warn');
      } else {
        videoUrlHint.textContent = 'Для ссылок Rutube/YouTube установите: pip install yt-dlp imageio-ffmpeg';
        videoUrlHint.classList.add('warn');
      }
    }

    if (status === 'checking') {
      setWhisperBadgeStyle('Проверка...', 'warn');
      if (gigachatSlotPill) {
        gigachatSlotPill.classList.remove('ready', 'error');
        gigachatSlotPill.textContent = 'Проверка...';
      }
      return;
    }

    const modelName = (state.savedKeys && state.savedKeys.gigachat_model) || health.gigachat_model || 'GigaChat-2-Max';
    const yVer = state.apiVerification.yandex;
    const gVer = state.apiVerification.gigachat;

    const yConfigured = Boolean(savedY && savedY.configured);
    const yStatus = yVer ? yVer.status : (yConfigured ? 'checking' : 'missing');
    const ySrc = yVer ? yVer.source : ((savedY && savedY.source) || 'none');
    const ySrcText = formatKeySourceLabel(ySrc);

    if (yStatus === 'ok') {
      setWhisperBadgeStyle('Подключен', 'ready');
      if (yandexCardDesc) yandexCardDesc.textContent = `Yandex SpeechKit проверен (${ySrcText || 'в БД'}):`;
      if (yandexApiInlineBox) yandexApiInlineBox.classList.add('hidden');
      if (sectionYandex) sectionYandex.classList.remove('hidden');
      if (yandexInlineLinks) yandexInlineLinks.classList.remove('hidden');
    } else if (yStatus === 'network_error') {
      setWhisperBadgeStyle('Нет сети', 'warn');
      if (yandexCardDesc) yandexCardDesc.textContent = `Ключ (${ySrcText || 'в БД'}) не удалось проверить — нет связи с Yandex Cloud:`;
      if (yandexApiInlineBox) yandexApiInlineBox.classList.add('hidden');
      if (sectionYandex) sectionYandex.classList.remove('hidden');
      if (yandexInlineLinks) yandexInlineLinks.classList.remove('hidden');
    } else if (yStatus === 'invalid') {
      setWhisperBadgeStyle('Ошибка ключа', 'error');
      if (yandexCardDesc) yandexCardDesc.textContent = (yVer && yVer.error) || 'Ключ Yandex SpeechKit недействителен. Вставьте рабочий ключ:';
      if (yandexApiInlineBox) yandexApiInlineBox.classList.remove('hidden');
      if (sectionYandex) sectionYandex.classList.remove('hidden');
      if (yandexInlineLinks) yandexInlineLinks.classList.add('hidden');
    } else if (yStatus === 'checking') {
      setWhisperBadgeStyle('Проверка...', 'warn');
      if (yandexCardDesc) yandexCardDesc.textContent = `Проверяем ключ Yandex SpeechKit (${ySrcText || 'в БД'})...`;
      if (yandexApiInlineBox) yandexApiInlineBox.classList.add('hidden');
      if (sectionYandex) sectionYandex.classList.remove('hidden');
      if (yandexInlineLinks) yandexInlineLinks.classList.remove('hidden');
    } else {
      setWhisperBadgeStyle('Нужен ключ', 'warn');
      if (yandexCardDesc) yandexCardDesc.textContent = 'Вставьте API-ключ Yandex SpeechKit — он сохранится в базе данных для вашего аккаунта:';
      if (yandexApiInlineBox) yandexApiInlineBox.classList.remove('hidden');
      if (sectionYandex) sectionYandex.classList.remove('hidden');
      if (yandexInlineLinks) yandexInlineLinks.classList.add('hidden');
    }

    const gConfigured = Boolean(savedG && savedG.configured);
    const gStatus = gVer ? gVer.status : (gConfigured ? 'checking' : 'missing');
    const gSrc = gVer ? gVer.source : ((savedG && savedG.source) || 'none');
    const gSrcText = formatKeySourceLabel(gSrc);

    if (gigachatSlotCard && gigachatSlotPill) {
      gigachatSlotCard.classList.toggle('ready', gStatus === 'ok');
      gigachatSlotCard.classList.toggle('error', gStatus === 'invalid');
      gigachatSlotPill.classList.toggle('ready', gStatus === 'ok');
      gigachatSlotPill.classList.toggle('error', gStatus === 'invalid');
      if (gStatus === 'ok') {
        gigachatSlotPill.textContent = 'Активен';
      } else if (gStatus === 'invalid') {
        gigachatSlotPill.textContent = 'Ошибка ключа';
      } else if (gStatus === 'network_error') {
        gigachatSlotPill.textContent = 'Нет сети';
      } else if (gStatus === 'checking') {
        gigachatSlotPill.textContent = 'Проверка...';
      } else {
        gigachatSlotPill.textContent = 'Нужен ключ';
      }
    }

    if (gStatus === 'ok') {
      if (gigachatSlotText) {
        gigachatSlotText.textContent = `${modelName} проверен (${gSrcText || 'в БД'}): оформляет формулы, придумывает названия уроков и собирает шпоры.`;
      }
      if (gigachatApiInlineBox) gigachatApiInlineBox.classList.add('hidden');
      if (gigachatReadyControls) gigachatReadyControls.classList.remove('hidden');
    } else if (gStatus === 'network_error') {
      if (gigachatSlotText) {
        gigachatSlotText.textContent = `Ключ (${gSrcText || 'в БД'}) не удалось проверить — нет связи со Сбер GigaChat. Демо-урок работает и без сети.`;
      }
      if (gigachatApiInlineBox) gigachatApiInlineBox.classList.add('hidden');
      if (gigachatReadyControls) gigachatReadyControls.classList.remove('hidden');
    } else if (gStatus === 'invalid') {
      if (gigachatSlotText) {
        gigachatSlotText.textContent = (gVer && gVer.error) || 'Ключ Сбер GigaChat недействителен. Вставьте рабочий Authorization Key (Base64):';
      }
      if (gigachatApiInlineBox) gigachatApiInlineBox.classList.remove('hidden');
      if (gigachatReadyControls) gigachatReadyControls.classList.add('hidden');
    } else if (gStatus === 'checking') {
      if (gigachatSlotText) {
        gigachatSlotText.textContent = `Проверяем подключение к ${modelName} (${gSrcText || 'в БД'})...`;
      }
      if (gigachatApiInlineBox) gigachatApiInlineBox.classList.add('hidden');
      if (gigachatReadyControls) gigachatReadyControls.classList.remove('hidden');
    } else {
      if (gigachatSlotText) {
        gigachatSlotText.textContent = 'Вставьте Authorization Key (Base64) от Сбер GigaChat — он сохранится в базе данных для вашего аккаунта:';
      }
      if (gigachatApiInlineBox) gigachatApiInlineBox.classList.remove('hidden');
      if (gigachatReadyControls) gigachatReadyControls.classList.add('hidden');
    }

    if (customYandexApiKeyInput) {
      customYandexApiKeyInput.placeholder =
        savedY && savedY.configured && savedY.maskedKey
          ? `Сохранён в БД: ${savedY.maskedKey} (введите новый для замены)`
          : 'AQVN...';
    }
    if (customGigaChatAuthKeyInput) {
      customGigaChatAuthKeyInput.placeholder =
        savedG && savedG.configured && savedG.maskedKey
          ? `Сохранён в БД: ${savedG.maskedKey} (введите новый для замены)`
          : 'Base64 ключ...';
    }

    setModalKeyIndicator(keyStatusYandex, yVer, savedY);
    setModalKeyIndicator(keyStatusGigaChat, gVer, savedG);
  }

  async function verifyKeysOnServer(keysPayload = {}, options = {}) {
    const seq = ++state.verifyRequestSeq;
    state.isVerifyingKeys = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 13000);
    try {
      const body = Object.assign({ force: Boolean(options.force) }, keysPayload || {});
      if (Array.isArray(options.providers)) {
        body.providers = options.providers;
      }
      const resp = await fetch(`${getApiBaseUrl()}/api/verify-keys`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      const data = await resp.json().catch(() => ({}));
      if (seq !== state.verifyRequestSeq) return null;
      if (!resp.ok) {
        return {
          _httpError: data.error_message || `HTTP ${resp.status}`,
          yandex: { ok: false, status: 'network_error', source: 'none', error: data.error_message || `HTTP ${resp.status}` },
          gigachat: { ok: false, status: 'network_error', source: 'none', error: data.error_message || `HTTP ${resp.status}` },
        };
      }
      if (options.applyToState !== false) {
        if (data.yandex) state.apiVerification.yandex = data.yandex;
        if (data.gigachat) state.apiVerification.gigachat = data.gigachat;
      }
      return data;
    } catch (err) {
      if (seq !== state.verifyRequestSeq) return null;
      const errMsg = err && err.name === 'AbortError'
        ? 'Таймаут проверки ключей (нет ответа от API).'
        : 'Нет связи с сервером или внешним API.';
      const ySrc = (state.savedKeys && state.savedKeys.yandex && state.savedKeys.yandex.source) || 'none';
      const gSrc = (state.savedKeys && state.savedKeys.gigachat && state.savedKeys.gigachat.source) || 'none';
      const fallback = {
        yandex: { ok: false, status: 'network_error', source: ySrc, error: errMsg },
        gigachat: { ok: false, status: 'network_error', source: gSrc, error: errMsg },
      };
      if (options.applyToState !== false) {
        if (!options.providers || options.providers.includes('yandex')) state.apiVerification.yandex = fallback.yandex;
        if (!options.providers || options.providers.includes('gigachat')) state.apiVerification.gigachat = fallback.gigachat;
      }
      return fallback;
    } finally {
      clearTimeout(timer);
      if (seq === state.verifyRequestSeq) {
        state.isVerifyingKeys = false;
        updateApiStatusBadges();
      }
    }
  }

  async function saveKeysToDbApi(payload) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/keys`, {
        method: 'POST',
        headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload || {}),
        signal: controller.signal,
      });
      const data = await resp.json().catch(() => ({}));
      return { ok: resp.ok, status: resp.status, data };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        data: { error_message: err && err.name === 'AbortError' ? 'Таймаут сохранения ключей.' : 'Нет связи с сервером.' },
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function refreshApiHealthAndBadges(options = {}) {
    if (window.location.protocol === 'file:') {
      state.serverStatus = 'file_protocol';
      state.serverHealth = null;
      state.savedKeys = null;
      state.apiVerification = { yandex: null, gigachat: null };
      updateApiStatusBadges();
      return;
    }
    const healthCtrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const healthTimer = healthCtrl ? setTimeout(() => healthCtrl.abort(), 3500) : null;
    try {
      const resp = await fetch(`${getApiBaseUrl()}/api/health`, healthCtrl ? { signal: healthCtrl.signal } : {});
      if (resp.ok) {
        state.serverHealth = await resp.json();
        state.serverStatus = 'online';
      } else {
        state.serverHealth = null;
        state.serverStatus = 'offline';
      }
    } catch (e) {
      state.serverHealth = null;
      state.serverStatus = 'offline';
    } finally {
      if (healthTimer) clearTimeout(healthTimer);
    }
    if (state.serverStatus !== 'online') {
      state.savedKeys = null;
      updateApiStatusBadges();
      return;
    }
    try {
      const keysResp = await fetch(`${getApiBaseUrl()}/api/keys`, {
        headers: buildAuthHeaders(),
      });
      if (keysResp.ok) {
        state.savedKeys = await keysResp.json();
      } else {
        state.savedKeys = null;
      }
    } catch (e) {
      state.savedKeys = null;
    }
    updateApiStatusBadges();
    await verifyKeysOnServer({}, { force: Boolean(options.forceVerify) });
  }

  function isSafeBoardImageUrl(src) {
    if (typeof src !== 'string') return false;
    return /^data:image\/(png|jpeg|jpg|webp|gif|bmp|svg\+xml)[;,]/i.test(src.trim());
  }

  function openBoardImageSafely(imgSrc) {
    if (!isSafeBoardImageUrl(imgSrc)) return;
    let lb = document.getElementById('board-lightbox-overlay');
    if (lb) lb.remove();
    lb = document.createElement('div');
    lb.id = 'board-lightbox-overlay';
    lb.className = 'board-lightbox-overlay';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'board-lightbox-close';
    closeBtn.title = 'Закрыть';
    closeBtn.textContent = '×';
    const img = document.createElement('img');
    img.src = imgSrc;
    img.alt = 'Снимок доски';
    img.className = 'board-lightbox-img';
    const close = () => {
      document.removeEventListener('keydown', onKey);
      lb.remove();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        close();
      }
    };
    closeBtn.addEventListener('click', close);
    lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
    document.addEventListener('keydown', onKey);
    lb.appendChild(closeBtn);
    lb.appendChild(img);
    document.body.appendChild(lb);
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function latexToReadableFallback(latex) {
    return String(latex || '')
      .replace(/\\cdot/g, '·')
      .replace(/\\times/g, '×')
      .replace(/\\mu/g, 'μ')
      .replace(/\\rho/g, 'ρ')
      .replace(/\\nu/g, 'ν')
      .replace(/\\eta/g, 'η')
      .replace(/\\lambda/g, 'λ')
      .replace(/\\omega/g, 'ω')
      .replace(/\\varphi|\\phi/g, 'φ')
      .replace(/\\Phi/g, 'Φ')
      .replace(/\\alpha/g, 'α')
      .replace(/\\beta/g, 'β')
      .replace(/\\gamma/g, 'γ')
      .replace(/\\Delta/g, 'Δ')
      .replace(/\\delta/g, 'δ')
      .replace(/\\sigma/g, 'σ')
      .replace(/\\varepsilon|\\epsilon/g, 'ε')
      .replace(/\\theta/g, 'θ')
      .replace(/\\tau/g, 'τ')
      .replace(/\\pi/g, 'π')
      .replace(/\\cos/g, 'cos')
      .replace(/\\sin/g, 'sin')
      .replace(/\\%/g, '%')
      .replace(/\^2\b/g, '²')
      .replace(/\^3\b/g, '³')
      .replace(/\\sqrt\{([^}]+)\}/g, '√($1)')
      .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
      .replace(/\\mathrm\{([^}]+)\}/g, '$1')
      .replace(/\\text\{([^}]+)\}/g, '$1')
      .replace(/_\{([^}]+)\}/g, '_$1')
      .replace(/\\,/g, ' ');
  }

  function renderLatexFormula(latex, displayMode = false) {
    const clean = String(latex || '').replace(/^\$+|\$+$/g, '').trim();
    if (!clean) return '';
    if (window.katex && typeof window.katex.renderToString === 'function') {
      try {
        return window.katex.renderToString(clean, {
          displayMode,
          throwOnError: false,
          strict: false,
          maxExpand: 100,
          maxSize: 20,
        });
      } catch (e) {}
    }
    return `<code>${escapeHtml(latexToReadableFallback(clean))}</code>`;
  }

  function highlightPlainText(plain, query) {
    const raw = String(plain || '');
    if (!query) {
      return escapeHtml(raw).replace(/\n/g, '<br>');
    }
    const safeQ = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const parts = raw.split(new RegExp(`(${safeQ})`, 'gi'));
    return parts
      .map((part, idx) => {
        const escaped = escapeHtml(part).replace(/\n/g, '<br>');
        return idx % 2 === 1
          ? `<mark class="search-mark">${escaped}</mark>`
          : escaped;
      })
      .join('');
  }

  function renderMathHtml(rawText, searchQuery = '') {
    const text = String(rawText || '');
    const mathPattern = /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\$[^$\n]+?\$|\\\([\s\S]+?\\\))/g;
    let out = '';
    let lastIndex = 0;
    let match;

    while ((match = mathPattern.exec(text)) !== null) {
      if (match.index > lastIndex) {
        out += highlightPlainText(text.slice(lastIndex, match.index), searchQuery);
      }
      const token = match[0];
      const isDisplay =
        (token.startsWith('$$') && token.endsWith('$$')) ||
        (token.startsWith('\\[') && token.endsWith('\\]'));
      const pad =
        token.startsWith('$$') || token.startsWith('\\[') || token.startsWith('\\(') ? 2 : 1;
      const expr = token.slice(pad, -pad);
      out += renderLatexFormula(expr, isDisplay);
      lastIndex = match.index + token.length;
    }

    if (lastIndex < text.length) {
      out += highlightPlainText(text.slice(lastIndex), searchQuery);
    }
    return out;
  }

  const API_BASE_STORAGE_KEY = 'lecmorph_api_base';
  const DEFAULT_LOCAL_BACKEND_URL = 'http://localhost:8080';

  function normalizeApiBaseUrl(rawUrl) {
    const raw = String(rawUrl || '').trim();
    if (!raw) return '';
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
      return `${parsed.protocol}//${parsed.host}${parsed.pathname.replace(/\/+$/, '')}`;
    } catch (e) {
      return '';
    }
  }

  function isGitHubPagesHost() {
    const host = (window.location.hostname || '').toLowerCase();
    return host === 'github.io' || host.endsWith('.github.io');
  }

  function getConfiguredApiBaseUrl() {
    try {
      return normalizeApiBaseUrl(localStorage.getItem(API_BASE_STORAGE_KEY) || '');
    } catch (e) {
      return '';
    }
  }

  function applyConfiguredApiBaseUrl(rawUrl) {
    const raw = String(rawUrl || '').trim();
    if (!raw) {
      try { localStorage.removeItem(API_BASE_STORAGE_KEY); } catch (e) {}
      return { ok: true, url: '' };
    }
    const normalized = normalizeApiBaseUrl(raw);
    if (!normalized) {
      return { ok: false, error: 'Введите корректный URL сервера (например, http://localhost:8080 или https://...).' };
    }
    try { localStorage.setItem(API_BASE_STORAGE_KEY, normalized); } catch (e) {}
    return { ok: true, url: normalized };
  }

  function getApiBaseUrl() {
    const custom = getConfiguredApiBaseUrl();
    if (custom) return custom;
    if (isGitHubPagesHost()) {
      const cfg = window.LECMORPH_CONFIG || {};
      const fromCfg = typeof cfg.githubPagesApiBase === 'string' ? normalizeApiBaseUrl(cfg.githubPagesApiBase) : '';
      return fromCfg || DEFAULT_LOCAL_BACKEND_URL;
    }
    if (window.location.protocol === 'file:') {
      return DEFAULT_LOCAL_BACKEND_URL;
    }
    if (window.location.protocol === 'http:' || window.location.protocol === 'https:') {
      return '';
    }
    return DEFAULT_LOCAL_BACKEND_URL;
  }

  async function callGigaChatApi(path, bodyObj) {
    const response = await fetch(`${getApiBaseUrl()}${path}`, {
      method: 'POST',
      headers: buildAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(bodyObj || {}),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new Error(data.error_message || `HTTP ${response.status}`);
    }
    return data;
  }

  function formatFormulasChipsHtml(formulas) {
    if (!Array.isArray(formulas) || !formulas.length) return '';
    const chips = formulas
      .map((f, idx) => {
        if (!f || (!f.latex && !f.title)) return '';
        const titleHtml = f.title ? `<span class="formula-chip-title">${escapeHtml(f.title)}:</span>` : '';
        const mathHtml = f.latex ? renderLatexFormula(f.latex, false) : '';
        const canCalc = Boolean(window.LecMorphFormulaLab && window.LecMorphFormulaLab.canCalculate(f));
        if (!canCalc) {
          return `<span class="formula-chip" title="${escapeHtml(f.note || '')}">${titleHtml}${mathHtml}</span>`;
        }
        const calcIcon = '<span class="formula-calc-hint" aria-hidden="true">Расчёт</span>';
        return `<button type="button" class="formula-chip formula-chip--interactive" data-formula-idx="${idx}" title="${escapeHtml(f.note || 'Открыть калькулятор формулы')}">${titleHtml}${mathHtml}${calcIcon}</button>`;
      })
      .filter(Boolean)
      .join('');
    return chips ? `<div class="formula-chips">${chips}</div>` : '';
  }

  function enqueueGigaChatTask(taskFn) {
    return new Promise((resolve, reject) => {
      state.aiQueue.push({ taskFn, resolve, reject });
      drainGigaChatQueue();
    });
  }

  async function drainGigaChatQueue() {
    if (state.isAiQueueRunning) return;
    state.isAiQueueRunning = true;
    while (state.aiQueue.length > 0) {
      const item = state.aiQueue.shift();
      try {
        const res = await item.taskFn();
        item.resolve(res);
      } catch (err) {
        item.reject(err);
      }
      if (state.aiQueue.length > 0) {
        const gapMs = state.aiQueue.length > 2 ? 1000 : 450;
        await new Promise((r) => setTimeout(r, gapMs));
      }
    }
    state.isAiQueueRunning = false;
    if (state.pendingLessonAnalyze) {
      state.pendingLessonAnalyze = false;
      scheduleLessonAnalysis();
    }
  }

  async function processSegmentWithGigaChat(segmentObj, options = {}) {
    if (!segmentObj || !segmentObj.text) return;
    if (segmentObj.text.trim().length < 2) {
      if (!options.deferLessonAnalyze) scheduleLessonAnalysis();
      return;
    }

    const sessionId = state.lessonSessionId;
    const prevContext = state.speechItems
      .filter((s) => s.id !== segmentObj.id)
      .slice(-2)
      .map((s) => s.text || s.rawText || '')
      .filter(Boolean)
      .join(' ');
    const card = document.getElementById(segmentObj.id);
    const header = card ? card.querySelector('.speech-header') : null;
    let aiPill = null;
    if (header) {
      aiPill = document.createElement('span');
      aiPill.className = 'ai-formatting-pill';
      aiPill.textContent = 'В очереди GigaChat...';
      header.appendChild(aiPill);
    }

    try {
      const res = await enqueueGigaChatTask(() => {
        if (sessionId !== state.lessonSessionId) {
          return Promise.resolve(null);
        }
        if (aiPill) aiPill.textContent = 'GigaChat расшифровывает формулы...';
        return callGigaChatApi('/api/gigachat/process-segment', {
          text: segmentObj.rawText || segmentObj.text,
          context: prevContext,
        });
      });

      if (!res || sessionId !== state.lessonSessionId) return;

      let changed = false;
      if (res.formatted_text && res.formatted_text.trim()) {
        segmentObj.text = res.formatted_text.trim();
        changed = true;
      }
      if (Array.isArray(res.formulas) && res.formulas.length) {
        const existing = Array.isArray(segmentObj.formulas) ? segmentObj.formulas : [];
        const seen = new Set(existing.map(f => `${f.title}|${f.latex}`));
        const merged = [...existing];
        res.formulas.forEach(f => {
          const key = `${f.title}|${f.latex}`;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(f);
          }
        });
        segmentObj.formulas = merged;
        changed = true;
      }

      if (card) {
        const textEl = card.querySelector('.speech-text');
        if (textEl) {
          textEl.innerHTML = renderMathHtml(segmentObj.text, voiceSearchInput.value.trim());
        }
        const existingChips = card.querySelector('.formula-chips');
        if (existingChips) existingChips.remove();
        const chipsHtml = formatFormulasChipsHtml(segmentObj.formulas);
        if (chipsHtml && textEl) {
          textEl.insertAdjacentHTML('afterend', chipsHtml);
        }

        if (res.is_exam_accent && !segmentObj.isExamRadar) {
          segmentObj.isExamRadar = true;
          changed = true;
          card.classList.add('exam-highlight');
          if (header && !header.querySelector('.exam-pill')) {
            header.insertAdjacentHTML('beforeend', '<span class="exam-pill">Будет на контрольной</span>');
          }
          state.totalRadarHits++;
          statExamRadar.textContent = state.totalRadarHits;
          if (mBadgeRadar) mBadgeRadar.textContent = state.totalRadarHits;
          addRadarNotification(segmentObj);
        }
      }
      if (changed) {
        scheduleLessonSave();
      }
      if (!options.deferLessonAnalyze) {
        scheduleLessonAnalysis();
      }
    } catch (err) {
      console.warn('GigaChat segment processing skipped:', err.message);
    } finally {
      if (aiPill && aiPill.parentNode) aiPill.remove();
    }
  }

  function scheduleLessonAnalysis() {
    if (state.isAiQueueRunning || state.aiQueue.length > 0) {
      state.pendingLessonAnalyze = true;
      return;
    }
    if (state.lessonAnalyzeTimer) clearTimeout(state.lessonAnalyzeTimer);
    state.lessonAnalyzeTimer = setTimeout(() => {
      if (state.isAiQueueRunning || state.aiQueue.length > 0) {
        state.pendingLessonAnalyze = true;
        return;
      }
      runGigaChatLessonAnalysis(false);
    }, 800);
  }

  function addSpeechSegment(text, timestampSec, customBoardImg = null, options = {}) {
    if (emptyFeed) emptyFeed.style.display = 'none';

    const isExamRadar = checkExamRadar(text);
    const id = `speech-${Date.now()}-${++state.segmentSeq}`;
    const timeFormatted = formatTime(timestampSec);

    const segmentObj = {
      id,
      timestampSec,
      timeFormatted,
      rawText: text,
      text,
      formulas: options.formulas || [],
      isExamRadar,
      boardImg: customBoardImg
    };

    state.speechItems.push(segmentObj);

    const wordsCount = text.split(/\s+/).filter(w => w.length > 0).length;
    state.totalWords += wordsCount;
    statWords.textContent = state.totalWords;
    if (mBadgeWords) mBadgeWords.textContent = state.totalWords;

    if (isExamRadar) {
      state.totalRadarHits++;
      statExamRadar.textContent = state.totalRadarHits;
      if (mBadgeRadar) mBadgeRadar.textContent = state.totalRadarHits;
      addRadarNotification(segmentObj);
      showToast('Радар контрольной: учитель сделал акцент на важной формуле.');
    }

    renderSpeechCard(segmentObj);
    scheduleLessonSave();

    if (!options.skipSegmentAi) {
      processSegmentWithGigaChat(segmentObj, options);
    } else if (!options.skipLessonAnalyze && !options.deferLessonAnalyze) {
      scheduleLessonAnalysis();
    }
  }

  function createBoardEmbedElement(imgSrc, timeFormatted) {
    const boardBox = document.createElement('div');
    boardBox.className = 'board-embed-box';

    const headerEl = document.createElement('div');
    headerEl.className = 'board-embed-header';
    const leftSpan = document.createElement('span');
    leftSpan.textContent = `Снимок доски к секунде [${timeFormatted}]`;
    const rightSpan = document.createElement('span');
    rightSpan.textContent = 'Привязано к таймкоду · Увеличить';
    headerEl.appendChild(leftSpan);
    headerEl.appendChild(rightSpan);
    boardBox.appendChild(headerEl);

    const imgEl = document.createElement('img');
    imgEl.className = 'board-embed-img';
    imgEl.alt = 'Снимок доски';
    imgEl.src = imgSrc;
    imgEl.addEventListener('click', () => openBoardImageSafely(imgSrc));
    boardBox.appendChild(imgEl);

    return boardBox;
  }

  function renderSpeechCard(item) {
    const card = document.createElement('div');
    card.className = `speech-card ${item.isExamRadar ? 'exam-highlight' : ''}`;
    card.id = item.id;

    const safeSec = Number.isFinite(Number(item.timestampSec)) ? Number(item.timestampSec) : 0;
    const safeTime = item.timeFormatted || formatTime(safeSec);

    const header = document.createElement('div');
    header.className = 'speech-header';

    const tsBtn = document.createElement('button');
    tsBtn.className = 'timestamp-btn';
    tsBtn.type = 'button';
    tsBtn.innerHTML = `
      <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor">
        <polygon points="5 3 19 12 5 21 5 3"></polygon>
      </svg>
    `;
    tsBtn.appendChild(document.createTextNode(' ' + safeTime));
    tsBtn.addEventListener('click', () => window.playTimestampAudio(safeSec, item.id));
    header.appendChild(tsBtn);

    if (item.isExamRadar) {
      const pill = document.createElement('span');
      pill.className = 'exam-pill';
      pill.textContent = 'Будет на контрольной';
      header.appendChild(pill);
    }
    card.appendChild(header);

    const textDiv = document.createElement('div');
    textDiv.className = 'speech-text';
    textDiv.innerHTML = renderMathHtml(item.text, voiceSearchInput.value.trim());
    card.appendChild(textDiv);

    const chipsHtml = formatFormulasChipsHtml(item.formulas);
    if (chipsHtml) {
      textDiv.insertAdjacentHTML('afterend', chipsHtml);
    }

    if (item.boardImg && isSafeBoardImageUrl(item.boardImg)) {
      card.appendChild(createBoardEmbedElement(item.boardImg, safeTime));
    }

    card.title = 'Нажмите, чтобы прослушать с этого места';
    card.addEventListener('click', (e) => {
      const chipBtn = e.target.closest('.formula-chip--interactive');
      if (chipBtn) {
        e.stopPropagation();
        const fIdx = Number(chipBtn.getAttribute('data-formula-idx'));
        const fObj = Array.isArray(item.formulas) ? item.formulas[fIdx] : null;
        if (fObj && window.LecMorphFormulaLab) {
          window.LecMorphFormulaLab.open(fObj);
        }
        return;
      }
      if (e.target.closest('button, a, img, input, textarea, select, [contenteditable], .katex')) return;
      const sel = window.getSelection();
      if (sel && String(sel).trim().length > 0) return;
      window.playTimestampAudio(safeSec, item.id);
    });

    timelineFeed.appendChild(card);
    timelineFeed.scrollTop = timelineFeed.scrollHeight;
  }

  function addRadarNotification(item) {
    const radarEmpty = radarList.querySelector('.radar-empty');
    if (radarEmpty) radarEmpty.remove();

    radarCountBadge.textContent = `${state.totalRadarHits}`;

    const safeSec = Number.isFinite(Number(item.timestampSec)) ? Number(item.timestampSec) : 0;
    const safeTime = item.timeFormatted || formatTime(safeSec);
    const rawText = String(item.text || '');

    const radarEl = document.createElement('div');
    radarEl.className = 'radar-item';

    const timeEl = document.createElement('div');
    timeEl.className = 'radar-item-time';
    timeEl.textContent = `${safeTime} • Внимание`;

    const textEl = document.createElement('div');
    textEl.className = 'radar-item-text';
    textEl.innerHTML = `«${renderMathHtml(rawText)}»`;

    radarEl.appendChild(timeEl);
    radarEl.appendChild(textEl);

    radarEl.addEventListener('click', () => {
      setMobileView('feed');
      const targetCard = document.getElementById(item.id);
      if (targetCard) {
        targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
        targetCard.classList.remove('card-radar-flash');
        void targetCard.offsetWidth;
        targetCard.classList.add('card-radar-flash');
        setTimeout(() => targetCard.classList.remove('card-radar-flash'), 1900);
      }
    });

    radarList.prepend(radarEl);
  }

  function clearPlayingCardHighlight() {
    if (state.playingCardId) {
      const prev = document.getElementById(state.playingCardId);
      if (prev) prev.classList.remove('speech-card--playing');
      state.playingCardId = null;
    }
  }

  function cleanTextForSpeech(raw) {
    return String(raw || '')
      .replace(/\$\$([\s\S]*?)\$\$/g, ' формула ')
      .replace(/\$([^$]+)\$/g, (_, expr) => ' ' + expr.replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}^_\\]/g, ' ') + ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function setLessonAudio(blobOrFile, offsetSec = 0) {
    if (state.lessonAudioUrl) {
      try { URL.revokeObjectURL(state.lessonAudioUrl); } catch (e) {}
    }
    const url = URL.createObjectURL(blobOrFile);
    state.lessonAudioUrl = url;
    state.lessonAudioOffsetSec = Number.isFinite(Number(offsetSec)) ? Number(offsetSec) : 0;
    if (lessonAudioEl) {
      lessonAudioEl.src = url;
    }
    if (lessonAudioBar) {
      lessonAudioBar.hidden = false;
    }
  }

  function clearLessonAudio() {
    clearPlayingCardHighlight();
    state.pendingAudioSeek = null;
    if (lessonAudioEl) {
      try { lessonAudioEl.pause(); } catch (e) {}
      lessonAudioEl.removeAttribute('src');
      try { lessonAudioEl.load(); } catch (e) {}
    }
    if (state.lessonAudioUrl) {
      try { URL.revokeObjectURL(state.lessonAudioUrl); } catch (e) {}
      state.lessonAudioUrl = null;
    }
    state.lessonAudioOffsetSec = 0;
    if (lessonAudioBar) {
      lessonAudioBar.hidden = true;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (e) {}
    }
  }

  if (lessonAudioEl) {
    lessonAudioEl.addEventListener('loadedmetadata', () => {
      if (state.pendingAudioSeek != null && Number.isFinite(state.pendingAudioSeek)) {
        const target = state.pendingAudioSeek;
        state.pendingAudioSeek = null;
        try { lessonAudioEl.currentTime = target; } catch (e) {}
      }
    });
    lessonAudioEl.addEventListener('timeupdate', () => {
      if (!state.lessonAudioUrl || !state.speechItems.length) return;
      const t = lessonAudioEl.currentTime + state.lessonAudioOffsetSec;
      let matched = null;
      let bestTs = -Infinity;
      for (let i = 0; i < state.speechItems.length; i++) {
        const s = state.speechItems[i];
        const ts = Number.isFinite(Number(s.timestampSec)) ? Number(s.timestampSec) : 0;
        if (ts <= t + 0.35 && ts >= bestTs) {
          bestTs = ts;
          matched = s;
        }
      }
      const nextId = matched ? matched.id : null;
      if (nextId !== state.playingCardId) {
        clearPlayingCardHighlight();
        if (nextId) {
          const el = document.getElementById(nextId);
          if (el) el.classList.add('speech-card--playing');
          state.playingCardId = nextId;
        }
      }
    });
    lessonAudioEl.addEventListener('ended', clearPlayingCardHighlight);
  }

  window.playTimestampAudio = function(seconds, cardId) {
    const safeSec = Number.isFinite(Number(seconds)) ? Number(seconds) : 0;
    const card = document.getElementById(cardId);
    if (card) {
      card.classList.remove('speech-card--flash');
      void card.offsetWidth;
      card.classList.add('speech-card--flash');
      setTimeout(() => card.classList.remove('speech-card--flash'), 1200);
    }

    if (state.lessonAudioUrl && lessonAudioEl) {
      const target = Math.max(0, safeSec - state.lessonAudioOffsetSec - 0.3);
      if (lessonAudioEl.readyState >= 1) {
        state.pendingAudioSeek = null;
        try { lessonAudioEl.currentTime = target; } catch (e) {}
      } else {
        state.pendingAudioSeek = target;
      }
      if (lessonAudioBar) {
        lessonAudioBar.hidden = false;
        lessonAudioBar.scrollIntoView({ block: 'nearest' });
      }
      lessonAudioEl.play().catch(() => {});
      return;
    }

    if ('speechSynthesis' in window) {
      const item = state.speechItems.find((s) => s.id === cardId);
      const textToRead = cleanTextForSpeech(item ? (item.rawText || item.text || '') : '');
      if (textToRead) {
        try {
          window.speechSynthesis.cancel();
          const utter = new SpeechSynthesisUtterance(textToRead);
          utter.lang = 'ru-RU';
          utter.rate = 1.0;
          const onFinish = () => {
            if (state.playingCardId === cardId) clearPlayingCardHighlight();
          };
          utter.onend = onFinish;
          utter.onerror = onFinish;
          clearPlayingCardHighlight();
          if (card) {
            card.classList.add('speech-card--playing');
            state.playingCardId = cardId;
          }
          window.speechSynthesis.speak(utter);
          showToast('Аудиозапись недоступна — озвучиваю текст фразы.');
          return;
        } catch (e) {}
      }
    }

    showToast('Для этого урока нет аудио: запишите урок или загрузите файл.');
  };

  btnSnapBoard.addEventListener('click', () => {
    boardFileInput.click();
  });

  boardFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        attachBoardPhoto(event.target.result, file.name, { isRealPhoto: true });
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  });

  document.querySelectorAll('.preset-buttons .btn-chip').forEach(btn => {
    btn.addEventListener('click', () => {
      const type = btn.getAttribute('data-preset');
      let svgData = '';
      let presetFormula = null;

      if (type === 'formula') {
        svgData = createSvgCanvas('F = m · a', 'II Закон Ньютона: Ускорение прямо пропорционально силе');
        presetFormula = { title: 'II Закон Ньютона', latex: 'F = m \\cdot a', note: 'Ускорение прямо пропорционально силе' };
      } else if (type === 'circuit') {
        svgData = createSvgCanvas('I = U / R', 'Закон Ома: Зависимость тока от напряжения и сопротивления');
        presetFormula = { title: 'Закон Ома', latex: 'I = \\frac{U}{R}', note: 'Зависимость тока от напряжения и сопротивления' };
      } else if (type === 'geometry') {
        svgData = createSvgCanvas('E_кин + E_пот = const', 'Закон сохранения механической энергии в замкнутой системе');
        presetFormula = { title: 'Сохранение энергии', latex: 'E_{\\text{кин}} + E_{\\text{пот}} = \\mathrm{const}', note: 'Закон сохранения механической энергии' };
      } else if (type === 'friction') {
        svgData = createSvgCanvas('F_тр = μ · N', 'Сила трения скольжения: Сила реакции опоры и коэффициент трения');
        presetFormula = { title: 'Сила трения', latex: 'F_{\\text{тр}} = \\mu \\cdot N', note: 'Сила трения скольжения' };
      }

      attachBoardPhoto(svgData, btn.textContent, {
        isRealPhoto: false,
        presetFormula,
      });
    });
  });

  async function recognizeBoardPhotoWithGigaChat(segmentObj, imgSrc, label, options = {}) {
    const sessionId = state.lessonSessionId;
    try {
      showToast('GigaChat распознаёт формулы на снимке доски...');
      const res = await enqueueGigaChatTask(() => {
        if (sessionId !== state.lessonSessionId) {
          return Promise.resolve(null);
        }
        return callGigaChatApi('/api/gigachat/board-ocr', {
          imageDataUrl: imgSrc,
          filename: label || 'board.jpg',
        });
      });
      if (!res || sessionId !== state.lessonSessionId) return;

      if (res.description) {
        const ocrLine = `[Доска: ${label}] ${res.description}`;
        if (options.attachedToExisting && segmentObj.text) {
          segmentObj.text = `${segmentObj.text}\n${ocrLine}`;
        } else {
          segmentObj.text = ocrLine;
        }
      }
      if (Array.isArray(res.formulas) && res.formulas.length) {
        if (options.attachedToExisting) {
          const existing = Array.isArray(segmentObj.formulas) ? segmentObj.formulas : [];
          const seen = new Set(existing.map(f => `${f.title}|${f.latex}`));
          const merged = [...existing];
          res.formulas.forEach(f => {
            const key = `${f.title}|${f.latex}`;
            if (!seen.has(key)) {
              seen.add(key);
              merged.push(f);
            }
          });
          segmentObj.formulas = merged;
        } else {
          segmentObj.formulas = res.formulas;
        }
      }
      const card = document.getElementById(segmentObj.id);
      if (card) {
        const textEl = card.querySelector('.speech-text');
        if (textEl) textEl.innerHTML = renderMathHtml(segmentObj.text, voiceSearchInput.value.trim());
        const existingChips = card.querySelector('.formula-chips');
        if (existingChips) existingChips.remove();
        const chipsHtml = formatFormulasChipsHtml(segmentObj.formulas);
        if (chipsHtml && textEl) textEl.insertAdjacentHTML('afterend', chipsHtml);
      }
      scheduleLessonSave();
      showToast('GigaChat распознал формулы с фото доски!');
      scheduleLessonAnalysis();
    } catch (err) {
      console.warn('Board OCR error:', err.message);
      showToast('GigaChat OCR доски: ' + err.message);
    }
  }

  function attachBoardPhoto(imgSrc, label, options = {}) {
    if (!isSafeBoardImageUrl(imgSrc)) {
      showToast('Неподдерживаемый формат изображения.');
      return;
    }

    const currentSec = state.timerSeconds;
    const formulaText = options.presetFormula ? ` $${options.presetFormula.latex}$` : '';
    const textNotice = `[Снимок доски: ${label}].${formulaText}`;
    const formulas = options.presetFormula ? [options.presetFormula] : [];

    let targetSegment = null;
    let attachedToExisting = false;
    const last = state.speechItems.length > 0 ? state.speechItems[state.speechItems.length - 1] : null;
    const diff = last ? currentSec - last.timestampSec : -1;

    if (last && diff >= 0 && diff < 15) {
      attachedToExisting = true;
      const hadBoardImg = Boolean(last.boardImg);
      last.boardImg = imgSrc;
      if (!hadBoardImg) {
        state.totalPhotos++;
        statPhotos.textContent = state.totalPhotos;
      }
      if (formulas.length) {
        const existing = Array.isArray(last.formulas) ? last.formulas : [];
        const seen = new Set(existing.map(f => `${f.title}|${f.latex}`));
        const merged = [...existing];
        formulas.forEach(f => {
          const key = `${f.title}|${f.latex}`;
          if (!seen.has(key)) {
            seen.add(key);
            merged.push(f);
          }
        });
        last.formulas = merged;
      }
      targetSegment = last;
      const card = document.getElementById(last.id);
      if (card) {
        if (formulas.length) {
          const existingChips = card.querySelector('.formula-chips');
          if (existingChips) existingChips.remove();
          const textEl = card.querySelector('.speech-text');
          const chipsHtml = formatFormulasChipsHtml(last.formulas);
          if (chipsHtml && textEl) textEl.insertAdjacentHTML('afterend', chipsHtml);
        }
        const existingBox = card.querySelector('.board-embed-box');
        const newBox = createBoardEmbedElement(imgSrc, last.timeFormatted);
        if (existingBox) {
          existingBox.replaceWith(newBox);
        } else {
          card.appendChild(newBox);
        }
      }
      scheduleLessonSave();
      scheduleLessonAnalysis();
    } else {
      state.totalPhotos++;
      statPhotos.textContent = state.totalPhotos;
      addSpeechSegment(textNotice, currentSec, imgSrc, {
        skipSegmentAi: true,
        formulas,
      });
      targetSegment = state.speechItems[state.speechItems.length - 1];
    }

    if (options.isRealPhoto && targetSegment) {
      recognizeBoardPhotoWithGigaChat(targetSegment, imgSrc, label, { attachedToExisting });
    } else {
      showToast(`Снимок доски «${label}» привязан к текущей секунде!`);
    }
    setMobileView('feed');
  }

  function createSvgCanvas(formula, title) {
    const svg = `
      <svg xmlns="http://www.w3.org/2000/svg" width="600" height="240" viewBox="0 0 600 240">
        <rect width="100%" height="100%" fill="#0f2618" rx="8"/>
        <rect x="12" y="12" width="576" height="216" fill="none" stroke="#235c36" stroke-width="2" stroke-dasharray="6,6" rx="6"/>
        <text x="30" y="46" fill="#86efac" font-family="'Inter', sans-serif" font-size="15" font-weight="700">${title}</text>
        <line x1="30" y1="62" x2="570" y2="62" stroke="#235c36" stroke-width="1.5"/>
        <text x="300" y="145" fill="#ffffff" font-family="'JetBrains Mono', monospace" font-size="34" font-weight="800" text-anchor="middle">${formula}</text>
        <text x="565" y="212" fill="#4ade80" font-family="'JetBrains Mono', monospace" font-size="12" text-anchor="end">LecMorph • Доска ауд. 301</text>
      </svg>
    `;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  voiceSearchInput.addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    searchClearBtn.style.display = q ? 'block' : 'none';
    filterTimelineBySearch(q);
  });

  searchClearBtn.addEventListener('click', () => {
    voiceSearchInput.value = '';
    searchClearBtn.style.display = 'none';
    filterTimelineBySearch('');
  });

  function filterTimelineBySearch(query) {
    state.speechItems.forEach(item => {
      const card = document.getElementById(item.id);
      if (!card) return;
      const textEl = card.querySelector('.speech-text');
      if (!textEl) return;
      const rawText = (item.text || '').toLowerCase();
      if (!query || rawText.includes(query)) {
        card.style.display = '';
        textEl.innerHTML = renderMathHtml(item.text, voiceSearchInput.value.trim());
      } else {
        card.style.display = 'none';
      }
    });
  }

  tabButtons.forEach(btn => {
    btn.addEventListener('click', () => {
      tabButtons.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      const targetId = 'tab-' + btn.getAttribute('data-tab');
      const targetContent = document.getElementById(targetId);
      if (targetContent) targetContent.classList.add('active');
    });
  });

  function renderCheatsheetAndSummaryFromData(cheatsheet, summary) {
    state.lastCheatsheet = Array.isArray(cheatsheet) ? cheatsheet : [];
    state.lastSummary = summary || null;

    if (state.lastCheatsheet.length > 0) {
      cheatsheetItems.innerHTML = state.lastCheatsheet
        .map((item, idx) => {
          const title = escapeHtml(item.title || `Пункт ${idx + 1}`);
          const formulaHtml = item.latex
            ? `<div class="cheat-formula">${renderLatexFormula(item.latex, false)}</div>`
            : '';
          const noteHtml = item.note
            ? `<div class="cheat-note">${renderMathHtml(item.note)}</div>`
            : '';
          const canCalc = Boolean(window.LecMorphFormulaLab && window.LecMorphFormulaLab.canCalculate(item));
          return `
            <div class="cheat-rule${canCalc ? ' cheat-rule--interactive' : ''}" data-cheat-idx="${idx}"${canCalc ? ' title="Нажмите, чтобы открыть калькулятор формулы"' : ''}>
              <div class="cheat-rule-head">
                <div class="cheat-title">${idx + 1}. ${title}</div>
                ${canCalc ? '<span class="formula-calc-hint">Расчёт</span>' : ''}
              </div>
              ${formulaHtml}
              ${noteHtml}
            </div>
          `;
        })
        .join('');
      cheatsheetItems.querySelectorAll('.cheat-rule--interactive').forEach((el) => {
        el.addEventListener('click', () => {
          const i = Number(el.getAttribute('data-cheat-idx'));
          const fObj = state.lastCheatsheet[i];
          if (fObj && window.LecMorphFormulaLab) {
            window.LecMorphFormulaLab.open(fObj);
          }
        });
      });
    } else {
      cheatsheetItems.innerHTML = '<p class="cheatsheet-empty">Пока недостаточно формул или тезисов для шпаргалки.</p>';
    }

    if (summaryBody && summary) {
      const bullets = [];
      if (summary.topic) {
        bullets.push(`<div class="summary-bullet"><strong>Тема урока:</strong> ${renderMathHtml(summary.topic)}</div>`);
      }
      if (Array.isArray(summary.key_points) && summary.key_points.length) {
        summary.key_points.forEach(pt => {
          bullets.push(`<div class="summary-bullet">• ${renderMathHtml(pt)}</div>`);
        });
      }
      if (summary.exam_accent) {
        bullets.push(`<div class="summary-bullet"><strong>Акцент к контрольной:</strong> ${renderMathHtml(summary.exam_accent)}</div>`);
      }
      if (summary.homework) {
        bullets.push(`<div class="summary-bullet"><strong>Домашнее задание:</strong> ${renderMathHtml(summary.homework)}</div>`);
      }
      summaryBody.innerHTML = bullets.length
        ? bullets.join('')
        : '<p class="cheatsheet-empty">Запишите или загрузите урок для генерации конспекта.</p>';
    }
  }

  function updateCheatsheetAndSummaryLocalFallback() {
    const collectedFormulas = [];
    state.speechItems.forEach(item => {
      if (Array.isArray(item.formulas)) {
        item.formulas.forEach(f => collectedFormulas.push(f));
      }
    });

    const radarNotes = state.speechItems
      .filter(i => i.isExamRadar)
      .map(i => i.text)
      .slice(0, 2);

    const lastSegments = state.speechItems
      .map(i => i.text)
      .filter(Boolean)
      .slice(-3);

    renderCheatsheetAndSummaryFromData(
      collectedFormulas.slice(0, 5),
      {
        topic: state.speechItems[0] ? state.speechItems[0].text.slice(0, 120) : 'Записанный урок',
        key_points: lastSegments,
        exam_accent: radarNotes.join(' ') || 'Выделенных акцентов контрольной пока нет.',
        homework: '',
      }
    );
  }

  async function runGigaChatLessonAnalysis(manualTrigger = false, explicitTopic = '') {
    if (state.serverStatus !== 'online') {
      if (state.speechItems.length) {
        updateCheatsheetAndSummaryLocalFallback();
      } else if (manualTrigger) {
        showToast('Для анализа через GigaChat запустите локальный сервер: python server.py');
      }
      return;
    }
    const topicHint = (explicitTopic || (topicFormulaInput ? topicFormulaInput.value.trim() : '')).trim();
    if (!state.speechItems.length && !topicHint) {
      if (manualTrigger) showToast('Запишите урок, запустите демо или введите тему для формул!');
      return;
    }

    const sessionId = state.lessonSessionId;
    if (state.isAnalyzingLesson && !manualTrigger) {
      state.pendingLessonAnalyze = true;
      return;
    }

    const analysisToken = ++state.activeAnalysisToken;
    state.isAnalyzingLesson = true;
    if (btnGigaChatAnalyze) {
      btnGigaChatAnalyze.disabled = true;
      btnGigaChatAnalyze.textContent = 'GigaChat думает...';
    }
    if (btnTopicFormulas) {
      btnTopicFormulas.disabled = true;
      btnTopicFormulas.textContent = 'Подбор...';
    }

    const transcript = state.speechItems
      .map(item => {
        const fStr = (item.formulas || []).map(f => `[${f.title || 'Формула'}: ${f.latex}]`).join(' ');
        return `[${item.timeFormatted}] ${item.text}${fStr ? ' ' + fStr : ''}`;
      })
      .join('\n');

    try {
      const res = await enqueueGigaChatTask(() => {
        if (sessionId !== state.lessonSessionId || analysisToken !== state.activeAnalysisToken) {
          return Promise.resolve(null);
        }
        return callGigaChatApi('/api/gigachat/analyze-lesson', {
          transcript,
          topicHint,
        });
      });
      if (!res || sessionId !== state.lessonSessionId || analysisToken !== state.activeAnalysisToken) {
        return;
      }
      if (res.lesson_title && (state.isLessonTitleAuto || !state.currentLessonTitle)) {
        state.currentLessonTitle = res.lesson_title;
      }
      renderCheatsheetAndSummaryFromData(res.cheatsheet || [], res.summary || {});
      saveCurrentLessonToDb();
      if (manualTrigger) {
        showToast(
          topicHint
            ? `GigaChat подобрал формулы по теме «${topicHint}»!`
            : 'GigaChat обновил формулы, шпаргалку 5x5 и конспект!'
        );
      }
    } catch (err) {
      if (sessionId !== state.lessonSessionId || analysisToken !== state.activeAnalysisToken) {
        return;
      }
      console.warn('GigaChat analyze error:', err.message);
      if (state.speechItems.length) {
        updateCheatsheetAndSummaryLocalFallback();
      }
      if (manualTrigger) {
        showToast('GigaChat: ' + err.message);
      }
    } finally {
      if (analysisToken === state.activeAnalysisToken) {
        state.isAnalyzingLesson = false;
        if (btnGigaChatAnalyze) {
          btnGigaChatAnalyze.disabled = false;
          btnGigaChatAnalyze.textContent = 'Обновить с ИИ';
        }
        if (btnTopicFormulas) {
          btnTopicFormulas.disabled = false;
          btnTopicFormulas.textContent = 'По теме';
        }
      }
    }
  }

  async function copyTextToClipboard(text, successMsg) {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        showToast(successMsg);
        return;
      }
    } catch (e) {}

    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (ok) {
        showToast(successMsg);
        return;
      }
    } catch (e) {}

    showToast('Не удалось скопировать текст автоматически. Выделите и скопируйте вручную.');
  }

  btnCopyCheat.addEventListener('click', () => {
    const text = state.lastCheatsheet.length
      ? 'ШПАРГАЛКА LECMORPH (powered by GigaChat):\n' +
        state.lastCheatsheet
          .map((item, idx) => `${idx + 1}) ${item.title || 'Формула'}: ${latexToReadableFallback(item.latex || '')} ${item.note ? '(' + item.note + ')' : ''}`)
          .join('\n')
      : (cheatsheetItems.innerText || '').trim();
    copyTextToClipboard(text, 'Шпаргалка 5x5 скопирована в буфер обмена!');
  });

  btnCopySummary.addEventListener('click', () => {
    const text = (summaryBody && summaryBody.innerText ? summaryBody.innerText.trim() : '') + '\n\npowered by GigaChat';
    copyTextToClipboard(text, 'Мини-конспект скопирован в буфер обмена!');
  });

  function resetLessonAsyncWork() {
    state.lessonSessionId++;
    state.activeAnalysisToken++;
    cancelActiveMediaTranscription(true);
    state.isAnalyzingLesson = false;
    state.pendingLessonAnalyze = false;
    state.pendingLessonSave = false;
    if (state.lessonAnalyzeTimer) {
      clearTimeout(state.lessonAnalyzeTimer);
      state.lessonAnalyzeTimer = null;
    }
    if (state.lessonSaveTimer) {
      clearTimeout(state.lessonSaveTimer);
      state.lessonSaveTimer = null;
    }
    if (state.demoTimers.length) {
      state.demoTimers.forEach(t => clearTimeout(t));
      state.demoTimers = [];
    }
    while (state.aiQueue.length > 0) {
      const queued = state.aiQueue.shift();
      try { queued.resolve(null); } catch (e) {}
    }
    if (btnGigaChatAnalyze) {
      btnGigaChatAnalyze.disabled = false;
      btnGigaChatAnalyze.textContent = 'Обновить с ИИ';
    }
    if (btnTopicFormulas) {
      btnTopicFormulas.disabled = false;
      btnTopicFormulas.textContent = 'По теме';
    }
    if (voiceSearchInput) voiceSearchInput.value = '';
    if (searchClearBtn) searchClearBtn.style.display = 'none';
    state.lastSttStats = null;
    clearLessonAudio();
  }

  btnLoadDemo.addEventListener('click', () => runFullDemoPresentation(false));
  if (btnEmptyDemo) btnEmptyDemo.addEventListener('click', () => runFullDemoPresentation(false));

  function runFullDemoPresentation(instant = false) {
    if (state.isRecording) {
      showToast('Сначала завершите текущую запись урока.');
      return;
    }
    resetLessonAsyncWork();
    const sessionId = state.lessonSessionId;

    timelineFeed.innerHTML = '';
    state.speechItems = [];
    state.totalWords = 0;
    state.totalPhotos = 0;
    state.totalRadarHits = 0;
    state.currentLessonId = null;
    state.currentLessonTitle = '';
    state.isLessonTitleAuto = true;
    state.lastCheatsheet = [];
    state.lastSummary = null;

    statWords.textContent = '0';
    if (mBadgeWords) mBadgeWords.textContent = '0';
    statPhotos.textContent = '0';
    statExamRadar.textContent = '0';
    if (mBadgeRadar) mBadgeRadar.textContent = '0';
    radarCountBadge.textContent = '0';
    if (topicFormulaInput) topicFormulaInput.value = '';
    radarList.innerHTML = '<div class="radar-empty">Пока триггеров нет. Слушаем учителя...</div>';
    cheatsheetItems.innerHTML = '<p class="cheatsheet-empty">Начните урок или запустите демо, чтобы нейросеть выделила формулы и законы.</p>';
    summaryBody.innerHTML = '<p class="cheatsheet-empty">Идет распознавание речи. Лаконичный конспект будет сгенерирован автоматически.</p>';

    setMobileView('feed');
    liveIndicator.textContent = 'ДЕМО-УРОК';
    liveIndicator.className = 'live-pill';

    const demoScript = [
      {
        time: 5,
        text: 'Здравствуйте, одиннадцатый класс. Садитесь. Сегодня у нас важнейшая тема: динамика материальной точки и законы сохранения в механике.',
        board: null,
        formulas: []
      },
      {
        time: 24,
        text: 'Начнем со второго закона Ньютона ($F = m \\cdot a$). Посмотрите на доску: ускорение материальной точки прямо пропорционально равнодействующей всех сил и обратно пропорционально массе.',
        board: createSvgCanvas('F = m · a', 'II Закон Ньютона (Векторная форма)'),
        formulas: [{ title: 'II Закон Ньютона', latex: 'F = m \\cdot a', note: 'Ускорение пропорционально силе' }]
      },
      {
        time: 48,
        text: 'А вот теперь внимание! Обязательно запишите, это главный закон, который 100% будет на контрольной работе: полная механическая энергия замкнутой системы тел ($E_{\\text{кин}} + E_{\\text{пот}} = \\mathrm{const}$) остается постоянной величиной!',
        board: createSvgCanvas('E_кин + E_пот = const', 'Закон сохранения механической энергии'),
        formulas: [{ title: 'Сохранение энергии', latex: 'E_{\\text{кин}} + E_{\\text{пот}} = \\mathrm{const}', note: 'Для замкнутой системы' }]
      },
      {
        time: 85,
        text: 'Типичная ошибка на экзамене: многие забывают, что если действуют силы сопротивления или трения, механическая энергия переходит во внутреннюю энергию теплоты $Q$.',
        board: null,
        formulas: []
      },
      {
        time: 120,
        text: 'Запомните формулу силы трения скольжения: $F_{\\text{тр}} = \\mu \\cdot N$. На дом параграф 14, номера 3.12 и 3.14.',
        board: createSvgCanvas('F_тр = μ · N', 'Сила трения скольжения'),
        formulas: [{ title: 'Сила трения', latex: 'F_{\\text{тр}} = \\mu \\cdot N', note: 'Зависит от коэффициента трения и реакции опоры' }]
      }
    ];

    demoScript.forEach((item, index) => {
      const delay = instant === true ? 0 : index * 380;
      const timerId = setTimeout(() => {
        if (sessionId !== state.lessonSessionId) return;
        addSpeechSegment(item.text, item.time, item.board, {
          skipSegmentAi: true,
          skipLessonAnalyze: index < demoScript.length - 1,
          formulas: item.formulas,
        });
        if (item.board) {
          state.totalPhotos++;
          statPhotos.textContent = state.totalPhotos;
        }
        if (index === demoScript.length - 1) {
          updateCheatsheetAndSummaryLocalFallback();
        }
      }, delay);
      state.demoTimers.push(timerId);
    });

    state.timerSeconds = 145;
    const durStr = formatTime(state.timerSeconds);
    timerDisplay.textContent = durStr;
    statDuration.textContent = durStr;

    showToast('Демо-урок успешно загружен! Готово для демонстрации на защите.');
  }

  function createWaveformBars() {
    const container = document.getElementById('waveform-bars');
    if (!container) return;
    container.innerHTML = '';
    for (let i = 0; i < 28; i++) {
      const bar = document.createElement('div');
      bar.className = 'bar';
      container.appendChild(bar);
    }
  }

  function startRealWaveform() {
    const bars = document.querySelectorAll('#waveform-bars .bar');
    if (!bars.length || !state.analyserNode) return;

    const dataArray = new Uint8Array(state.analyserNode.frequencyBinCount);

    function draw() {
      if (!state.isRecording) return;
      state.animFrameId = requestAnimationFrame(draw);

      state.analyserNode.getByteFrequencyData(dataArray);

      bars.forEach((bar, index) => {
        const val = dataArray[index % dataArray.length] || 0;
        const height = Math.max(3, Math.floor((val / 255) * 30));
        bar.style.height = `${height}px`;
      });
    }

    draw();
  }

  fabMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    fabDropdown.classList.toggle('show');
  });

  document.addEventListener('click', (e) => {
    if (!fabDropdown.contains(e.target) && e.target !== fabMenuBtn) {
      fabDropdown.classList.remove('show');
    }
  });

  menuExportPdf.addEventListener('click', () => {
    fabDropdown.classList.remove('show');
    showToast('Форматирование конспекта... Отправка на печать / PDF!');
    window.print();
  });

  menuAbout.addEventListener('click', () => {
    fabDropdown.classList.remove('show');
    alert(
      'LecMorph (v1.0 Ready)\n\n' +
      'Возможности:\n' +
      '• Распознавание речи через Yandex SpeechKit API\n' +
      '• Привязка фото доски по времени лекции\n' +
      '• Радар контрольной (акценты учителя)\n' +
      '• Шпаргалка 5x5 и Мини-конспект (powered by GigaChat)\n' +
      '• Полная адаптация под телефоны и планшеты'
    );
  });

  function showToast(message) {
    const existing = document.querySelector('.toast-notification');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast-notification';
    toast.textContent = message;
    document.body.appendChild(toast);

    requestAnimationFrame(() => {
      toast.classList.add('show');
    });

    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 260);
    }, 2800);
  }

  const urlParams = new URLSearchParams(window.location.search);
  const apiParam = urlParams.get('api');
  if (apiParam !== null) {
    const trimmedApi = apiParam.trim();
    if (!trimmedApi || trimmedApi === 'reset' || trimmedApi === 'auto') {
      applyConfiguredApiBaseUrl('');
    } else {
      const normalized = normalizeApiBaseUrl(trimmedApi);
      const currentApi = getConfiguredApiBaseUrl();
      if (normalized && normalized !== currentApi) {
        if (window.confirm(`Подключить LecMorph к внешнему серверу?\n${normalized}\n\nПодтверждайте только для доверенного адреса.`)) {
          state.authToken = '';
          state.currentUser = null;
          localStorage.removeItem('lecmorph_auth_token');
          localStorage.removeItem('lecmorph_current_user');
          applyConfiguredApiBaseUrl(normalized);
        }
      }
    }
  }
  const demoParam = urlParams.get('demo');
  if (demoParam) {
    const isInstant = demoParam === 'instant' || demoParam === 'fast';
    if (isInstant) {
      runFullDemoPresentation(true);
    } else {
      setTimeout(() => runFullDemoPresentation(false), 300);
    }
  }

  const viewParam = urlParams.get('view');
  if (viewParam) {
    setMobileView(viewParam);
  }

  function generateStrongGuestId() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return 'g_' + window.crypto.randomUUID().replace(/-/g, '');
    }
    if (window.crypto && typeof window.crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      window.crypto.getRandomValues(bytes);
      return 'g_' + Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
    }
    return 'g_' + Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }

  function getGuestId() {
    if (state.guestId && state.guestId.length >= 16) return state.guestId;
    let gid = localStorage.getItem('lecmorph_guest_id');
    if (!gid || gid.length < 16) {
      gid = generateStrongGuestId();
      localStorage.setItem('lecmorph_guest_id', gid);
    }
    state.guestId = gid;
    return gid;
  }

  function rotateGuestId() {
    const gid = generateStrongGuestId();
    state.guestId = gid;
    localStorage.setItem('lecmorph_guest_id', gid);
    return gid;
  }

  function buildAuthHeaders(extra = {}) {
    const headers = Object.assign({}, extra || {});
    headers['X-LecMorph-Guest'] = getGuestId();
    if (state.authToken) {
      headers['Authorization'] = `Bearer ${state.authToken}`;
    }
    return headers;
  }

  async function apiFetch(path, options = {}) {
    const headers = buildAuthHeaders(options.headers || {});
    const resp = await fetch(`${getApiBaseUrl()}${path}`, { ...options, headers });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      const err = new Error(data.error_message || `HTTP ${resp.status}`);
      err.status = resp.status;
      throw err;
    }
    return data;
  }

  function formatHistoryDate(isoStr) {
    if (!isoStr) return '';
    try {
      const d = new Date(isoStr);
      return d.toLocaleString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch (e) {
      return '';
    }
  }

  function openHistoryDrawer() {
    if (historyDrawer) historyDrawer.classList.add('open');
    if (historyDrawerBackdrop) historyDrawerBackdrop.classList.remove('hidden');
  }

  function closeHistoryDrawer() {
    if (historyDrawer) historyDrawer.classList.remove('open');
    if (historyDrawerBackdrop) historyDrawerBackdrop.classList.add('hidden');
  }

  function toggleHistoryDrawer() {
    if (!historyDrawer) return;
    if (historyDrawer.classList.contains('open')) {
      closeHistoryDrawer();
    } else {
      openHistoryDrawer();
      fetchLessonsHistory();
    }
  }

  function renderHistoryList() {
    if (!historyList) return;
    if (historyCountPill) {
      historyCountPill.textContent = String(state.lessonsHistory.length);
    }
    if (!state.lessonsHistory.length) {
      historyList.innerHTML = '<div class="history-empty">Сохранённых уроков пока нет. Начните запись или запустите демо.</div>';
      return;
    }
    historyList.innerHTML = state.lessonsHistory
      .map(item => {
        const activeClass = state.currentLessonId === item.id ? 'active' : '';
        const dateStr = formatHistoryDate(item.updatedAt || item.createdAt);
        const durStr = formatTime(item.durationSec || 0);
        return `
          <div class="history-item ${activeClass}" data-lesson-id="${item.id}">
            <div class="history-item-main">
              <div class="history-item-title">${escapeHtml(item.title || 'Без названия')}</div>
              <div class="history-item-meta">${dateStr} · ${durStr} · ${item.totalWords || 0} сл.</div>
            </div>
            <button class="history-item-del" type="button" data-del-lesson="${item.id}" title="Удалить урок">&times;</button>
          </div>
        `;
      })
      .join('');

    historyList.querySelectorAll('.history-item').forEach(el => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('.history-item-del')) return;
        const id = parseInt(el.getAttribute('data-lesson-id'), 10);
        if (id) loadLessonFromDb(id);
      });
    });

    historyList.querySelectorAll('.history-item-del').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const id = parseInt(btn.getAttribute('data-del-lesson'), 10);
        if (id) deleteLessonFromDb(id);
      });
    });
  }

  async function fetchLessonsHistory() {
    try {
      const data = await apiFetch('/api/lessons');
      state.lessonsHistory = Array.isArray(data.lessons) ? data.lessons : [];
      renderHistoryList();
    } catch (err) {
      console.warn('History fetch skipped:', err.message);
    }
  }

  function scheduleLessonSave() {
    if (state.lessonSaveTimer) clearTimeout(state.lessonSaveTimer);
    state.lessonSaveTimer = setTimeout(() => {
      saveCurrentLessonToDb();
    }, 600);
  }

  async function saveCurrentLessonToDb() {
    if (state.serverStatus !== 'online') return;
    if (state.isSavingLesson) {
      state.pendingLessonSave = true;
      return;
    }

    const sessionId = state.lessonSessionId;
    const topicHint = topicFormulaInput ? topicFormulaInput.value.trim() : '';
    const hasContent = state.speechItems.length > 0 || state.lastCheatsheet.length > 0 || Boolean(state.lastSummary);
    if (!hasContent) return;

    const fallbackTitle = topicHint
      || (state.lastSummary && state.lastSummary.topic)
      || (state.speechItems[0] ? state.speechItems[0].text.replace(/\$[^$]*\$/g, '').trim().slice(0, 42) : '')
      || 'Новый урок';

    const titleToSave = (state.currentLessonTitle || fallbackTitle || 'Новый урок').trim();

    state.isSavingLesson = true;
    try {
      const saved = await apiFetch('/api/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: state.currentLessonId,
          title: titleToSave,
          topicHint,
          durationSec: state.timerSeconds,
          totalWords: state.totalWords,
          totalPhotos: state.totalPhotos,
          totalRadarHits: state.totalRadarHits,
          segments: state.speechItems,
          cheatsheet: state.lastCheatsheet,
          summary: state.lastSummary || {},
        }),
      });
      if (sessionId === state.lessonSessionId) {
        state.currentLessonId = saved.id;
        if (!state.currentLessonTitle) state.currentLessonTitle = saved.title;
      }
      if (historyDrawer && historyDrawer.classList.contains('open')) {
        fetchLessonsHistory();
      }
    } catch (err) {
      console.warn('Save lesson failed:', err.message);
    } finally {
      state.isSavingLesson = false;
      if (state.pendingLessonSave) {
        state.pendingLessonSave = false;
        saveCurrentLessonToDb();
      }
    }
  }

  async function loadLessonFromDb(lessonId) {
    try {
      const data = await apiFetch(`/api/lessons/${lessonId}`);
      const lesson = data.lesson;
      if (!lesson) return;

      if (state.isRecording) {
        await stopLessonRecording({ skipTranscription: true });
      }
      resetLessonAsyncWork();

      timelineFeed.innerHTML = '';
      radarList.innerHTML = '<div class="radar-empty">Пока триггеров нет. Слушаем учителя...</div>';
      state.speechItems = Array.isArray(lesson.segments) ? lesson.segments : [];
      state.currentLessonId = lesson.id;
      state.currentLessonTitle = lesson.title || '';
      state.isLessonTitleAuto = false;
      state.totalWords = lesson.totalWords || 0;
      state.totalPhotos = lesson.totalPhotos || 0;
      state.totalRadarHits = 0;
      state.timerSeconds = lesson.durationSec || 0;

      if (topicFormulaInput) topicFormulaInput.value = lesson.topicHint || '';
      statWords.textContent = state.totalWords;
      if (mBadgeWords) mBadgeWords.textContent = state.totalWords;
      statPhotos.textContent = state.totalPhotos;
      const durStr = formatTime(state.timerSeconds);
      timerDisplay.textContent = durStr;
      statDuration.textContent = durStr;

      if (state.speechItems.length > 0) {
        if (emptyFeed) emptyFeed.style.display = 'none';
        state.speechItems.forEach(item => {
          renderSpeechCard(item);
          if (item.isExamRadar) {
            state.totalRadarHits++;
            addRadarNotification(item);
          }
        });
      } else if (emptyFeed) {
        timelineFeed.appendChild(emptyFeed);
        emptyFeed.style.display = '';
      }

      statExamRadar.textContent = state.totalRadarHits;
      if (mBadgeRadar) mBadgeRadar.textContent = state.totalRadarHits;
      radarCountBadge.textContent = String(state.totalRadarHits);

      if ((lesson.cheatsheet && lesson.cheatsheet.length) || (lesson.summary && Object.keys(lesson.summary).length)) {
        renderCheatsheetAndSummaryFromData(lesson.cheatsheet || [], lesson.summary || {});
      } else {
        state.lastCheatsheet = [];
        state.lastSummary = null;
        cheatsheetItems.innerHTML = '<p class="cheatsheet-empty">Начните урок или запустите демо, чтобы нейросеть выделила формулы и законы.</p>';
        summaryBody.innerHTML = '<p class="cheatsheet-empty">Идет распознавание речи. Лаконичный конспект будет сгенерирован автоматически.</p>';
      }

      liveIndicator.textContent = 'ИЗ ИСТОРИИ';
      liveIndicator.className = 'live-pill';
      renderHistoryList();
      closeHistoryDrawer();
      setMobileView('feed');
      showToast(`Загружен конспект: ${lesson.title}`);
    } catch (err) {
      showToast('Не удалось загрузить урок: ' + err.message);
    }
  }

  async function deleteLessonFromDb(lessonId) {
    try {
      await apiFetch(`/api/lessons/${lessonId}`, { method: 'DELETE' });
      if (state.currentLessonId === lessonId) {
        state.currentLessonId = null;
      }
      await fetchLessonsHistory();
      showToast('Конспект удалён из истории.');
    } catch (err) {
      showToast('Ошибка удаления: ' + err.message);
    }
  }

  function startNewLesson(silent = false) {
    if (state.isRecording) {
      if (!silent) showToast('Сначала завершите текущую запись урока.');
      return;
    }
    resetLessonAsyncWork();

    state.speechItems = [];
    state.currentLessonId = null;
    state.currentLessonTitle = '';
    state.isLessonTitleAuto = true;
    state.totalWords = 0;
    state.totalPhotos = 0;
    state.totalRadarHits = 0;
    state.timerSeconds = 0;
    state.lastCheatsheet = [];
    state.lastSummary = null;

    statWords.textContent = '0';
    if (mBadgeWords) mBadgeWords.textContent = '0';
    statPhotos.textContent = '0';
    statExamRadar.textContent = '0';
    if (mBadgeRadar) mBadgeRadar.textContent = '0';
    radarCountBadge.textContent = '0';
    timerDisplay.textContent = '00:00';
    statDuration.textContent = '00:00';
    if (topicFormulaInput) topicFormulaInput.value = '';
    liveIndicator.textContent = 'ГОТОВ';
    liveIndicator.className = 'live-pill';

    timelineFeed.innerHTML = '';
    if (emptyFeed) {
      timelineFeed.appendChild(emptyFeed);
      emptyFeed.style.display = '';
    }
    radarList.innerHTML = '<div class="radar-empty">Пока триггеров нет. Слушаем учителя...</div>';
    cheatsheetItems.innerHTML = '<p class="cheatsheet-empty">Начните урок или запустите демо, чтобы нейросеть выделила формулы и законы.</p>';
    summaryBody.innerHTML = '<p class="cheatsheet-empty">Идет распознавание речи. Лаконичный конспект будет сгенерирован автоматически.</p>';

    renderHistoryList();
    closeHistoryDrawer();
    setMobileView('feed');
    if (!silent) showToast('Создан новый чистый конспект.');
  }

  function loadCurrentUser() {
    try {
      const raw = localStorage.getItem('lecmorph_current_user');
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function updateAuthHeaderUI() {
    if (!authProfileLabel) return;
    if (state.currentUser) {
      const groupPart = state.currentUser.group ? ` (${state.currentUser.group})` : '';
      authProfileLabel.textContent = `${state.currentUser.name}${groupPart}`;
    } else {
      authProfileLabel.textContent = 'Войти';
    }
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    authTabBtns.forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-auth-tab') === mode);
    });
    if (authPaneRegister) authPaneRegister.style.display = mode === 'register' ? 'block' : 'none';
    if (authPaneLogin) authPaneLogin.style.display = mode === 'login' ? 'block' : 'none';
    if (btnAuthSubmit) {
      btnAuthSubmit.textContent = mode === 'register' ? 'Зарегистрироваться' : 'Войти';
    }
  }

  function openAuthModal() {
    if (!authModalOverlay) return;
    if (state.currentUser) {
      if (authModalTitle) authModalTitle.textContent = 'Профиль ученика';
      if (authGuestBody) authGuestBody.classList.add('hidden');
      if (authGuestFooter) authGuestFooter.classList.add('hidden');
      if (authProfileBody) authProfileBody.classList.remove('hidden');
      if (authProfileFooter) authProfileFooter.classList.remove('hidden');
      if (profileAvatarLetter) {
        profileAvatarLetter.textContent = (state.currentUser.name || 'У').charAt(0).toUpperCase();
      }
      if (profileDisplayName) profileDisplayName.textContent = state.currentUser.name || 'Ученик';
      if (profileDisplaySub) {
        const g = state.currentUser.group ? `${state.currentUser.group} · ` : '';
        profileDisplaySub.textContent = `${g}${state.currentUser.email || ''}`;
      }
    } else {
      if (authModalTitle) authModalTitle.textContent = 'Аккаунт LecMorph';
      if (authGuestBody) authGuestBody.classList.remove('hidden');
      if (authGuestFooter) authGuestFooter.classList.remove('hidden');
      if (authProfileBody) authProfileBody.classList.add('hidden');
      if (authProfileFooter) authProfileFooter.classList.add('hidden');
      setAuthMode(state.authMode || 'register');
    }
    authModalOverlay.classList.remove('hidden');
  }

  function closeAuthModal() {
    if (authModalOverlay) authModalOverlay.classList.add('hidden');
  }

  function openPrivacyModal() {
    if (privacyModalOverlay) privacyModalOverlay.classList.remove('hidden');
  }

  function closePrivacyModal() {
    if (privacyModalOverlay) privacyModalOverlay.classList.add('hidden');
  }

  function openTermsModal() {
    if (termsModalOverlay) termsModalOverlay.classList.remove('hidden');
  }

  function closeTermsModal() {
    if (termsModalOverlay) termsModalOverlay.classList.add('hidden');
  }

  function openApiKeysModal(focusSection = null) {
    if (!apiKeysModalOverlay) return;
    const savedY = state.savedKeys && state.savedKeys.yandex ? state.savedKeys.yandex : null;
    const savedG = state.savedKeys && state.savedKeys.gigachat ? state.savedKeys.gigachat : null;

    if (customYandexApiKeyInput) {
      customYandexApiKeyInput.value = '';
      customYandexApiKeyInput.type = 'password';
    }
    if (customYandexFolderIdInput) {
      customYandexFolderIdInput.value = (savedY && savedY.folderId) || '';
    }
    if (customGigaChatAuthKeyInput) {
      customGigaChatAuthKeyInput.value = '';
      customGigaChatAuthKeyInput.type = 'password';
    }
    if (customGigaChatScopeSelect) {
      customGigaChatScopeSelect.value = (savedG && savedG.scope) || '';
    }
    if (customBackendUrlInput) {
      customBackendUrlInput.value = getConfiguredApiBaseUrl();
      customBackendUrlInput.placeholder = isGitHubPagesHost() ? DEFAULT_LOCAL_BACKEND_URL : window.location.origin;
    }

    if (guideDetailsYandex) guideDetailsYandex.open = focusSection === 'yandex-guide';
    if (guideDetailsGigaChat) guideDetailsGigaChat.open = focusSection === 'gigachat-guide';

    updateApiStatusBadges();
    if (!state.savedKeys && state.serverStatus === 'online') {
      refreshApiHealthAndBadges();
    }
    apiKeysModalOverlay.classList.remove('hidden');

    const scrollTarget =
      focusSection === 'backend'
        ? settingsGroupBackend
        : (focusSection === 'yandex' || focusSection === 'yandex-guide'
          ? settingsGroupYandex
          : (focusSection === 'gigachat' || focusSection === 'gigachat-guide' ? settingsGroupGigaChat : null));
    if (scrollTarget) {
      requestAnimationFrame(() => scrollTarget.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  }

  function closeApiKeysModal() {
    if (apiKeysModalOverlay) apiKeysModalOverlay.classList.add('hidden');
  }

  async function handleInlineYandexSave() {
    if (btnInlineYandexSave && btnInlineYandexSave.disabled) return;
    const check = sanitizeAndValidateApiKey(
      inlineYandexApiKeyInput ? inlineYandexApiKeyInput.value : '',
      /^Api-Key\s+/i,
      'API-ключ Yandex SpeechKit'
    );
    if (!check.ok) {
      showToast(check.error);
      if (inlineYandexApiKeyInput) inlineYandexApiKeyInput.focus();
      return;
    }

    const prevBtnText = btnInlineYandexSave ? btnInlineYandexSave.textContent : 'Сохранить ключ';
    if (btnInlineYandexSave) {
      btnInlineYandexSave.disabled = true;
      btnInlineYandexSave.textContent = 'Проверка...';
    }
    try {
      const { ok, data } = await saveKeysToDbApi({ yandexApiKey: check.value, verify: true });
      const yRes = data && data.verification ? data.verification.yandex : null;
      if (!ok) {
        if (yRes) state.apiVerification.yandex = yRes;
        updateApiStatusBadges();
        showToast(data.error_message || 'Неверный API-ключ Yandex SpeechKit.');
        if (inlineYandexApiKeyInput) inlineYandexApiKeyInput.focus();
        return;
      }
      state.savedKeys = data;
      if (yRes) state.apiVerification.yandex = yRes;
      if (inlineYandexApiKeyInput) {
        inlineYandexApiKeyInput.value = '';
        inlineYandexApiKeyInput.type = 'password';
      }
      updateApiStatusBadges();
      showToast(
        yRes && yRes.ok
          ? 'API-ключ Yandex SpeechKit проверен и сохранён в БД!'
          : 'Ключ Yandex сохранён в БД (нет сети — проверится при подключении).'
      );
    } finally {
      if (btnInlineYandexSave) {
        btnInlineYandexSave.disabled = false;
        btnInlineYandexSave.textContent = prevBtnText;
      }
    }
  }

  async function handleInlineGigaChatSave() {
    if (btnInlineGigaChatSave && btnInlineGigaChatSave.disabled) return;
    const check = sanitizeAndValidateApiKey(
      inlineGigaChatAuthKeyInput ? inlineGigaChatAuthKeyInput.value : '',
      /^Basic\s+/i,
      'GigaChat Authorization Key'
    );
    if (!check.ok) {
      showToast(check.error);
      if (inlineGigaChatAuthKeyInput) inlineGigaChatAuthKeyInput.focus();
      return;
    }

    const prevBtnText = btnInlineGigaChatSave ? btnInlineGigaChatSave.textContent : 'Сохранить ключ';
    if (btnInlineGigaChatSave) {
      btnInlineGigaChatSave.disabled = true;
      btnInlineGigaChatSave.textContent = 'Проверка...';
    }
    try {
      const { ok, data } = await saveKeysToDbApi({ gigachatAuthKey: check.value, verify: true });
      const gRes = data && data.verification ? data.verification.gigachat : null;
      if (!ok) {
        if (gRes) state.apiVerification.gigachat = gRes;
        updateApiStatusBadges();
        showToast(data.error_message || 'Неверный ключ Сбер GigaChat.');
        if (inlineGigaChatAuthKeyInput) inlineGigaChatAuthKeyInput.focus();
        return;
      }
      state.savedKeys = data;
      if (gRes) state.apiVerification.gigachat = gRes;
      if (inlineGigaChatAuthKeyInput) {
        inlineGigaChatAuthKeyInput.value = '';
        inlineGigaChatAuthKeyInput.type = 'password';
      }
      updateApiStatusBadges();
      showToast(
        gRes && gRes.ok
          ? 'Ключ Сбер GigaChat проверен и сохранён в БД!'
          : 'Ключ GigaChat сохранён в БД (нет сети — проверится при подключении).'
      );
    } finally {
      if (btnInlineGigaChatSave) {
        btnInlineGigaChatSave.disabled = false;
        btnInlineGigaChatSave.textContent = prevBtnText;
      }
    }
  }

  function resetKeyUIStateForAccountSwitch() {
    state.savedKeys = null;
    state.apiVerification = { yandex: null, gigachat: null };
    if (inlineYandexApiKeyInput) inlineYandexApiKeyInput.value = '';
    if (inlineGigaChatAuthKeyInput) inlineGigaChatAuthKeyInput.value = '';
    if (customYandexApiKeyInput) customYandexApiKeyInput.value = '';
    if (customGigaChatAuthKeyInput) customGigaChatAuthKeyInput.value = '';
    updateApiStatusBadges();
  }

  async function initAuthAndPrivacy() {
    try { localStorage.removeItem('lecmorph_custom_api_keys'); } catch (e) {}
    getGuestId();
    state.currentUser = loadCurrentUser();
    updateAuthHeaderUI();
    updateApiStatusBadges();

    if (btnToggleHistory) btnToggleHistory.addEventListener('click', toggleHistoryDrawer);
    if (btnCloseHistory) btnCloseHistory.addEventListener('click', closeHistoryDrawer);
    if (historyDrawerBackdrop) historyDrawerBackdrop.addEventListener('click', closeHistoryDrawer);
    if (btnNewLesson) btnNewLesson.addEventListener('click', () => startNewLesson(false));

    if (btnInlineYandexSave) btnInlineYandexSave.addEventListener('click', handleInlineYandexSave);
    if (inlineYandexApiKeyInput) {
      inlineYandexApiKeyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleInlineYandexSave();
        }
      });
    }
    if (btnInlineYandexGuide) btnInlineYandexGuide.addEventListener('click', () => openApiKeysModal('yandex-guide'));
    if (btnYandexChangeKey) btnYandexChangeKey.addEventListener('click', () => openApiKeysModal('yandex'));
    if (btnYandexGuideLink) btnYandexGuideLink.addEventListener('click', () => openApiKeysModal('yandex-guide'));

    if (btnInlineGigaChatSave) btnInlineGigaChatSave.addEventListener('click', handleInlineGigaChatSave);
    if (inlineGigaChatAuthKeyInput) {
      inlineGigaChatAuthKeyInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleInlineGigaChatSave();
        }
      });
    }
    if (btnInlineGigaChatGuide) btnInlineGigaChatGuide.addEventListener('click', () => openApiKeysModal('gigachat-guide'));
    if (btnGigaChatChangeKey) btnGigaChatChangeKey.addEventListener('click', () => openApiKeysModal('gigachat'));
    if (btnGigaChatGuideLink) btnGigaChatGuideLink.addEventListener('click', () => openApiKeysModal('gigachat-guide'));

    async function handleBackendUrlApply(rawVal, { showFeedback = true } = {}) {
      const prevConfigured = getConfiguredApiBaseUrl();
      const res = applyConfiguredApiBaseUrl(rawVal);
      if (!res.ok) {
        if (showFeedback) showToast(res.error);
        if (customBackendUrlInput) customBackendUrlInput.focus();
        return false;
      }
      if (customBackendUrlInput) customBackendUrlInput.value = res.url;
      if (res.url === prevConfigured && !showFeedback) {
        return true;
      }
      state.serverStatus = 'checking';
      updateApiStatusBadges();
      await refreshApiHealthAndBadges({ forceVerify: true });
      await fetchLessonsHistory();
      if (showFeedback) {
        const targetLabel = getApiBaseUrl() || window.location.origin;
        showToast(
          state.serverStatus === 'online'
            ? `Подключено к серверу ${targetLabel}`
            : `Сервер ${targetLabel} сейчас не отвечает`
        );
      }
      return true;
    }

    [yandexServerNotice, gigachatServerNotice].forEach(noticeEl => {
      if (!noticeEl) return;
      noticeEl.addEventListener('click', (e) => {
        const link = e.target && e.target.closest ? e.target.closest('[data-open-backend-settings]') : null;
        if (!link) return;
        e.preventDefault();
        openApiKeysModal('backend');
      });
    });
    if (btnBackendUrlApply) {
      btnBackendUrlApply.addEventListener('click', () => {
        handleBackendUrlApply(customBackendUrlInput ? customBackendUrlInput.value : '');
      });
    }
    if (btnBackendUrlReset) {
      btnBackendUrlReset.addEventListener('click', () => {
        handleBackendUrlApply('');
      });
    }
    if (customBackendUrlInput) {
      customBackendUrlInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleBackendUrlApply(customBackendUrlInput.value);
        }
      });
    }

    if (menuApiKeys) {
      menuApiKeys.addEventListener('click', () => {
        fabDropdown.classList.remove('show');
        openApiKeysModal();
      });
    }
    if (apiKeysCloseBtn) apiKeysCloseBtn.addEventListener('click', closeApiKeysModal);
    if (btnApiKeysCancel) btnApiKeysCancel.addEventListener('click', closeApiKeysModal);
    if (apiKeysModalOverlay) {
      apiKeysModalOverlay.addEventListener('click', (e) => {
        if (e.target === apiKeysModalOverlay) closeApiKeysModal();
      });
    }
    document.querySelectorAll('.btn-toggle-vis[data-toggle-input]').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-toggle-input');
        const input = document.getElementById(targetId);
        if (!input) return;
        input.type = input.type === 'password' ? 'text' : 'password';
      });
    });
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileView('feed');
        if (voiceSearchInput) {
          voiceSearchInput.focus();
          voiceSearchInput.select();
        }
        return;
      }
      if (e.key !== 'Escape') return;
      if (apiKeysModalOverlay && !apiKeysModalOverlay.classList.contains('hidden')) closeApiKeysModal();
      else if (privacyModalOverlay && !privacyModalOverlay.classList.contains('hidden')) closePrivacyModal();
      else if (termsModalOverlay && !termsModalOverlay.classList.contains('hidden')) closeTermsModal();
      else if (authModalOverlay && !authModalOverlay.classList.contains('hidden')) closeAuthModal();
      else if (historyDrawer && historyDrawer.classList.contains('open')) closeHistoryDrawer();
    });

    function readAndValidateModalKeys() {
      const yKey = sanitizeAndValidateApiKey(
        customYandexApiKeyInput ? customYandexApiKeyInput.value : '',
        /^Api-Key\s+/i,
        'Yandex API Key',
        { allowEmpty: true }
      );
      if (!yKey.ok) {
        showToast(yKey.error);
        if (customYandexApiKeyInput) customYandexApiKeyInput.focus();
        return null;
      }
      const yFolder = sanitizeAndValidateApiKey(
        customYandexFolderIdInput ? customYandexFolderIdInput.value : '',
        null,
        'Yandex Folder ID',
        { allowEmpty: true }
      );
      if (!yFolder.ok) {
        showToast(yFolder.error);
        if (customYandexFolderIdInput) customYandexFolderIdInput.focus();
        return null;
      }
      const gKey = sanitizeAndValidateApiKey(
        customGigaChatAuthKeyInput ? customGigaChatAuthKeyInput.value : '',
        /^Basic\s+/i,
        'GigaChat Authorization Key',
        { allowEmpty: true }
      );
      if (!gKey.ok) {
        showToast(gKey.error);
        if (customGigaChatAuthKeyInput) customGigaChatAuthKeyInput.focus();
        return null;
      }
      return {
        yandexApiKey: yKey.value,
        yandexFolderId: yFolder.value,
        gigachatAuthKey: gKey.value,
        gigachatScope: customGigaChatScopeSelect ? customGigaChatScopeSelect.value : '',
      };
    }

    if (btnApiKeysVerify) {
      btnApiKeysVerify.addEventListener('click', async () => {
        if (btnApiKeysVerify.disabled) return;
        const candidate = readAndValidateModalKeys();
        if (!candidate) return;
        const prevText = btnApiKeysVerify.textContent;
        btnApiKeysVerify.disabled = true;
        btnApiKeysVerify.textContent = 'Проверка...';
        try {
          const res = await verifyKeysOnServer(candidate, { force: true });
          if (!res) return;
          const yOk = res.yandex && res.yandex.ok;
          const gOk = res.gigachat && res.gigachat.ok;
          if (yOk && gOk) {
            showToast('Оба API-ключа (Yandex и GigaChat) проверены и работают!');
          } else {
            const parts = [];
            if (res.yandex && !res.yandex.ok) parts.push(`Yandex: ${res.yandex.error || res.yandex.status}`);
            if (res.gigachat && !res.gigachat.ok) parts.push(`GigaChat: ${res.gigachat.error || res.gigachat.status}`);
            showToast(parts.join(' | ') || 'Проверка завершена.');
          }
        } finally {
          btnApiKeysVerify.disabled = false;
          btnApiKeysVerify.textContent = prevText;
        }
      });
    }

    if (btnApiKeysSave) {
      btnApiKeysSave.addEventListener('click', async () => {
        if (btnApiKeysSave.disabled) return;
        if (customBackendUrlInput) {
          const typedUrl = customBackendUrlInput.value.trim();
          const currentUrl = getConfiguredApiBaseUrl();
          if (typedUrl !== currentUrl) {
            const backendOk = await handleBackendUrlApply(typedUrl, { showFeedback: true });
            if (!backendOk) return;
            if (state.serverStatus !== 'online') return;
          }
        }
        const candidate = readAndValidateModalKeys();
        if (!candidate) return;
        const prevText = btnApiKeysSave.textContent;
        btnApiKeysSave.disabled = true;
        btnApiKeysSave.textContent = 'Проверка...';
        try {
          const { ok, data } = await saveKeysToDbApi({
            yandexApiKey: candidate.yandexApiKey,
            yandexFolderId: candidate.yandexFolderId,
            gigachatAuthKey: candidate.gigachatAuthKey,
            gigachatScope: candidate.gigachatScope,
            verify: true,
          });
          const v = (data && data.verification) || {};
          if (!ok) {
            if (v.yandex) state.apiVerification.yandex = v.yandex;
            if (v.gigachat) state.apiVerification.gigachat = v.gigachat;
            updateApiStatusBadges();
            showToast(data.error_message || 'Не удалось сохранить API-ключи.');
            if (v.yandex && v.yandex.status === 'invalid' && customYandexApiKeyInput) customYandexApiKeyInput.focus();
            else if (v.gigachat && v.gigachat.status === 'invalid' && customGigaChatAuthKeyInput) customGigaChatAuthKeyInput.focus();
            return;
          }
          state.savedKeys = data;
          if (v.yandex) state.apiVerification.yandex = v.yandex;
          if (v.gigachat) state.apiVerification.gigachat = v.gigachat;
          updateApiStatusBadges();
          closeApiKeysModal();
          const anyNetErr = (v.yandex && v.yandex.status === 'network_error') || (v.gigachat && v.gigachat.status === 'network_error');
          showToast(anyNetErr ? 'Ключи сохранены в БД (нет сети — проверятся при подключении).' : 'API-ключи проверены и сохранены в БД!');
        } finally {
          btnApiKeysSave.disabled = false;
          btnApiKeysSave.textContent = prevText;
        }
      });
    }
    if (btnApiKeysClear) {
      btnApiKeysClear.addEventListener('click', async () => {
        if (btnApiKeysClear.disabled) return;
        btnApiKeysClear.disabled = true;
        try {
          const resp = await fetch(`${getApiBaseUrl()}/api/keys`, {
            method: 'DELETE',
            headers: buildAuthHeaders(),
          });
          if (resp.ok) {
            state.savedKeys = await resp.json();
          }
          if (customYandexApiKeyInput) customYandexApiKeyInput.value = '';
          if (customYandexFolderIdInput) customYandexFolderIdInput.value = '';
          if (customGigaChatAuthKeyInput) customGigaChatAuthKeyInput.value = '';
          if (customGigaChatScopeSelect) customGigaChatScopeSelect.value = '';
          state.apiVerification = { yandex: null, gigachat: null };
          await refreshApiHealthAndBadges({ forceVerify: true });
          showToast('API-ключи удалены из базы данных.');
        } catch (err) {
          showToast('Ошибка удаления ключей: ' + err.message);
        } finally {
          btnApiKeysClear.disabled = false;
        }
      });
    }

    const katexScriptEl = document.getElementById('katex-script');
    if (katexScriptEl && !window.katex) {
      katexScriptEl.addEventListener('load', () => {
        filterTimelineBySearch(voiceSearchInput ? voiceSearchInput.value.trim().toLowerCase() : '');
        if (state.lastCheatsheet.length || state.lastSummary) {
          renderCheatsheetAndSummaryFromData(state.lastCheatsheet, state.lastSummary);
        }
      }, { once: true });
    }

    if (state.authToken) {
      try {
        const me = await apiFetch('/api/auth/me');
        if (me && me.user) {
          state.currentUser = me.user;
          localStorage.setItem('lecmorph_current_user', JSON.stringify(me.user));
          updateAuthHeaderUI();
        }
      } catch (err) {
        if (err.status === 401) {
          state.authToken = '';
          state.currentUser = null;
          localStorage.removeItem('lecmorph_auth_token');
          localStorage.removeItem('lecmorph_current_user');
          updateAuthHeaderUI();
        }
      }
    }

    await refreshApiHealthAndBadges();
    if (state.serverStatus === 'online') {
      fetchLessonsHistory();
    }

    if (btnAuthProfile) btnAuthProfile.addEventListener('click', openAuthModal);
    if (authCloseBtn) authCloseBtn.addEventListener('click', closeAuthModal);
    if (btnAuthDone) btnAuthDone.addEventListener('click', closeAuthModal);
    if (authModalOverlay) {
      authModalOverlay.addEventListener('click', (e) => {
        if (e.target === authModalOverlay) closeAuthModal();
      });
    }

    authTabBtns.forEach(btn => {
      btn.addEventListener('click', () => setAuthMode(btn.getAttribute('data-auth-tab')));
    });

    if (btnAuthSkip) {
      btnAuthSkip.addEventListener('click', () => {
        localStorage.setItem('lecmorph_auth_skipped', '1');
        closeAuthModal();
        showToast('Вы вошли в гостевом режиме. Напоминание: запись лекций — только для личных целей.');
      });
    }

    if (btnAuthSubmit) {
      btnAuthSubmit.addEventListener('click', async () => {
        if (state.authMode === 'register') {
          const name = (authRegName ? authRegName.value : '').trim();
          const group = (authRegGroup ? authRegGroup.value : '').trim();
          const email = (authRegEmail ? authRegEmail.value : '').trim().toLowerCase();
          const password = authRegPassword ? authRegPassword.value : '';

          if (!name || !email || password.length < 4) {
            showToast('Заполните имя, логин/почту и пароль (от 4 символов).');
            return;
          }
          if (!authAcceptPrivacy || !authAcceptPrivacy.checked) {
            showToast('Сначала поставьте галочку Политики конфиденциальности.');
            return;
          }
          if (!authAcceptTerms || !authAcceptTerms.checked) {
            showToast('Поставьте галочку Пользовательского соглашения.');
            return;
          }

          btnAuthSubmit.disabled = true;
          try {
            const res = await apiFetch('/api/auth/register', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                name,
                group,
                email,
                password,
                acceptedPrivacy: true,
                acceptedTerms: true,
              }),
            });
            state.authToken = res.token;
            state.currentUser = res.user;
            localStorage.setItem('lecmorph_auth_token', res.token);
            localStorage.setItem('lecmorph_current_user', JSON.stringify(res.user));
            localStorage.removeItem('lecmorph_auth_skipped');
            updateAuthHeaderUI();
            closeAuthModal();
            resetKeyUIStateForAccountSwitch();
            refreshApiHealthAndBadges({ forceVerify: true });
            fetchLessonsHistory();
            showToast(`Аккаунт создан в БД, ${res.user.name}! Удачной учёбы.`);
          } catch (err) {
            if (err.status === 409) {
              showToast('Такой логин уже зарегистрирован — переключитесь на «Вход».');
              setAuthMode('login');
              if (authLoginEmail) authLoginEmail.value = email;
            } else {
              showToast(err.message);
            }
          } finally {
            btnAuthSubmit.disabled = false;
          }
        } else {
          const email = (authLoginEmail ? authLoginEmail.value : '').trim().toLowerCase();
          const password = authLoginPassword ? authLoginPassword.value : '';
          if (!email || !password) {
            showToast('Введите логин и пароль.');
            return;
          }
          btnAuthSubmit.disabled = true;
          try {
            const res = await apiFetch('/api/auth/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email, password }),
            });
            state.authToken = res.token;
            state.currentUser = res.user;
            localStorage.setItem('lecmorph_auth_token', res.token);
            localStorage.setItem('lecmorph_current_user', JSON.stringify(res.user));
            localStorage.removeItem('lecmorph_auth_skipped');
            updateAuthHeaderUI();
            closeAuthModal();
            resetKeyUIStateForAccountSwitch();
            refreshApiHealthAndBadges({ forceVerify: true });
            fetchLessonsHistory();
            showToast(`С возвращением, ${res.user.name}!`);
          } catch (err) {
            showToast(err.message || 'Неверный логин или пароль.');
          } finally {
            btnAuthSubmit.disabled = false;
          }
        }
      });
    }

    if (btnAuthLogout) {
      btnAuthLogout.addEventListener('click', async () => {
        if (state.isRecording) {
          await stopLessonRecording({ skipTranscription: true });
        }
        try {
          if (state.authToken) {
            await apiFetch('/api/auth/logout', { method: 'POST' });
          }
        } catch (e) {}
        try {
          await cancelActiveMediaTranscription(true);
        } catch (e) {}
        state.authToken = '';
        state.currentUser = null;
        localStorage.removeItem('lecmorph_auth_token');
        localStorage.removeItem('lecmorph_current_user');
        rotateGuestId();
        updateAuthHeaderUI();
        closeAuthModal();
        startNewLesson(true);
        resetKeyUIStateForAccountSwitch();
        refreshApiHealthAndBadges({ forceVerify: true });
        fetchLessonsHistory();
        showToast('Вы вышли из аккаунта.');
      });
    }

    if (btnOpenPrivacyFromAuth) btnOpenPrivacyFromAuth.addEventListener('click', openPrivacyModal);
    if (btnOpenTermsFromAuth) btnOpenTermsFromAuth.addEventListener('click', openTermsModal);
    if (btnOpenPrivacyFromProfile) btnOpenPrivacyFromProfile.addEventListener('click', openPrivacyModal);
    if (btnOpenTermsFromProfile) btnOpenTermsFromProfile.addEventListener('click', openTermsModal);
    if (menuPrivacy) {
      menuPrivacy.addEventListener('click', () => {
        fabDropdown.classList.remove('show');
        openPrivacyModal();
      });
    }
    if (menuTerms) {
      menuTerms.addEventListener('click', () => {
        fabDropdown.classList.remove('show');
        openTermsModal();
      });
    }
    if (privacyCloseBtn) privacyCloseBtn.addEventListener('click', closePrivacyModal);
    if (btnPrivacyClose) btnPrivacyClose.addEventListener('click', closePrivacyModal);
    if (privacyModalOverlay) {
      privacyModalOverlay.addEventListener('click', (e) => {
        if (e.target === privacyModalOverlay) closePrivacyModal();
      });
    }
    if (btnPrivacyAccept) {
      btnPrivacyAccept.addEventListener('click', () => {
        if (authAcceptPrivacy) authAcceptPrivacy.checked = true;
        closePrivacyModal();
        showToast('Политика конфиденциальности принята!');
      });
    }

    if (termsCloseBtn) termsCloseBtn.addEventListener('click', closeTermsModal);
    if (btnTermsClose) btnTermsClose.addEventListener('click', closeTermsModal);
    if (termsModalOverlay) {
      termsModalOverlay.addEventListener('click', (e) => {
        if (e.target === termsModalOverlay) closeTermsModal();
      });
    }
    if (btnTermsAccept) {
      btnTermsAccept.addEventListener('click', () => {
        if (authAcceptTerms) authAcceptTerms.checked = true;
        closeTermsModal();
        showToast('Пользовательское соглашение (разделы 1–14) принято.');
      });
    }

    if (authRegPassword) {
      authRegPassword.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && btnAuthSubmit) btnAuthSubmit.click();
      });
    }
    if (authLoginPassword) {
      authLoginPassword.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && btnAuthSubmit) btnAuthSubmit.click();
      });
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get('settings') === '1') {
      openApiKeysModal();
    } else if (isGitHubPagesHost() && state.serverStatus !== 'online' && !params.get('demo')) {
      runFullDemoPresentation(true);
    } else if (!state.currentUser && !localStorage.getItem('lecmorph_auth_skipped') && !params.get('demo') && params.get('guest') !== '1') {
      openAuthModal();
    }
  }

  function countUniqueFormulas() {
    const seen = new Set();
    const addFormula = (f) => {
      if (!f) return;
      const raw = typeof f === 'string' ? f : (f.latex || f.title || '');
      const key = String(raw).trim().toLowerCase().replace(/\s+/g, ' ');
      if (key) seen.add(key);
    };
    state.speechItems.forEach((s) => {
      if (Array.isArray(s.formulas)) s.formulas.forEach(addFormula);
    });
    if (Array.isArray(state.lastCheatsheet)) {
      state.lastCheatsheet.forEach(addFormula);
    }
    return seen.size;
  }

  window.LecMorphEval = {
    getTranscript: () => state.speechItems
      .map((s) => String(s.rawText || s.text || '').trim())
      .filter((t) => t && !t.startsWith('[Снимок доски:'))
      .join(' ')
      .trim(),
    getSttStats: () => state.lastSttStats || null,
    getFormulaCount: () => countUniqueFormulas(),
  };

  initAuthAndPrivacy();

});
