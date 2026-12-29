(() => {
  "use strict";

  const BEST_TIME_KEY = "paper_elevators_best_time_v1";
  const MUTE_KEY = "paper_elevators_muted_v1";

  // Virtual single-screen puzzle room coordinates (16:9)
  const ROOM_W = 1280;
  const ROOM_H = 720;

  // Player physics
  const PLAYER_NAME = "Player 1";
  const PLAYER_W = 34;
  const PLAYER_H = 46;
  const GRAVITY = 1550;
  const MOVE_SPEED = 290;
  const GROUND_ACCEL = 2200;
  const GROUND_DECEL = 1950;
  const AIR_ACCEL = 1550;
  const AIR_DECEL = 800;
  const JUMP_VEL = -610;
  const COYOTE_TIME = 0.11;
  const JUMP_BUFFER = 0.12;

  // Fragile cargo constants
  const CARGO_W = 36;
  const CARGO_H = 34;
  const CARGO_MAX_HP = 100;
  const CARGO_SAFE_IMPACT = 380;
  const CARGO_MAX_IMPACT = 820;

  const ROOM_MIN_X = 40;
  const ROOM_MAX_X = 1240;
  const ROOM_MIN_Y = 40;
  const ROOM_MAX_Y = 660;

  function moveToward(current, target, maxDelta) {
    if (Math.abs(target - current) <= maxDelta) return target;
    return current + Math.sign(target - current) * maxDelta;
  }

  // --- DOM Elements ---
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const mainMenu = document.getElementById("mainMenu");
  const exitScreen = document.getElementById("exitScreen");
  const bestBadge = document.getElementById("bestBadge");
  const menuBestTime = document.getElementById("menuBestTime");
  const exitNote = document.getElementById("exitNote");

  const muteBtn = document.getElementById("muteBtn");
  const soundOnIcon = document.getElementById("soundOnIcon");
  const soundOffIcon = document.getElementById("soundOffIcon");

  const playBtn = document.getElementById("playBtn");
  const instructionsBtn = document.getElementById("instructionsBtn");
  const exitBtn = document.getElementById("exitBtn");
  const menuItems = Array.from(document.querySelectorAll("[data-menu-item]"));

  const gameHud = document.getElementById("gameHud");
  const hudSeals = document.getElementById("hudSeals");
  const hudTime = document.getElementById("hudTime");
  const hudCargoPercent = document.getElementById("hudCargoPercent");
  const hudCargoBar = document.getElementById("hudCargoBar");
  const hudCargoFill = document.getElementById("hudCargoFill");
  const hudLiftStatus = document.getElementById("hudLiftStatus");
  const restartBtn = document.getElementById("restartBtn");
  const pauseBtn = document.getElementById("pauseBtn");

  const instructionsModal = document.getElementById("instructionsModal");
  const closeInstructionsBtn = document.getElementById("closeInstructionsBtn");
  const instructionsPlayBtn = document.getElementById("instructionsPlayBtn");

  const pauseModal = document.getElementById("pauseModal");
  const resumeBtn = document.getElementById("resumeBtn");
  const pauseRestartBtn = document.getElementById("pauseRestartBtn");
  const pauseMenuBtn = document.getElementById("pauseMenuBtn");

  const winModal = document.getElementById("winModal");
  const newBestTag = document.getElementById("newBestTag");
  const finalTime = document.getElementById("finalTime");
  const finalBestTime = document.getElementById("finalBestTime");
  const finalCargoNote = document.getElementById("finalCargoNote");
  const playAgainBtn = document.getElementById("playAgainBtn");
  const winMenuBtn = document.getElementById("winMenuBtn");

  const brokenModal = document.getElementById("brokenModal");
  const retryBrokenBtn = document.getElementById("retryBrokenBtn");
  const brokenMenuBtn = document.getElementById("brokenMenuBtn");

  const exitConfirmModal = document.getElementById("exitConfirmModal");
  const cancelExitBtn = document.getElementById("cancelExitBtn");
  const confirmExitBtn = document.getElementById("confirmExitBtn");
  const returnMenuBtn = document.getElementById("returnMenuBtn");

  // --- Safe Storage ---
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
      // Ignore storage errors
    }
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }

  // --- Web Audio SFX ---
  let audioCtx = null;
  let isMuted = readStorage(MUTE_KEY, "false") === "true";

  function ensureAudio() {
    if (isMuted) return null;
    if (!audioCtx) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (Ctor) audioCtx = new Ctor();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playTone({ freq = 440, endFreq = freq, duration = 0.08, type = "triangle", volume = 0.06 }) {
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
    hover: () => playTone({ freq: 520, endFreq: 580, duration: 0.04, type: "sine", volume: 0.025 }),
    click: () => playTone({ freq: 620, endFreq: 740, duration: 0.075, type: "triangle", volume: 0.055 }),
    back: () => playTone({ freq: 440, endFreq: 330, duration: 0.085, type: "triangle", volume: 0.045 }),
    jump: () => playTone({ freq: 290, endFreq: 520, duration: 0.11, type: "sine", volume: 0.055 }),
    land: () => playTone({ freq: 170, endFreq: 110, duration: 0.06, type: "sine", volume: 0.03 }),
    lift: () => playTone({ freq: 340, endFreq: 490, duration: 0.12, type: "triangle", volume: 0.05 }),
    switchOn: () => {
      playTone({ freq: 520, endFreq: 780, duration: 0.14, type: "triangle", volume: 0.07 });
      setTimeout(() => playTone({ freq: 780, endFreq: 1040, duration: 0.18, type: "triangle", volume: 0.06 }), 90);
    },
    seal: () => {
      playTone({ freq: 640, endFreq: 860, duration: 0.12, type: "triangle", volume: 0.07 });
      setTimeout(() => playTone({ freq: 860, endFreq: 1220, duration: 0.2, type: "sine", volume: 0.065 }), 80);
    },
    pickup: () => playTone({ freq: 360, endFreq: 540, duration: 0.08, type: "triangle", volume: 0.055 }),
    drop: () => playTone({ freq: 310, endFreq: 210, duration: 0.08, type: "sine", volume: 0.05 }),
    crack: () => {
      playTone({ freq: 190, endFreq: 85, duration: 0.16, type: "sawtooth", volume: 0.065 });
      setTimeout(() => playTone({ freq: 420, endFreq: 140, duration: 0.09, type: "square", volume: 0.03 }), 40);
    },
    win: () => {
      [523, 659, 784, 1046].forEach((f, i) => {
        setTimeout(() => playTone({ freq: f, endFreq: f * 1.03, duration: 0.24, type: "triangle", volume: 0.075 }), i * 95);
      });
    },
  };

  function updateMuteUI() {
    soundOnIcon.classList.toggle("hidden", isMuted);
    soundOffIcon.classList.toggle("hidden", !isMuted);
    muteBtn.setAttribute("aria-pressed", String(isMuted));
    muteBtn.title = isMuted ? "Sound Off" : "Sound On";
  }

  // --- Viewport Scaling (keeps entire 1280x720 room 100% visible) ---
  let viewW = window.innerWidth;
  let viewH = window.innerHeight;
  let scale = 1;
  let offsetX = 0;
  let offsetY = 0;

  function resizeCanvas() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(viewW * dpr);
    canvas.height = Math.floor(viewH * dpr);
    canvas.style.width = `${viewW}px`;
    canvas.style.height = `${viewH}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    scale = Math.min(viewW / ROOM_W, viewH / ROOM_H);
    offsetX = (viewW - ROOM_W * scale) / 2;
    offsetY = (viewH - ROOM_H * scale) / 2;
  }

  function screenToRoom(clientX, clientY) {
    return {
      x: (clientX - offsetX) / scale,
      y: (clientY - offsetY) / scale,
    };
  }

  // --- Single-Screen 2D Puzzle Room Geometry ---
  // Walls & Main Floor (outer frame + interior room walls)
  const walls = [
    // Outer Ceiling, Left Wall, Right Wall, Main Floor
    { x: 0, y: 0, w: 1280, h: 40, color: "#2b3654", trim: "#3e4e78", label: "ceiling" },
    { x: 0, y: 40, w: 40, h: 620, color: "#2b3654", trim: "#3e4e78", label: "left-wall" },
    { x: 1240, y: 40, w: 40, h: 620, color: "#2b3654", trim: "#3e4e78", label: "right-wall" },
    { x: 0, y: 660, w: 1280, h: 60, color: "#2b3654", trim: "#465887", label: "floor" },

    // Interior Divider Wall A (supports Center Bridge flush underneath, separates left & middle ground)
    { x: 420, y: 498, w: 34, h: 162, color: "#36456b", trim: "#4f6294", label: "wall-a" },

    // Interior Hanging Divider Wall B (prevents skipping Elevator 3 from upper platforms)
    { x: 926, y: 40, w: 24, h: 256, color: "#36456b", trim: "#4f6294", label: "wall-b" },

    // Interior Floor Step Block C (allows jumping back up to Center Bridge from lower floor)
    { x: 560, y: 580, w: 120, h: 80, color: "#435582", trim: "#5b70a3", label: "block-c" },
  ];

  // Static Platforms (distinct attractive colors, clean rounded shapes)
  const platforms = [
    // Platform 1: Left Mid Platform (Seal #1)
    { x: 40, y: 430, w: 210, h: 26, color: "#e87a64", top: "#f9b4a6", shadow: "#b8503c" },
    // Platform 2: Center Bridge (rests cleanly on Wall A)
    { x: 420, y: 470, w: 360, h: 28, color: "#34a89d", top: "#8be0d7", shadow: "#1e7a71" },
    // Platform 3: Upper Left Crown (Seal #2 + Sky-Blue Switch)
    { x: 220, y: 240, w: 260, h: 26, color: "#7689db", top: "#bdc9ff", shadow: "#4e60ad" },
    // Platform 4: Upper Center Bridge
    { x: 560, y: 240, w: 220, h: 26, color: "#eab33e", top: "#ffe099", shadow: "#b58218" },
    // Platform 5: Right Lower Ledge (Seal #3)
    { x: 1080, y: 520, w: 160, h: 26, color: "#55a4d6", top: "#a9dcf8", shadow: "#2d719c" },
    // Platform 6: Exit Balcony (Exit Door)
    { x: 1080, y: 310, w: 160, h: 28, color: "#e8b34e", top: "#ffe4a8", shadow: "#b38022" },
  ];

  // Exit Door resting on Exit Balcony (y = 310)
  const exitDoor = {
    x: 1132,
    y: 220,
    w: 58,
    h: 90,
  };

  // Floor Switches (interactive buttons)
  const switches = [
    {
      id: "callCoral",
      x: 192,
      y: 650,
      w: 44,
      h: 10,
      color: "#e87a64",
      dark: "#b8503c",
      label: "CALL",
      pressed: false,
      stayDown: false,
    },
    {
      id: "unlockSky",
      x: 256,
      y: 230,
      w: 48,
      h: 10,
      color: "#4a9ed4",
      dark: "#266f9e",
      label: "UNLOCK",
      pressed: false,
      stayDown: true,
    },
  ];

  // Paper Elevators (folded origami accordion vertical lifts)
  function createElevators() {
    return [
      {
        id: "coral",
        name: "Coral Lift",
        x: 270,
        w: 120,
        h: 20,
        y: 640,
        prevY: 640,
        stops: [640, 430], // Floor ↔ Left Mid Platform
        stopIndex: 0,
        targetY: 640,
        speed: 170,
        mode: "manual", // Operated with E / S / Down / Click or Call Switch
        unlocked: true,
        pauseTimer: 0,
        direction: 1,
        color: "#e87a64",
        foldLight: "#fff8f4",
        foldDark: "#f2cfc6",
        dark: "#b8503c",
        anchorY: 660,
      },
      {
        id: "teal",
        name: "Teal Lift",
        x: 802,
        w: 104,
        h: 20,
        y: 470,
        prevY: 470,
        stops: [640, 470, 240], // Floor ↔ Center Bridge ↔ Upper Center Platform
        stopIndex: 1,
        targetY: 470,
        speed: 165,
        mode: "manual", // Operated with E / S / Down / Click
        unlocked: true,
        pauseTimer: 0,
        direction: 1,
        color: "#34a89d",
        foldLight: "#f4fffe",
        foldDark: "#bfe6e2",
        dark: "#1e7a71",
        anchorY: 660,
      },
      {
        id: "sky",
        name: "Sky Lift",
        x: 966,
        w: 100,
        h: 20,
        y: 640,
        prevY: 640,
        stops: [640, 520, 310], // Floor ↔ Right Lower Ledge ↔ Exit Balcony
        stopIndex: 0,
        targetY: 640,
        speed: 165,
        mode: "manual", // Unlocks via upper Sky-Blue Switch; operated with E / Click
        unlocked: false,
        pauseTimer: 0,
        direction: 1,
        color: "#4a9ed4",
        foldLight: "#f2faff",
        foldDark: "#c3e2f5",
        dark: "#266f9e",
        anchorY: 660,
      },
    ];
  }

  function createSeals() {
    return [
      { id: 1, x: 124, y: 388, r: 17, collected: false, phase: 0.2 },
      { id: 2, x: 388, y: 198, r: 17, collected: false, phase: 1.7 },
      { id: 3, x: 1160, y: 478, r: 17, collected: false, phase: 3.1 },
    ];
  }

  // Subtle decorative paper clouds/shapes behind room grid
  const bgPaperDecor = [
    { x: 160, y: 125, w: 120, h: 40, r: -0.06, color: "rgba(232, 122, 100, 0.14)" },
    { x: 640, y: 110, w: 140, h: 44, r: 0.05, color: "rgba(52, 168, 157, 0.13)" },
    { x: 1090, y: 130, w: 110, h: 36, r: -0.04, color: "rgba(74, 158, 212, 0.14)" },
    { x: 185, y: 530, w: 96, h: 32, r: 0.08, color: "rgba(234, 179, 62, 0.16)" },
    { x: 750, y: 375, w: 104, h: 30, r: -0.05, color: "rgba(118, 137, 219, 0.12)" },
  ];

  // --- App & Game State ---
  // appState: "menu" | "playing" | "paused" | "win" | "exited"
  let appState = "menu";
  let bestTime = parseFloat(readStorage(BEST_TIME_KEY, "0")) || 0;
  let selectedMenuIndex = 0;

  let elevators = createElevators();
  let seals = createSeals();
  let particles = [];
  let floatingHints = [];
  let elapsed = 0;
  let sealsCollected = 0;
  let roomPulse = 0;

  const keys = { left: false, right: false };

  const player = {
    x: 96,
    y: 660 - PLAYER_H,
    w: PLAYER_W,
    h: PLAYER_H,
    vx: 0,
    vy: 0,
    facing: 1,
    onGround: true,
    coyoteTimer: 0,
    jumpBuffer: 0,
    ridingElevator: null,
    squashX: 1,
    squashY: 1,
  };

  const cargo = {
    x: 140,
    y: 660 - CARGO_H,
    w: CARGO_W,
    h: CARGO_H,
    vx: 0,
    vy: 0,
    hp: CARGO_MAX_HP,
    maxHp: CARGO_MAX_HP,
    carried: false,
    onGround: true,
    ridingElevator: null,
    flashTimer: 0,
    broken: false,
  };

  // --- UI Helpers ---
  function syncBestTimeUI() {
    if (bestTime > 0) {
      const formatted = formatTime(bestTime);
      menuBestTime.textContent = formatted;
      finalBestTime.textContent = formatted;
      bestBadge.classList.toggle("hidden", appState !== "menu");
    } else {
      menuBestTime.textContent = "--:--";
      finalBestTime.textContent = "--:--";
      bestBadge.classList.add("hidden");
    }
  }

  function updateHud() {
    hudSeals.textContent = `${sealsCollected} / ${seals.length}`;
    hudTime.textContent = formatTime(elapsed);

    const hpPct = Math.max(0, Math.min(100, Math.round((cargo.hp / cargo.maxHp) * 100)));
    hudCargoPercent.textContent = `${hpPct}%`;
    hudCargoBar.setAttribute("aria-valuenow", String(hpPct));
    hudCargoFill.style.width = `${hpPct}%`;
    hudCargoFill.classList.toggle("warn", hpPct <= 65 && hpPct > 35);
    hudCargoFill.classList.toggle("danger", hpPct <= 35);

    const skyLift = elevators.find((e) => e.id === "sky");
    const isUnlocked = skyLift && skyLift.unlocked;
    hudLiftStatus.textContent = isUnlocked ? "Blue Lift: Unlocked" : "Blue Lift: Locked";
    hudLiftStatus.classList.toggle("unlocked", Boolean(isUnlocked));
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

  function isModalOpen(el) {
    return !el.classList.contains("hidden");
  }

  function anyModalOpen() {
    return (
      isModalOpen(instructionsModal) ||
      isModalOpen(pauseModal) ||
      isModalOpen(winModal) ||
      isModalOpen(brokenModal) ||
      isModalOpen(exitConfirmModal)
    );
  }

  function closeAllModals() {
    instructionsModal.classList.add("hidden");
    pauseModal.classList.add("hidden");
    winModal.classList.add("hidden");
    brokenModal.classList.add("hidden");
    exitConfirmModal.classList.add("hidden");
  }

  function resetRoom() {
    elevators = createElevators();
    seals = createSeals();
    switches.forEach((sw) => (sw.pressed = false));
    particles = [];
    floatingHints = [];
    elapsed = 0;
    sealsCollected = 0;

    player.x = 96;
    player.y = 660 - PLAYER_H;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.onGround = true;
    player.coyoteTimer = COYOTE_TIME;
    player.jumpBuffer = 0;
    player.ridingElevator = null;
    player.squashX = 1;
    player.squashY = 1;
    player.walkCycle = 0;

    cargo.x = 140;
    cargo.y = 660 - CARGO_H;
    cargo.vx = 0;
    cargo.vy = 0;
    cargo.hp = CARGO_MAX_HP;
    cargo.carried = false;
    cargo.onGround = true;
    cargo.ridingElevator = null;
    cargo.flashTimer = 0;
    cargo.broken = false;

    keys.left = false;
    keys.right = false;
    updateHud();
  }

  function showMainMenu() {
    appState = "menu";
    closeAllModals();
    resetRoom();
    gameHud.classList.add("hidden");
    exitScreen.classList.add("hidden");
    exitScreen.classList.remove("active");
    mainMenu.classList.remove("hidden");
    requestAnimationFrame(() => mainMenu.classList.add("active"));
    syncBestTimeUI();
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
    bestBadge.classList.add("hidden");
    gameHud.classList.remove("hidden");
    resetRoom();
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
      setMenuSelection(1, true);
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
      setMenuSelection(2, true);
    }
  }

  function performExit() {
    sfx.back();
    closeAllModals();
    mainMenu.classList.remove("active");
    mainMenu.classList.add("hidden");
    gameHud.classList.add("hidden");
    bestBadge.classList.add("hidden");

    appState = "exited";
    exitScreen.classList.remove("hidden");
    requestAnimationFrame(() => exitScreen.classList.add("active"));
    returnMenuBtn.focus({ preventScroll: true });

    try {
      window.close();
    } catch {
      // Browsers restrict window.close() on user-opened tabs
    }
    exitNote.textContent = "You can safely close this browser tab, or return to the menu below.";
  }

  function togglePause() {
    if (appState === "playing") {
      sfx.back();
      appState = "paused";
      keys.left = false;
      keys.right = false;
      pauseModal.classList.remove("hidden");
      resumeBtn.focus({ preventScroll: true });
    } else if (appState === "paused") {
      sfx.click();
      pauseModal.classList.add("hidden");
      appState = "playing";
    }
  }

  function triggerWin() {
    appState = "win";
    sfx.win();
    spawnParticles(exitDoor.x + exitDoor.w / 2, exitDoor.y + exitDoor.h / 2, "#eab33e", 24, 240);
    const isNewBest = bestTime === 0 || elapsed < bestTime;
    if (isNewBest) {
      bestTime = elapsed;
      writeStorage(BEST_TIME_KEY, bestTime.toFixed(2));
    }
    finalTime.textContent = formatTime(elapsed);
    finalBestTime.textContent = formatTime(bestTime);
    const pct = Math.max(0, Math.round((cargo.hp / cargo.maxHp) * 100));
    finalCargoNote.textContent = `Cargo Health: ${pct}%`;
    newBestTag.classList.toggle("hidden", !isNewBest);
    winModal.classList.remove("hidden");
    playAgainBtn.focus({ preventScroll: true });
  }

  function triggerCargoBroken() {
    appState = "broken";
    cargo.broken = true;
    cargo.carried = false;
    cargo.hp = 0;
    updateHud();
    spawnParticles(cargo.x + cargo.w / 2, cargo.y + cargo.h / 2, "#c89666", 24, 230);
    spawnParticles(cargo.x + cargo.w / 2, cargo.y + cargo.h / 2, "#faedcd", 14, 180);
    sfx.crack();
    brokenModal.classList.remove("hidden");
    retryBrokenBtn.focus({ preventScroll: true });
  }

  // --- Effects Helpers ---
  function spawnParticles(x, y, color, count = 12, speed = 170) {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const m = (0.45 + Math.random() * 0.7) * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * m,
        vy: Math.sin(a) * m - 30,
        size: 3 + Math.random() * 4,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        color,
        rot: Math.random() * Math.PI,
      });
    }
  }

  function addFloatingText(x, y, text, color) {
    floatingHints.push({ x, y, text, color, life: 1.05, maxLife: 1.05 });
  }

  // --- Fragile Cargo Pick Up / Drop / Physics ---
  function isPlayerNearCargo() {
    if (cargo.broken) return false;
    const pcx = player.x + player.w / 2;
    const pcy = player.y + player.h / 2;
    const ccx = cargo.x + cargo.w / 2;
    const ccy = cargo.y + cargo.h / 2;
    return Math.abs(pcx - ccx) <= 58 && Math.abs(pcy - ccy) <= 62;
  }

  function tryToggleCargo() {
    if (cargo.broken) return;

    if (cargo.carried) {
      // If standing on a paper elevator, drop cargo safely RIGHT ON the elevator deck
      if (player.ridingElevator) {
        const el = player.ridingElevator;
        const sideOffset = player.facing > 0 ? player.w + 4 : -cargo.w - 4;
        const safeX = Math.max(
          el.x + 4,
          Math.min(el.x + el.w - cargo.w - 4, player.x + sideOffset)
        );
        cargo.carried = false;
        cargo.x = safeX;
        cargo.y = el.y - cargo.h;
        cargo.vx = 0;
        cargo.vy = 0;
        cargo.onGround = true;
        cargo.ridingElevator = el;
        sfx.drop();
        spawnParticles(cargo.x + cargo.w / 2, el.y, "#faedcd", 5, 65);
        return;
      }

      // Safely drop cargo in front of Player 1 without clipping into any wall
      const solids = getSolidRects();
      const desiredX =
        player.facing > 0
          ? player.x + player.w + 8
          : player.x - cargo.w - 8;
      const desiredY = Math.max(ROOM_MIN_Y + 2, player.y + player.h - cargo.h - 4);

      const candidate = { x: desiredX, y: desiredY, w: cargo.w, h: cargo.h };
      candidate.x = Math.max(ROOM_MIN_X, Math.min(ROOM_MAX_X - cargo.w, candidate.x));
      let blocked = solids.some((s) => aabbOverlap(candidate, s));

      if (blocked) {
        // Fallback: release straight above/centered on Player 1
        candidate.x = Math.max(
          ROOM_MIN_X,
          Math.min(ROOM_MAX_X - cargo.w, player.x + player.w / 2 - cargo.w / 2)
        );
        candidate.y = Math.max(ROOM_MIN_Y + 2, player.y - cargo.h + 6);
        blocked = solids.some((s) => aabbOverlap(candidate, s));
      }

      if (blocked) {
        addFloatingText(player.x + player.w / 2, player.y - 24, "No room to drop!", "#9e311c");
        sfx.back();
        return;
      }

      cargo.carried = false;
      cargo.x = candidate.x;
      cargo.y = candidate.y;
      cargo.vx = player.vx * 0.4 + player.facing * 40;
      cargo.vy = Math.min(0, player.vy * 0.35);
      cargo.onGround = false;
      cargo.ridingElevator = null;
      sfx.drop();
      return;
    }

    if (isPlayerNearCargo()) {
      cargo.carried = true;
      cargo.vx = 0;
      cargo.vy = 0;
      cargo.ridingElevator = null;
      sfx.pickup();
      spawnParticles(cargo.x + cargo.w / 2, cargo.y + cargo.h / 2, "#faedcd", 6, 80);
    }
  }

  function applyCargoDamage(impactVy) {
    const ratio = Math.min(1, (impactVy - CARGO_SAFE_IMPACT) / (CARGO_MAX_IMPACT - CARGO_SAFE_IMPACT));
    const dmg = Math.max(12, Math.round(14 + ratio * 48));
    cargo.hp = Math.max(0, cargo.hp - dmg);
    cargo.flashTimer = 0.35;
    spawnParticles(cargo.x + cargo.w / 2, cargo.y + cargo.h, "#c89666", 10, 145);
    addFloatingText(cargo.x + cargo.w / 2, cargo.y - 14, `-${dmg} HP`, "#c95842");
    sfx.crack();
    if (cargo.hp <= 0) {
      triggerCargoBroken();
    }
  }

  function updateCargo(dt, solids) {
    if (cargo.broken) return;
    if (cargo.flashTimer > 0) cargo.flashTimer = Math.max(0, cargo.flashTimer - dt);

    if (cargo.carried) {
      // Smoothly position cargo directly above Player 1's head
      const targetX = Math.max(
        ROOM_MIN_X,
        Math.min(ROOM_MAX_X - cargo.w, player.x + player.w / 2 - cargo.w / 2)
      );
      const targetY = Math.max(ROOM_MIN_Y, player.y - cargo.h - 4);
      cargo.x += (targetX - cargo.x) * Math.min(1, dt * 26);
      cargo.y += (targetY - cargo.y) * Math.min(1, dt * 26);
      cargo.vx = player.vx;
      cargo.vy = player.vy;
      cargo.onGround = false;
      cargo.ridingElevator = null;
      return;
    }

    // Keep cargo locked smoothly onto its elevator deck while riding
    if (cargo.ridingElevator) {
      const el = cargo.ridingElevator;
      const stillOver = cargo.x + cargo.w > el.x + 2 && cargo.x < el.x + el.w - 2;
      if (stillOver) {
        cargo.y = el.y - cargo.h;
        cargo.vy = 0;
        cargo.onGround = true;
      } else {
        cargo.ridingElevator = null;
        cargo.onGround = false;
      }
    }

    // Gentle ground/air friction
    const drag = cargo.onGround ? 1500 : 180;
    cargo.vx = moveToward(cargo.vx, 0, drag * dt);

    // Horizontal motion & wall collision
    cargo.x += cargo.vx * dt;
    for (const s of solids) {
      if (aabbOverlap(cargo, s)) {
        if (cargo.vx > 0) cargo.x = s.x - cargo.w;
        else if (cargo.vx < 0) cargo.x = s.x + s.w;
        cargo.vx = 0;
      }
    }
    if (cargo.x < ROOM_MIN_X) {
      cargo.x = ROOM_MIN_X;
      cargo.vx = 0;
    } else if (cargo.x + cargo.w > ROOM_MAX_X) {
      cargo.x = ROOM_MAX_X - cargo.w;
      cargo.vx = 0;
    }

    // If riding an elevator and still overlapping it horizontally, skip falling so transport is rock-solid
    if (cargo.ridingElevator) {
      const el = cargo.ridingElevator;
      if (cargo.x + cargo.w > el.x + 2 && cargo.x < el.x + el.w - 2) {
        cargo.y = el.y - cargo.h;
        cargo.vy = 0;
        cargo.onGround = true;
        return;
      }
      cargo.ridingElevator = null;
      cargo.onGround = false;
    }

    // Sub-stepped vertical gravity & swept collision so cargo can NEVER fall through platforms or elevators
    const wasOnGround = cargo.onGround;
    cargo.vy = Math.min(cargo.vy + GRAVITY * dt, 980);
    const totalDy = cargo.vy * dt;
    const subSteps = Math.max(1, Math.ceil(Math.abs(totalDy) / 8));
    const subDt = dt / subSteps;

    cargo.onGround = false;
    cargo.ridingElevator = null;
    let landedVy = 0;

    for (let step = 0; step < subSteps; step++) {
      const prevBottom = cargo.y + cargo.h;
      cargo.y += cargo.vy * subDt;

      // Check solid walls, floor, and platforms (including swept top crossing)
      for (const s of solids) {
        const horiz = cargo.x + cargo.w > s.x && cargo.x < s.x + s.w;
        if (cargo.vy >= 0 && horiz && prevBottom <= s.y + 4 && cargo.y + cargo.h >= s.y) {
          landedVy = Math.max(landedVy, cargo.vy);
          cargo.y = s.y - cargo.h;
          cargo.vy = 0;
          cargo.onGround = true;
          break;
        }
        if (aabbOverlap(cargo, s)) {
          if (cargo.vy >= 0) {
            landedVy = Math.max(landedVy, cargo.vy);
            cargo.y = s.y - cargo.h;
            cargo.vy = 0;
            cargo.onGround = true;
          } else {
            cargo.y = s.y + s.h;
            cargo.vy = 0;
          }
          break;
        }
      }

      // Check one-way paper elevator decks (swept crossing prevents falling through moving lifts!)
      if (!cargo.onGround && cargo.vy >= 0) {
        for (const el of elevators) {
          const horiz = cargo.x + cargo.w > el.x + 2 && cargo.x < el.x + el.w - 2;
          const prevElTop = el.prevY;
          const currElTop = el.y;
          if (horiz && prevBottom <= Math.max(prevElTop, currElTop) + 8 && cargo.y + cargo.h >= currElTop - 1) {
            landedVy = Math.max(landedVy, cargo.vy);
            cargo.y = currElTop - cargo.h;
            cargo.vy = 0;
            cargo.onGround = true;
            cargo.ridingElevator = el;
            break;
          }
        }
      }

      // Room floor / ceiling hard bounds
      if (cargo.y < ROOM_MIN_Y) {
        cargo.y = ROOM_MIN_Y;
        if (cargo.vy < 0) cargo.vy = 0;
      } else if (cargo.y + cargo.h > ROOM_MAX_Y) {
        landedVy = Math.max(landedVy, cargo.vy);
        cargo.y = ROOM_MAX_Y - cargo.h;
        cargo.vy = 0;
        cargo.onGround = true;
      }

      if (cargo.onGround) break;
    }

    // Fragile impact damage check on hard landing
    if (!wasOnGround && cargo.onGround && landedVy > CARGO_SAFE_IMPACT) {
      applyCargoDamage(landedVy);
    } else if (!wasOnGround && cargo.onGround && landedVy > 180) {
      sfx.drop();
    }
  }

  // --- Elevator Controls ---
  function getNearestStopIndex(el, yFeet) {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < el.stops.length; i++) {
      const dist = Math.abs(yFeet - el.stops[i]);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    return { index: bestIdx, dist: bestDist };
  }

  function advanceElevator(el) {
    let nextIdx = el.stopIndex + el.direction;
    if (nextIdx >= el.stops.length || nextIdx < 0) {
      el.direction *= -1;
      nextIdx = el.stopIndex + el.direction;
    }
    el.stopIndex = nextIdx;
    el.targetY = el.stops[el.stopIndex];
    sfx.lift();
    spawnParticles(el.x + el.w / 2, el.y + el.h, el.color, 7, 95);
  }

  function toggleElevator(el, preferCallToPlayer = false) {
    if (!el.unlocked) {
      addFloatingText(el.x + el.w / 2, el.y - 26, "Find the Sky Switch!", "#2c7ab0");
      sfx.back();
      return;
    }

    if (preferCallToPlayer && player.ridingElevator !== el) {
      const nearest = getNearestStopIndex(el, player.y + player.h);
      // If elevator is currently at a different floor than Player 1, CALL it to Player 1's floor
      if (nearest.dist <= 95 && Math.abs(el.targetY - el.stops[nearest.index]) > 8) {
        el.stopIndex = nearest.index;
        el.targetY = el.stops[nearest.index];
        sfx.lift();
        addFloatingText(el.x + el.w / 2, el.y - 22, `Calling ${el.name}`, el.dark);
        return;
      }
    }

    advanceElevator(el);
  }

  function getInteractableElevator() {
    if (player.ridingElevator) {
      return { el: player.ridingElevator, action: "move" };
    }
    const pcx = player.x + player.w / 2;
    const pFeet = player.y + player.h;

    let best = null;
    let bestScore = Infinity;

    for (const el of elevators) {
      const ecx = el.x + el.w / 2;
      const dx = Math.abs(pcx - ecx);
      if (dx > el.w / 2 + 88) continue;

      const nearest = getNearestStopIndex(el, pFeet);
      if (nearest.dist <= 95 && dx < bestScore) {
        bestScore = dx;
        const atPlayerFloor = Math.abs(el.y - el.stops[nearest.index]) <= 24;
        best = {
          el,
          action: !el.unlocked ? "locked" : atPlayerFloor ? "move" : "call",
        };
      }
    }
    return best;
  }

  function tryInteractLift() {
    const info = getInteractableElevator();
    if (!info) return;
    toggleElevator(info.el, info.action === "call");
  }

  // --- Collision Helpers ---
  function getSolidRects() {
    const solids = [];
    for (const w of walls) solids.push(w);
    for (const p of platforms) solids.push(p);
    return solids;
  }

  function aabbOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  // --- Update Loop ---
  function updateElevators(dt, previewAuto = false) {
    for (const el of elevators) {
      el.prevY = el.y;
      if (!el.unlocked) continue;

      if (previewAuto) {
        // Gentle preview animation behind the main menu
        if (Math.abs(el.y - el.targetY) < 0.8) {
          el.y = el.targetY;
          el.pauseTimer -= dt;
          if (el.pauseTimer <= 0) {
            let nextIdx = el.stopIndex + el.direction;
            if (nextIdx >= el.stops.length || nextIdx < 0) {
              el.direction *= -1;
              nextIdx = el.stopIndex + el.direction;
            }
            el.stopIndex = nextIdx;
            el.targetY = el.stops[el.stopIndex];
            el.pauseTimer = 1.1;
          }
        } else {
          const step = Math.sign(el.targetY - el.y) * el.speed * 0.65 * dt;
          el.y = Math.abs(step) >= Math.abs(el.targetY - el.y) ? el.targetY : el.y + step;
        }
        continue;
      }

      // Manual gameplay mode: glides smoothly to targetY and waits cleanly for E / Click
      if (Math.abs(el.y - el.targetY) >= 0.5) {
        const step = Math.sign(el.targetY - el.y) * el.speed * dt;
        el.y = Math.abs(step) >= Math.abs(el.targetY - el.y) ? el.targetY : el.y + step;
      } else {
        el.y = el.targetY;
      }
    }
  }

  function updateGame(dt) {
    elapsed += dt;
    roomPulse += dt;

    // Update paper elevators first so player moves cleanly with the lift
    updateElevators(dt);

    // Carry player smoothly if standing on a moving elevator
    if (player.ridingElevator) {
      const el = player.ridingElevator;
      const dy = el.y - el.prevY;
      player.y += dy;
    }

    // Horizontal smooth acceleration & deceleration (Arrow keys / WASD)
    const moveDir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    const maxSpeed = cargo.carried ? MOVE_SPEED * 0.9 : MOVE_SPEED;
    const targetVx = moveDir * maxSpeed;
    const accel = moveDir !== 0
      ? (player.onGround ? GROUND_ACCEL : AIR_ACCEL)
      : (player.onGround ? GROUND_DECEL : AIR_DECEL);
    if (moveDir !== 0) {
      player.facing = moveDir;
    }
    player.vx = moveToward(player.vx, targetVx, accel * dt);

    // Subtle walk cycle for smooth running animation
    if (player.onGround && Math.abs(player.vx) > 24) {
      player.walkCycle = (player.walkCycle || 0) + dt * (Math.abs(player.vx) / MOVE_SPEED) * 14;
    } else {
      player.walkCycle = 0;
    }

    // Jump buffering & coyote time
    if (player.jumpBuffer > 0) player.jumpBuffer -= dt;
    if (player.onGround) {
      player.coyoteTimer = COYOTE_TIME;
    } else if (player.coyoteTimer > 0) {
      player.coyoteTimer -= dt;
    }

    if (player.jumpBuffer > 0 && player.coyoteTimer > 0) {
      player.vy = JUMP_VEL;
      player.onGround = false;
      player.ridingElevator = null;
      player.coyoteTimer = 0;
      player.jumpBuffer = 0;
      player.squashX = 0.82;
      player.squashY = 1.2;
      sfx.jump();
      spawnParticles(player.x + player.w / 2, player.y + player.h, "#f6efe2", 5, 70);
    }

    // Recover squash/stretch gently
    player.squashX += (1 - player.squashX) * Math.min(1, dt * 14);
    player.squashY += (1 - player.squashY) * Math.min(1, dt * 14);

    // Horizontal move & wall collision
    const solids = getSolidRects();
    player.x += player.vx * dt;
    for (const s of solids) {
      if (aabbOverlap(player, s)) {
        if (player.vx > 0) player.x = s.x - player.w;
        else if (player.vx < 0) player.x = s.x + s.w;
        player.vx = 0;
      }
    }
    // Keep Player 1 strictly inside room horizontal bounds
    if (player.x < ROOM_MIN_X) {
      player.x = ROOM_MIN_X;
      player.vx = 0;
    } else if (player.x + player.w > ROOM_MAX_X) {
      player.x = ROOM_MAX_X - player.w;
      player.vx = 0;
    }

    // Vertical move & collision (solids + one-way top surfaces of paper elevators)
    const wasOnGround = player.onGround;
    const prevBottom = player.y + player.h;
    player.vy = Math.min(player.vy + GRAVITY * dt, 980);
    player.y += player.vy * dt;
    player.onGround = false;
    player.ridingElevator = null;

    for (const s of solids) {
      if (aabbOverlap(player, s)) {
        if (player.vy >= 0) {
          player.y = s.y - player.h;
          if (!wasOnGround && player.vy > 260) {
            player.squashX = 1.22;
            player.squashY = 0.8;
            sfx.land();
          }
          player.vy = 0;
          player.onGround = true;
        } else {
          player.y = s.y + s.h;
          player.vy = 0;
        }
      }
    }
    // Safety clamp inside room vertical bounds
    if (player.y < ROOM_MIN_Y) {
      player.y = ROOM_MIN_Y;
      if (player.vy < 0) player.vy = 0;
    } else if (player.y + player.h > ROOM_MAX_Y) {
      player.y = ROOM_MAX_Y - player.h;
      player.vy = 0;
      player.onGround = true;
    }

    // Stand cleanly on top of Paper Elevators
    if (player.vy >= 0) {
      for (const el of elevators) {
        const horizOverlap = player.x + player.w > el.x + 3 && player.x < el.x + el.w - 3;
        const prevTop = el.prevY;
        const currTop = el.y;
        const newBottom = player.y + player.h;
        if (horizOverlap && prevBottom <= prevTop + 14 && newBottom >= currTop - 2) {
          player.y = currTop - player.h;
          if (!wasOnGround && player.vy > 260) {
            player.squashX = 1.2;
            player.squashY = 0.82;
            sfx.land();
          }
          player.vy = 0;
          player.onGround = true;
          player.ridingElevator = el;
          break;
        }
      }
    }

    // Update fragile cargo physics & collisions
    updateCargo(dt, solids);
    if (cargo.broken) return;

    // Check Floor Switches (Player 1 OR dropped Cargo can activate them!)
    for (const sw of switches) {
      const hitBox = { x: sw.x - 4, y: sw.y - 8, w: sw.w + 8, h: sw.h + 10 };
      const playerOn = aabbOverlap(player, hitBox) && player.onGround;
      const cargoOn = !cargo.broken && !cargo.carried && aabbOverlap(cargo, hitBox) && cargo.onGround;
      const standingOn = playerOn || cargoOn;
      if (sw.id === "callCoral") {
        sw.pressed = standingOn;
        if (standingOn) {
          const coral = elevators[0];
          if (coral.targetY !== 640) {
            coral.stopIndex = 0;
            coral.targetY = 640;
            sfx.lift();
            addFloatingText(coral.x + coral.w / 2, coral.y - 18, "Calling Coral Lift", "#c95842");
          }
        }
      } else if (sw.id === "unlockSky") {
        if (standingOn && !sw.pressed) {
          sw.pressed = true;
          const sky = elevators.find((e) => e.id === "sky");
          if (sky && !sky.unlocked) {
            sky.unlocked = true;
            sky.pauseTimer = 0.25;
            sfx.switchOn();
            spawnParticles(sw.x + sw.w / 2, sw.y, "#4a9ed4", 16, 170);
            spawnParticles(sky.x + sky.w / 2, sky.y, "#4a9ed4", 20, 210);
            addFloatingText(sky.x + sky.w / 2, sky.y - 28, "Sky Lift Unlocked!", "#2c7ab0");
          }
        }
      }
    }

    // Check Collectible Golden Seals
    for (const seal of seals) {
      if (seal.collected) continue;
      const pcx = player.x + player.w / 2;
      const pcy = player.y + player.h / 2;
      const dx = pcx - seal.x;
      const dy = pcy - seal.y;
      if (dx * dx + dy * dy <= (seal.r + 22) * (seal.r + 22)) {
        seal.collected = true;
        sealsCollected += 1;
        sfx.seal();
        spawnParticles(seal.x, seal.y, "#eab33e", 16, 185);
        addFloatingText(seal.x, seal.y - 20, `Seal ${sealsCollected}/3!`, "#a67007");
      }
    }

    // Check Exit Door (when all 3 seals collected)
    if (sealsCollected === seals.length) {
      const doorHit = { x: exitDoor.x + 6, y: exitDoor.y + 8, w: exitDoor.w - 12, h: exitDoor.h - 8 };
      if (aabbOverlap(player, doorHit)) {
        triggerWin();
        return;
      }
    }

    // Update particles & floating texts
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
      p.rot += 4 * dt;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    for (let i = floatingHints.length - 1; i >= 0; i--) {
      const h = floatingHints[i];
      h.y -= 36 * dt;
      h.life -= dt;
      if (h.life <= 0) floatingHints.splice(i, 1);
    }

    updateHud();
  }

  // --- Drawing Functions ---
  function drawPaperGridBackground() {
    // Desk backdrop around scaled room
    ctx.fillStyle = "#222a40";
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Subtle outer room shadow
    ctx.fillStyle = "rgba(10, 14, 26, 0.36)";
    ctx.fillRect(6, 10, ROOM_W, ROOM_H);

    // Warm cream drafting-paper room interior
    const roomGrad = ctx.createLinearGradient(0, 0, 0, ROOM_H);
    roomGrad.addColorStop(0, "#fbf6ec");
    roomGrad.addColorStop(1, "#efe5d1");
    ctx.fillStyle = roomGrad;
    ctx.fillRect(0, 0, ROOM_W, ROOM_H);

    // Subtle drafting grid lines
    ctx.strokeStyle = "rgba(43, 54, 84, 0.06)";
    ctx.lineWidth = 1;
    for (let x = 40; x < ROOM_W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ROOM_H);
      ctx.stroke();
    }
    for (let y = 40; y < ROOM_H; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(ROOM_W, y);
      ctx.stroke();
    }

    // Soft pastel decorative paper cutouts for depth
    for (const d of bgPaperDecor) {
      ctx.save();
      ctx.translate(d.x + d.w / 2, d.y + d.h / 2);
      ctx.rotate(d.r);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.roundRect(-d.w / 2, -d.h / 2, d.w, d.h, 12);
      ctx.fill();
      ctx.restore();
    }

    // Subtle ribbon path connecting Sky-Blue Switch -> Sky-Blue Paper Elevator
    const skySwitch = switches[1];
    const skyLift = elevators[2];
    ctx.save();
    ctx.setLineDash([8, 7]);
    ctx.lineDashOffset = -roomPulse * 24;
    ctx.lineWidth = 3;
    ctx.strokeStyle = skyLift.unlocked ? "rgba(74, 158, 212, 0.65)" : "rgba(74, 158, 212, 0.3)";
    ctx.beginPath();
    ctx.moveTo(skySwitch.x + skySwitch.w / 2, skySwitch.y);
    ctx.lineTo(skySwitch.x + skySwitch.w / 2, 74);
    ctx.lineTo(skyLift.x + skyLift.w / 2, 74);
    ctx.lineTo(skyLift.x + skyLift.w / 2, skyLift.y);
    ctx.stroke();
    ctx.restore();

    // Subtle floor cue arrow near spawn
    if (appState === "playing" && elapsed < 10 && player.x < 250) {
      ctx.save();
      ctx.fillStyle = "rgba(43, 54, 84, 0.55)";
      ctx.font = '600 15px "Outfit", sans-serif';
      ctx.textAlign = "center";
      ctx.fillText("Walk onto the lift →", 165, 598);
      ctx.restore();
    }

    ctx.restore();
  }

  function drawWallsAndFloor() {
    for (const w of walls) {
      // Soft offset shadow for interior walls/blocks
      if (w.label === "wall-a" || w.label === "wall-b" || w.label === "block-c") {
        ctx.fillStyle = "rgba(36, 48, 76, 0.14)";
        ctx.beginPath();
        ctx.roundRect(w.x + 6, w.y + 6, w.w, w.h, 6);
        ctx.fill();
      }

      ctx.fillStyle = w.color;
      ctx.fillRect(w.x, w.y, w.w, w.h);

      // Subtle bevel edge trim
      ctx.fillStyle = w.trim;
      if (w.label === "floor") {
        ctx.fillRect(w.x, w.y, w.w, 8);
      } else if (w.label === "ceiling") {
        ctx.fillRect(w.x, w.y + w.h - 6, w.w, 6);
      } else if (w.label === "block-c") {
        ctx.fillRect(w.x, w.y, w.w, 8);
      } else if (w.label === "wall-a" || w.label === "wall-b") {
        ctx.fillRect(w.x, w.y, 6, w.h);
      }
    }
  }

  function drawPlatforms() {
    for (const p of platforms) {
      // Offset drop shadow
      ctx.fillStyle = "rgba(36, 48, 76, 0.16)";
      ctx.beginPath();
      ctx.roundRect(p.x + 5, p.y + 7, p.w, p.h, 9);
      ctx.fill();

      // Main underside bevel
      ctx.fillStyle = p.shadow;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y + 4, p.w, p.h - 4, 9);
      ctx.fill();

      // Platform face
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.roundRect(p.x, p.y, p.w, p.h - 5, 9);
      ctx.fill();

      // Crisp pastel top highlight strip
      ctx.fillStyle = p.top;
      ctx.beginPath();
      ctx.roundRect(p.x + 8, p.y + 3, p.w - 16, 5, 999);
      ctx.fill();
    }
  }

  function drawPaperElevators() {
    for (const el of elevators) {
      const cx = el.x + el.w / 2;
      const topStop = Math.min(...el.stops);
      const bottomStop = Math.max(...el.stops);

      // Vertical dashed guide track
      ctx.save();
      ctx.strokeStyle = "rgba(43, 54, 84, 0.18)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(cx, topStop);
      ctx.lineTo(cx, bottomStop + el.h);
      ctx.stroke();
      ctx.restore();

      // Stop pin dots along the track
      for (const sY of el.stops) {
        ctx.fillStyle = el.color;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.arc(cx, sY + el.h / 2, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Folded origami accordion bellows below the lift deck
      const bellowsTop = el.y + el.h - 2;
      const bellowsBottom = el.anchorY;
      const span = Math.max(10, bellowsBottom - bellowsTop);
      const foldCount = Math.max(3, Math.round(span / 26));
      const foldH = span / foldCount;
      const inset = 12;

      for (let i = 0; i < foldCount; i++) {
        const y0 = bellowsTop + i * foldH;
        const y1 = y0 + foldH;
        const leftX = el.x + inset;
        const rightX = el.x + el.w - inset;
        const zigOffset = Math.min(18, Math.max(6, foldH * 0.36));

        ctx.fillStyle = i % 2 === 0 ? el.foldLight : el.foldDark;
        ctx.strokeStyle = "rgba(36, 48, 76, 0.18)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        if (i % 2 === 0) {
          ctx.moveTo(leftX, y0);
          ctx.lineTo(rightX, y0);
          ctx.lineTo(rightX - zigOffset, y1);
          ctx.lineTo(leftX + zigOffset, y1);
        } else {
          ctx.moveTo(leftX + zigOffset, y0);
          ctx.lineTo(rightX - zigOffset, y0);
          ctx.lineTo(rightX, y1);
          ctx.lineTo(leftX, y1);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // Shadow under lift deck
      ctx.fillStyle = "rgba(36, 48, 76, 0.2)";
      ctx.beginPath();
      ctx.roundRect(el.x + 3, el.y + 4, el.w, el.h, 8);
      ctx.fill();

      // Solid bottom trim of lift deck
      ctx.fillStyle = el.dark;
      ctx.beginPath();
      ctx.roundRect(el.x, el.y + 3, el.w, el.h - 3, 8);
      ctx.fill();

      // Main colored paper deck
      ctx.fillStyle = el.unlocked ? el.color : "#8fa1b5";
      ctx.beginPath();
      ctx.roundRect(el.x, el.y, el.w, el.h - 4, 8);
      ctx.fill();

      // Crisp stitched top paper edge
      ctx.fillStyle = "#fffaf2";
      ctx.beginPath();
      ctx.roundRect(el.x + 7, el.y + 3, el.w - 14, 4, 999);
      ctx.fill();

      // Small arrow cue badge or lock icon
      if (!el.unlocked) {
        drawLockIcon(cx, el.y - 20);
      } else {
        const interact = appState === "playing" ? getInteractableElevator() : null;
        const isTarget = interact && interact.el === el;
        const isRiding = player.ridingElevator === el;
        ctx.save();
        ctx.font = '700 12px "Outfit", sans-serif';
        ctx.textAlign = "center";
        if (isTarget) {
          const nextIdx = (() => {
            let n = el.stopIndex + el.direction;
            if (n >= el.stops.length || n < 0) n = el.stopIndex - el.direction;
            return Math.max(0, Math.min(el.stops.length - 1, n));
          })();
          const goingUp = el.stops[nextIdx] < el.y;
          const tag =
            interact.action === "call"
              ? "[E] CALL"
              : goingUp
                ? "[E] UP ▲"
                : "[E] DOWN ▼";
          const tw = ctx.measureText(tag).width + 14;
          const labelY = isRiding
            ? (el.y < 620 ? el.y + el.h + 14 : el.y + el.h / 2)
            : el.y - 22;
          ctx.fillStyle = el.dark;
          ctx.beginPath();
          ctx.roundRect(cx - tw / 2, labelY - 9, tw, 18, 999);
          ctx.fill();
          ctx.fillStyle = "#fffaf2";
          ctx.textBaseline = "middle";
          ctx.fillText(tag, cx, labelY + 0.5);
        } else {
          ctx.fillStyle = isRiding ? el.dark : "rgba(36, 48, 76, 0.45)";
          ctx.fillText("E ⇅", cx, el.y - 8);
        }
        ctx.restore();
      }
    }
  }

  function drawLockIcon(x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = "#fffaf2";
    ctx.strokeStyle = "#4a9ed4";
    ctx.lineWidth = 2.5;
    // Shackle
    ctx.beginPath();
    ctx.arc(0, -4, 6, Math.PI, 0);
    ctx.stroke();
    // Body
    ctx.fillStyle = "#4a9ed4";
    ctx.beginPath();
    ctx.roundRect(-8, -4, 16, 13, 3);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, 2.5, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawSwitches() {
    for (const sw of switches) {
      const h = sw.pressed ? 5 : sw.h;
      const y = sw.y + (sw.h - h);
      // Base plate
      ctx.fillStyle = "#2b3654";
      ctx.beginPath();
      ctx.roundRect(sw.x - 4, sw.y + sw.h - 4, sw.w + 8, 5, 3);
      ctx.fill();
      // Button cap
      ctx.fillStyle = sw.pressed ? sw.dark : sw.color;
      ctx.beginPath();
      ctx.roundRect(sw.x, y, sw.w, h, 4);
      ctx.fill();

      // Tiny crisp label above button
      ctx.save();
      ctx.font = '700 10px "Outfit", sans-serif';
      ctx.textAlign = "center";
      ctx.fillStyle = sw.pressed ? "rgba(36, 48, 76, 0.45)" : sw.dark;
      ctx.fillText(sw.pressed && sw.stayDown ? "OPEN" : sw.label, sw.x + sw.w / 2, sw.y - 6);
      ctx.restore();
    }
  }

  function drawExitDoor() {
    const unlocked = sealsCollected === seals.length;
    const d = exitDoor;
    const cx = d.x + d.w / 2;

    // Celebratory glow when door unlocks
    if (unlocked) {
      const pulse = 0.25 + 0.14 * Math.sin(roomPulse * 4);
      const grad = ctx.createRadialGradient(cx, d.y + d.h / 2, 8, cx, d.y + d.h / 2, 68);
      grad.addColorStop(0, `rgba(234, 179, 62, ${pulse.toFixed(2)})`);
      grad.addColorStop(1, "rgba(234, 179, 62, 0)");
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, d.y + d.h / 2, 68, 0, Math.PI * 2);
      ctx.fill();
    }

    // Arch frame
    ctx.fillStyle = "#2b3654";
    ctx.beginPath();
    ctx.roundRect(d.x - 6, d.y - 6, d.w + 12, d.h + 6, [28, 28, 4, 4]);
    ctx.fill();

    // Door interior
    ctx.fillStyle = unlocked ? "#f5c451" : "#64748b";
    ctx.beginPath();
    ctx.roundRect(d.x, d.y, d.w, d.h, [24, 24, 2, 2]);
    ctx.fill();

    // Inner bright doorway panel when unlocked
    if (unlocked) {
      ctx.fillStyle = "#fff6d6";
      ctx.beginPath();
      ctx.roundRect(d.x + 8, d.y + 10, d.w - 16, d.h - 12, [18, 18, 2, 2]);
      ctx.fill();
    } else {
      // Closed double-door crease & tiny handle dots
      ctx.strokeStyle = "rgba(36, 48, 76, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, d.y + 10);
      ctx.lineTo(cx, d.y + d.h);
      ctx.stroke();
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(cx - 7, d.y + 52, 3, 0, Math.PI * 2);
      ctx.arc(cx + 7, d.y + 52, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3 seal slot diamonds right above the door
    for (let i = 0; i < seals.length; i++) {
      const sx = cx + (i - 1) * 18;
      const sy = d.y - 20;
      const lit = i < sealsCollected;
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = lit ? "#eab33e" : "#cbd5e1";
      ctx.strokeStyle = "#2b3654";
      ctx.lineWidth = 1.6;
      ctx.fillRect(-5.5, -5.5, 11, 11);
      ctx.strokeRect(-5.5, -5.5, 11, 11);
      ctx.restore();
    }

    ctx.save();
    ctx.font = '700 11px "Outfit", sans-serif';
    ctx.textAlign = "center";
    ctx.fillStyle = unlocked ? "#9c6b00" : "#4b5975";
    ctx.fillText(unlocked ? "EXIT OPEN" : "EXIT", cx, d.y - 34);
    ctx.restore();
  }

  function drawSeals() {
    for (const s of seals) {
      if (s.collected) continue;
      const bob = Math.sin(roomPulse * 3.1 + s.phase) * 5;
      const y = s.y + bob;

      // Soft warm halo
      const halo = ctx.createRadialGradient(s.x, y, 3, s.x, y, s.r * 1.9);
      halo.addColorStop(0, "rgba(234, 179, 62, 0.36)");
      halo.addColorStop(1, "rgba(234, 179, 62, 0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(s.x, y, s.r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Crisp folded origami diamond seal
      ctx.save();
      ctx.translate(s.x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = "#b87f12";
      ctx.fillRect(-s.r * 0.68, -s.r * 0.68 + 3, s.r * 1.36, s.r * 1.36);
      ctx.fillStyle = "#f2c14e";
      ctx.fillRect(-s.r * 0.68, -s.r * 0.68, s.r * 1.36, s.r * 1.36);
      // Origami fold diagonal
      ctx.fillStyle = "#ffe6a1";
      ctx.beginPath();
      ctx.moveTo(-s.r * 0.68, -s.r * 0.68);
      ctx.lineTo(s.r * 0.68, -s.r * 0.68);
      ctx.lineTo(-s.r * 0.68, s.r * 0.68);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#8a5c05";
      ctx.lineWidth = 1.6;
      ctx.strokeRect(-s.r * 0.68, -s.r * 0.68, s.r * 1.36, s.r * 1.36);
      ctx.restore();
    }
  }

  function drawPlayer() {
    const cx = player.x + player.w / 2;
    const bottomY = player.y + player.h;
    const speedRatio = Math.min(1, Math.abs(player.vx) / MOVE_SPEED);
    const walkBob = player.onGround ? Math.abs(Math.sin(player.walkCycle || 0)) * 3.5 * speedRatio : 0;
    const footStride = player.onGround ? Math.sin(player.walkCycle || 0) * 5.5 * speedRatio : 0;

    // Grounded soft shadow
    if (player.onGround) {
      ctx.fillStyle = "rgba(36, 48, 76, 0.2)";
      ctx.beginPath();
      ctx.ellipse(cx, bottomY, player.w * 0.48, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.translate(cx, bottomY - walkBob);
    ctx.scale(player.squashX, player.squashY);

    // Subtle animated paper feet
    ctx.fillStyle = "#24304c";
    ctx.beginPath();
    ctx.roundRect(-10 - footStride, -6, 8, 7, 3);
    ctx.roundRect(2 + footStride, -6, 8, 7, 3);
    ctx.fill();

    // Cute fluttering coral scarf tail behind explorer
    const wave = Math.sin(roomPulse * (8 + speedRatio * 8)) * (2.5 + speedRatio * 2.5);
    ctx.fillStyle = "#e87a64";
    ctx.beginPath();
    ctx.moveTo(-player.facing * 8, -22);
    ctx.lineTo(-player.facing * (22 + speedRatio * 6), -18 + wave);
    ctx.lineTo(-player.facing * (18 + speedRatio * 5), -10 + wave);
    ctx.lineTo(-player.facing * 6, -15);
    ctx.closePath();
    ctx.fill();

    // Folded paper explorer body
    ctx.fillStyle = "#2b3654";
    ctx.beginPath();
    ctx.roundRect(-player.w / 2, -player.h, player.w, player.h - 2, 11);
    ctx.fill();

    // Cream paper front sheet with diagonal fold
    ctx.fillStyle = "#fffaf0";
    ctx.beginPath();
    ctx.roundRect(-player.w / 2 + 3, -player.h + 3, player.w - 6, player.h - 8, 8);
    ctx.fill();

    // Little origami cap stripe
    ctx.fillStyle = "#34a89d";
    ctx.beginPath();
    ctx.roundRect(-player.w / 2 + 3, -player.h + 3, player.w - 6, 12, [8, 8, 2, 2]);
    ctx.fill();

    // Tiny scarf collar
    ctx.fillStyle = "#e87a64";
    ctx.fillRect(-player.w / 2 + 3, -20, player.w - 6, 6);

    // Expressive eyes looking in facing direction
    const eyeOffset = player.facing * 3.5;
    ctx.fillStyle = "#24304c";
    ctx.beginPath();
    ctx.arc(-5 + eyeOffset, -26, 2.7, 0, Math.PI * 2);
    ctx.arc(5 + eyeOffset, -26, 2.7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // Floating "Player 1" name badge above head (lifts cleanly above carried cargo)
    const nameAnchorY = cargo.carried && !cargo.broken ? cargo.y - 8 : player.y - walkBob - 10;
    drawPlayerNameTag(cx, nameAnchorY);
  }

  function drawPlayerNameTag(centerX, anchorY) {
    ctx.save();
    ctx.font = '700 12px "Fredoka", "Outfit", sans-serif';
    const textW = ctx.measureText(PLAYER_NAME).width;
    const padX = 10;
    const tagW = textW + padX * 2;
    const tagH = 22;

    // Keep tag neatly inside interior ceiling/wall bounds
    const tagX = Math.max(ROOM_MIN_X + 4, Math.min(ROOM_MAX_X - tagW - 4, centerX - tagW / 2));
    const tagY = Math.max(ROOM_MIN_Y + 4, anchorY - tagH - 6);
    const pointerX = Math.max(tagX + 8, Math.min(tagX + tagW - 8, centerX));

    // Pill shadow
    ctx.fillStyle = "rgba(18, 24, 38, 0.22)";
    ctx.beginPath();
    ctx.roundRect(tagX + 1, tagY + 2, tagW, tagH, 999);
    ctx.fill();

    // Pill body
    ctx.fillStyle = "#24304c";
    ctx.strokeStyle = "#fffaf0";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(tagX, tagY, tagW, tagH, 999);
    ctx.fill();
    ctx.stroke();

    // Small downward triangle pointer
    ctx.fillStyle = "#24304c";
    ctx.beginPath();
    ctx.moveTo(pointerX - 4.5, tagY + tagH - 1);
    ctx.lineTo(pointerX + 4.5, tagY + tagH - 1);
    ctx.lineTo(pointerX, tagY + tagH + 5);
    ctx.closePath();
    ctx.fill();

    // Crisp Player 1 label
    ctx.fillStyle = "#fffaf0";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(PLAYER_NAME, tagX + tagW / 2, tagY + tagH / 2 + 0.5);
    ctx.restore();
  }

  function drawCargo() {
    if (cargo.broken) return;
    const cx = cargo.x + cargo.w / 2;
    const hpRatio = cargo.hp / cargo.maxHp;

    // Soft grounded shadow
    if (cargo.onGround) {
      ctx.fillStyle = "rgba(36, 48, 76, 0.2)";
      ctx.beginPath();
      ctx.ellipse(cx, cargo.y + cargo.h, cargo.w * 0.52, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    // Subtle shake pulse on impact
    const joltX = cargo.flashTimer > 0 ? Math.sin(roomPulse * 70) * 2.5 : 0;
    ctx.translate(joltX, 0);

    // Outer border (flashes coral on impact or low health)
    const lowPulse = hpRatio <= 0.35 && Math.sin(roomPulse * 8) > 0.2;
    ctx.fillStyle = cargo.flashTimer > 0 || lowPulse ? "#c95842" : "#5a3d24";
    ctx.beginPath();
    ctx.roundRect(cargo.x, cargo.y, cargo.w, cargo.h, 7);
    ctx.fill();

    // Kraft cardboard box body
    ctx.fillStyle = cargo.flashTimer > 0 ? "#f7b5a6" : "#d4a373";
    ctx.beginPath();
    ctx.roundRect(cargo.x + 2.5, cargo.y + 2.5, cargo.w - 5, cargo.h - 5, 5);
    ctx.fill();

    // Top highlight flap & tape strip
    ctx.fillStyle = "#e6be94";
    ctx.fillRect(cargo.x + 3, cargo.y + 3, cargo.w - 6, 8);
    ctx.fillStyle = "#faedcd";
    ctx.fillRect(cx - 5, cargo.y + 2.5, 10, cargo.h - 5);

    // Tiny fragile diamond mark on center
    ctx.fillStyle = hpRatio <= 0.35 ? "#c95842" : "#9c5c28";
    ctx.beginPath();
    ctx.moveTo(cx, cargo.y + 13);
    ctx.lineTo(cx + 5, cargo.y + 19);
    ctx.lineTo(cx, cargo.y + 25);
    ctx.lineTo(cx - 5, cargo.y + 19);
    ctx.closePath();
    ctx.fill();

    // Damage cracks based on remaining cargo health
    if (hpRatio < 0.75) {
      ctx.strokeStyle = "#4d2f18";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(cargo.x + 6, cargo.y + 8);
      ctx.lineTo(cargo.x + 14, cargo.y + 15);
      ctx.lineTo(cargo.x + 10, cargo.y + 22);
      ctx.stroke();
    }
    if (hpRatio < 0.4) {
      ctx.strokeStyle = "#4d2f18";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cargo.x + cargo.w - 7, cargo.y + 9);
      ctx.lineTo(cargo.x + cargo.w - 15, cargo.y + 18);
      ctx.lineTo(cargo.x + cargo.w - 11, cargo.y + 27);
      ctx.stroke();
    }

    ctx.restore();

    // Mini health bar directly above crate when damaged and not carried
    if (!cargo.carried && cargo.hp < cargo.maxHp) {
      const bw = 38;
      const bh = 6;
      const bx = cx - bw / 2;
      const by = cargo.y - 12;
      ctx.fillStyle = "rgba(36, 48, 76, 0.85)";
      ctx.beginPath();
      ctx.roundRect(bx - 1, by - 1, bw + 2, bh + 2, 999);
      ctx.fill();
      ctx.fillStyle = hpRatio > 0.65 ? "#34a89d" : hpRatio > 0.35 ? "#eab33e" : "#e87a64";
      ctx.beginPath();
      ctx.roundRect(bx, by, bw * Math.max(0, hpRatio), bh, 999);
      ctx.fill();
    }

    // Crisp contextual pickup/drop prompt
    if (appState === "playing") {
      ctx.save();
      ctx.textAlign = "center";
      ctx.font = '700 11px "Outfit", sans-serif';
      if (cargo.carried) {
        const dropLabelY = Math.max(ROOM_MIN_Y + 12, cargo.y - 46);
        ctx.fillStyle = "rgba(90, 61, 36, 0.8)";
        ctx.fillText("F: DROP", cx, dropLabelY);
      } else if (isPlayerNearCargo()) {
        ctx.fillStyle = "#5a3d24";
        ctx.fillText("F: PICK UP", cx, cargo.hp < cargo.maxHp ? cargo.y - 18 : cargo.y - 9);
      } else if (cargo.hp === cargo.maxHp) {
        ctx.fillStyle = "rgba(90, 61, 36, 0.58)";
        ctx.fillText("FRAGILE", cx, cargo.y - 8);
      }
      ctx.restore();
    }
  }

  function drawParticlesAndHints() {
    for (const p of particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }

    ctx.save();
    ctx.textAlign = "center";
    ctx.font = '700 17px "Fredoka", "Outfit", sans-serif';
    for (const h of floatingHints) {
      const a = Math.max(0, h.life / h.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = h.color;
      ctx.fillText(h.text, h.x, h.y);
    }
    ctx.restore();
  }

  function render() {
    drawPaperGridBackground();

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    drawWallsAndFloor();
    drawPlatforms();
    drawSwitches();
    drawExitDoor();
    drawPaperElevators();
    drawSeals();
    drawCargo();
    drawPlayer();
    drawParticlesAndHints();

    ctx.restore();
  }

  // --- Main Loop ---
  let lastTime = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    if (appState === "playing") {
      updateGame(dt);
    } else if (appState === "menu" || appState === "exited") {
      // Gentle alive preview motion of the unlocked elevators behind the menu!
      roomPulse += dt;
      updateElevators(dt, true);
    }

    render();
    requestAnimationFrame(frame);
  }

  // --- Event Listeners ---
  window.addEventListener("resize", resizeCanvas);

  muteBtn.addEventListener("click", () => {
    isMuted = !isMuted;
    writeStorage(MUTE_KEY, isMuted);
    updateMuteUI();
    if (!isMuted) sfx.click();
  });

  // Main menu buttons
  playBtn.addEventListener("click", startGame);
  instructionsBtn.addEventListener("click", openInstructions);
  exitBtn.addEventListener("click", openExitConfirm);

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

  // Instructions modal
  closeInstructionsBtn.addEventListener("click", closeInstructions);
  instructionsPlayBtn.addEventListener("click", startGame);

  // Exit modal & farewell screen
  cancelExitBtn.addEventListener("click", closeExitConfirm);
  confirmExitBtn.addEventListener("click", performExit);
  returnMenuBtn.addEventListener("click", () => {
    sfx.click();
    showMainMenu();
  });

  // HUD / Pause / Win buttons
  restartBtn.addEventListener("click", () => {
    sfx.click();
    resetRoom();
    if (appState === "paused") {
      pauseModal.classList.add("hidden");
      appState = "playing";
    }
  });
  pauseBtn.addEventListener("click", togglePause);
  resumeBtn.addEventListener("click", togglePause);
  pauseRestartBtn.addEventListener("click", startGame);
  pauseMenuBtn.addEventListener("click", () => {
    sfx.back();
    showMainMenu();
  });
  playAgainBtn.addEventListener("click", startGame);
  winMenuBtn.addEventListener("click", () => {
    sfx.back();
    showMainMenu();
  });
  retryBrokenBtn.addEventListener("click", startGame);
  brokenMenuBtn.addEventListener("click", () => {
    sfx.back();
    showMainMenu();
  });

  // Backdrop clicks
  document.querySelectorAll("[data-close-modal]").forEach((backdrop) => {
    backdrop.addEventListener("click", () => {
      const target = backdrop.getAttribute("data-close-modal");
      if (target === "instructionsModal") closeInstructions();
      if (target === "exitConfirmModal") closeExitConfirm();
    });
  });

  // Click directly on fragile cargo (when nearby) or any paper elevator!
  canvas.addEventListener("pointerdown", (e) => {
    if (appState !== "playing") return;
    const pt = screenToRoom(e.clientX, e.clientY);
    if (
      !cargo.broken &&
      pt.x >= cargo.x - 8 &&
      pt.x <= cargo.x + cargo.w + 8 &&
      pt.y >= cargo.y - 10 &&
      pt.y <= cargo.y + cargo.h + 10
    ) {
      tryToggleCargo();
      return;
    }
    for (const el of elevators) {
      if (pt.x >= el.x - 10 && pt.x <= el.x + el.w + 10 && pt.y >= el.y - 36 && pt.y <= el.y + el.h + 18) {
        toggleElevator(el);
        return;
      }
    }
  });

  // Keyboard controls
  window.addEventListener("keydown", (e) => {
    const key = e.key.toLowerCase();

    if (appState === "playing") {
      if (key === "arrowleft" || key === "a") {
        e.preventDefault();
        keys.left = true;
      }
      if (key === "arrowright" || key === "d") {
        e.preventDefault();
        keys.right = true;
      }
      if (key === " " || key === "arrowup" || key === "w") {
        e.preventDefault();
        player.jumpBuffer = JUMP_BUFFER;
      }
      if (key === "e" || key === "arrowdown" || key === "s") {
        e.preventDefault();
        tryInteractLift();
      }
      if (key === "f" || key === "shift") {
        e.preventDefault();
        tryToggleCargo();
      }
      if (key === "r") {
        sfx.click();
        resetRoom();
      }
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
          return;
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

  // Release held movement keys if window loses focus
  window.addEventListener("blur", () => {
    keys.left = false;
    keys.right = false;
  });

  // --- Boot ---
  updateMuteUI();
  resizeCanvas();
  resetRoom();
  syncBestTimeUI();
  setMenuSelection(0);
  requestAnimationFrame(frame);
})();
