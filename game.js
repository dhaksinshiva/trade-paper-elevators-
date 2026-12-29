(() => {
  "use strict";

  const STORAGE_KEY = "starfall_best_score_v1";
  const MUTE_KEY = "starfall_muted_v1";
  const MAX_LIVES = 3;

  // --- DOM Elements ---
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const mainMenu = document.getElementById("mainMenu");
  const exitScreen = document.getElementById("exitScreen");
  const highScoreBadge = document.getElementById("highScoreBadge");
  const menuBestScore = document.getElementById("menuBestScore");
  const exitBestScore = document.getElementById("exitBestScore");
  const exitNote = document.getElementById("exitNote");

  const muteBtn = document.getElementById("muteBtn");
  const soundOnIcon = document.getElementById("soundOnIcon");
  const soundOffIcon = document.getElementById("soundOffIcon");

  const playBtn = document.getElementById("playBtn");
  const instructionsBtn = document.getElementById("instructionsBtn");
  const exitBtn = document.getElementById("exitBtn");
  const menuItems = Array.from(document.querySelectorAll("[data-menu-item]"));

  const gameHud = document.getElementById("gameHud");
  const hudScore = document.getElementById("hudScore");
  const hudBest = document.getElementById("hudBest");
  const hudCombo = document.getElementById("hudCombo");
  const hudLives = document.getElementById("hudLives");
  const pauseBtn = document.getElementById("pauseBtn");

  const instructionsModal = document.getElementById("instructionsModal");
  const closeInstructionsBtn = document.getElementById("closeInstructionsBtn");
  const instructionsPlayBtn = document.getElementById("instructionsPlayBtn");

  const pauseModal = document.getElementById("pauseModal");
  const resumeBtn = document.getElementById("resumeBtn");
  const pauseRestartBtn = document.getElementById("pauseRestartBtn");
  const pauseMenuBtn = document.getElementById("pauseMenuBtn");

  const gameOverModal = document.getElementById("gameOverModal");
  const newBestTag = document.getElementById("newBestTag");
  const finalScore = document.getElementById("finalScore");
  const finalBest = document.getElementById("finalBest");
  const playAgainBtn = document.getElementById("playAgainBtn");
  const gameOverMenuBtn = document.getElementById("gameOverMenuBtn");

  const exitConfirmModal = document.getElementById("exitConfirmModal");
  const cancelExitBtn = document.getElementById("cancelExitBtn");
  const confirmExitBtn = document.getElementById("confirmExitBtn");
  const returnMenuBtn = document.getElementById("returnMenuBtn");

  // --- Safe localStorage helpers ---
  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value === null ? fallback : value;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, String(value));
    } catch {
      // Ignore storage errors (e.g., private browsing limits)
    }
  }

  // --- Simple Web Audio Synthesizer ---
  let audioCtx = null;
  let isMuted = readStorage(MUTE_KEY, "false") === "true";

  function ensureAudio() {
    if (isMuted) return null;
    if (!audioCtx) {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioContextCtor) {
        audioCtx = new AudioContextCtor();
      }
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone({ freq = 440, endFreq = freq, duration = 0.08, type = "sine", volume = 0.07 }) {
    const ac = ensureAudio();
    if (!ac) return;
    const now = ac.currentTime;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ac.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  const sfx = {
    hover: () => playTone({ freq: 520, endFreq: 580, duration: 0.045, type: "sine", volume: 0.03 }),
    click: () => playTone({ freq: 620, endFreq: 760, duration: 0.08, type: "triangle", volume: 0.06 }),
    back: () => playTone({ freq: 440, endFreq: 320, duration: 0.09, type: "triangle", volume: 0.05 }),
    catch: (combo) => {
      const pitch = Math.min(1150, 560 + combo * 45);
      playTone({ freq: pitch, endFreq: pitch * 1.25, duration: 0.12, type: "triangle", volume: 0.075 });
    },
    hit: () => playTone({ freq: 180, endFreq: 70, duration: 0.22, type: "sawtooth", volume: 0.07 }),
    gameOver: () => {
      playTone({ freq: 340, endFreq: 260, duration: 0.16, type: "triangle", volume: 0.07 });
      setTimeout(() => playTone({ freq: 240, endFreq: 140, duration: 0.32, type: "triangle", volume: 0.07 }), 120);
    },
  };

  function updateMuteUI() {
    soundOnIcon.classList.toggle("hidden", isMuted);
    soundOffIcon.classList.toggle("hidden", !isMuted);
    muteBtn.setAttribute("aria-pressed", String(isMuted));
    muteBtn.title = isMuted ? "Sound Off" : "Sound On";
  }

  // --- App State ---
  // state: "menu" | "playing" | "paused" | "gameover" | "exited"
  let appState = "menu";
  let bestScore = Math.max(0, parseInt(readStorage(STORAGE_KEY, "0"), 10) || 0);
  let selectedMenuIndex = 0;

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // --- Ambient Background ---
  const bgStars = [];
  const bgFireflies = [];
  let shootingStar = null;

  function initAmbient() {
    bgStars.length = 0;
    const starCount = Math.min(130, Math.floor((width * height) / 9500));
    for (let i = 0; i < starCount; i++) {
      bgStars.push({
        x: Math.random() * width,
        y: Math.random() * height * 0.85,
        r: Math.random() * 1.8 + 0.4,
        phase: Math.random() * Math.PI * 2,
        speed: 0.8 + Math.random() * 1.8,
        drift: 3 + Math.random() * 8,
      });
    }

    bgFireflies.length = 0;
    for (let i = 0; i < 18; i++) {
      bgFireflies.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: Math.random() * 2.2 + 1.2,
        vx: (Math.random() - 0.5) * 18,
        vy: -10 - Math.random() * 18,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  function resizeCanvas() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    initAmbient();
    player.y = height - 74;
    player.x = clamp(player.x, player.width / 2 + 12, width - player.width / 2 - 12);
  }

  // --- Gameplay State ---
  const keys = { left: false, right: false };
  let pointerTargetX = null;

  const player = {
    x: width / 2,
    y: height - 74,
    width: 82,
    height: 22,
    vx: 0,
    speed: 560,
    invuln: 0,
  };

  let score = 0;
  let lives = MAX_LIVES;
  let combo = 0;
  let comboTimer = 0;
  let spawnTimer = 0;
  let elapsed = 0;
  let shakeTime = 0;
  let shakeStrength = 0;

  const fallingItems = []; // { x, y, r, vy, rot, rotSpeed, type: "star"|"gold"|"meteor" }
  const particles = [];
  const floatingTexts = [];

  function clamp(v, min, max) {
    return Math.max(min, Math.min(max, v));
  }

  function syncBestScores() {
    menuBestScore.textContent = String(bestScore);
    hudBest.textContent = String(bestScore);
    exitBestScore.textContent = String(bestScore);
    finalBest.textContent = String(bestScore);
  }

  function renderLives() {
    hudLives.innerHTML = "";
    for (let i = 0; i < MAX_LIVES; i++) {
      const span = document.createElement("span");
      span.className = `heart${i >= lives ? " lost" : ""}`;
      span.textContent = "♥";
      span.setAttribute("aria-hidden", "true");
      hudLives.appendChild(span);
    }
    hudLives.setAttribute("aria-label", `${lives} of ${MAX_LIVES} lives remaining`);
  }

  function updateHud() {
    hudScore.textContent = String(score);
    hudBest.textContent = String(Math.max(bestScore, score));
    if (combo >= 2) {
      hudCombo.textContent = `x${Math.min(combo, 5)}`;
      hudCombo.classList.remove("hidden");
    } else {
      hudCombo.classList.add("hidden");
    }
  }

  function setMenuSelection(index, moveFocus = false) {
    selectedMenuIndex = (index + menuItems.length) % menuItems.length;
    menuItems.forEach((btn, i) => {
      btn.classList.toggle("is-selected", i === selectedMenuIndex);
    });
    if (moveFocus) {
      menuItems[selectedMenuIndex].focus({ preventScroll: true });
    }
  }

  // --- Modal & Screen Management ---
  function isModalOpen(el) {
    return !el.classList.contains("hidden");
  }

  function anyModalOpen() {
    return (
      isModalOpen(instructionsModal) ||
      isModalOpen(pauseModal) ||
      isModalOpen(gameOverModal) ||
      isModalOpen(exitConfirmModal)
    );
  }

  function closeAllModals() {
    instructionsModal.classList.add("hidden");
    pauseModal.classList.add("hidden");
    gameOverModal.classList.add("hidden");
    exitConfirmModal.classList.add("hidden");
  }

  function showMainMenu() {
    appState = "menu";
    closeAllModals();
    gameHud.classList.add("hidden");
    exitScreen.classList.add("hidden");
    exitScreen.classList.remove("active");
    mainMenu.classList.remove("hidden");
    requestAnimationFrame(() => mainMenu.classList.add("active"));
    highScoreBadge.classList.remove("hidden");
    keys.left = false;
    keys.right = false;
    pointerTargetX = null;
    fallingItems.length = 0;
    floatingTexts.length = 0;
    syncBestScores();
    setMenuSelection(0);
    playBtn.focus({ preventScroll: true });
  }

  function startGame() {
    sfx.click();
    closeAllModals();
    mainMenu.classList.remove("active");
    mainMenu.classList.add("hidden");
    exitScreen.classList.remove("active");
    exitScreen.classList.add("hidden");
    highScoreBadge.classList.add("hidden");
    gameHud.classList.remove("hidden");

    score = 0;
    lives = MAX_LIVES;
    combo = 0;
    comboTimer = 0;
    spawnTimer = 0.45;
    elapsed = 0;
    shakeTime = 0;
    fallingItems.length = 0;
    particles.length = 0;
    floatingTexts.length = 0;
    player.x = width / 2;
    player.y = height - 74;
    player.vx = 0;
    player.invuln = 0;
    keys.left = false;
    keys.right = false;
    pointerTargetX = null;

    renderLives();
    updateHud();
    appState = "playing";
  }

  function openInstructions() {
    sfx.click();
    instructionsModal.classList.remove("hidden");
    instructionsPlayBtn.focus({ preventScroll: true });
  }

  function closeInstructions() {
    sfx.back();
    instructionsModal.classList.add("hidden");
    if (appState === "menu") {
      setMenuSelection(1);
      instructionsBtn.focus({ preventScroll: true });
    }
  }

  function openExitConfirm() {
    sfx.click();
    exitConfirmModal.classList.remove("hidden");
    cancelExitBtn.focus({ preventScroll: true });
  }

  function closeExitConfirm() {
    sfx.back();
    exitConfirmModal.classList.add("hidden");
    if (appState === "menu") {
      setMenuSelection(2);
      exitBtn.focus({ preventScroll: true });
    }
  }

  function performExit() {
    sfx.back();
    closeAllModals();
    mainMenu.classList.remove("active");
    mainMenu.classList.add("hidden");
    gameHud.classList.add("hidden");
    highScoreBadge.classList.add("hidden");
    syncBestScores();

    appState = "exited";
    exitScreen.classList.remove("hidden");
    requestAnimationFrame(() => exitScreen.classList.add("active"));
    returnMenuBtn.focus({ preventScroll: true });

    // Attempt to close window cleanly when allowed by the browser
    try {
      window.close();
    } catch {
      // Browsers prevent closing tabs not opened via script
    }
    exitNote.textContent = "You can safely close this browser tab, or return to the menu below.";
  }

  function togglePause() {
    if (appState === "playing") {
      sfx.back();
      appState = "paused";
      keys.left = false;
      keys.right = false;
      pointerTargetX = null;
      pauseModal.classList.remove("hidden");
      resumeBtn.focus({ preventScroll: true });
    } else if (appState === "paused") {
      sfx.click();
      pauseModal.classList.add("hidden");
      appState = "playing";
    }
  }

  function triggerGameOver() {
    appState = "gameover";
    sfx.gameOver();
    const isNewBest = score > bestScore;
    if (isNewBest) {
      bestScore = score;
      writeStorage(STORAGE_KEY, bestScore);
    }
    syncBestScores();
    finalScore.textContent = String(score);
    newBestTag.classList.toggle("hidden", !isNewBest);
    gameOverModal.classList.remove("hidden");
    playAgainBtn.focus({ preventScroll: true });
  }

  // --- Gameplay Helpers ---
  function spawnParticles(x, y, color, count = 12, speed = 170) {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const mag = (0.45 + Math.random() * 0.7) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag,
        life: 0.4 + Math.random() * 0.3,
        maxLife: 0.7,
        r: Math.random() * 3.2 + 1.5,
        color,
      });
    }
  }

  function addFloatingText(x, y, text, color) {
    floatingTexts.push({ x, y, text, color, life: 0.85, maxLife: 0.85 });
  }

  function spawnItem() {
    const difficulty = Math.min(1, elapsed / 75);
    const hazardChance = 0.24 + difficulty * 0.2;
    const roll = Math.random();
    const margin = 34;
    const x = margin + Math.random() * Math.max(40, width - margin * 2);

    if (roll < hazardChance) {
      const r = 15 + Math.random() * 11;
      fallingItems.push({
        type: "meteor",
        x,
        y: -r - 12,
        r,
        vy: 165 + difficulty * 175 + Math.random() * 75,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 3.2,
      });
    } else {
      const isGold = Math.random() < 0.16;
      const r = isGold ? 16 : 13;
      fallingItems.push({
        type: isGold ? "gold" : "star",
        x,
        y: -r - 12,
        r,
        vy: 140 + difficulty * 135 + Math.random() * 55,
        rot: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 2.4,
      });
    }
  }

  // --- Update Loop ---
  function updateAmbient(dt, t) {
    for (const s of bgStars) {
      s.y += s.drift * dt;
      if (s.y > height * 0.88) {
        s.y = -4;
        s.x = Math.random() * width;
      }
    }

    for (const f of bgFireflies) {
      f.x += f.vx * dt + Math.sin(t * 0.9 + f.phase) * 10 * dt;
      f.y += f.vy * dt;
      if (f.y < -12) {
        f.y = height + 12;
        f.x = Math.random() * width;
      }
      if (f.x < -12) f.x = width + 12;
      if (f.x > width + 12) f.x = -12;
    }

    // Occasional gentle shooting star
    if (!shootingStar && Math.random() < dt * 0.24) {
      shootingStar = {
        x: Math.random() * width * 0.75 + width * 0.1,
        y: Math.random() * height * 0.28,
        vx: 380 + Math.random() * 140,
        vy: 165 + Math.random() * 65,
        life: 0.75,
        maxLife: 0.75,
      };
    } else if (shootingStar) {
      shootingStar.x += shootingStar.vx * dt;
      shootingStar.y += shootingStar.vy * dt;
      shootingStar.life -= dt;
      if (shootingStar.life <= 0) shootingStar = null;
    }
  }

  function updateGame(dt) {
    elapsed += dt;
    if (shakeTime > 0) shakeTime = Math.max(0, shakeTime - dt);
    if (player.invuln > 0) player.invuln = Math.max(0, player.invuln - dt);

    if (combo > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 0;
        updateHud();
      }
    }

    // Player movement
    const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    if (dir !== 0) {
      pointerTargetX = null;
      player.vx = dir * player.speed;
      player.x += player.vx * dt;
    } else if (pointerTargetX !== null) {
      const dx = pointerTargetX - player.x;
      const move = dx * Math.min(1, dt * 14);
      player.vx = move / Math.max(dt, 0.001);
      player.x += move;
    } else {
      player.vx *= 0.8;
    }
    const halfW = player.width / 2;
    player.x = clamp(player.x, halfW + 10, width - halfW - 10);

    // Spawner
    const difficulty = Math.min(1, elapsed / 75);
    spawnTimer -= dt;
    if (spawnTimer <= 0) {
      spawnItem();
      spawnTimer = 0.78 - difficulty * 0.42 + Math.random() * 0.24;
    }

    // Falling items & collisions
    for (let i = fallingItems.length - 1; i >= 0; i--) {
      const item = fallingItems[i];
      item.y += item.vy * dt;
      item.rot += item.rotSpeed * dt;

      const hitX = Math.abs(item.x - player.x) <= halfW + item.r * 0.72;
      const hitY =
        item.y + item.r >= player.y - player.height / 2 &&
        item.y - item.r <= player.y + player.height / 2;

      if (hitX && hitY) {
        if (item.type === "meteor") {
          if (player.invuln <= 0) {
            lives -= 1;
            combo = 0;
            player.invuln = 1.05;
            shakeTime = 0.28;
            shakeStrength = 8;
            sfx.hit();
            spawnParticles(item.x, item.y, "#fb7185", 16, 210);
            addFloatingText(item.x, item.y - 12, "-1 ♥", "#fb7185");
            renderLives();
            updateHud();
            if (lives <= 0) {
              fallingItems.splice(i, 1);
              triggerGameOver();
              return;
            }
          }
        } else {
          combo = Math.min(combo + 1, 5);
          comboTimer = 2.6;
          const base = item.type === "gold" ? 25 : 10;
          const points = base * combo;
          score += points;
          sfx.catch(combo);
          spawnParticles(item.x, item.y, item.type === "gold" ? "#fde047" : "#fef08a", 12, 160);
          addFloatingText(item.x, item.y - 12, `+${points}`, item.type === "gold" ? "#fde047" : "#ffffff");
          updateHud();
        }
        fallingItems.splice(i, 1);
        continue;
      }

      if (item.y - item.r > height + 24) {
        fallingItems.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 220 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Floating score popups
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const ft = floatingTexts[i];
      ft.y -= 48 * dt;
      ft.life -= dt;
      if (ft.life <= 0) floatingTexts.splice(i, 1);
    }
  }

  // --- Draw Helpers ---
  function drawStarShape(x, y, outerR, innerR, points, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const r = i % 2 === 0 ? outerR : innerR;
      const a = (i * Math.PI) / points - Math.PI / 2;
      if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.closePath();
    ctx.restore();
  }

  function drawBackground(t) {
    // Rich twilight sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, "#080d1d");
    sky.addColorStop(0.52, "#112240");
    sky.addColorStop(1, "#0f3f54");
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Soft ambient nebula glows
    const glow1 = ctx.createRadialGradient(width * 0.22, height * 0.22, 10, width * 0.22, height * 0.22, width * 0.42);
    glow1.addColorStop(0, "rgba(56, 189, 248, 0.14)");
    glow1.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = glow1;
    ctx.fillRect(0, 0, width, height);

    const glow2 = ctx.createRadialGradient(width * 0.8, height * 0.34, 10, width * 0.8, height * 0.34, width * 0.38);
    glow2.addColorStop(0, "rgba(251, 191, 36, 0.1)");
    glow2.addColorStop(1, "rgba(251, 191, 36, 0)");
    ctx.fillStyle = glow2;
    ctx.fillRect(0, 0, width, height);

    // Crescent moon
    const moonX = width * 0.16;
    const moonY = height * 0.18;
    const moonR = Math.min(44, Math.max(26, width * 0.036));
    const moonGlow = ctx.createRadialGradient(moonX, moonY, moonR * 0.4, moonX, moonY, moonR * 3.2);
    moonGlow.addColorStop(0, "rgba(254, 249, 195, 0.28)");
    moonGlow.addColorStop(1, "rgba(254, 249, 195, 0)");
    ctx.fillStyle = moonGlow;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 3.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#fef3c7";
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#0f1e38";
    ctx.beginPath();
    ctx.arc(moonX + moonR * 0.38, moonY - moonR * 0.16, moonR * 0.88, 0, Math.PI * 2);
    ctx.fill();

    // Twinkling stars
    for (const s of bgStars) {
      const alpha = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
      ctx.fillStyle = `rgba(241, 245, 249, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Shooting star
    if (shootingStar) {
      const progress = shootingStar.life / shootingStar.maxLife;
      const tailX = shootingStar.x - shootingStar.vx * 0.22;
      const tailY = shootingStar.y - shootingStar.vy * 0.22;
      const grad = ctx.createLinearGradient(shootingStar.x, shootingStar.y, tailX, tailY);
      grad.addColorStop(0, `rgba(254, 249, 195, ${progress.toFixed(2)})`);
      grad.addColorStop(1, "rgba(254, 249, 195, 0)");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(shootingStar.x, shootingStar.y);
      ctx.lineTo(tailX, tailY);
      ctx.stroke();
    }

    // Distant layered hills
    drawHillLayer(height * 0.82, 34, 0.0028, 0.4, "#0d2a42", t * 0.1);
    drawHillLayer(height * 0.88, 26, 0.004, 1.9, "#091f33", t * 0.16);

    // Floating fireflies
    for (const f of bgFireflies) {
      const alpha = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 2.2 + f.phase));
      ctx.fillStyle = `rgba(253, 224, 71, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawHillLayer(baseY, amp, freq, phase, color, drift) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width + 24; x += 24) {
      const y =
        baseY +
        Math.sin(x * freq + phase + drift) * amp +
        Math.cos(x * freq * 0.55 + phase) * (amp * 0.45);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  }

  function drawPlayer() {
    if (player.invuln > 0 && Math.floor(player.invuln * 14) % 2 === 0) return;

    const halfW = player.width / 2;
    const halfH = player.height / 2;

    // Soft catch glow underneath
    const aura = ctx.createRadialGradient(player.x, player.y, 4, player.x, player.y, halfW * 1.15);
    aura.addColorStop(0, "rgba(56, 189, 248, 0.34)");
    aura.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(player.x, player.y, halfW * 1.15, 0, Math.PI * 2);
    ctx.fill();

    // Rounded glowing catcher paddle
    ctx.save();
    const grad = ctx.createLinearGradient(player.x - halfW, player.y - halfH, player.x + halfW, player.y + halfH);
    grad.addColorStop(0, "#7dd3fc");
    grad.addColorStop(0.5, "#38bdf8");
    grad.addColorStop(1, "#0284c7");
    ctx.fillStyle = grad;
    ctx.shadowColor = "rgba(56, 189, 248, 0.55)";
    ctx.shadowBlur = 16;

    ctx.beginPath();
    ctx.roundRect(player.x - halfW, player.y - halfH, player.width, player.height, 999);
    ctx.fill();

    // Top highlight
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255, 255, 255, 0.48)";
    ctx.beginPath();
    ctx.roundRect(player.x - halfW + 10, player.y - halfH + 3, player.width - 20, 5, 999);
    ctx.fill();
    ctx.restore();
  }

  function drawFallingItems() {
    for (const item of fallingItems) {
      if (item.type === "meteor") {
        ctx.save();
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rot);
        const grad = ctx.createRadialGradient(-item.r * 0.3, -item.r * 0.3, 2, 0, 0, item.r);
        grad.addColorStop(0, "#94a3b8");
        grad.addColorStop(0.65, "#475569");
        grad.addColorStop(1, "#1e293b");
        ctx.fillStyle = grad;
        ctx.strokeStyle = "rgba(251, 113, 133, 0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, item.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Small crater detail
        ctx.fillStyle = "rgba(15, 23, 42, 0.45)";
        ctx.beginPath();
        ctx.arc(item.r * 0.28, -item.r * 0.16, item.r * 0.22, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-item.r * 0.25, item.r * 0.28, item.r * 0.16, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const isGold = item.type === "gold";
        ctx.save();
        ctx.shadowColor = isGold ? "rgba(253, 224, 71, 0.9)" : "rgba(254, 240, 138, 0.7)";
        ctx.shadowBlur = isGold ? 20 : 12;
        drawStarShape(item.x, item.y, item.r, item.r * 0.46, 5, item.rot);
        ctx.fillStyle = isGold ? "#fde047" : "#fef08a";
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = isGold ? "#f59e0b" : "rgba(245, 158, 11, 0.6)";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawParticles() {
    for (const p of particles) {
      const a = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * a + 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawFloatingTexts() {
    ctx.save();
    ctx.textAlign = "center";
    ctx.font = '700 18px "Fredoka", "Outfit", sans-serif';
    for (const ft of floatingTexts) {
      const a = clamp(ft.life / ft.maxLife, 0, 1);
      ctx.globalAlpha = a;
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  // --- Main Animation Loop ---
  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    const t = now / 1000;

    updateAmbient(dt, t);
    if (appState === "playing") {
      updateGame(dt);
    }

    ctx.save();
    if (shakeTime > 0 && appState === "playing") {
      const ox = (Math.random() - 0.5) * shakeStrength;
      const oy = (Math.random() - 0.5) * shakeStrength;
      ctx.translate(ox, oy);
    }
    drawBackground(t);
    if (appState === "playing" || appState === "paused" || appState === "gameover") {
      drawFallingItems();
      drawPlayer();
      drawParticles();
      drawFloatingTexts();
    }
    ctx.restore();

    requestAnimationFrame(frame);
  }

  // --- Event Wiring ---
  window.addEventListener("resize", resizeCanvas);

  // Mute toggle
  muteBtn.addEventListener("click", () => {
    isMuted = !isMuted;
    writeStorage(MUTE_KEY, isMuted);
    updateMuteUI();
    if (!isMuted) sfx.click();
  });

  // Menu buttons
  playBtn.addEventListener("click", startGame);
  instructionsBtn.addEventListener("click", openInstructions);
  exitBtn.addEventListener("click", openExitConfirm);

  // Menu items hover + keyboard sync
  menuItems.forEach((btn, idx) => {
    btn.addEventListener("mouseenter", () => {
      if (appState === "menu" && !anyModalOpen()) {
        setMenuSelection(idx, true);
        sfx.hover();
      }
    });
    btn.addEventListener("focus", () => {
      if (appState === "menu" && !anyModalOpen()) {
        setMenuSelection(idx, false);
      }
    });
  });

  // Instructions modal buttons
  closeInstructionsBtn.addEventListener("click", closeInstructions);
  instructionsPlayBtn.addEventListener("click", startGame);

  // Exit modal & farewell buttons
  cancelExitBtn.addEventListener("click", closeExitConfirm);
  confirmExitBtn.addEventListener("click", performExit);
  returnMenuBtn.addEventListener("click", () => {
    sfx.click();
    showMainMenu();
  });

  // Pause & Game Over buttons
  pauseBtn.addEventListener("click", togglePause);
  resumeBtn.addEventListener("click", togglePause);
  pauseRestartBtn.addEventListener("click", startGame);
  pauseMenuBtn.addEventListener("click", () => {
    sfx.back();
    showMainMenu();
  });
  playAgainBtn.addEventListener("click", startGame);
  gameOverMenuBtn.addEventListener("click", () => {
    sfx.back();
    showMainMenu();
  });

  // Backdrop click to dismiss instructions / exit confirmation
  document.querySelectorAll("[data-close-modal]").forEach((backdrop) => {
    backdrop.addEventListener("click", () => {
      const target = backdrop.getAttribute("data-close-modal");
      if (target === "instructionsModal") closeInstructions();
      if (target === "exitConfirmModal") closeExitConfirm();
    });
  });

  // Pointer / Touch steering during gameplay
  canvas.addEventListener("pointerdown", (e) => {
    if (appState === "playing") pointerTargetX = e.clientX;
  });
  canvas.addEventListener("pointermove", (e) => {
    if (appState === "playing" && (e.pointerType === "mouse" || e.buttons > 0)) {
      pointerTargetX = e.clientX;
    }
  });
  canvas.addEventListener("pointerup", (e) => {
    if (e.pointerType !== "mouse") pointerTargetX = null;
  });

  // Keyboard controls
  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();

    // Gameplay controls
    if (appState === "playing") {
      if (key === "arrowleft" || key === "a") keys.left = true;
      if (key === "arrowright" || key === "d") keys.right = true;
      if (key === "p" || key === "escape") {
        e.preventDefault();
        togglePause();
      }
      return;
    }

    if (appState === "paused") {
      if (key === "p" || key === "escape") {
        e.preventDefault();
        togglePause();
      }
      return;
    }

    // Modal Escape handling
    if (key === "escape") {
      if (isModalOpen(instructionsModal)) {
        e.preventDefault();
        closeInstructions();
        return;
      }
      if (isModalOpen(exitConfirmModal)) {
        e.preventDefault();
        closeExitConfirm();
        return;
      }
    }

    // Main menu keyboard navigation
    if (appState === "menu" && !anyModalOpen()) {
      if (key === "arrowdown" || key === "s") {
        e.preventDefault();
        setMenuSelection(selectedMenuIndex + 1, true);
        sfx.hover();
      } else if (key === "arrowup" || key === "w") {
        e.preventDefault();
        setMenuSelection(selectedMenuIndex - 1, true);
        sfx.hover();
      } else if (key === "enter" || key === " ") {
        if (document.activeElement && document.activeElement.tagName === "BUTTON") {
          return; // Let native button click handle it
        }
        e.preventDefault();
        menuItems[selectedMenuIndex].click();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    const key = e.key.toLowerCase();
    if (key === "arrowleft" || key === "a") keys.left = false;
    if (key === "arrowright" || key === "d") keys.right = false;
  });

  // --- Boot ---
  updateMuteUI();
  syncBestScores();
  resizeCanvas();
  setMenuSelection(0);
  requestAnimationFrame(frame);
})();
