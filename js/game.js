/* Boulder Dash: Crystal Caverns — browser controller (UI, input, audio glue). */
(function () {
  'use strict';

  const BD = window.BD;
  const { Level, Engine, Renderer, AudioEngine } = BD;
  const level = Level.LEVEL;
  const TICK = level.tickMs || 125;
  const W = Level.COLS * Level.TILE_SIZE;
  const H = Level.ROWS * Level.TILE_SIZE;
  const ASPECT = W / H;
  const RING_CIRCUMFERENCE = 2 * Math.PI * 48;
  const QUOTA = level.quota;

  const $ = (id) => document.getElementById(id);

  // ------------------------------------------------------------------- DOM
  const els = {
    stageWrap: $('stage-wrap'),
    stage: $('stage'),
    canvas: $('game'),
    toast: $('toast'),
    screenStart: $('screen-start'),
    screenPause: $('screen-pause'),
    screenWin: $('screen-win'),
    screenGameover: $('screen-gameover'),
    helpModal: $('help-modal'),
    btnStart: $('btn-start'),
    btnStartHelp: $('btn-start-help'),
    btnSound: $('btn-sound'),
    btnHelp: $('btn-help'),
    btnHelpClose: $('btn-help-close'),
    btnPause: $('btn-pause'),
    btnResume: $('btn-resume'),
    btnPauseRestart: $('btn-pause-restart'),
    btnPauseMenu: $('btn-pause-menu'),
    btnAgain: $('btn-again'),
    btnWinMenu: $('btn-win-menu'),
    btnRetry: $('btn-retry'),
    btnOverMenu: $('btn-over-menu'),
    btnTouchPause: $('btn-touch-pause'),
    btnTouchRestart: $('btn-touch-restart'),
    touchBar: $('touch-bar'),

    hudGems: $('hud-gems'),
    hudGoal: $('hud-goal'),
    hudProgress: $('hud-progress'),
    hudProgressFill: $('hud-progress-fill'),
    hudTime: $('hud-time'),
    hudScore: $('hud-score'),
    hudLives: $('hud-lives'),
    lifeIcons: Array.from(document.querySelectorAll('#hud-lives .life')),

    missionCard: $('mission-card'),
    missionChip: $('mission-chip'),
    missionRing: $('mission-ring'),
    missionCount: $('mission-count'),
    missionGoal: $('mission-goal'),
    missionTitle: $('mission-title'),
    missionText: $('mission-text'),
    missionPips: $('mission-pips'),

    startBest: $('start-best'),
    startBestTime: $('start-best-time'),

    pauseGems: $('pause-gems'),
    pauseTime: $('pause-time'),
    pauseScore: $('pause-score'),

    winStars: $('win-stars'),
    winNote: $('win-note'),
    winTime: $('win-time'),
    winGems: $('win-gems'),
    winScore: $('win-score'),
    winLives: $('win-lives'),
    winBreakdown: $('win-breakdown'),
    winBest: $('win-best'),

    overGems: $('over-gems'),
    overTime: $('over-time'),
    overScore: $('over-score')
  };

  // ---------------------------------------------------------------- storage
  const store = {
    get(key, fallback) {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : JSON.parse(raw);
      } catch (err) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        localStorage.setItem(key, JSON.stringify(value));
      } catch (err) {
        /* private mode / file:// — ignore */
      }
    }
  };

  // ---------------------------------------------------------------- systems
  const engine = new Engine(level);
  const renderer = new Renderer(els.canvas, level, engine);
  const audio = new AudioEngine();

  // ------------------------------------------------------------------ state
  let mode = 'menu'; // menu | playing | dying | won | paused | win | gameover
  let acc = 0;
  let visualAlpha = 0;
  let lastFrame = performance.now();
  let elapsedMs = 0;
  let transitionAt = 0;
  let pendingAfterDeath = null;
  let overlayAt = 0;
  let collectStreak = 0;
  let lastCollectAt = -1e9;
  let lastLockedSoundAt = -1e9;
  let lastTimeShown = -1;
  let toastTimer = null;
  let helpPausedGame = false;
  let helpReturnFocus = null;
  let winConfettiAt = 0;
  let fitScheduled = false;

  let muted = !!store.get('bd_v1_muted', false);
  let bestTime = store.get('bd_v1_best_time', null);
  let bestScore = store.get('bd_v1_best_score', null);
  if (typeof bestTime !== 'number' || !(bestTime > 0)) bestTime = null;
  if (typeof bestScore !== 'number' || !(bestScore > 0)) bestScore = null;
  let newRecordThisRun = false;

  // input
  const KEY_DIRS = {
    ArrowUp: [0, -1],
    KeyW: [0, -1],
    ArrowDown: [0, 1],
    KeyS: [0, 1],
    ArrowLeft: [-1, 0],
    KeyA: [-1, 0],
    ArrowRight: [1, 0],
    KeyD: [1, 0]
  };
  const TOUCH_DIRS = {
    up: [0, -1],
    down: [0, 1],
    left: [-1, 0],
    right: [1, 0]
  };
  const pressedKeys = new Map(); // code -> { dir: [dx, dy], startTick }
  const touchPointers = new Map(); // pointerId -> { dir: directionName, startTick }
  let tapLatch = null; // short taps are buffered for exactly one simulation step

  // ---------------------------------------------------------------- helpers
  function pad2(n) {
    return n < 10 ? '0' + n : '' + n;
  }

  function formatTime(ms) {
    const total = Math.max(0, Math.floor(ms / 1000));
    return pad2(Math.floor(total / 60)) + ':' + pad2(total % 60);
  }

  function formatScore(n) {
    return Math.round(n)
      .toString()
      .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  }

  function plural(n, one, few, many) {
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
    return many;
  }

  function showToast(text, tone = 'info', ms = 2200) {
    if (toastTimer) clearTimeout(toastTimer);
    els.toast.textContent = text;
    els.toast.className =
      'stage-toast' + (tone && tone !== 'info' ? ' tone-' + tone : '') + ' is-visible';
    toastTimer = setTimeout(() => {
      els.toast.classList.remove('is-visible');
      toastTimer = null;
    }, ms);
  }

  function hideToast() {
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = null;
    els.toast.classList.remove('is-visible');
  }

  function hideOverlays() {
    els.screenPause.hidden = true;
    els.screenWin.hidden = true;
    els.screenGameover.hidden = true;
  }

  function setPausedButtonState() {
    const canPause = mode === 'playing' || mode === 'paused';
    els.btnPause.disabled = !(canPause || mode === 'playing');
    els.btnPause.classList.toggle('is-paused', mode === 'paused');
    const label = mode === 'paused' ? 'Продолжить' : 'Пауза';
    els.btnPause.setAttribute('aria-label', label);
    els.btnPause.title = label + ' (P)';
  }

  // --------------------------------------------------------------- fit stage
  function getLayoutPrefs() {
    const touch = document.body.classList.contains('is-touch');
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    if (!touch) {
      return { aspect: ASPECT, camera: false, tileCss: 38, reserveX: 0, maxW: Infinity, portrait: false };
    }
    if (vw > vh) {
      // Landscape phones: zoomed camera in the middle, d-pad in the left gutter,
      // pause/restart pills in the right gutter.
      return { aspect: ASPECT, camera: true, tileCss: 38, reserveX: 336, maxW: Infinity, portrait: false };
    }
    // Portrait phones / tablets: use the full width; the stage grows up to
    // ~0.84 aspect and stays shorter (with a wider camera view) on short phones.
    return { aspect: 0.84, camera: true, tileCss: 33, reserveX: 0, maxW: 560, portrait: true };
  }

  function fitStage() {
    fitScheduled = false;
    const wrap = els.stageWrap;
    const layout = getLayoutPrefs();
    let aw = wrap.clientWidth - layout.reserveX;
    const ah = wrap.clientHeight;
    if (aw < 140) aw = wrap.clientWidth;
    if (aw < 40 || ah < 30) return;
    let w;
    let h;
    if (layout.portrait) {
      w = Math.max(160, Math.floor(Math.min(aw, layout.maxW)));
      h = Math.max(100, Math.floor(Math.min(ah, w / layout.aspect)));
    } else {
      w = Math.max(160, Math.floor(Math.min(aw, ah * layout.aspect, layout.maxW)));
      h = Math.max(100, Math.floor(w / layout.aspect));
    }
    els.stage.style.width = w + 'px';
    els.stage.style.height = h + 'px';
    renderer.resize(w, h, window.devicePixelRatio || 1, {
      camera: layout.camera,
      tileCss: layout.tileCss
    });
  }

  function scheduleFit() {
    if (fitScheduled) return;
    fitScheduled = true;
    requestAnimationFrame(fitStage);
  }

  // -------------------------------------------------------------------- HUD
  function buildPips() {
    els.missionPips.innerHTML = '';
    for (let i = 0; i < QUOTA; i++) {
      const pip = document.createElement('span');
      pip.className = 'pip';
      els.missionPips.appendChild(pip);
    }
  }

  function updateHudTime(force = false) {
    const sec = Math.floor(elapsedMs / 1000);
    if (force || sec !== lastTimeShown) {
      lastTimeShown = sec;
      els.hudTime.textContent = formatTime(elapsedMs);
    }
  }

  function updateHud(force = false) {
    const gems = engine.collected;
    const ratio = Math.min(1, gems / QUOTA);
    const open = engine.exitOpen;

    els.hudGems.textContent = String(gems);
    els.hudGoal.textContent = String(QUOTA);
    els.hudProgressFill.style.width = (ratio * 100).toFixed(1) + '%';
    els.hudProgress.classList.toggle('is-complete', open);
    els.hudProgress.setAttribute('aria-valuemax', String(QUOTA));
    els.hudProgress.setAttribute('aria-valuenow', String(Math.min(gems, QUOTA)));

    els.hudScore.textContent = formatScore(engine.score);

    const lives = engine.lives;
    els.lifeIcons.forEach((icon, i) => icon.classList.toggle('is-lost', i >= lives));
    els.hudLives.setAttribute('aria-label', 'Осталось жизней: ' + lives);

    els.missionRing.style.strokeDashoffset = String(RING_CIRCUMFERENCE * (1 - ratio));
    els.missionCount.textContent = String(gems);
    els.missionGoal.textContent = String(QUOTA);
    els.missionCard.classList.toggle('is-open', open);
    els.missionChip.textContent = open ? 'Портал открыт' : 'В процессе';
    els.missionTitle.textContent = open ? 'Портал ждёт вас' : 'Соберите кристаллы';
    els.missionText.textContent = open
      ? 'Цель достигнута. Найдите сияющий портал и войдите в него.'
      : 'Портал откроется, когда цель будет достигнута.';
    const pips = els.missionPips.children;
    for (let i = 0; i < pips.length; i++) {
      pips[i].classList.toggle('is-on', open || i < gems);
    }

    updateHudTime(force);
  }

  function updateStartBest() {
    if (bestTime !== null) {
      els.startBest.hidden = false;
      els.startBestTime.textContent = formatTime(bestTime);
    } else {
      els.startBest.hidden = true;
    }
  }

  function updateSoundButton() {
    els.btnSound.classList.toggle('is-muted', muted);
    els.btnSound.setAttribute('aria-label', muted ? 'Включить звук' : 'Выключить звук');
    els.btnSound.title = muted ? 'Включить звук' : 'Выключить звук';
  }

  // ------------------------------------------------------------------ input
  function syncInput() {
    if (mode !== 'playing') {
      engine.setInput(0, 0);
      return;
    }
    let dir = null;
    if (pressedKeys.size > 0) {
      // most recently pressed key wins
      const last = Array.from(pressedKeys.values());
      dir = last[last.length - 1].dir;
    } else if (touchPointers.size > 0) {
      const lastTouch = Array.from(touchPointers.values());
      dir = TOUCH_DIRS[lastTouch[lastTouch.length - 1].dir];
    } else if (tapLatch) {
      dir = tapLatch;
    }
    if (dir) engine.setInput(dir[0], dir[1]);
    else engine.setInput(0, 0);
  }

  function clearInput() {
    pressedKeys.clear();
    touchPointers.clear();
    tapLatch = null;
    engine.setInput(0, 0);
    document.querySelectorAll('.dpad-btn.is-pressed').forEach((b) => b.classList.remove('is-pressed'));
  }

  // ------------------------------------------------------------------ audio
  function toggleMute() {
    muted = !muted;
    store.set('bd_v1_muted', muted);
    if (audio.ctx) {
      audio.setMuted(muted);
    } else if (!muted) {
      audio.init();
      audio.setMuted(false);
    }
    if (!muted) audio.playClick();
    updateSoundButton();
  }

  // ------------------------------------------------------------- transitions
  function enterMenu() {
    clearInput();
    hideToast();
    hideOverlays();
    audio.setPaused(false);
    engine.restart();
    renderer.resetFx();
    mode = 'menu';
    acc = 0;
    visualAlpha = 0;
    elapsedMs = 0;
    collectStreak = 0;
    lastCollectAt = -1e9;
    winConfettiAt = 0;
    els.screenStart.hidden = false;
    updateStartBest();
    updateHud(true);
    setPausedButtonState();
  }

  function startFreshRun() {
    audio.init();
    audio.resume();
    audio.startMusic();
    audio.setPaused(false);
    audio.playClick();

    clearInput();
    hideToast();
    hideOverlays();
    els.screenStart.hidden = true;

    engine.restart();
    renderer.resetFx();
    renderer.prepareAttempt();

    mode = 'playing';
    acc = 0;
    visualAlpha = 0;
    elapsedMs = 0;
    collectStreak = 0;
    lastCollectAt = -1e9;
    lastLockedSoundAt = -1e9;
    newRecordThisRun = false;
    winConfettiAt = 0;
    lastTimeShown = -1;

    updateHud(true);
    setPausedButtonState();
    showToast(
      'Соберите ' + QUOTA + ' ' + plural(QUOTA, 'кристалл', 'кристалла', 'кристаллов') + ' и откройте портал',
      'cyan',
      2800
    );
  }

  function retryAfterDeath(now) {
    engine.retryAttempt();
    renderer.prepareAttempt();
    mode = 'playing';
    acc = 0;
    visualAlpha = 0;
    collectStreak = 0;
    clearInput();
    updateHud(true);
    setPausedButtonState();
    showToast(
      'Ещё попытка · осталось ' + engine.lives + ' ' + plural(engine.lives, 'жизнь', 'жизни', 'жизней'),
      'info',
      2100
    );
  }

  function restartAttemptByKey() {
    if (mode !== 'playing' || engine.status !== 'playing') return;
    engine.retryAttempt();
    renderer.prepareAttempt();
    acc = 0;
    visualAlpha = 0;
    collectStreak = 0;
    clearInput();
    updateHud();
    showToast('Попытка перезапущена', 'info', 1500);
    audio.playClick();
  }

  function pauseGame() {
    if (mode !== 'playing' || engine.status !== 'playing') return;
    mode = 'paused';
    clearInput();
    audio.setPaused(true);
    audio.playClick();

    els.pauseGems.textContent = engine.collected + ' / ' + QUOTA;
    els.pauseTime.textContent = formatTime(elapsedMs);
    els.pauseScore.textContent = formatScore(engine.score);
    hideToast();
    els.screenPause.hidden = false;
    setPausedButtonState();
  }

  function resumeGame(withSound = true) {
    if (mode !== 'paused') return;
    els.screenPause.hidden = true;
    mode = 'playing';
    audio.setPaused(false);
    if (withSound) audio.playClick();
    clearInput();
    setPausedButtonState();
  }

  function togglePause() {
    if (mode === 'playing') pauseGame();
    else if (mode === 'paused') resumeGame(true);
  }

  function finalizeWin(now) {
    const elapsedSec = elapsedMs / 1000;
    const timeLeft = Math.max(0, Math.ceil(90 - elapsedSec));
    const bonus = {
      exit: 1000,
      time: timeLeft * 5,
      lives: engine.lives * 250
    };
    engine.score += bonus.exit + bonus.time + bonus.lives;
    engine.lastBonus = bonus;

    newRecordThisRun = bestTime === null || elapsedMs < bestTime;
    if (newRecordThisRun) {
      bestTime = elapsedMs;
      store.set('bd_v1_best_time', bestTime);
    }
    if (bestScore === null || engine.score > bestScore) {
      bestScore = engine.score;
      store.set('bd_v1_best_score', bestScore);
    }

    mode = 'won';
    acc = 0;
    overlayAt = now + 1200;
    clearInput();
    els.btnPause.disabled = true;
    els.btnPause.classList.remove('is-paused');
    hideToast();
    updateHud(true);
  }

  function showWinOverlay() {
    mode = 'win';
    const stars = engine.deaths === 0 ? 3 : engine.deaths === 1 ? 2 : 1;
    const starEls = els.winStars.querySelectorAll('.star');
    starEls.forEach((el, i) => {
      el.classList.remove('is-earned');
      if (i < stars) {
        // restart the pop animation reliably
        void el.getBoundingClientRect();
        el.classList.add('is-earned');
      }
    });
    els.winStars.setAttribute('aria-label', 'Оценка: ' + stars + ' из 3');

    const notes = {
      3: 'Идеальный спуск! Ни одной потерянной жизни — пещера аплодирует.',
      2: 'Отличный результат! Одна ошибка — и всё же победа.',
      1: 'Уровень пройден! Попробуйте пройти его чище и быстрее.'
    };
    els.winNote.textContent = notes[stars];

    els.winTime.textContent = formatTime(elapsedMs);
    els.winGems.textContent = engine.collected + ' / ' + engine.collectiblesTotal;
    els.winScore.textContent = formatScore(engine.score);
    els.winLives.textContent = String(engine.deaths);

    const b = engine.lastBonus || { exit: 0, time: 0, lives: 0 };
    els.winBreakdown.textContent =
      'Бонусы: портал +' +
      formatScore(b.exit) +
      ' · скорость +' +
      formatScore(b.time) +
      ' · жизни +' +
      formatScore(b.lives);

    els.winBest.hidden = false;
    els.winBest.classList.toggle('is-record', newRecordThisRun);
    els.winBest.textContent = newRecordThisRun
      ? 'Новый рекорд времени: ' + formatTime(bestTime)
      : 'Лучшее время: ' + formatTime(bestTime);

    hideOverlays();
    els.screenWin.hidden = false;
    winConfettiAt = performance.now();
  }

  function showGameOver() {
    mode = 'gameover';
    els.overGems.textContent = engine.collected + ' / ' + QUOTA;
    els.overTime.textContent = formatTime(elapsedMs);
    els.overScore.textContent = formatScore(engine.score);
    els.btnPause.disabled = true;
    els.btnPause.classList.remove('is-paused');
    hideToast();
    hideOverlays();
    els.screenGameover.hidden = false;
  }

  // ----------------------------------------------------------------- events
  function processEvents(events, now) {
    if (!events.length) return;
    renderer.handleEvents(events, engine);

    for (const evt of events) {
      switch (evt.type) {
        case 'step':
          if (!evt.dug) audio.playStep();
          break;
        case 'dig':
          audio.playDig();
          break;
        case 'push':
          audio.playPush();
          break;
        case 'collect': {
          if (now - lastCollectAt < 4200) collectStreak = Math.min(4, collectStreak + 1);
          else collectStreak = 0;
          lastCollectAt = now;
          audio.playGem(evt.kind === Level.OBJ.RELIC, collectStreak);
          break;
        }
        case 'land':
          audio.playLand(!!evt.heavy);
          break;
        case 'crushEnemy':
          audio.playCrush();
          break;
        case 'exitOpen':
          audio.playExitOpen();
          showToast('Портал открыт! Найдите сияющий выход', 'gold', 3400);
          break;
        case 'exitLocked':
          if (now - lastLockedSoundAt > 550) {
            lastLockedSoundAt = now;
            audio.playLocked();
          }
          break;
        case 'death':
          audio.playDeath();
          break;
        case 'win':
          audio.playWin();
          break;
        default:
          break;
      }
    }
  }

  // ------------------------------------------------------------------- loop
  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = now - lastFrame;
    lastFrame = now;
    const dt = Math.max(0, Math.min(120, rawDt));

    if (mode === 'menu') {
      // Let the firefly patrol the sleeping cave behind the title screen.
      if (rawDt < 500) {
        acc += dt;
        let guard = 0;
        while (acc >= TICK && guard++ < 4) {
          acc -= TICK;
          engine.tick();
          const events = engine.drainEvents().filter((e) => e.type !== 'enemyStep');
          if (engine.status !== 'playing') {
            engine.restart();
            renderer.resetFx();
          } else if (events.length) {
            renderer.handleEvents(events, engine);
          }
        }
        if (engine.status !== 'playing') {
          engine.restart();
          renderer.resetFx();
          acc = 0;
        }
      }
      visualAlpha = Math.max(0, Math.min(1, acc / TICK));
    } else if (mode === 'playing') {
      elapsedMs += dt;
      acc += dt;
      let guard = 0;
      while (acc >= TICK && guard++ < 4) {
        acc -= TICK;
        engine.tick();
        // A buffered tap lives for exactly one step.
        if (tapLatch) {
          tapLatch = null;
          syncInput();
        }
        const events = engine.drainEvents();
        processEvents(events, now);
        updateHud();
        if (engine.status !== 'playing') break;
      }

      if (engine.status === 'won') {
        finalizeWin(now);
        visualAlpha = Math.max(0, Math.min(1, acc / TICK));
      } else if (engine.status === 'dying') {
        mode = 'dying';
        transitionAt = now + (engine.deathCause === 'boulder' ? 1150 : 1020);
        pendingAfterDeath = engine.lives > 0 ? 'retry' : 'gameover';
        visualAlpha = Math.max(0, Math.min(1, acc / TICK));
        clearInput();
        els.btnPause.disabled = true;
        els.btnPause.classList.remove('is-paused');
      } else {
        visualAlpha = Math.max(0, Math.min(1, acc / TICK));
      }
      updateHudTime();
    } else if (mode === 'dying') {
      elapsedMs += dt;
      acc += dt;
      visualAlpha = Math.min(1, visualAlpha + dt / TICK);
      updateHudTime();
      if (now >= transitionAt) {
        if (pendingAfterDeath === 'retry') {
          retryAfterDeath(now);
        } else {
          showGameOver();
        }
      }
    } else if (mode === 'won') {
      acc += dt;
      visualAlpha = Math.min(1, visualAlpha + dt / TICK);
      if (now >= overlayAt) {
        showWinOverlay();
      }
    } else if (mode === 'win') {
      if (winConfettiAt && now - winConfettiAt > 1700) {
        winConfettiAt = 0;
        renderer.confetti(randRange(220, W - 220), 10, 26);
      }
    }

    const paused = mode === 'paused';
    renderer.render(engine, visualAlpha, now, paused ? 0 : dt, { paused, mode });
  }

  function randRange(a, b) {
    return a + Math.random() * (b - a);
  }

  // ------------------------------------------------------------------- help
  function openHelp() {
    if (!els.helpModal.hidden) return;
    helpReturnFocus = document.activeElement;
    helpPausedGame = false;
    if (mode === 'playing' && engine.status === 'playing') {
      pauseGame();
      helpPausedGame = true;
    }
    els.helpModal.hidden = false;
    requestAnimationFrame(() => {
      if (!els.helpModal.hidden) els.btnHelpClose.focus();
    });
  }

  function closeHelp() {
    if (els.helpModal.hidden) return;
    els.helpModal.hidden = true;
    if (helpPausedGame && mode === 'paused') {
      helpPausedGame = false;
      resumeGame(false);
    }
    if (helpReturnFocus && typeof helpReturnFocus.focus === 'function') {
      try {
        helpReturnFocus.focus({ preventScroll: true });
      } catch (err) {
        /* noop */
      }
    }
    helpReturnFocus = null;
  }

  // ------------------------------------------------------------------ input
  function onKeyDown(e) {
    // Help modal traps Escape first.
    if (!els.helpModal.hidden) {
      if (e.code === 'Escape') {
        e.preventDefault();
        closeHelp();
      }
      return;
    }

    const target = e.target;
    const onButton =
      target &&
      target.tagName &&
      (target.tagName === 'BUTTON' || target.tagName === 'A' || target.tagName === 'INPUT');

    if (e.code in KEY_DIRS) {
      if (mode === 'playing') e.preventDefault();
      if (e.repeat) return;
      if (mode === 'playing') {
        if (pressedKeys.has(e.code)) pressedKeys.delete(e.code);
        pressedKeys.set(e.code, { dir: KEY_DIRS[e.code], startTick: engine.tickCount });
        tapLatch = null;
        syncInput();
      }
      return;
    }

    if (e.code === 'KeyP' || e.code === 'Escape') {
      if (mode === 'playing' || mode === 'paused') {
        e.preventDefault();
        if (!e.repeat) togglePause();
      }
      return;
    }

    if (e.code === 'KeyR') {
      if (mode === 'playing' && !e.repeat) {
        e.preventDefault();
        restartAttemptByKey();
      }
      return;
    }

    if (e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space') {
      if (mode === 'menu' && !onButton) {
        e.preventDefault();
        if (!e.repeat) startFreshRun();
      }
    }
  }

  function onKeyUp(e) {
    if (e.code in KEY_DIRS) {
      const entry = pressedKeys.get(e.code);
      if (!entry) return;
      pressedKeys.delete(e.code);
      if (
        mode === 'playing' &&
        pressedKeys.size === 0 &&
        touchPointers.size === 0 &&
        engine.tickCount === entry.startTick
      ) {
        // A quick tap shorter than one simulation step still performs a step.
        tapLatch = entry.dir;
      }
      syncInput();
    }
  }

  function bindEvents() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => {
      clearInput();
      renderer.setPointer(0, 0);
    });

    // Mouse / pen position feeds the multi-layer parallax of the stage.
    els.stage.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType === 'touch') return;
        const r = els.stage.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
        const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
        renderer.setPointer(nx, ny);
      },
      { passive: true }
    );
    els.stage.addEventListener('pointerleave', () => renderer.setPointer(0, 0));
    els.stage.addEventListener('pointercancel', () => renderer.setPointer(0, 0));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && mode === 'playing') pauseGame();
    });

    // --- buttons
    els.btnStart.addEventListener('click', startFreshRun);
    els.btnStartHelp.addEventListener('click', openHelp);
    els.btnHelp.addEventListener('click', openHelp);
    els.btnHelpClose.addEventListener('click', closeHelp);
    els.helpModal.addEventListener('pointerdown', (e) => {
      if (e.target === els.helpModal) closeHelp();
    });
    els.btnSound.addEventListener('click', toggleMute);
    els.btnPause.addEventListener('click', togglePause);

    els.btnResume.addEventListener('click', () => resumeGame(true));
    els.btnPauseRestart.addEventListener('click', startFreshRun);
    els.btnPauseMenu.addEventListener('click', goMenuFromButton);

    els.btnAgain.addEventListener('click', startFreshRun);
    els.btnWinMenu.addEventListener('click', goMenuFromButton);
    els.btnRetry.addEventListener('click', startFreshRun);
    els.btnOverMenu.addEventListener('click', goMenuFromButton);

    els.btnTouchPause.addEventListener('click', togglePause);
    els.btnTouchRestart.addEventListener('click', restartAttemptByKey);

    // --- touch d-pad
    document.querySelectorAll('.dpad-btn').forEach((btn) => {
      const dirName = btn.dataset.dir;
      const press = (e) => {
        e.preventDefault();
        if (mode !== 'playing') return;
        try {
          btn.setPointerCapture(e.pointerId);
        } catch (err) {
          /* noop */
        }
        touchPointers.set(e.pointerId, { dir: dirName, startTick: engine.tickCount });
        tapLatch = null;
        btn.classList.add('is-pressed');
        syncInput();
      };
      const release = (e) => {
        const entry = touchPointers.get(e.pointerId);
        if (!entry) return;
        touchPointers.delete(e.pointerId);
        btn.classList.remove('is-pressed');
        if (
          mode === 'playing' &&
          touchPointers.size === 0 &&
          pressedKeys.size === 0 &&
          engine.tickCount === entry.startTick
        ) {
          // buffer a quick tap for the next tick
          tapLatch = TOUCH_DIRS[entry.dir];
        }
        syncInput();
      };
      btn.addEventListener('pointerdown', press);
      btn.addEventListener('pointerup', release);
      btn.addEventListener('pointercancel', release);
      btn.addEventListener('lostpointercapture', release);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    // --- responsive stage fitting
    if ('ResizeObserver' in window) {
      const ro = new ResizeObserver(scheduleFit);
      ro.observe(els.stageWrap);
    }
    window.addEventListener('resize', scheduleFit);
    window.addEventListener('orientationchange', () => setTimeout(scheduleFit, 120));
    if (window.visualViewport) window.visualViewport.addEventListener('resize', scheduleFit);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(scheduleFit).catch(() => {});
  }

  function goMenuFromButton() {
    audio.playClick();
    enterMenu();
  }

  // ------------------------------------------------------------------- init
  function init() {
    els.missionRing.style.strokeDasharray = String(RING_CIRCUMFERENCE);
    els.missionRing.style.strokeDashoffset = String(RING_CIRCUMFERENCE);
    buildPips();

    // touch device detection
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    const noHover = window.matchMedia && window.matchMedia('(hover: none)').matches;
    if (coarse || (noHover && navigator.maxTouchPoints > 0)) {
      document.body.classList.add('is-touch');
    }

    updateSoundButton();
    bindEvents();
    enterMenu();
    scheduleFit();

    // Small opt-in hook for automated smoke tests. It is inert unless ?debug=1.
    try {
      if (new URLSearchParams(window.location.search).has('debug')) {
        window.__BD_DEBUG__ = {
          engine,
          renderer,
          audio,
          startFreshRun,
          enterMenu,
          getMode: () => mode,
          isHelpOpen: () => !els.helpModal.hidden
        };
      }
    } catch (err) {
      /* noop */
    }

    lastFrame = performance.now();
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
