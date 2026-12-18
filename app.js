(() => {
  const STORAGE_KEY = 'hsa_practice_state_v2';
  const allQuestions = Array.isArray(window.HSA_QUESTIONS) ? window.HSA_QUESTIONS : [];

  let userStore = loadStore();

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY) || localStorage.getItem('hsa_practice_state_v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          wrongIds: Array.isArray(parsed.wrongIds) ? parsed.wrongIds : [],
          masteredIds: Array.isArray(parsed.masteredIds) ? parsed.masteredIds : [],
          savedIds: Array.isArray(parsed.savedIds) ? parsed.savedIds : [],
          theme: parsed.theme === 'light' ? 'light' : 'dark'
        };
      }
    } catch (_) {}
    return { wrongIds: [], masteredIds: [], savedIds: [], theme: 'dark' };
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(userStore));
    } catch (_) {}
  }

  let session = {
    deck: [],
    currentIndex: 0,
    answers: {},
    mode: 'practice',
    shuffleQ: true,
    shuffleO: true,
    examSource: 'de1',
    sectionFilter: 'all',
    countChoice: '40',
    startTime: 0,
    endTime: 0,
    timerId: null,
    timeLeftSec: 0,
    submitted: false
  };

  const $ = (id) => document.getElementById(id);

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    $('theme-icon').textContent = theme === 'dark' ? '☀️' : '🌙';
  }
  applyTheme(userStore.theme);

  $('btn-theme').addEventListener('click', () => {
    userStore.theme = userStore.theme === 'dark' ? 'light' : 'dark';
    applyTheme(userStore.theme);
    saveStore();
  });

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function getSectionCode(sec) {
    if (!sec) return '';
    const m = sec.match(/^(I|II|III|IV)\./);
    return m ? m[1] : '';
  }

  function getSectionShortName(q) {
    if (!q || !q.section) return '';
    return q.section;
  }

  function getExamShortLabel(examId) {
    return examId === 'de2' ? 'Đề 2' : 'Đề 1';
  }

  function updateLobbyStats() {
    const de1Count = allQuestions.filter((q) => q.examId === 'de1').length;
    const de2Count = allQuestions.filter((q) => q.examId === 'de2').length;

    $('stat-total').textContent = allQuestions.length;
    $('stat-mastered').textContent = userStore.masteredIds.length;
    $('stat-wrong').textContent = userStore.wrongIds.length;
    $('stat-saved').textContent = userStore.savedIds.length;
    $('topic-wrong-count').textContent = userStore.wrongIds.length;
    $('topic-saved-count').textContent = userStore.savedIds.length;

    document.querySelectorAll('[data-exam-count]').forEach((el) => {
      const k = el.getAttribute('data-exam-count');
      if (k === 'de1') el.textContent = de1Count;
      else if (k === 'de2') el.textContent = de2Count;
      else if (k === 'all') el.textContent = allQuestions.length;
    });
  }
  updateLobbyStats();

  // Exam source selection
  document.querySelectorAll('#exam-source-list .topic-item').forEach((item) => {
    item.addEventListener('click', () => {
      document.querySelectorAll('#exam-source-list .topic-item').forEach((i) => i.classList.remove('active'));
      item.classList.add('active');
      const radio = item.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;
      $('lobby-error').classList.add('hidden');
    });
  });

  // Section filter chips
  document.querySelectorAll('#section-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#section-chips .chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      session.sectionFilter = chip.getAttribute('data-sec');
    });
  });

  // Count chips & custom count input
  const customInput = $('custom-count-input');
  document.querySelectorAll('#count-chips .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('#count-chips .chip').forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
      session.countChoice = chip.getAttribute('data-val');
      customInput.value = '';
    });
  });

  customInput.addEventListener('input', () => {
    const val = parseInt(customInput.value, 10);
    if (!Number.isNaN(val) && val > 0) {
      document.querySelectorAll('#count-chips .chip').forEach((c) => c.classList.remove('active'));
      session.countChoice = String(val);
    }
  });

  document.querySelectorAll('.mode-card').forEach((card) => {
    card.addEventListener('click', () => {
      document.querySelectorAll('.mode-card').forEach((c) => c.classList.remove('active'));
      card.classList.add('active');
      const radio = card.querySelector('input[type="radio"]');
      if (radio) radio.checked = true;
    });
  });

  $('btn-reset-history').addEventListener('click', () => {
    if (!confirm('Xóa toàn bộ lịch sử câu đúng, câu sai và câu đã đánh dấu?')) return;
    userStore.wrongIds = [];
    userStore.masteredIds = [];
    userStore.savedIds = [];
    saveStore();
    updateLobbyStats();
  });

  function showView(viewId) {
    ['lobby-view', 'exam-view', 'result-view'].forEach((id) => {
      $(id).classList.toggle('hidden', id !== viewId);
    });
    const inExam = viewId === 'exam-view';
    $('exam-hud').classList.toggle('hidden', !inExam);
    $('progress-track').classList.toggle('hidden', !inExam);
  }

  function applySectionFilter(list, secFilter) {
    if (!secFilter || secFilter === 'all') return list;
    return list.filter((q) => getSectionCode(q.section) === secFilter);
  }

  function buildDeck(examSource, secFilter, countChoice, shuffleQ, shuffleO) {
    let pool = [];

    if (examSource === 'de1' || examSource === 'de2') {
      pool = applySectionFilter(
        allQuestions.filter((q) => q.examId === examSource),
        secFilter
      );
      if (shuffleQ) pool = shuffleArray(pool);
      if (countChoice !== 'all') {
        const limit = parseInt(countChoice, 10);
        if (!Number.isNaN(limit) && limit > 0) pool = pool.slice(0, Math.min(limit, pool.length));
      }
    } else if (examSource === 'balanced') {
      // Draw evenly (50/50) from De 1 and De 2
      let p1 = applySectionFilter(allQuestions.filter((q) => q.examId === 'de1'), secFilter);
      let p2 = applySectionFilter(allQuestions.filter((q) => q.examId === 'de2'), secFilter);
      if (shuffleQ) {
        p1 = shuffleArray(p1);
        p2 = shuffleArray(p2);
      }
      const totalAvail = p1.length + p2.length;
      if (totalAvail === 0) return [];

      let target = countChoice === 'all' ? totalAvail : Math.min(parseInt(countChoice, 10) || totalAvail, totalAvail);
      let take1 = Math.floor(target / 2);
      let take2 = target - take1;

      if (take1 > p1.length) {
        take1 = p1.length;
        take2 = Math.min(p2.length, target - take1);
      }
      if (take2 > p2.length) {
        take2 = p2.length;
        take1 = Math.min(p1.length, target - take2);
      }

      pool = p1.slice(0, take1).concat(p2.slice(0, take2));
      if (shuffleQ) pool = shuffleArray(pool);
    } else if (examSource === 'all') {
      pool = applySectionFilter(allQuestions.slice(), secFilter);
      if (shuffleQ) pool = shuffleArray(pool);
      if (countChoice !== 'all') {
        const limit = parseInt(countChoice, 10);
        if (!Number.isNaN(limit) && limit > 0) pool = pool.slice(0, Math.min(limit, pool.length));
      }
    } else if (examSource === 'wrong') {
      const set = new Set(userStore.wrongIds);
      pool = applySectionFilter(allQuestions.filter((q) => set.has(q.id)), secFilter);
      if (shuffleQ) pool = shuffleArray(pool);
      if (countChoice !== 'all') {
        const limit = parseInt(countChoice, 10);
        if (!Number.isNaN(limit) && limit > 0) pool = pool.slice(0, Math.min(limit, pool.length));
      }
    } else if (examSource === 'saved') {
      const set = new Set(userStore.savedIds);
      pool = applySectionFilter(allQuestions.filter((q) => set.has(q.id)), secFilter);
      if (shuffleQ) pool = shuffleArray(pool);
      if (countChoice !== 'all') {
        const limit = parseInt(countChoice, 10);
        if (!Number.isNaN(limit) && limit > 0) pool = pool.slice(0, Math.min(limit, pool.length));
      }
    }

    if (pool.length === 0) return [];

    const keys = ['A', 'B', 'C', 'D'];
    return pool.map((q) => {
      const entries = keys.map((k) => ({ origKey: k, text: q.options[k] || '' }));
      const ordered = shuffleO ? shuffleArray(entries) : entries;
      const newOptions = {};
      let newAnswer = 'A';
      ordered.forEach((item, idx) => {
        const k = keys[idx];
        newOptions[k] = item.text;
        if (item.origKey === q.answer) {
          newAnswer = k;
        }
      });
      return {
        ...q,
        displayOptions: newOptions,
        displayAnswer: newAnswer
      };
    });
  }

  function startSession(customDeck = null) {
    stopTimer();
    const srcEl = document.querySelector('input[name="examSource"]:checked');
    const modeEl = document.querySelector('input[name="mode"]:checked');
    session.examSource = srcEl ? srcEl.value : 'de1';
    session.mode = modeEl ? modeEl.value : 'practice';
    session.shuffleQ = $('opt-shuffle-q').checked;
    session.shuffleO = $('opt-shuffle-o').checked;

    const customVal = parseInt(customInput.value, 10);
    if (!Number.isNaN(customVal) && customVal > 0) {
      session.countChoice = String(customVal);
    }

    const deck =
      customDeck ||
      buildDeck(session.examSource, session.sectionFilter, session.countChoice, session.shuffleQ, session.shuffleO);

    if (deck.length === 0) {
      const msg =
        session.examSource === 'wrong'
          ? 'Bạn chưa có câu nào làm sai trong bộ lọc này.'
          : session.examSource === 'saved'
            ? 'Bạn chưa đánh dấu câu nào trong bộ lọc này.'
            : 'Không có câu hỏi nào khớp với đề và dạng bài đã chọn.';
      $('lobby-error').textContent = msg;
      $('lobby-error').classList.remove('hidden');
      return;
    }

    session.deck = deck;
    session.currentIndex = 0;
    session.answers = {};
    session.submitted = false;
    session.startTime = Date.now();
    session.endTime = 0;

    $('hud-score').classList.toggle('hidden', session.mode !== 'practice');
    $('hud-timer').classList.toggle('hidden', session.mode !== 'exam');

    if (session.mode === 'exam') {
      session.timeLeftSec = deck.length * 60;
      renderTimer();
      session.timerId = setInterval(() => {
        session.timeLeftSec--;
        renderTimer();
        if (session.timeLeftSec <= 0) {
          stopTimer();
          finishExam();
        }
      }, 1000);
    }

    showView('exam-view');
    renderPalette();
    renderQuestion();
    updateHud();
  }

  function stopTimer() {
    if (session.timerId) {
      clearInterval(session.timerId);
      session.timerId = null;
    }
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function renderTimer() {
    $('hud-timer').textContent = formatDuration(session.timeLeftSec);
  }

  $('btn-start').addEventListener('click', () => startSession());

  function updateHud() {
    const total = session.deck.length;
    const answeredCount = Object.keys(session.answers).length;
    $('hud-progress').textContent = `Câu ${session.currentIndex + 1}/${total}`;
    $('palette-summary').textContent = `${answeredCount}/${total}`;
    $('progress-fill').style.width = `${Math.round((answeredCount / total) * 100)}%`;

    if (session.mode === 'practice') {
      let correctCount = 0;
      Object.entries(session.answers).forEach(([idx, choice]) => {
        if (session.deck[idx].displayAnswer === choice) correctCount++;
      });
      $('hud-score').textContent = `${correctCount}/${answeredCount} đúng`;
    }
  }

  function renderQuestion() {
    const q = session.deck[session.currentIndex];
    const total = session.deck.length;
    const userChoice = session.answers[session.currentIndex];
    const isPracticeAnswered = session.mode === 'practice' && Boolean(userChoice);

    $('q-index-badge').textContent = `Câu ${session.currentIndex + 1}/${total}`;
    $('q-exam-badge').textContent = getExamShortLabel(q.examId);
    $('q-orig-badge').textContent = `Câu gốc #${q.origNum || q.id}`;
    $('q-section-badge').textContent = getSectionShortName(q);

    if (q.tag) {
      $('q-tag-badge').textContent = q.tag;
      $('q-tag-badge').classList.remove('hidden');
    } else {
      $('q-tag-badge').classList.add('hidden');
    }

    const isSaved = userStore.savedIds.includes(q.id);
    $('btn-bookmark').classList.toggle('saved', isSaved);
    $('btn-bookmark').textContent = isSaved ? '★ Đã đánh dấu' : '☆ Đánh dấu';

    // Passage for reading comprehension (De 2)
    const passageEl = $('q-passage');
    if (q.passage && q.passage.trim()) {
      passageEl.textContent = q.passage;
      passageEl.classList.remove('hidden');
    } else {
      passageEl.textContent = '';
      passageEl.classList.add('hidden');
    }

    let promptText = q.prompt;
    if (!promptText) {
      promptText =
        q.sub && q.sub.includes('Thành ngữ')
          ? 'Chọn thành ngữ / tục ngữ KHÔNG cùng nhóm với các câu còn lại:'
          : 'Chọn từ / cụm từ KHÔNG cùng nhóm với các từ còn lại:';
    }
    $('q-prompt').textContent = promptText;

    if (q.note) {
      $('q-note').textContent = `Lưu ý: ${q.note}`;
      $('q-note').classList.remove('hidden');
    } else {
      $('q-note').classList.add('hidden');
    }

    const listEl = $('options-list');
    listEl.innerHTML = '';
    ['A', 'B', 'C', 'D'].forEach((key) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'option-btn';
      btn.innerHTML = `<span class="option-key">${key}</span><span class="option-text"></span>`;
      btn.querySelector('.option-text').textContent = q.displayOptions[key];

      if (isPracticeAnswered) {
        btn.disabled = true;
        if (key === q.displayAnswer) {
          btn.classList.add('correct');
        } else if (key === userChoice) {
          btn.classList.add('wrong');
        }
      } else if (userChoice === key) {
        btn.classList.add('selected');
      }

      btn.addEventListener('click', () => selectOption(key));
      listEl.appendChild(btn);
    });

    const expBox = $('explanation-box');
    if (isPracticeAnswered) {
      const ok = userChoice === q.displayAnswer;
      $('exp-status').className = `exp-status ${ok ? 'ok' : 'bad'}`;
      $('exp-status').textContent = ok
        ? `✓ Chính xác! Đáp án ${q.displayAnswer}`
        : `✕ Chưa đúng. Đáp án đúng là ${q.displayAnswer}`;
      $('exp-text').textContent = q.explanation;
      expBox.classList.remove('hidden');
    } else {
      expBox.classList.add('hidden');
    }

    $('btn-prev').disabled = session.currentIndex === 0;
    $('btn-next').textContent =
      session.currentIndex === total - 1 ? 'Nộp bài ✓' : 'Câu tiếp theo →';

    document.querySelectorAll('.pal-btn').forEach((b, i) => {
      b.classList.toggle('current', i === session.currentIndex);
    });
  }

  function recordResultToStore(qId, isCorrect) {
    if (isCorrect) {
      userStore.wrongIds = userStore.wrongIds.filter((id) => id !== qId);
      if (!userStore.masteredIds.includes(qId)) {
        userStore.masteredIds.push(qId);
      }
    } else {
      if (!userStore.wrongIds.includes(qId)) {
        userStore.wrongIds.push(qId);
      }
    }
    saveStore();
  }

  function selectOption(key) {
    const idx = session.currentIndex;
    const q = session.deck[idx];
    if (session.mode === 'practice' && session.answers[idx]) return;

    session.answers[idx] = key;
    if (session.mode === 'practice') {
      recordResultToStore(q.id, key === q.displayAnswer);
    }

    renderQuestion();
    renderPalette();
    updateHud();
  }

  function renderPalette() {
    const grid = $('palette-grid');
    grid.innerHTML = '';
    session.deck.forEach((q, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pal-btn';
      btn.textContent = idx + 1;
      if (idx === session.currentIndex) btn.classList.add('current');
      if (userStore.savedIds.includes(q.id)) btn.classList.add('saved');

      const ans = session.answers[idx];
      if (ans) {
        if (session.mode === 'practice') {
          btn.classList.add(ans === q.displayAnswer ? 'correct' : 'wrong');
        } else {
          btn.classList.add('answered');
        }
      }
      btn.addEventListener('click', () => {
        session.currentIndex = idx;
        renderQuestion();
        updateHud();
      });
      grid.appendChild(btn);
    });
  }

  $('btn-bookmark').addEventListener('click', () => {
    const q = session.deck[session.currentIndex];
    if (userStore.savedIds.includes(q.id)) {
      userStore.savedIds = userStore.savedIds.filter((id) => id !== q.id);
    } else {
      userStore.savedIds.push(q.id);
    }
    saveStore();
    renderQuestion();
    renderPalette();
  });

  $('btn-prev').addEventListener('click', () => {
    if (session.currentIndex > 0) {
      session.currentIndex--;
      renderQuestion();
      updateHud();
    }
  });

  $('btn-next').addEventListener('click', () => {
    if (session.currentIndex < session.deck.length - 1) {
      session.currentIndex++;
      renderQuestion();
      updateHud();
    } else {
      finishExam();
    }
  });

  $('btn-submit-exam').addEventListener('click', () => {
    const unanswered = session.deck.length - Object.keys(session.answers).length;
    if (unanswered > 0 && !confirm(`Còn ${unanswered} câu chưa làm. Bạn vẫn muốn nộp bài?`)) {
      return;
    }
    finishExam();
  });

  $('btn-exit-exam').addEventListener('click', () => {
    if (Object.keys(session.answers).length > 0 && !confirm('Thoát khỏi phòng luyện hiện tại?')) {
      return;
    }
    stopTimer();
    updateLobbyStats();
    showView('lobby-view');
  });

  $('brand-home').addEventListener('click', () => {
    if (!$('exam-view').classList.contains('hidden')) {
      if (Object.keys(session.answers).length > 0 && !confirm('Thoát khỏi phòng luyện hiện tại?')) {
        return;
      }
      stopTimer();
    }
    updateLobbyStats();
    showView('lobby-view');
  });

  function finishExam() {
    stopTimer();
    session.endTime = Date.now();
    session.submitted = true;

    let correct = 0;
    let wrong = 0;
    let skipped = 0;

    session.deck.forEach((q, idx) => {
      const ans = session.answers[idx];
      if (!ans) {
        skipped++;
      } else if (ans === q.displayAnswer) {
        correct++;
        if (session.mode === 'exam') recordResultToStore(q.id, true);
      } else {
        wrong++;
        if (session.mode === 'exam') recordResultToStore(q.id, false);
      }
    });

    const total = session.deck.length;
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const elapsed = Math.round((session.endTime - session.startTime) / 1000);
    const de1InDeck = session.deck.filter((q) => q.examId === 'de1').length;
    const de2InDeck = session.deck.filter((q) => q.examId === 'de2').length;

    $('res-score').textContent = `${correct}/${total}`;
    $('res-pct').textContent = `${pct}%`;
    $('res-correct').textContent = correct;
    $('res-wrong').textContent = wrong;
    $('res-skipped').textContent = skipped;
    $('res-time').textContent = formatDuration(elapsed);

    $('res-title').textContent =
      pct >= 85 ? 'Xuất sắc!' : pct >= 65 ? 'Khá tốt!' : 'Cần ôn tập thêm!';
    $('res-subtitle').textContent = `Tổng ${total} câu (Đề 1: ${de1InDeck} câu, Đề 2: ${de2InDeck} câu).`;

    $('btn-retry-wrong').classList.toggle('hidden', wrong === 0);

    showView('result-view');
    renderReviewList('all');
  }

  function renderReviewList(filter) {
    const container = $('review-list');
    container.innerHTML = '';

    document.querySelectorAll('#review-filters .chip').forEach((c) => {
      c.classList.toggle('active', c.getAttribute('data-filter') === filter);
    });

    let shown = 0;
    session.deck.forEach((q, idx) => {
      const ans = session.answers[idx];
      const isCorrect = ans === q.displayAnswer;
      const isSaved = userStore.savedIds.includes(q.id);

      if (filter === 'wrong' && (isCorrect || !ans)) return;
      if (filter === 'correct' && !isCorrect) return;
      if (filter === 'saved' && !isSaved) return;

      shown++;
      const card = document.createElement('div');
      card.className = `review-item ${ans ? (isCorrect ? 'is-correct' : 'is-wrong') : ''}`;

      const promptText =
        q.prompt ||
        (q.sub && q.sub.includes('Thành ngữ')
          ? 'Chọn thành ngữ / tục ngữ KHÔNG cùng nhóm:'
          : 'Chọn từ / cụm từ KHÔNG cùng nhóm:');

      const userAnsText = ans ? `${ans}. ${q.displayOptions[ans]}` : 'Chưa chọn';
      const rightAnsText = `${q.displayAnswer}. ${q.displayOptions[q.displayAnswer]}`;

      card.innerHTML = `
        <div class="q-badges">
          <span class="badge badge-primary">Câu ${idx + 1}</span>
          <span class="badge badge-exam">${getExamShortLabel(q.examId)}</span>
          <span class="badge badge-muted">Câu gốc #${q.origNum || q.id}</span>
          <span class="badge badge-section">${getSectionShortName(q)}</span>
        </div>
        <div class="review-q"></div>
        <div class="review-ans">
          <span>Bạn chọn: <strong class="u-ans"></strong></span>
          <span>Đáp án đúng: <strong class="r-ans" style="color: var(--success)"></strong></span>
        </div>
        <p class="review-exp"></p>
      `;
      card.querySelector('.review-q').textContent = promptText;
      const uEl = card.querySelector('.u-ans');
      uEl.textContent = userAnsText;
      uEl.style.color = ans ? (isCorrect ? 'var(--success)' : 'var(--danger)') : 'var(--text-muted)';
      card.querySelector('.r-ans').textContent = rightAnsText;
      card.querySelector('.review-exp').textContent = `Giải thích: ${q.explanation}`;

      container.appendChild(card);
    });

    if (shown === 0) {
      container.innerHTML = '<p style="color: var(--text-muted); margin: 8px 0;">Không có câu nào trong bộ lọc này.</p>';
    }
  }

  document.querySelectorAll('#review-filters .chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      renderReviewList(chip.getAttribute('data-filter'));
    });
  });

  $('btn-retry-shuffle').addEventListener('click', () => {
    const reshuffled = buildDeck(session.examSource, session.sectionFilter, session.countChoice, true, true);
    startSession(reshuffled);
  });

  $('btn-retry-wrong').addEventListener('click', () => {
    const wrongItems = session.deck.filter((q, idx) => session.answers[idx] && session.answers[idx] !== q.displayAnswer);
    if (wrongItems.length === 0) return;
    const keys = ['A', 'B', 'C', 'D'];
    const rebuilt = shuffleArray(wrongItems).map((q) => {
      const entries = shuffleArray(keys.map((k) => ({ origKey: k, text: q.options[k] || '' })));
      const newOptions = {};
      let newAnswer = 'A';
      entries.forEach((item, i) => {
        const k = keys[i];
        newOptions[k] = item.text;
        if (item.origKey === q.answer) newAnswer = k;
      });
      return { ...q, displayOptions: newOptions, displayAnswer: newAnswer };
    });
    startSession(rebuilt);
  });

  $('btn-back-lobby').addEventListener('click', () => {
    updateLobbyStats();
    showView('lobby-view');
  });

  document.addEventListener('keydown', (e) => {
    if ($('exam-view').classList.contains('hidden')) return;
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;

    const keyMap = {
      '1': 'A', 'a': 'A', 'A': 'A',
      '2': 'B', 'b': 'B', 'B': 'B',
      '3': 'C', 'c': 'C', 'C': 'C',
      '4': 'D', 'd': 'D', 'D': 'D'
    };
    if (keyMap[e.key]) {
      selectOption(keyMap[e.key]);
    } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
      if (session.currentIndex < session.deck.length - 1) {
        session.currentIndex++;
        renderQuestion();
        updateHud();
      }
    } else if (e.key === 'ArrowLeft') {
      if (session.currentIndex > 0) {
        session.currentIndex--;
        renderQuestion();
        updateHud();
      }
    }
  });
})();
