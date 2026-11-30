/**
 * ShikshaVaani – Frontend JavaScript
 * Handles: page navigation, language switching, class/subject/topic selection,
 * voice recording (MediaRecorder → Gemini STT backend), TTS, AI Q&A, quiz.
 *
 * STT strategy:
 *   PRIMARY  — MediaRecorder captures audio, uploads to /api/transcribe (Gemini).
 *              Works in all browsers, supports Hindi, more accurate than browser STT.
 *   FALLBACK — Web SpeechRecognition API, used only if MediaRecorder is unavailable
 *              or if the backend transcription endpoint returns 503.
 */

'use strict';

/* ══════════════════════════════════════════════
   STATE
══════════════════════════════════════════════ */
const state = {
  lang:         'en',    // 'en' | 'hi'
  grade:        5,
  subjectId:    'science',
  subjectName:  'Science',
  subjectIcon:  '🔬',
  topicId:      '',
  topicName:    '',
  topicSummary: '',
  conversation: [],      // [{role:'user'|'assistant', content:str}]
  currentAnswer: '',
  isListening:  false,
  isSpeaking:   false,
  quizData:     null,
  quizAnswered: 0,
  quizCorrect:  0,
  mediaRecorder: null,
  audioChunks:  [],
  subjects:     [],
  topicsBySubject: {},
  aiAvailable:       false,
  transcriptionAvailable: false,  // set by health check
};

/* ══════════════════════════════════════════════
   TRANSLATIONS
══════════════════════════════════════════════ */
const T = {
  en: {
    heroTitle:      'Your Voice.<br/><span class="accent">Your Classroom.</span>',
    heroSub:        'Ask any question in Hindi or English and get a simple, friendly answer — just like talking to your teacher.',
    ctaBtn:         '🚀 Start Learning',
    heroNote:       'Free · No login needed · Works on any device',
    f1:'Voice Questions', f2:'AI Answers', f3:'Listen Aloud', f4:'Quick Quiz', f5:'Hindi & English',
    howTitle:       'How it works',
    s1h:'Choose Your Class', s1p:'Select your class and subject to get age-appropriate answers.',
    s2h:'Ask a Question',    s2p:'Tap the microphone and speak your question in Hindi or English.',
    s3h:'Get a Clear Answer',s3p:'Our AI explains it simply — with examples you can relate to.',
    s4h:'Test Your Knowledge',s4p:'Take a short quiz to see how much you have learnt.',
    subjTitle:      'Subjects you can explore',
    footerSub:      'Making quality education accessible to every child in India.',
    backLabel:      'Home',
    lblClass:       '📚 Your Class',
    lblSubject:     '📗 Subject',
    lblTopic:       '📌 Topic',
    topicPH:        'Select a class and subject first.',
    vcTitle:        'Ask ShikshaVaani',
    vcSub:          'Tap the mic and speak your question.',
    qLabel:         'Your question',
    aLabel:         "ShikshaVaani's answer",
    submitLabel:    'Ask',
    speakLabel:     'Listen',
    stopLabel:      'Stop',
    replayLabel:    'Replay',
    copyLabel:      'Copy',
    copiedLabel:    'Copied!',
    copiedToast:    'Answer copied to clipboard!',
    followupLabel:  'Follow-up',
    quizTrigger:    'Test My Knowledge',
    quizTitle:      '📝 Quick Quiz',
    closeQuiz:      'Close',
    retryQuiz:      'Try Again',
    statusReady:    'Ready to learn',
    statusListen:   'Listening… Speak now',
    statusProcess:  'Got it! Sending your question…',
    statusThinking: 'ShikshaVaani is thinking…',
    statusDone:     'Here is your answer!',
    statusError:    'Something went wrong',
    micHintReady:   'Tap and speak — auto stops',
    micHintListen:  'Listening… (stops automatically)',
    loadingText:    'Thinking…',
    errNoQ:         'Please ask a question first.',
    errMicBlocked:  'Microphone access was denied. Please allow microphone access in your browser settings.',
    errMicNone:     'No microphone found. Please connect a microphone and try again.',
    errNoSpeech:    'No speech detected. Please try speaking again.',
    errNetwork:     'Network error. Please check your connection.',
    errServer:      'Server error. Please try again shortly.',
    errBrowser:     'Your browser does not support speech recognition. Please use Google Chrome or Edge.',
    ttsNoVoice:     'No Hindi voice found on this device. Using default voice.',
    ttsNoSupport:   'Text-to-speech is not supported in this browser.',
    quizQ:          'Question',
    quizCorrectMsg: (n, t) => `You got ${n} out of ${t} correct!`,
    quizPerfect:    "Excellent! You got everything right! 🌟",
    quizGood:       "Great job! Keep practising and you'll be perfect! 👍",
    quizOk:         "Good effort! Review the topic and try again. 💪",
    quizLow:        "Don't give up! Read the lesson again and retry. 📚",
    sumLangEn:      'English',
    sumLangHi:      'Hindi',
  },
  hi: {
    heroTitle:      'आपकी आवाज़।<br/><span class="accent">आपका क्लासरूम।</span>',
    heroSub:        'हिंदी या अंग्रेज़ी में कोई भी सवाल पूछें और सरल, दोस्ताना जवाब पाएं — जैसे अपने शिक्षक से बात करना।',
    ctaBtn:         '🚀 सीखना शुरू करें',
    heroNote:       'मुफ़्त · लॉगिन नहीं · किसी भी डिवाइस पर',
    f1:'आवाज़ से सवाल', f2:'AI जवाब', f3:'जोर से सुनें', f4:'क्विज़', f5:'हिंदी और अंग्रेज़ी',
    howTitle:       'यह कैसे काम करता है',
    s1h:'अपनी कक्षा चुनें',  s1p:'उम्र के अनुसार जवाब पाने के लिए अपनी कक्षा और विषय चुनें।',
    s2h:'सवाल पूछें',        s2p:'माइक्रोफ़ोन दबाएं और हिंदी या अंग्रेज़ी में सवाल बोलें।',
    s3h:'स्पष्ट जवाब पाएं', s3p:'हमारा AI सरल भाषा में समझाता है — रोज़मर्रा के उदाहरणों के साथ।',
    s4h:'अपना ज्ञान जाँचें', s4p:'एक छोटी क्विज़ लें और देखें कि आपने कितना सीखा।',
    subjTitle:      'जो विषय आप सीख सकते हैं',
    footerSub:      'भारत के हर बच्चे तक गुणवत्तापूर्ण शिक्षा पहुँचाना।',
    backLabel:      'होम',
    lblClass:       '📚 आपकी कक्षा',
    lblSubject:     '📗 विषय',
    lblTopic:       '📌 विषय-वस्तु',
    topicPH:        'पहले कक्षा और विषय चुनें।',
    vcTitle:        'ShikshaVaani से पूछें',
    vcSub:          'माइक दबाएं और अपना सवाल बोलें।',
    qLabel:         'आपका सवाल',
    aLabel:         'ShikshaVaani का जवाब',
    submitLabel:    'पूछें',
    speakLabel:     'सुनें',
    stopLabel:      'रोकें',
    replayLabel:    'फिर सुनें',
    copyLabel:      'कॉपी करें',
    copiedLabel:    'कॉपी हुआ!',
    copiedToast:    'जवाब कॉपी हो गया!',
    followupLabel:  'अगला सवाल',
    quizTrigger:    'अपना ज्ञान जाँचें',
    quizTitle:      '📝 त्वरित क्विज़',
    closeQuiz:      'बंद करें',
    retryQuiz:      'फिर कोशिश करें',
    statusReady:    'सीखने के लिए तैयार',
    statusListen:   'सुन रहा हूँ… बोलिए',
    statusProcess:  'मिला! सवाल भेज रहा हूँ…',
    statusThinking: 'ShikshaVaani सोच रहा है…',
    statusDone:     'यह रहा आपका जवाब!',
    statusError:    'कुछ गड़बड़ हुई',
    micHintReady:   'दबाएं और बोलें — अपने आप रुकेगा',
    micHintListen:  'सुन रहा है… (अपने आप रुकेगा)',
    loadingText:    'सोच रहा हूँ…',
    errNoQ:         'कृपया पहले एक सवाल पूछें।',
    errMicBlocked:  'माइक्रोफ़ोन की अनुमति नहीं मिली। कृपया ब्राउज़र सेटिंग में माइक की अनुमति दें।',
    errMicNone:     'कोई माइक्रोफ़ोन नहीं मिला। कृपया माइक लगाएं और फिर कोशिश करें।',
    errNoSpeech:    'कोई आवाज़ नहीं सुनाई दी। कृपया फिर से बोलने की कोशिश करें।',
    errNetwork:     'नेटवर्क त्रुटि। कृपया अपना कनेक्शन जाँचें।',
    errServer:      'सर्वर त्रुटि। कृपया थोड़ी देर बाद फिर कोशिश करें।',
    errBrowser:     'आपका ब्राउज़र वॉइस रिकॉग्निशन को सपोर्ट नहीं करता। कृपया Google Chrome या Edge उपयोग करें।',
    ttsNoVoice:     'इस डिवाइस पर हिंदी आवाज़ नहीं मिली। डिफ़ॉल्ट आवाज़ का उपयोग किया जा रहा है।',
    ttsNoSupport:   'यह ब्राउज़र टेक्स्ट-टू-स्पीच सपोर्ट नहीं करता।',
    quizQ:          'प्रश्न',
    quizCorrectMsg: (n, t) => `आपने ${t} में से ${n} सही किए!`,
    quizPerfect:    'शाबाश! सभी जवाब सही! 🌟',
    quizGood:       'बहुत बढ़िया! अभ्यास जारी रखो! 👍',
    quizOk:         'अच्छी कोशिश! टॉपिक दोबारा पढ़ो और फिर कोशिश करो। 💪',
    quizLow:        'हिम्मत मत हारो! पाठ फिर से पढ़ो और दोबारा कोशिश करो। 📚',
    sumLangEn:      'अंग्रेज़ी',
    sumLangHi:      'हिंदी',
  }
};

function t(key, ...args) {
  const val = T[state.lang][key];
  if (typeof val === 'function') return val(...args);
  return val || T.en[key] || key;
}

/* ══════════════════════════════════════════════
   DOM HELPERS
══════════════════════════════════════════════ */
const $  = id => document.getElementById(id);
const setHTML  = (id, html) => { const el = $(id); if (el) el.innerHTML = html; };
const setText  = (id, txt)  => { const el = $(id); if (el) el.textContent = txt; };
const show     = id => { const el = $(id); if (el) el.style.display = ''; };
const hide     = id => { const el = $(id); if (el) el.style.display = 'none'; };
const showFlex = id => { const el = $(id); if (el) el.style.display = 'flex'; };

/* ══════════════════════════════════════════════
   PAGE NAVIGATION
══════════════════════════════════════════════ */
function goToApp() {
  $('page-landing').classList.remove('active');
  $('page-app').classList.add('active');
  window.scrollTo(0, 0);
}

function goToLanding() {
  $('page-app').classList.remove('active');
  $('page-landing').classList.add('active');
  window.scrollTo(0, 0);
}

/* ══════════════════════════════════════════════
   LANGUAGE
══════════════════════════════════════════════ */
function setLandingLang(lang) {
  state.lang = lang;
  document.querySelectorAll('#page-landing .lang-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.lang === lang);
  });
  applyLandingTranslations();
}

function setAppLang(lang) {
  state.lang = lang;
  $('app-lang-en').classList.toggle('active', lang === 'en');
  $('app-lang-hi').classList.toggle('active', lang === 'hi');
  applyAppTranslations();
  updateSummary();
  reloadTopics();
  _refreshVoiceSelector();   // repopulate voice list for new language
}

function applyLandingTranslations() {
  const lang = state.lang;
  setHTML('hero-title',  T[lang].heroTitle);
  setText('hero-sub',    T[lang].heroSub);
  setText('cta-btn',     T[lang].ctaBtn);
  setText('hero-note',   T[lang].heroNote);
  setText('f1', T[lang].f1); setText('f2', T[lang].f2); setText('f3', T[lang].f3);
  setText('f4', T[lang].f4); setText('f5', T[lang].f5);
  setText('how-title',   T[lang].howTitle);
  setText('s1h', T[lang].s1h); setText('s1p', T[lang].s1p);
  setText('s2h', T[lang].s2h); setText('s2p', T[lang].s2p);
  setText('s3h', T[lang].s3h); setText('s3p', T[lang].s3p);
  setText('s4h', T[lang].s4h); setText('s4p', T[lang].s4p);
  setText('subj-title',  T[lang].subjTitle);
  setText('footer-sub',  T[lang].footerSub);
}

function applyAppTranslations() {
  const lang = state.lang;
  setText('back-label',        T[lang].backLabel);
  setText('lbl-class',         T[lang].lblClass);
  setText('lbl-subject',       T[lang].lblSubject);
  setText('lbl-topic',         T[lang].lblTopic);
  setText('topic-placeholder', T[lang].topicPH);
  setText('vc-title',          T[lang].vcTitle);
  setText('vc-sub',            T[lang].vcSub);
  setText('q-label',           T[lang].qLabel);
  setText('a-label',           T[lang].aLabel);
  setText('submit-label',      T[lang].submitLabel);
  setText('speak-label',       T[lang].speakLabel);
  setText('stop-label',        T[lang].stopLabel);
  setText('replay-label',      T[lang].replayLabel);
  setText('copy-label',        T[lang].copyLabel);
  setText('followup-label',    T[lang].followupLabel);
  setText('quiz-trigger-label',T[lang].quizTrigger);
  setText('quiz-title',        T[lang].quizTitle);
  setText('close-quiz-label',  T[lang].closeQuiz);
  setText('retry-quiz-label',  T[lang].retryQuiz);
  setText('loading-text',      T[lang].loadingText);
  setText('status-text',       T[lang].statusReady);
  setText('mic-hint',          T[lang].micHintReady);
}

/* ══════════════════════════════════════════════
   STATUS BAR
══════════════════════════════════════════════ */
function setStatus(key, dotClass) {
  const cls = dotClass || 'ready';
  setText('status-text', t(key));
  const dot = $('status-dot');
  if (dot) dot.className = 'status-dot ' + cls;
  const bar = $('status-bar');
  if (bar) bar.className = 'status-bar status-' + cls;
}

/* ══════════════════════════════════════════════
   TOAST
══════════════════════════════════════════════ */
let _toastTimer = null;
function showToast(msg, duration = 3500) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => el.classList.remove('show'), duration);
}

/* ══════════════════════════════════════════════
   HEALTH CHECK & DEMO BADGE
══════════════════════════════════════════════ */
async function checkHealth() {
  try {
    const r = await fetch('/api/health');
    const d = await r.json();
    state.aiAvailable            = d.ai_available === true;
    state.transcriptionAvailable = d.transcription_available === true;
    if (!state.aiAvailable) {
      show('demo-badge');
    } else {
      hide('demo-badge');
    }
  } catch (_) {
    state.aiAvailable            = false;
    state.transcriptionAvailable = false;
    show('demo-badge');
  }
}

/* ══════════════════════════════════════════════
   SUBJECTS loader
══════════════════════════════════════════════ */
async function loadSubjects() {
  try {
    const r = await fetch('/api/subjects');
    const d = await r.json();
    state.subjects = d.subjects || [];
  } catch (_) {
    state.subjects = [
      { id:'science',       name_en:'Science',                name_hi:'विज्ञान',           icon:'🔬' },
      { id:'mathematics',   name_en:'Mathematics',            name_hi:'गणित',              icon:'➗' },
      { id:'english',       name_en:'English',                name_hi:'अंग्रेज़ी',          icon:'📖' },
      { id:'evs',           name_en:'Environmental Studies',  name_hi:'पर्यावरण अध्ययन',   icon:'🌱' },
      { id:'social_studies',name_en:'Social Studies',         name_hi:'सामाजिक अध्ययन',    icon:'🌍' },
      { id:'general',       name_en:'General Knowledge',      name_hi:'सामान्य ज्ञान',      icon:'💡' },
    ];
  }
  renderSubjects();
}

function renderSubjects() {
  const container = $('subject-list');
  container.innerHTML = '';
  state.subjects.forEach(s => {
    const btn = document.createElement('button');
    btn.className = 'subject-btn' + (s.id === state.subjectId ? ' active' : '');
    btn.dataset.id   = s.id;
    btn.dataset.icon = s.icon;
    btn.dataset.nameEn = s.name_en;
    btn.dataset.nameHi = s.name_hi;
    btn.innerHTML = `<span class="subj-icon">${s.icon}</span> ${state.lang === 'hi' ? s.name_hi : s.name_en}`;
    btn.addEventListener('click', () => selectSubject(s));
    container.appendChild(btn);
  });
}

/* ══════════════════════════════════════════════
   CLASS selector
══════════════════════════════════════════════ */
function renderClasses() {
  const container = $('class-grid');
  container.innerHTML = '';
  [1,2,3,4,5,6,7,8].forEach(g => {
    const btn = document.createElement('button');
    btn.className = 'class-btn' + (g === state.grade ? ' active' : '');
    btn.textContent = g;
    btn.setAttribute('aria-label', `Class ${g}`);
    btn.addEventListener('click', () => selectGrade(g));
    container.appendChild(btn);
  });
}

function selectGrade(g) {
  state.grade = g;
  document.querySelectorAll('.class-btn').forEach(b =>
    b.classList.toggle('active', parseInt(b.textContent) === g)
  );
  setText('sum-class', `Class ${g}`);
  saveStateToStorage();
  loadTopics();
}

/* ══════════════════════════════════════════════
   SUBJECT selector
══════════════════════════════════════════════ */
function selectSubject(s) {
  state.subjectId   = s.id;
  state.subjectName = state.lang === 'hi' ? s.name_hi : s.name_en;
  state.subjectIcon = s.icon;
  document.querySelectorAll('.subject-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.id === s.id)
  );
  setText('sum-subject', state.subjectName);
  setText('topic-icon', s.icon);
  saveStateToStorage();
  loadTopics();
}

/* ══════════════════════════════════════════════
   TOPIC loader & selector
══════════════════════════════════════════════ */
async function loadTopics() {
  const topicList = $('topic-list');
  topicList.innerHTML = `<p class="muted">${t('topicPH')}</p>`;

  if (!state.subjectId || !state.grade) return;

  // Classes 1-2: no predefined topics — open-ended questions welcome
  if (state.grade <= 2) {
    topicList.innerHTML = `<p class="muted" style="font-size:.82rem;line-height:1.6">
      ${state.lang === 'hi'
        ? 'कक्षा 1-2 के लिए कोई भी सवाल पूछें — ShikshaVaani हमेशा मदद करेगा!'
        : 'Class 1-2: ask any question freely — ShikshaVaani will help!'}
    </p>`;
    renderSampleQuestions([]);
    return;
  }

  try {
    const r = await fetch(`/api/topics?subject=${state.subjectId}&grade=${state.grade}`);
    const d = await r.json();
    if (d.status === 'success') {
      state.topicsBySubject[state.subjectId] = d.topics;
      renderTopics(d.topics);
    }
  } catch (_) {
    topicList.innerHTML = `<p class="muted" style="color:var(--red)">${t('errNetwork')}</p>`;
  }
}

function reloadTopics() {
  renderSubjects();
  if (state.subjectId && state.grade) loadTopics();
}

function renderTopics(topics) {
  const container = $('topic-list');
  container.innerHTML = '';

  if (!topics || topics.length === 0) {
    container.innerHTML = `<p class="muted">No topics found for this selection.</p>`;
    return;
  }

  topics.forEach(tp => {
    const btn = document.createElement('button');
    btn.className = 'topic-btn' + (tp.id === state.topicId ? ' active' : '');
    btn.textContent = state.lang === 'hi' ? tp.name_hi : tp.name_en;
    btn.addEventListener('click', () => selectTopic(tp));
    container.appendChild(btn);
  });
}

function selectTopic(tp) {
  state.topicId      = tp.id;
  state.topicName    = state.lang === 'hi' ? tp.name_hi    : tp.name_en;
  state.topicSummary = state.lang === 'hi' ? tp.summary_hi : tp.summary_en;

  document.querySelectorAll('.topic-btn').forEach(b =>
    b.classList.toggle('active', b.textContent.trim() === (state.lang === 'hi' ? tp.name_hi : tp.name_en))
  );

  setText('topic-name',    state.topicName);
  setText('topic-summary', state.topicSummary);

  // Sample questions
  const qs = state.lang === 'hi' ? tp.sample_questions_hi : tp.sample_questions_en;
  renderSampleQuestions(qs || []);

  // Reset conversation when topic changes
  state.conversation = [];
  clearAnswer();
  saveStateToStorage();
}

function renderSampleQuestions(questions) {
  const container = $('sample-questions');
  container.innerHTML = '';
  questions.forEach(q => {
    const chip = document.createElement('button');
    chip.className = 'sample-chip';
    chip.textContent = q;
    chip.addEventListener('click', () => {
      document.querySelectorAll('.sample-chip').forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      setQuestion(q);
      submitQuestion();
    });
    container.appendChild(chip);
  });
}

/* ══════════════════════════════════════════════
   SELECTION SUMMARY
══════════════════════════════════════════════ */
function updateSummary() {
  setText('sum-class',   `Class ${state.grade}`);
  setText('sum-subject', state.subjectName);
  setText('sum-lang',    state.lang === 'hi' ? t('sumLangHi') : t('sumLangEn'));
}

/* ══════════════════════════════════════════════
   QUESTION BOX
══════════════════════════════════════════════ */
function setQuestion(text) {
  const el = $('question-text');
  el.textContent = text;
  onQuestionInput();
}

function getQuestion() {
  return ($('question-text').textContent || '').trim();
}

function onQuestionInput() {
  const q = getQuestion();
  if (q) { show('clear-q-btn'); show('submit-btn'); }
  else   { hide('clear-q-btn'); hide('submit-btn'); }
}

function clearQuestion() {
  $('question-text').textContent = '';
  document.querySelectorAll('.sample-chip.active').forEach(c => c.classList.remove('active'));
  onQuestionInput();
}

function clearAnswer() {
  hide('answer-box');
  hide('quiz-trigger');
  hide('quiz-panel');
  state.currentAnswer = '';
  $('answer-text').textContent = '';
}

function clearError() {
  hide('error-box');
  setText('error-text', '');
}

function showError(msg) {
  setText('error-text', msg);
  show('error-box');
  setStatus('statusError', 'error');
}

/* ══════════════════════════════════════════════
   SPEECH-TO-TEXT
   Primary:  MediaRecorder → POST /api/transcribe (Gemini)
   Fallback: Web SpeechRecognition API
══════════════════════════════════════════════ */

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;

// ── Mic toggle entry point ───────────────────
function toggleMic() {
  if (state.isListening) {
    stopListening();
    return;
  }
  startListening();
}

function startListening() {
  // Always try MediaRecorder first (Gemini backend STT).
  // Fall back to browser SpeechRecognition only if getUserMedia is unavailable.
  if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
    startMediaRecorder();
  } else if (SpeechRecognition) {
    startBrowserSTT();
  } else {
    showError(t('errBrowser'));
  }
}

function stopListening() {
  if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
    state.mediaRecorder.stop();   // triggers onstop → upload
    return;
  }
  if (recognition) {
    try { recognition.stop(); } catch (_) {}
  }
  stopMicUI();
}

// ── Shared UI helpers ────────────────────────
function startMicUI() {
  state.isListening = true;
  $('mic-btn').classList.add('listening');
  const vc = $('voice-card');
  if (vc) vc.classList.add('is-listening');
  $('mic-icon').textContent = '🔴';
  setText('mic-hint', t('micHintListen'));
  setStatus('statusListen', 'listen');
  clearError();
  clearAnswer();
}

function stopMicUI() {
  state.isListening = false;
  $('mic-btn').classList.remove('listening');
  const vc = $('voice-card');
  if (vc) vc.classList.remove('is-listening');
  $('mic-icon').textContent = '🎙️';
  setText('mic-hint', t('micHintReady'));
}

// ── PRIMARY: MediaRecorder → Gemini backend ──
function startMediaRecorder() {
  navigator.mediaDevices.getUserMedia({ audio: true })
    .then(stream => {
      state.audioChunks = [];

      let mimeType = 'audio/webm';
      if (!MediaRecorder.isTypeSupported(mimeType)) {
        mimeType = MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : '';
      }

      const options = mimeType ? { mimeType } : {};
      state.mediaRecorder = new MediaRecorder(stream, options);
      const actualMime    = state.mediaRecorder.mimeType || 'audio/webm';

      startMicUI();

      // ── Silence-detection via Web Audio API ──────────────────────────────
      // Auto-stops recording after SILENCE_MS of near-silence so the student
      // doesn't need to tap Stop — just speak and wait.
      const SILENCE_MS      = 1500;   // stop after 1.5 s of silence
      const SILENCE_THRESH  = 0.012;  // RMS threshold (0-1); below = silence
      const MIN_RECORD_MS   = 800;    // never stop before 0.8 s (avoid false stops)
      let   silenceTimer    = null;
      let   recordingStart  = Date.now();
      let   audioCtx        = null;
      let   analyser        = null;
      let   silenceWatcher  = null;

      try {
        audioCtx  = new (window.AudioContext || window.webkitAudioContext)();
        const src = audioCtx.createMediaStreamSource(stream);
        analyser  = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        src.connect(analyser);

        const buf = new Float32Array(analyser.fftSize);

        silenceWatcher = setInterval(() => {
          if (!state.isListening) { clearInterval(silenceWatcher); return; }
          analyser.getFloatTimeDomainData(buf);
          // RMS energy of the frame
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          const rms = Math.sqrt(sum / buf.length);

          const elapsed = Date.now() - recordingStart;

          if (rms < SILENCE_THRESH && elapsed > MIN_RECORD_MS) {
            if (!silenceTimer) {
              silenceTimer = setTimeout(() => {
                // Still silent after SILENCE_MS — auto-stop
                if (state.isListening && state.mediaRecorder &&
                    state.mediaRecorder.state !== 'inactive') {
                  setText('mic-hint',
                    state.lang === 'hi' ? 'रुकिए…' : 'Processing…');
                  state.mediaRecorder.stop();
                }
              }, SILENCE_MS);
            }
          } else {
            // Sound detected — cancel any pending silence timer
            if (silenceTimer) { clearTimeout(silenceTimer); silenceTimer = null; }
          }
        }, 100);   // check every 100 ms

      } catch (_) {
        // Web Audio API unavailable — no auto-stop, manual tap required
      }

      state.mediaRecorder.ondataavailable = e => {
        if (e.data && e.data.size > 0) state.audioChunks.push(e.data);
      };

      state.mediaRecorder.onstop = () => {
        // Clean up audio analysis
        clearInterval(silenceWatcher);
        clearTimeout(silenceTimer);
        try { if (audioCtx) audioCtx.close(); } catch (_) {}

        stream.getTracks().forEach(tr => tr.stop());
        stopMicUI();

        const blob = new Blob(state.audioChunks, { type: actualMime });
        if (blob.size < 500) {
          showError(t('errNoSpeech'));
          setStatus('statusReady', 'ready');
          return;
        }
        transcribeBlob(blob, actualMime);
      };

      state.mediaRecorder.onerror = () => {
        clearInterval(silenceWatcher);
        clearTimeout(silenceTimer);
        try { if (audioCtx) audioCtx.close(); } catch (_) {}
        stream.getTracks().forEach(tr => tr.stop());
        stopMicUI();
        showError(t('errServer') + ' (MediaRecorder error)');
        setStatus('statusReady', 'ready');
      };

      state.mediaRecorder.start(100);  // 100 ms chunks for faster silence detection
    })
    .catch(err => {
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        showError(t('errMicBlocked'));
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        showError(t('errMicNone'));
      } else {
        if (SpeechRecognition) { startBrowserSTT(); return; }
        showError(t('errBrowser'));
      }
      setStatus('statusReady', 'ready');
    });
}

// Upload blob to /api/transcribe (Gemini backend)
async function transcribeBlob(blob, mimeType) {
  setText('status-text', state.lang === 'hi' ? 'आवाज़ पहचान रहे हैं…' : 'Transcribing your voice…');
  $('status-dot').className = 'status-dot loading';
  show('loading');
  setText('loading-text', state.lang === 'hi' ? 'आवाज़ समझ रहे हैं…' : 'Understanding your voice…');

  const form = new FormData();
  form.append('audio', blob, `recording.${_extFromMime(mimeType)}`);
  form.append('language', state.lang);

  try {
    const r = await fetch('/api/transcribe', { method: 'POST', body: form });
    const d = await r.json();
    hide('loading');

    if (!r.ok) {
      const msg = d.error || t('errServer');

      // 503 = Gemini key not configured OR Gemini servers temporarily overloaded.
      // Either way, fall back to browser SpeechRecognition silently.
      if (r.status === 503) {
        if (SpeechRecognition) {
          const notice = state.lang === 'hi'
            ? '🔄 Gemini व्यस्त है — ब्राउज़र आवाज़ पहचान पर स्विच हो रहे हैं…'
            : '🔄 Gemini busy — switching to browser voice recognition…';
          showToast(notice, 4000);
          setStatus('statusReady', 'ready');
          setTimeout(() => startBrowserSTT(), 500);
          return;
        }
        // No browser STT either — show friendly message
        showError(state.lang === 'hi'
          ? 'आवाज़ सेवा अभी व्यस्त है। कृपया कुछ देर बाद फिर कोशिश करें, या नीचे टाइप करें।'
          : 'Voice service is temporarily busy. Please try again in a moment, or type your question below.');
        setStatus('statusReady', 'ready');
        show('submit-btn'); show('clear-q-btn');
        return;
      }

      // 422 = audio problem (too short, no speech, format issue)
      showError(msg);
      setStatus('statusReady', 'ready');
      show('submit-btn');
      show('clear-q-btn');
      return;
    }

    const transcript = (d.transcript || '').trim();
    if (!transcript) {
      showError(t('errNoSpeech'));
      setStatus('statusReady', 'ready');
      return;
    }

    setQuestion(transcript);
    setStatus('statusProcess', 'loading');
    submitQuestion();

  } catch (_) {
    hide('loading');
    showError(t('errNetwork') + ' — ' + (state.lang === 'hi' ? 'नीचे टाइप करें।' : 'Please type your question below.'));
    setStatus('statusReady', 'ready');
    show('submit-btn');
    show('clear-q-btn');
  }
}

function _extFromMime(mime) {
  const map = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'mp4',
                'audio/wav': 'wav', 'audio/mpeg': 'mp3' };
  return map[mime.split(';')[0].trim()] || 'webm';
}

// ── FALLBACK: browser Web SpeechRecognition ──
function startBrowserSTT() {
  if (!SpeechRecognition) {
    showError(t('errBrowser'));
    return;
  }

  if (!recognition) {
    recognition = new SpeechRecognition();
    recognition.continuous      = false;
    recognition.interimResults  = true;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => startMicUI();

    recognition.onresult = e => {
      let interim = '', final = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const tr = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += tr;
        else interim += tr;
      }
      setQuestion(final || interim);
    };

    recognition.onend = () => {
      stopMicUI();
      const q = getQuestion();
      if (q) {
        setStatus('statusProcess', 'loading');
        submitQuestion();
      } else {
        setStatus('statusReady', 'ready');
        showError(t('errNoSpeech'));
      }
    };

    recognition.onerror = e => {
      stopMicUI();
      if (e.error === 'not-allowed' || e.error === 'permission-denied')
        showError(t('errMicBlocked'));
      else if (e.error === 'no-speech')
        showError(t('errNoSpeech'));
      else if (e.error === 'audio-capture')
        showError(t('errMicNone'));
      else if (e.error === 'network')
        showError(t('errNetwork'));
      else
        showError(t('errServer') + ` (${e.error})`);
      setStatus('statusReady', 'ready');
    };
  }

  recognition.lang = state.lang === 'hi' ? 'hi-IN' : 'en-IN';
  try {
    recognition.start();
  } catch (_) {
    try { recognition.stop(); } catch (__) {}
    setTimeout(() => { try { recognition.start(); } catch (__) {} }, 300);
  }
}

/* ══════════════════════════════════════════════
   SUBMIT QUESTION  — streaming via SSE
   Uses /api/ask/stream so text appears word-by-word
   as Gemini generates it (much faster perceived speed).
   Falls back to /api/ask if streaming is unsupported.
══════════════════════════════════════════════ */
async function submitQuestion() {
  const question = getQuestion();
  if (!question) { showError(t('errNoQ')); return; }

  clearError();
  hide('answer-box');
  hide('quiz-trigger');
  hide('quiz-panel');
  show('loading');
  hide('submit-btn');
  hide('clear-q-btn');
  setStatus('statusThinking', 'loading');

  const payload = {
    question,
    language: state.lang,
    subject:  state.subjectName || state.subjectId,
    grade:    state.grade,
    topic:    state.topicName,
    history:  state.conversation,
  };

  // Try streaming first
  if (typeof ReadableStream !== 'undefined' && typeof TextDecoder !== 'undefined') {
    await _submitStreaming(question, payload);
  } else {
    await _submitNonStreaming(question, payload);
  }
}

async function _submitStreaming(question, payload) {
  try {
    const r = await fetch('/api/ask/stream', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
    });

    if (!r.ok || !r.body) {
      // Streaming failed — fall back
      return _submitNonStreaming(question, payload);
    }

    // Show answer box immediately with empty content so user sees it appearing
    hide('loading');
    const answerEl = $('answer-text');
    answerEl.textContent = '';
    answerEl.classList.add('streaming');   // show blinking cursor while text arrives
    const modeTag = $('mode-tag');
    modeTag.className = 'mode-tag ai';
    modeTag.textContent = '🤖 AI';
    show('answer-box');
    show('followup-btn');
    setStatus('statusThinking', 'loading');

    const reader  = r.body.getReader();
    const decoder = new TextDecoder();
    let   buffer  = '';
    let   fullAnswer = '';
    let   finalMode  = 'ai';
    let   finalModel = null;
    let   warning    = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop(); // keep incomplete last line

      for (const line of lines) {
        if (!line.startsWith('data: ')) continue;
        try {
          const event = JSON.parse(line.slice(6));

          if (event.error) {
            hide('loading');
            showError(event.error || t('errServer'));
            setStatus('statusError', 'error');
            show('submit-btn'); show('clear-q-btn');
            return;
          }

          if (event.chunk) {
            fullAnswer += event.chunk;
            // During streaming, show raw text to avoid mid-character Devanagari splits.
            // formatAnswer() is called once at the end when the full response is ready.
            answerEl.textContent = fullAnswer;
          }

          if (event.done) {
            finalMode  = event.mode  || 'ai';
            finalModel = event.model || null;
            warning    = event.warning || null;
          }
        } catch (_) { /* skip malformed SSE line */ }
      }
    }

    if (!fullAnswer) {
      // Got empty stream — fall back to non-streaming
      return _submitNonStreaming(question, payload);
    }

    // Finalise — apply full markdown→HTML rendering now that all chunks are received
    modeTag.className   = 'mode-tag ' + (finalMode === 'ai' ? 'ai' : 'demo');
    modeTag.textContent = finalMode === 'ai' ? '🤖 AI' : '📋 Demo';
    answerEl.innerHTML  = formatAnswer(fullAnswer);   // ← proper HTML, not textContent
    answerEl.classList.remove('streaming');

    state.conversation.push({ role: 'user',      content: question });
    state.conversation.push({ role: 'assistant', content: fullAnswer });
    if (state.conversation.length > 12) state.conversation = state.conversation.slice(-12);

    state.currentAnswer = fullAnswer;
    saveStateToStorage();

    show('speak-btn');
    hide('stop-btn');
    hide('replay-btn');
    show('quiz-trigger');
    setStatus('statusDone', 'ready');
    speakAnswer();

  } catch (_) {
    // Network error — try non-streaming
    return _submitNonStreaming(question, payload);
  }
}

async function _submitNonStreaming(question, payload) {
  try {
    const r = await fetch('/api/ask', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
    });
    const d = await r.json();
    hide('loading');

    if (!r.ok) {
      showError(d.error || t('errServer'));
      setStatus('statusError', 'error');
      show('submit-btn'); show('clear-q-btn');
      return;
    }

    state.conversation.push({ role: 'user',      content: question });
    state.conversation.push({ role: 'assistant', content: d.answer });
    if (state.conversation.length > 12) state.conversation = state.conversation.slice(-12);

    state.currentAnswer = d.answer;
    saveStateToStorage();
    renderAnswer(d);
    setStatus('statusDone', 'ready');

  } catch (_) {
    hide('loading');
    showError(t('errNetwork'));
    setStatus('statusError', 'error');
    show('submit-btn'); show('clear-q-btn');
  }
}

function renderAnswer(d) {
  const answerEl = $('answer-text');
  // Use innerHTML with the safe markdown→HTML formatter, never raw textContent
  answerEl.innerHTML = formatAnswer(d.answer);

  // Mode tag
  const modeTag = $('mode-tag');
  modeTag.className = 'mode-tag ' + (d.mode === 'ai' ? 'ai' : 'demo');
  modeTag.textContent = d.mode === 'ai' ? '🤖 AI' : '📋 Demo';

  show('answer-box');
  show('speak-btn');
  hide('stop-btn');
  hide('replay-btn');
  show('followup-btn');
  show('quiz-trigger');
  speakAnswer();
}

/* ══════════════════════════════════════════════
   ANSWER FORMATTING
   Converts Gemini's markdown output to safe HTML.
   Rules:
   - Never splits inside Unicode characters/matras
   - Never uses innerHTML with unsanitised AI text
   - Handles Hindi ।  as sentence end same as .
   - Bold **text** → <strong>text</strong>
   - Lines starting with # / ## → <strong> heading
   - Lines starting with - or * or digit. → list items
   - Double newline → paragraph break
   - Single newline inside same paragraph → <br>
══════════════════════════════════════════════ */
function formatAnswer(raw) {
  if (!raw) return '';

  // 1. Normalise Windows/mixed line endings
  let text = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  // 2. Split into logical blocks on double (or more) newlines
  //    We preserve single newlines within a block.
  const blocks = text.split(/\n{2,}/);

  const htmlParts = [];

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    // Split block into individual lines
    const lines = trimmed.split('\n');

    // Detect if this block is a list (every line starts with - * or digit.)
    const isList = lines.every(l => /^\s*([-*]|\d+\.)\s/.test(l));

    if (isList) {
      // Determine ordered vs unordered from first line
      const isOrdered = /^\s*\d+\./.test(lines[0]);
      const tag = isOrdered ? 'ol' : 'ul';
      const items = lines.map(l => {
        const content = l.replace(/^\s*([-*]|\d+\.)\s*/, '').trim();
        return `<li>${_inlineFormat(content)}</li>`;
      }).join('');
      htmlParts.push(`<${tag}>${items}</${tag}>`);
    } else if (lines.length === 1) {
      // Single-line block — could be a heading or plain sentence
      const line = lines[0].trim();
      if (/^#{1,3}\s/.test(line)) {
        // Markdown heading → bold paragraph
        const content = line.replace(/^#{1,3}\s+/, '');
        htmlParts.push(`<p><strong>${_inlineFormat(content)}</strong></p>`);
      } else {
        htmlParts.push(`<p>${_inlineFormat(line)}</p>`);
      }
    } else {
      // Multi-line block — could be mixed bold headings + text
      // Check if any line looks like a bold heading on its own
      const lineHtmlParts = [];
      let normalLines = [];

      for (const line of lines) {
        const trimLine = line.trim();
        if (!trimLine) continue;

        // A line that is ONLY a bold/heading item (no trailing sentence)
        const isHeadingLine = /^(\*\*[^*]+\*\*[:：]?|#{1,3}\s)/.test(trimLine) &&
                              !trimLine.replace(/\*\*/g,'').replace(/^#+\s*/, '').trim().includes('  ');

        if (isHeadingLine) {
          // Flush any accumulated normal lines first
          if (normalLines.length) {
            lineHtmlParts.push(`<p>${normalLines.map(_inlineFormat).join('<br>')}</p>`);
            normalLines = [];
          }
          const content = trimLine.replace(/^#{1,3}\s+/, '');
          lineHtmlParts.push(`<p>${_inlineFormat(content)}</p>`);
        } else {
          normalLines.push(trimLine);
        }
      }
      // Flush remaining normal lines
      if (normalLines.length) {
        lineHtmlParts.push(`<p>${normalLines.map(_inlineFormat).join('<br>')}</p>`);
      }
      htmlParts.push(...lineHtmlParts);
    }
  }

  return htmlParts.join('');
}

/**
 * Process inline markdown within a single line of text.
 * - **text** → <strong>text</strong>
 * - *text*   → <em>text</em>  (only when surrounded by spaces or line boundaries)
 * - Escapes < > & to prevent XSS
 * Never splits mid-character — works on the whole string with safe replacements.
 */
function _inlineFormat(text) {
  if (!text) return '';

  // 1. Escape HTML special chars FIRST (prevents XSS from AI content)
  let s = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // 2. Bold: **text** → <strong>text</strong>
  //    Use a non-greedy match; the content cannot contain **
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // 3. Italic: *text* only when flanked by word boundary / space (avoids bullet *)
  s = s.replace(/(^|[\s(])\*([^*\s][^*]*[^*\s])\*([\s),!।.?]|$)/g,
                '$1<em>$2</em>$3');

  // 4. Inline code: `code` → <code>code</code>
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');

  return s;
}

/**
 * Strip markdown symbols from text for clean TTS input.
 * Never splits Devanagari words or matras.
 */
function stripMarkdownForTTS(text) {
  if (!text) return '';
  return text
    // Remove bold/italic markers
    .replace(/\*{1,3}([^*]+)\*{1,3}/g, '$1')
    // Remove headings markers
    .replace(/^#{1,6}\s+/gm, '')
    // Remove bullet/list markers (- item, * item, 1. item)
    // The space after the marker is preserved to keep word boundaries intact
    .replace(/^[\s]*[-*]\s+/gm, '')
    .replace(/^[\s]*\d+\.\s+/gm, '')
    // Remove inline code backticks
    .replace(/`([^`]+)`/g, '$1')
    // Collapse multiple blank lines to one
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
let _copyTimer = null;
async function copyAnswer() {
  const plain = stripMarkdownForTTS(state.currentAnswer || '');
  if (!plain) return;

  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(plain);
    } else {
      const ta = document.createElement('textarea');
      ta.value = plain;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    const btn = $('copy-answer-btn');
    if (btn) btn.classList.add('copied');
    setText('copy-label', t('copiedLabel'));
    showToast(t('copiedToast'), 2400);
    clearTimeout(_copyTimer);
    _copyTimer = setTimeout(() => {
      if (btn) btn.classList.remove('copied');
      setText('copy-label', t('copyLabel'));
    }, 1800);
  } catch (_) {
    showToast(t('errServer'));
  }
}

function startFollowUp() {
  clearQuestion();
  $('question-text').focus();
  show('submit-btn');
  show('clear-q-btn');
  $('question-text').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

/* ══════════════════════════════════════════════
   TEXT-TO-SPEECH  — Smart, teacher-like voice
   ─────────────────────────────────────────────
   Voice priority (Hindi):
     1. Microsoft Swara     (Edge/Windows Natural Female)
     2. Microsoft Kalpana   (Windows Hindi Female)
     3. Microsoft Hemant    (Windows Hindi Male — accepted, not ideal)
     4. Google हिन्दी        (Chrome)
     5. Lekha               (macOS/iOS Female)
     6. Any other hi-IN voice
     7. Speak with lang=hi-IN anyway (browser may still render it)

   Voice priority (English):
     1. Microsoft Neerja    (Indian English Natural Female)
     2. Google UK English Female / Google US English
     3. Microsoft Aria / Jenny / Samantha
     4. Any en-IN female/natural
     5. Any en voice
══════════════════════════════════════════════ */

let _voicesReady         = false;
let _voicesList          = [];
let _selectedVoice       = null;    // null = auto-pick each time
let _noHindiNoticedShown = false;   // show the "no hi-IN voice" notice at most once

// ── Voice loading ─────────────────────────────
function _loadVoices() {
  const v = window.speechSynthesis ? window.speechSynthesis.getVoices() : [];
  if (v.length) {
    _voicesList  = v;
    _voicesReady = true;
    populateVoiceSelector();
  }
  return v;
}

if (window.speechSynthesis) {
  window.speechSynthesis.onvoiceschanged = _loadVoices;
  _loadVoices();   // try immediately — Firefox/Safari already have them
}

// ── Preferred voice names (priority order, case-insensitive substring match) ──
const _HINDI_PREFERRED = [
  'Microsoft Swara',       // Edge/Windows — best quality Natural Female
  'Microsoft Kalpana',     // Windows Hindi Female
  'Google हिन्दी',          // Chrome Hindi
  'Google Hindi',
  'Lekha',                 // macOS/iOS Hindi Female
  'Microsoft Hemant',      // Windows Hindi Male — lower priority but accepted
];

// NOTE: No avoid-list for Hindi — accept ALL hi-IN voices.
// We prioritise better ones above, but never discard a valid hi-IN voice.

const _ENGLISH_PREFERRED = [
  'Microsoft Neerja',
  'Google UK English Female',
  'Google US English',
  'Microsoft Aria',
  'Microsoft Jenny',
  'Samantha',
];
const _ENGLISH_AVOID = ['david', 'mark', 'george', 'richard'];

function _pickVoice(lang) {
  // If the user manually chose a voice, honour it
  if (_selectedVoice) return _selectedVoice;

  const voices = _voicesList.length ? _voicesList : _loadVoices();
  if (!voices.length) return null;

  const isHindi = lang.startsWith('hi');

  if (isHindi) {
    // 1. Walk the priority list — first name that matches any available hi voice
    for (const name of _HINDI_PREFERRED) {
      const v = voices.find(
        v => v.lang.startsWith('hi') &&
             v.name.toLowerCase().includes(name.toLowerCase())
      );
      if (v) return v;
    }
    // 2. Any hi-IN voice (accept all — Hemant/Ravi/etc)
    const anyHi = voices.find(v => v.lang.startsWith('hi'));
    if (anyHi) return anyHi;
    // 3. No hi-IN voice at all — return null so caller knows
    return null;
  }

  // ── English path ────────────────────────────────────────────────────────
  for (const name of _ENGLISH_PREFERRED) {
    const v = voices.find(v => v.name.toLowerCase().includes(name.toLowerCase()));
    if (v) return v;
  }
  const enIN = voices.find(v =>
    v.lang === 'en-IN' &&
    !_ENGLISH_AVOID.some(bad => v.name.toLowerCase().includes(bad))
  );
  if (enIN) return enIN;
  const anyEnIN = voices.find(v => v.lang === 'en-IN');
  if (anyEnIN) return anyEnIN;
  const enGood = voices.find(v =>
    v.lang.startsWith('en') &&
    !_ENGLISH_AVOID.some(bad => v.name.toLowerCase().includes(bad))
  );
  if (enGood) return enGood;
  return voices.find(v => v.lang.startsWith('en')) || voices[0];
}

// ── Populate the voice selector dropdown ─────────────────────────────────
function populateVoiceSelector() {
  const sel = $('voice-select');
  if (!sel) return;
  if (!_voicesList.length) return;

  const currentVal = sel.value;
  sel.innerHTML = '';

  // Auto option
  const autoOpt       = document.createElement('option');
  autoOpt.value       = '';
  autoOpt.textContent = state.lang === 'hi' ? '🤖 स्वचालित आवाज़' : '🤖 Auto voice';
  sel.appendChild(autoOpt);

  // Show relevant voices (Hindi-first when Hindi selected, then English)
  const isHindi = state.lang === 'hi';
  const relevant = _voicesList.filter(v =>
    isHindi
      ? (v.lang.startsWith('hi') || v.lang.startsWith('en'))
      : (v.lang.startsWith('en') || v.lang.startsWith('hi'))
  );

  relevant.forEach(v => {
    const opt       = document.createElement('option');
    opt.value       = v.name;
    opt.textContent = `${v.name} (${v.lang})`;
    sel.appendChild(opt);
  });

  // Show auto-picked voice in the dropdown (visual only — _selectedVoice stays null)
  if (currentVal && [...sel.options].some(o => o.value === currentVal)) {
    sel.value = currentVal;
  } else {
    const auto = _pickVoice(isHindi ? 'hi-IN' : 'en-IN');
    if (auto) sel.value = auto.name;
  }
}

// Called when user manually picks a voice
function onVoiceChange(selectEl) {
  const val = selectEl.value;
  _selectedVoice = val
    ? (_voicesList.find(v => v.name === val) || null)
    : null;
}

// Re-populate when language changes (also clears manual pick and notice)
function _refreshVoiceSelector() {
  _selectedVoice       = null;
  _noHindiNoticedShown = false;
  _sarvamAvailable     = null;   // re-check on next speak
  dismissHindiNotice();
  populateVoiceSelector();
}

// ── Sentence chunking (Chrome cuts off at ~220 chars in one utterance) ────
function _chunkText(text) {
  if (text.length <= 180) return [text];

  const chunks    = [];
  // lookbehind on sentence-ending chars — safe, all modern browsers support it
  const sentences = text.split(/(?<=[।.!?])\s+/u);
  let current     = '';

  for (const sentence of sentences) {
    if (!sentence.trim()) continue;
    const joined = current ? current + ' ' + sentence : sentence;
    if (joined.length > 180 && current) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current = joined;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks.length ? chunks : [text];
}

// ── Core speak function ───────────────────────────────────────────────────
/**
 * @param {string} cleanText   Markdown-stripped text
 * @param {string} lang        BCP-47 code, e.g. 'hi-IN' or 'en-IN'
 * @param {SpeechSynthesisVoice|null} voice  Pre-resolved voice (may be null)
 */
function _doSpeak(cleanText, lang, voice) {
  if (!cleanText.trim()) return;

  const chunks = _chunkText(cleanText);

  state.isSpeaking = true;
  hide('speak-btn');
  show('stop-btn');

  let idx = 0;

  function speakChunk() {
    if (idx >= chunks.length || !state.isSpeaking) {
      if (state.isSpeaking) {
        state.isSpeaking = false;
        hide('stop-btn');
        show('replay-btn');
      }
      return;
    }

    const utter = new SpeechSynthesisUtterance(chunks[idx]);
    utter.lang  = lang;
    utter.rate  = 0.92;
    utter.pitch = 1.08;

    // Only assign voice when it matches the target language family —
    // never force an English voice onto Hindi text; let browser use lang= instead
    if (voice && voice.lang.startsWith(lang.split('-')[0])) {
      utter.voice = voice;
    }

    utter.onend = () => { idx++; speakChunk(); };

    utter.onerror = (e) => {
      if (e.error === 'interrupted' || e.error === 'canceled') return;
      idx++;
      if (idx < chunks.length) {
        speakChunk();
      } else {
        state.isSpeaking = false;
        hide('stop-btn');
        show('speak-btn');
        showToast(state.lang === 'hi'
          ? 'आवाज़ नहीं चली — 🔊 फिर दबाएं।'
          : 'Audio could not play — tap 🔊 to retry.');
      }
    };

    window.speechSynthesis.speak(utter);
  }

  speakChunk();
}

// ── Hindi voice notice — dedicated dismissible banner ────────────────────
/**
 * Show the #hindi-voice-notice banner with contextual instructions.
 * Never hijacks the error box. Dismissed by user click or auto after 12 s.
 * @param {'no-local'|'sarvam-fallback'} reason
 */
function _showHindiNotice(reason) {
  if (_noHindiNoticedShown) return;
  _noHindiNoticedShown = true;

  const box     = $('hindi-voice-notice');
  const detail  = $('hindi-notice-detail');
  if (!box || !detail) return;

  if (reason === 'sarvam-fallback') {
    // Using Sarvam TTS — just a soft info line
    detail.innerHTML =
      'Sarvam AI आवाज़ का उपयोग हो रहा है।';
  } else {
    // No local voice, no Sarvam — show install steps
    detail.innerHTML =
      'हिंदी आवाज़ के लिए: <code>Windows Settings</code> → ' +
      '<code>Time &amp; language</code> → <code>Speech</code> → ' +
      '<code>Add voices</code> → <strong>Hindi (India)</strong> चुनें।<br>' +
      'अभी डिफ़ॉल्ट आवाज़ से बोल रहे हैं।';
  }

  box.style.display = '';    // remove display:none
  // Auto-dismiss after 12 s
  setTimeout(dismissHindiNotice, 12000);
}

function dismissHindiNotice() {
  const box = $('hindi-voice-notice');
  if (box) box.style.display = 'none';
}

// ── Sarvam TTS — fetch Hindi audio from backend ───────────────────────────
let _sarvamAvailable = null;   // null=unknown, true/false after first check

async function _isSarvamAvailable() {
  if (_sarvamAvailable !== null) return _sarvamAvailable;
  try {
    const r = await fetch('/api/health', { method: 'GET' });
    const d = await r.json();
    _sarvamAvailable = d.sarvam_tts === true;
  } catch (_) {
    _sarvamAvailable = false;
  }
  return _sarvamAvailable;
}

/**
 * Fetch Hindi audio from /api/tts (Sarvam) and play it.
 * Returns true on success, false on any error (caller falls back to browser).
 */
async function _speakViaSarvam(text, onDone) {
  try {
    const r = await fetch('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, language: 'hi' }),
    });
    if (!r.ok) return false;

    const blob = await r.blob();
    if (!blob || blob.size < 100) return false;

    const url   = URL.createObjectURL(blob);
    const audio = new Audio(url);

    audio.onended = () => {
      URL.revokeObjectURL(url);
      if (onDone) onDone();
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      if (onDone) onDone(true);   // signal error
    };

    await audio.play();
    return true;
  } catch (_) {
    return false;
  }
}

function logger_warn(msg) {
  if (typeof console !== 'undefined') console.warn('[TTS]', msg);
}

// ── Public entry points ───────────────────────────────────────────────────
async function speakAnswer() {
  if (!state.currentAnswer) return;

  window.speechSynthesis && window.speechSynthesis.cancel();
  state.isSpeaking = false;

  const cleanText = stripMarkdownForTTS(state.currentAnswer);
  const lang      = state.lang === 'hi' ? 'hi-IN' : 'en-IN';
  const isHindi   = lang === 'hi-IN';

  if (!window.speechSynthesis && !isHindi) {
    showToast(t('ttsNoSupport'));
    return;
  }

  // ── Wait for voices (up to 500 ms) ────────────────────────────────────
  if (!_voicesReady) {
    await new Promise(resolve => {
      let waited = 0;
      const poll = setInterval(() => {
        _loadVoices();
        waited += 100;
        if (_voicesReady || waited >= 500) { clearInterval(poll); resolve(); }
      }, 100);
    });
  }

  const voice = _pickVoice(lang);

  // ── Hindi path ─────────────────────────────────────────────────────────
  if (isHindi) {
    const hasLocalHindi = voice && voice.lang.startsWith('hi');

    if (!hasLocalHindi) {
      // Try Sarvam backend first (natural Hindi speech)
      const sarvamOk = await _isSarvamAvailable();
      if (sarvamOk) {
        state.isSpeaking = true;
        hide('speak-btn');
        show('stop-btn');
        _showHindiNotice('sarvam-fallback');

        const success = await _speakViaSarvam(cleanText, (err) => {
          state.isSpeaking = false;
          hide('stop-btn');
          if (err) { show('speak-btn'); }
          else     { show('replay-btn'); }
        });

        if (success) return;   // Sarvam handled it
        // Sarvam failed — fall through to browser synthesis
        state.isSpeaking = false;
        hide('stop-btn');
      }

      // No Sarvam, no local voice → browser with lang=hi-IN (may still work)
      _showHindiNotice('no-local');
    }

    // Browser SpeechSynthesis with lang=hi-IN (voice may be null — that's OK)
    if (!window.speechSynthesis) {
      showToast('हिंदी आवाज़ इस ब्राउज़र में उपलब्ध नहीं है।');
      return;
    }
    _doSpeak(cleanText, lang, voice);
    return;
  }

  // ── English path — straightforward ────────────────────────────────────
  if (!window.speechSynthesis) {
    showToast(t('ttsNoSupport'));
    return;
  }
  _doSpeak(cleanText, lang, voice);
}

function stopSpeaking() {
  state.isSpeaking = false;
  window.speechSynthesis && window.speechSynthesis.cancel();
  hide('stop-btn');
  show('replay-btn');
}

/* ══════════════════════════════════════════════
   QUIZ
══════════════════════════════════════════════ */
async function startQuiz() {
  hide('quiz-trigger');
  show('quiz-panel');
  $('quiz-panel').scrollIntoView({ behavior: 'smooth', block: 'start' });

  $('quiz-questions').innerHTML = '';
  hide('quiz-result');
  show('quiz-loading');

  const topicForQuiz = state.topicName || state.subjectName || 'General';

  try {
    const r = await fetch('/api/quiz', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        topic:   topicForQuiz,
        subject: state.subjectName || state.subjectId,
        grade:   state.grade,
        language: state.lang,
        num_questions: 3,
      }),
    });
    const d = await r.json();
    hide('quiz-loading');

    if (!r.ok || !d.questions || !d.questions.length) {
      $('quiz-questions').innerHTML = `<p class="muted" style="padding:16px">${d.error || 'Could not load quiz. Please try again.'}</p>`;
      return;
    }

    state.quizData     = d.questions;
    state.quizAnswered = 0;
    state.quizCorrect  = 0;
    renderQuiz(d.questions, d.mode);
  } catch (_) {
    hide('quiz-loading');
    $('quiz-questions').innerHTML = `<p class="muted" style="padding:16px">${t('errNetwork')}</p>`;
  }
}

function renderQuiz(questions, mode) {
  const container = $('quiz-questions');
  container.innerHTML = '';

  const letters = ['A','B','C','D'];

  questions.forEach((q, qi) => {
    const qDiv = document.createElement('div');
    qDiv.className = 'quiz-question';
    qDiv.id = `qq-${qi}`;

    // ── Question header (safe text — no innerHTML with AI content) ──
    const numEl = document.createElement('div');
    numEl.className = 'quiz-q-num';
    numEl.textContent = `${t('quizQ')} ${qi + 1}${mode === 'demo' ? ' · Demo' : ''}`;

    const textEl = document.createElement('div');
    textEl.className = 'quiz-q-text';
    textEl.textContent = q.question;  // safe: textContent, not innerHTML

    const optsDiv = document.createElement('div');
    optsDiv.className = 'quiz-options';
    optsDiv.id = `opts-${qi}`;

    q.options.forEach((opt, oi) => {
      const btn = document.createElement('button');
      btn.className = 'quiz-option';
      btn.dataset.qi      = qi;
      btn.dataset.oi      = oi;
      btn.dataset.correct = q.correct_index;
      btn.addEventListener('click', () => answerQuiz(qi, oi, q.correct_index));

      const letter = document.createElement('span');
      letter.className   = 'option-letter';
      letter.textContent = letters[oi];

      btn.appendChild(letter);
      btn.append(' ' + opt);  // safe: append text node

      optsDiv.appendChild(btn);
    });

    const expEl = document.createElement('div');
    expEl.className   = 'quiz-explanation';
    expEl.id          = `exp-${qi}`;
    expEl.textContent = q.explanation || '';  // safe: textContent

    qDiv.appendChild(numEl);
    qDiv.appendChild(textEl);
    qDiv.appendChild(optsDiv);
    qDiv.appendChild(expEl);
    container.appendChild(qDiv);
  });
}

function answerQuiz(qi, selected, correct) {
  const opts = document.querySelectorAll(`#opts-${qi} .quiz-option`);
  opts.forEach(btn => {
    btn.disabled = true;
    const oi = parseInt(btn.dataset.oi);
    if (oi === correct)  btn.classList.add('correct');
    if (oi === selected && selected !== correct) btn.classList.add('wrong');
  });

  const expEl = $(`exp-${qi}`);
  if (expEl) expEl.classList.add('show');

  state.quizAnswered++;
  if (selected === correct) state.quizCorrect++;

  if (state.quizAnswered === state.quizData.length) {
    setTimeout(showQuizResult, 800);
  }
}

function showQuizResult() {
  const n = state.quizCorrect;
  const total = state.quizData.length;
  const pct = n / total;

  let emoji, msg;
  if (pct === 1)      { emoji = '🌟'; msg = t('quizPerfect'); }
  else if (pct >= .67){ emoji = '😊'; msg = t('quizGood'); }
  else if (pct >= .34){ emoji = '💪'; msg = t('quizOk'); }
  else                { emoji = '📚'; msg = t('quizLow'); }

  setText('result-emoji', emoji);
  setText('result-score', t('quizCorrectMsg', n, total));
  setText('result-msg',   msg);
  show('quiz-result');
  $('quiz-result').scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function retryQuiz() {
  if (state.quizData) {
    state.quizAnswered = 0;
    state.quizCorrect  = 0;
    hide('quiz-result');
    renderQuiz(state.quizData, 'retry');
  }
}

function closeQuiz() {
  hide('quiz-panel');
  show('quiz-trigger');
}

/* ══════════════════════════════════════════════
   LOCAL STORAGE  — persist session across page refresh
══════════════════════════════════════════════ */
const _STORAGE_KEY = 'sv_session';

function saveStateToStorage() {
  try {
    localStorage.setItem(_STORAGE_KEY, JSON.stringify({
      lang:         state.lang,
      grade:        state.grade,
      subjectId:    state.subjectId,
      subjectName:  state.subjectName,
      subjectIcon:  state.subjectIcon,
      topicId:      state.topicId,
      topicName:    state.topicName,
      topicSummary: state.topicSummary,
      conversation: state.conversation.slice(-8),   // last 4 exchanges
    }));
  } catch (_) { /* storage unavailable */ }
}

function loadStateFromStorage() {
  try {
    const raw = localStorage.getItem(_STORAGE_KEY);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved.lang)         state.lang         = saved.lang;
    if (saved.grade)        state.grade        = saved.grade;
    if (saved.subjectId)    state.subjectId    = saved.subjectId;
    if (saved.subjectName)  state.subjectName  = saved.subjectName;
    if (saved.subjectIcon)  state.subjectIcon  = saved.subjectIcon;
    if (saved.topicId)      state.topicId      = saved.topicId;
    if (saved.topicName)    state.topicName    = saved.topicName;
    if (saved.topicSummary) state.topicSummary = saved.topicSummary;
    if (Array.isArray(saved.conversation)) state.conversation = saved.conversation;
  } catch (_) { /* ignore corrupt storage */ }
}

/* ══════════════════════════════════════════════
   QUESTION BOX: input watcher
══════════════════════════════════════════════ */
document.addEventListener('DOMContentLoaded', () => {
  const qEl = $('question-text');
  if (qEl) {
    qEl.addEventListener('input', onQuestionInput);
    qEl.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        if (getQuestion()) submitQuestion();
      }
    });
  }
});

/* ══════════════════════════════════════════════
   INIT
══════════════════════════════════════════════ */
async function init() {
  // Restore persisted state first so UI renders with saved selections
  loadStateFromStorage();

  applyLandingTranslations();
  applyAppTranslations();

  // Sync language toggle buttons to restored state
  document.querySelectorAll('#page-landing .lang-btn').forEach(b =>
    b.classList.toggle('active', b.dataset.lang === state.lang)
  );
  const appLangEn = $('app-lang-en');
  const appLangHi = $('app-lang-hi');
  if (appLangEn) appLangEn.classList.toggle('active', state.lang === 'en');
  if (appLangHi) appLangHi.classList.toggle('active', state.lang === 'hi');

  renderClasses();
  await checkHealth();
  await loadSubjects();   // also calls renderSubjects()
  updateSummary();

  // Restore topic display if we have a saved topic
  if (state.topicName) {
    setText('topic-name',    state.topicName);
    setText('topic-summary', state.topicSummary);
    setText('topic-icon',    state.subjectIcon);
  }

  // Restore topics list for the saved subject
  if (state.subjectId && state.grade) {
    loadTopics();
  } else if (state.subjects.length) {
    // Auto-select first subject
    const first = state.subjects[0];
    state.subjectId   = first.id;
    state.subjectName = state.lang === 'hi' ? first.name_hi : first.name_en;
    state.subjectIcon = first.icon;
    renderSubjects();
    setText('sum-subject', state.subjectName);
    loadTopics();
  }
}

init();
