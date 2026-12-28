(() => {
  const STORAGE_KEY = "chrysalis_focus_state_v1";
  const DAILY_GOAL_MIN = 120;
  const RING_CIRCUMFERENCE = 527.8;
  const GAUGE_CIRCUMFERENCE = 314.16;

  const QUOTES = [
    ["You have a right to perform your prescribed duties, but you are not entitled to the fruits of your actions.", "Bhagavad Gita 2.47"],
    ["Perform your obligatory duty, because action is indeed better than inaction.", "Bhagavad Gita 3.8"],
    ["For one who has conquered the mind, the mind is the best of friends.", "Bhagavad Gita 6.6"],
    ["Calmness, gentleness, silence, self-restraint, and purity: these are the disciplines of the mind.", "Bhagavad Gita 17.16"],
    ["When meditation is mastered, the mind is unwavering like the flame of a lamp in a windless place.", "Bhagavad Gita 6.19"],
    ["Do your work with a steady heart, free from attachment to success or failure.", "Bhagavad Gita 2.48"]
  ];

  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

  // Clean zero-predefined-data default state
  const defaultState = {
    theme: "light",
    tasks: [],
    sessions: [],
    streak: 0
  };

  let state = loadState();
  let currentMode = "pomodoro"; // pomodoro | stopwatch | custom
  let isBreak = false;
  let running = false;
  let intervalId = null;
  let totalSeconds = 25 * 60;
  let remainingSeconds = 25 * 60;
  let elapsedStopwatch = 0;
  let pendingMode = null;
  let taskFilter = "all";
  let selectedDayIndex = (new Date().getDay() + 6) % 7; // Mon = 0 .. Sun = 6

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? { ...defaultState, ...JSON.parse(raw) } : structuredClone(defaultState);
    } catch {
      return structuredClone(defaultState);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  // Theme
  document.documentElement.dataset.theme = state.theme;
  document.getElementById("themeToggle").addEventListener("click", () => {
    state.theme = state.theme === "light" ? "dark" : "light";
    document.documentElement.dataset.theme = state.theme;
    saveState();
  });

  // Sound Drawer (lightweight Web Audio noise generator)
  const soundToggle = document.getElementById("soundToggle");
  const soundDrawer = document.getElementById("soundDrawer");
  let audioCtx = null;
  let noiseNode = null;
  let activeSound = null;

  soundToggle.addEventListener("click", () => {
    soundDrawer.classList.toggle("hidden");
  });

  function stopSound() {
    if (noiseNode) {
      noiseNode.stop();
      noiseNode.disconnect();
      noiseNode = null;
    }
    activeSound = null;
    document.querySelectorAll(".sound-chip").forEach((b) => b.classList.remove("active"));
    soundToggle.classList.remove("active");
  }

  function playSound(kind) {
    stopSound();
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const bufferSize = 2 * audioCtx.sampleRate;
    const buffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = kind === "rain" || kind === "cabin" ? white * 0.18 : last * 0.9;
    }
    const source = audioCtx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = audioCtx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = kind === "rain" ? 1100 : kind === "waves" ? 420 : kind === "fire" ? 300 : 700;

    const gain = audioCtx.createGain();
    gain.gain.value = 0.25;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(audioCtx.destination);
    source.start();

    noiseNode = source;
    activeSound = kind;
    soundToggle.classList.add("active");
  }

  document.querySelectorAll(".sound-chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.sound;
      if (activeSound === kind) {
        stopSound();
      } else {
        playSound(kind);
        btn.classList.add("active");
      }
    });
  });

  // View Navigation
  function switchView(viewName) {
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    document.getElementById(`view-${viewName}`).classList.add("active");
    document.querySelectorAll(".nav-pill").forEach((p) => {
      p.classList.toggle("active", p.dataset.view === viewName);
    });
    if (viewName === "planner") renderPlanner();
    if (viewName === "stats") renderStats();
    if (viewName === "timer") renderTaskDropdown();
  }

  document.querySelectorAll("[data-view]").forEach((el) => {
    el.addEventListener("click", () => switchView(el.dataset.view));
  });

  // Quotes
  const [qText, qAuth] = QUOTES[Math.floor(Math.random() * QUOTES.length)];
  document.getElementById("quoteText").textContent = `“${qText}”`;
  document.getElementById("quoteAuthor").textContent = `— ${qAuth}`;

  // Timer Logic
  const timerDisplay = document.getElementById("timerDisplay");
  const phaseLabel = document.getElementById("phaseLabel");
  const startPauseBtn = document.getElementById("startPauseBtn");
  const startBreakBtn = document.getElementById("startBreakBtn");
  const resetBtn = document.getElementById("resetBtn");
  const ringFill = document.getElementById("ringFill");
  const customConfig = document.getElementById("customConfig");
  const customFocus = document.getElementById("customFocus");
  const customBreak = document.getElementById("customBreak");
  const caterpillar = document.getElementById("caterpillar");
  const chrysalis = document.getElementById("chrysalis");
  const butterfly = document.getElementById("butterfly");

  function formatTime(sec) {
    const m = String(Math.floor(sec / 60)).padStart(2, "0");
    const s = String(sec % 60).padStart(2, "0");
    return `${m}:${s}`;
  }

  function updateCreature(progress) {
    caterpillar.classList.toggle("hidden", progress >= 0.5);
    chrysalis.classList.toggle("hidden", progress < 0.5 || progress >= 0.99);
    butterfly.classList.toggle("hidden", progress < 0.99);
  }

  function updateTimerUI() {
    if (currentMode === "stopwatch") {
      timerDisplay.textContent = formatTime(elapsedStopwatch);
      const progress = (elapsedStopwatch % (45 * 60)) / (45 * 60);
      ringFill.style.strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);
      phaseLabel.textContent = "Stopwatch · Unbounded Focus";
      startBreakBtn.classList.add("hidden");
      updateCreature(progress);
    } else {
      timerDisplay.textContent = formatTime(remainingSeconds);
      const progress = totalSeconds > 0 ? (totalSeconds - remainingSeconds) / totalSeconds : 0;
      ringFill.style.strokeDashoffset = RING_CIRCUMFERENCE * progress;
      phaseLabel.textContent = isBreak ? "Rest · Gentle Break" : "Nourish · Deep Focus Cycle";
      startBreakBtn.classList.remove("hidden");
      updateCreature(isBreak ? 1 : progress);
    }
  }

  function applyMode(mode) {
    pauseTimer();
    currentMode = mode;
    isBreak = false;
    elapsedStopwatch = 0;
    document.querySelectorAll(".mode-btn").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
    customConfig.classList.toggle("hidden", mode !== "custom");

    if (mode === "pomodoro") {
      totalSeconds = 25 * 60;
      remainingSeconds = totalSeconds;
    } else if (mode === "custom") {
      totalSeconds = Math.max(1, Number(customFocus.value) || 30) * 60;
      remainingSeconds = totalSeconds;
    }
    updateTimerUI();
  }

  function logSession(minutes) {
    if (minutes <= 0) return;
    const select = document.getElementById("activeTaskSelect");
    const taskId = select.value;
    const task = state.tasks.find((t) => t.id === taskId);
    if (task) {
      task.completedCycles = (task.completedCycles || 0) + 1;
      if (task.completedCycles >= task.targetCycles) task.done = true;
    }
    state.sessions.unshift({
      id: Date.now(),
      dayIndex: (new Date().getDay() + 6) % 7,
      title: task ? task.title : "Unassigned Focus",
      category: task ? task.category : "Deep Work",
      minutes,
      time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    });
    state.streak = Math.max(1, state.streak);
    saveState();
  }

  function tick() {
    if (currentMode === "stopwatch") {
      elapsedStopwatch++;
      updateTimerUI();
      return;
    }
    if (remainingSeconds > 0) {
      remainingSeconds--;
      updateTimerUI();
    } else {
      pauseTimer();
      if (!isBreak) logSession(Math.round(totalSeconds / 60));
      updateCreature(1);
    }
  }

  function startTimer() {
    if (running) return;
    running = true;
    startPauseBtn.textContent = "❚❚ Pause";
    intervalId = setInterval(tick, 1000);
  }

  function pauseTimer() {
    running = false;
    startPauseBtn.textContent = "▶ Start";
    clearInterval(intervalId);
    intervalId = null;
  }

  startPauseBtn.addEventListener("click", () => (running ? pauseTimer() : startTimer()));

  startBreakBtn.addEventListener("click", () => {
    pauseTimer();
    isBreak = true;
    const mins = currentMode === "custom" ? Math.max(1, Number(customBreak.value) || 5) : 5;
    totalSeconds = mins * 60;
    remainingSeconds = totalSeconds;
    updateTimerUI();
    startTimer();
  });

  resetBtn.addEventListener("click", () => applyMode(currentMode));
  customFocus.addEventListener("change", () => !running && currentMode === "custom" && applyMode("custom"));

  // Mode switch confirmation modal
  const confirmModal = document.getElementById("confirmModal");
  document.querySelectorAll(".mode-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.mode;
      if (target === currentMode) return;
      if (running) {
        pendingMode = target;
        confirmModal.classList.remove("hidden");
      } else {
        applyMode(target);
      }
    });
  });

  document.getElementById("cancelSwitch").addEventListener("click", () => {
    pendingMode = null;
    confirmModal.classList.add("hidden");
  });

  document.getElementById("confirmSwitch").addEventListener("click", () => {
    if (pendingMode) applyMode(pendingMode);
    pendingMode = null;
    confirmModal.classList.add("hidden");
  });

  // Task Planner
  function renderTaskDropdown() {
    const select = document.getElementById("activeTaskSelect");
    const activeTasks = state.tasks.filter((t) => !t.done);
    if (activeTasks.length === 0) {
      select.innerHTML = `<option value="">Free focus session</option>`;
      return;
    }
    select.innerHTML = activeTasks
      .map((t) => `<option value="${t.id}">${t.title} (${t.completedCycles}/${t.targetCycles})</option>`)
      .join("");
  }

  function renderPlanner() {
    const doneCount = state.tasks.filter((t) => t.done).length;
    const total = state.tasks.length;
    document.getElementById("completionText").textContent = `Completed ${doneCount} / ${total}`;
    document.getElementById("completionFill").style.width = total ? `${(doneCount / total) * 100}%` : "0%";

    // Top 3 Intentions
    const topGrid = document.getElementById("topIntentionsGrid");
    const top3 = state.tasks.filter((t) => !t.done).slice(0, 3);
    if (top3.length === 0) {
      topGrid.innerHTML = `<div class="empty-state" style="grid-column: 1 / -1">No active intentions yet. Add one above to begin.</div>`;
    } else {
      topGrid.innerHTML = top3
        .map(
          (t) => `
          <div class="intention-card">
            <span class="tag">${t.category}</span>
            <strong>${t.title}</strong>
            <div class="intention-footer">
              <span class="cycle-dots">${"●".repeat(t.completedCycles)}${"○".repeat(Math.max(0, t.targetCycles - t.completedCycles))}</span>
              <button class="btn btn-primary" style="padding:5px 12px;font-size:0.76rem" data-focus-task="${t.id}">▶ Focus</button>
            </div>
          </div>`
        )
        .join("");
    }

    // Backlog
    const list = document.getElementById("backlogList");
    const filtered = state.tasks.filter((t) => {
      if (taskFilter === "active") return !t.done;
      if (taskFilter === "done") return t.done;
      return true;
    });

    if (filtered.length === 0) {
      list.innerHTML = `<div class="empty-state">Your task sanctuary is clear.</div>`;
    } else {
      list.innerHTML = filtered
        .map(
          (t) => `
          <div class="task-row ${t.done ? "done" : ""}">
            <div class="task-left">
              <input type="checkbox" ${t.done ? "checked" : ""} data-toggle-task="${t.id}" />
              <span class="task-name">${t.title}</span>
            </div>
            <div style="display:flex;align-items:center;gap:10px">
              <span class="tag">${t.category}</span>
              <span class="muted-tag">${t.completedCycles}/${t.targetCycles} cycles</span>
            </div>
          </div>`
        )
        .join("");
    }

    topGrid.querySelectorAll("[data-focus-task]").forEach((btn) => {
      btn.addEventListener("click", () => {
        switchView("timer");
        document.getElementById("activeTaskSelect").value = btn.dataset.focusTask;
      });
    });

    list.querySelectorAll("[data-toggle-task]").forEach((chk) => {
      chk.addEventListener("change", () => {
        const task = state.tasks.find((t) => t.id === chk.dataset.toggleTask);
        if (task) {
          task.done = chk.checked;
          saveState();
          renderPlanner();
        }
      });
    });
  }

  document.getElementById("taskForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const titleEl = document.getElementById("taskTitle");
    const title = titleEl.value.trim();
    if (!title) return;
    state.tasks.push({
      id: String(Date.now()),
      title,
      category: document.getElementById("taskCategory").value,
      targetCycles: Number(document.getElementById("taskCycles").value),
      completedCycles: 0,
      done: false
    });
    titleEl.value = "";
    saveState();
    renderPlanner();
    renderTaskDropdown();
  });

  document.querySelectorAll(".filter-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      taskFilter = btn.dataset.filter;
      document.querySelectorAll(".filter-btn").forEach((b) => b.classList.toggle("active", b === btn));
      renderPlanner();
    });
  });

  // Focus Stats
  function renderStats() {
    const dayTotals = Array(7).fill(0);
    state.sessions.forEach((s) => {
      if (s.dayIndex >= 0 && s.dayIndex < 7) dayTotals[s.dayIndex] += s.minutes;
    });

    const maxVal = Math.max(60, ...dayTotals);
    const chart = document.getElementById("weeklyChart");
    chart.innerHTML = DAYS.map((day, idx) => {
      const h = Math.max(10, Math.round((dayTotals[idx] / maxVal) * 115));
      return `
        <div class="bar-col ${idx === selectedDayIndex ? "selected" : ""}" data-day="${idx}" title="${day}: ${dayTotals[idx]}m">
          <div class="bar-fill" style="height:${h}px"></div>
          <span class="bar-label">${day}</span>
        </div>`;
    }).join("");

    chart.querySelectorAll("[data-day]").forEach((col) => {
      col.addEventListener("click", () => {
        selectedDayIndex = Number(col.dataset.day);
        renderStats();
      });
    });

    const daySessions = state.sessions.filter((s) => s.dayIndex === selectedDayIndex);
    const dayMins = dayTotals[selectedDayIndex];
    const hrs = Math.floor(dayMins / 60);
    const mins = dayMins % 60;

    document.getElementById("selectedDayLabel").textContent = DAYS[selectedDayIndex];
    document.getElementById("kpiFocus").textContent = hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
    document.getElementById("kpiButterflies").textContent = daySessions.length;
    document.getElementById("kpiStreak").textContent = `${state.streak} days`;

    const remainingPct = Math.max(0, Math.round(((DAILY_GOAL_MIN - dayMins) / DAILY_GOAL_MIN) * 100));
    const completedRatio = Math.min(1, dayMins / DAILY_GOAL_MIN);
    document.getElementById("gaugePercent").textContent = `${remainingPct}%`;
    document.getElementById("gaugeFill").style.strokeDashoffset = GAUGE_CIRCUMFERENCE * (1 - completedRatio);

    const log = document.getElementById("sessionLog");
    if (daySessions.length === 0) {
      log.innerHTML = `<div class="empty-state">No sessions logged for ${DAYS[selectedDayIndex]} yet.</div>`;
    } else {
      log.innerHTML = daySessions
        .map(
          (s) => `
          <div class="log-row">
            <span>${s.title}</span>
            <div style="display:flex;gap:10px;align-items:center">
              <span class="tag">${s.category}</span>
              <span class="muted-tag">${s.minutes}m · ${s.time}</span>
            </div>
          </div>`
        )
        .join("");
    }
  }

  // Init
  updateTimerUI();
  renderTaskDropdown();
})();
