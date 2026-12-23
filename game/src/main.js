// main.js — Sundae Sprint GP game flow: title screen, countdown on the
// grid, three laps against seven AI rivals with item boxes, drifting,
// boost pads and a gravel shortcut, then the podium. Keyboard + mouse,
// synthesized audio, no network, no build step.

import { KartAudio } from './audio.js';
import {
  dropPeel, fireSprocket, makeItemBoxes, peelHits, rollItem,
  updateItemBoxes, updateSprockets,
} from './items.js';
import {
  TOTAL_LAPS, aiInput, applyHit, driveKart, makeKarts, rankKarts,
  resolveKartCollisions, updateProgress,
} from './karts.js';
import { RESULTS_BUTTON, TITLE_BUTTON, VIEW_H, VIEW_W, drawGame } from './render.js';
import { arcOfIndex, buildTrack, pointAt } from './track.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const audio = new KartAudio();
const track = buildTrack();
const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const state = {
  track,
  mode: 'title',
  time: 0,
  raceTime: 0,
  countdown: 3,
  countdownTimer: 0,
  karts: [],
  player: null,
  standings: [],
  boxes: [],
  peels: [],
  sprockets: [],
  particles: [],
  camera: { x: 615, y: 1505, scale: 0.60 },
  banner: null,
  muted: false,
  finishTimer: -1,
  lastPosition: 4,
};
const keys = new Set();
let mouseDrift = false;
let pausedFrom = 'race';

function setBanner(text, sub = '', color = '#ffd23e', seconds = 1.9) {
  state.banner = { text, sub, color, timer: seconds, max: seconds };
}

function resetRace() {
  state.karts = makeKarts(track);
  state.player = state.karts[0];
  state.standings = rankKarts(state.karts);
  state.boxes = makeItemBoxes(track);
  state.peels = [];
  state.sprockets = [];
  state.particles = [];
  state.raceTime = 0;
  state.finishTimer = -1;
  state.lastPosition = state.player.position;
}

function startCountdown() {
  resetRace();
  state.mode = 'countdown';
  state.countdown = 3;
  state.countdownTimer = 0;
  setBanner('', '', '#ffd23e', 0.01);
  audio.unlock();
}

function burst(x, y, colors, count, speed, size, shape = 'dot', layer = 'front') {
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.3 + Math.random() * 0.9);
    state.particles.push({
      x, y,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 30,
      life: 0.5 + Math.random() * 0.7, maxLife: 1.1,
      color: colors[(Math.random() * colors.length) | 0],
      size: size * (0.6 + Math.random() * 0.9),
      shape, layer, rot: Math.random() * Math.PI, grow: shape === 'dot',
    });
  }
}

function confetti(x, y, count = 90) {
  burst(x, y, ['#e8453c', '#ffd23e', '#2ea3d8', '#7ac74f', '#ff7eb6', '#ffffff'],
    count, 330, 11, 'confetti');
}

function useItem(kart) {
  if (!kart.item || kart.spinTimer > 0) return;
  const item = kart.item;
  kart.item = null;
  kart.itemTimer = 3 + Math.random() * 4;
  if (item === 'chili') {
    kart.boostTimer = Math.max(kart.boostTimer, 1.7);
    if (kart.isPlayer) audio.boost();
  } else if (kart.item === 'bubble' || item === 'bubble') {
    kart.shieldTimer = 7;
    if (kart.isPlayer) audio.shieldUp();
  } else if (item === 'peel') {
    dropPeel(state.peels, kart);
    if (kart.isPlayer) audio.pickup();
  } else if (item === 'sprocket') {
    fireSprocket(state.sprockets, kart);
    if (kart.isPlayer) audio.boost();
  }
}

function handleHit(victim) {
  const result = applyHit(victim);
  if (result === 'spun') {
    burst(victim.x, victim.y - 14, ['#ffd23e', '#ffffff', '#ffb02e'], 16, 150, 6);
    if (victim.isPlayer) {
      audio.spinOut();
      setBanner('SPUN OUT!', 'Shake it off — go, go, go!', '#ff8a80', 1.2);
    }
  } else if (result === 'blocked') {
    burst(victim.x, victim.y, ['#bdeaff', '#ffffff'], 20, 190, 6);
    if (victim.isPlayer) {
      audio.shieldUp();
      setBanner('BLOCKED!', 'The bubble saved you', '#8fdcff', 1.2);
    }
  }
}

function playerInput() {
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');
  return {
    throttle: up ? 1 : down ? -1 : 0,
    steer: (right ? 1 : 0) - (left ? 1 : 0),
    drift: keys.has('ShiftLeft') || keys.has('ShiftRight') || mouseDrift,
  };
}

function checkPickupsAndPads(kart) {
  if (!kart.item) {
    for (const box of state.boxes) {
      if (box.active && Math.hypot(kart.x - box.x, kart.y - box.y) < 40) {
        box.active = false;
        box.respawn = 6;
        kart.item = rollItem(kart.position, state.karts.length);
        kart.itemTimer = 2.5 + Math.random() * 4;
        burst(box.x, box.y, ['#ffd23e', '#ff7eb6', '#8fdcff', '#ffffff'], 18, 170, 6);
        if (kart.isPlayer) audio.pickup();
        break;
      }
    }
  }
  if (kart.padCooldown <= 0) {
    for (const idx of track.boostIdx) {
      const p = track.pts[idx];
      if (Math.hypot(kart.x - p.x, kart.y - p.y) < 66) {
        kart.boostTimer = Math.max(kart.boostTimer, 1.0);
        kart.padCooldown = 2.2;
        burst(kart.x, kart.y, ['#ffb02e', '#ff7a1a', '#ffffff'], 14, 200, 6);
        if (kart.isPlayer) audio.boost();
        break;
      }
    }
  }
}

function stepRace(dt, racing) {
  const events = [];
  for (const kart of state.karts) {
    let input;
    if (kart.isPlayer && racing && !kart.finished) {
      input = playerInput();
    } else if (racing || kart.finished) {
      input = aiInput(kart, track, state.karts, state.player, dt);
      if (input.useItem) useItem(kart);
    } else {
      input = { throttle: 0, steer: 0, drift: false };
    }
    driveKart(kart, input, dt, events);
    if (racing) {
      checkPickupsAndPads(kart);
      // Drift smoke / sparks and grass dust.
      if (kart.drifting && Math.random() < 0.75) {
        const charged = kart.driftCharge > 0.55;
        state.particles.push({
          x: kart.x - Math.cos(kart.angle) * 24, y: kart.y - Math.sin(kart.angle) * 24,
          vx: -Math.cos(kart.angle) * 40 + (Math.random() - 0.5) * 50,
          vy: -Math.sin(kart.angle) * 40 + (Math.random() - 0.5) * 50,
          life: 0.45, maxLife: 0.45,
          color: charged ? '#ffb02e' : '#dfe9f2',
          size: charged ? 5 : 8, shape: 'dot', layer: 'back', rot: 0, grow: true,
        });
        if (kart.isPlayer && charged && Math.random() < 0.3) audio.driftSpark();
      }
      if (kart.surface === 'grass' && Math.abs(kart.speed) > 90 && Math.random() < 0.5) {
        state.particles.push({
          x: kart.x, y: kart.y + 8,
          vx: (Math.random() - 0.5) * 70, vy: (Math.random() - 0.5) * 70,
          life: 0.5, maxLife: 0.5, color: '#8fce6a', size: 7,
          shape: 'dot', layer: 'back', rot: 0, grow: true,
        });
      }
    }
  }
  resolveKartCollisions(state.karts, events);
  for (const e of events) {
    if (e === 'bump') audio.bump();
    if (e === 'drift-boost') audio.boost();
  }

  if (!racing) return;
  updateItemBoxes(state.boxes, dt);
  for (const hit of updateSprockets(state.sprockets, state.karts, dt)) handleHit(hit.victim);
  for (const hit of peelHits(state.peels, state.karts, dt)) handleHit(hit.victim);

  for (const kart of state.karts) {
    const event = updateProgress(kart, track, state.raceTime);
    if (!kart.isPlayer) continue;
    if (event === 'lap') {
      setBanner(`LAP ${kart.lap}`, `${ordinalText(kart.position)} place — keep pushing!`);
      audio.lapJingle(false);
    } else if (event === 'final-lap') {
      setBanner('FINAL LAP!', 'One more time around Sundae Coast', '#ff7eb6', 2.2);
      audio.lapJingle(true);
    } else if (event === 'finish') {
      state.finishTimer = 2.0;
      setBanner('🏁 FINISH!', `You crossed the line ${ordinalText(kart.position)}`, '#7ac74f', 2.4);
      confetti(kart.x, kart.y - 30, 130);
      audio.fanfare();
    }
  }
  state.standings = rankKarts(state.karts);
  if (state.player.position < state.lastPosition && state.raceTime > 3) audio.overtake();
  state.lastPosition = state.player.position;
}

function ordinalText(n) {
  return n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}

function updateCamera(dt) {
  const p = state.player;
  let tx, ty, ts;
  if (state.mode === 'title') {
    tx = 615; ty = 1505; ts = 0.60; // grid visible right of the title panel
  } else if (state.mode === 'countdown') {
    tx = p.x + 130; ty = p.y - 30; ts = 0.98;
  } else {
    tx = p.x + Math.cos(p.angle) * Math.abs(p.speed) * 0.34;
    ty = p.y + Math.sin(p.angle) * Math.abs(p.speed) * 0.34;
    ts = p.boostTimer > 0 ? 0.97 : 1.06;
  }
  const k = Math.min(1, dt * 4.2);
  state.camera.x += (tx - state.camera.x) * k;
  state.camera.y += (ty - state.camera.y) * k;
  state.camera.scale += (ts - state.camera.scale) * Math.min(1, dt * 2.4);
  const halfW = VIEW_W / 2 / state.camera.scale;
  const halfH = VIEW_H / 2 / state.camera.scale;
  state.camera.x = Math.max(halfW - 160, Math.min(2800 - halfW + 160, state.camera.x));
  state.camera.y = Math.max(halfH - 140, Math.min(2000 - halfH + 140, state.camera.y));
}

function update(dt) {
  state.time += dt;
  // Screenshot staging (?shot=…): hold the composed scene still — karts,
  // camera and clock frozen, only particles and banners animate — so the
  // render shows the exact moment that was staged.
  if (shot) {
    if (state.banner && state.banner.timer > 0) state.banner.timer -= dt;
    for (const p of state.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += (p.shape === 'confetti' ? 60 : 0) * dt;
      p.rot += dt * 7;
    }
    return;
  }
  if (state.banner && state.banner.timer > 0) state.banner.timer -= dt;
  for (let i = state.particles.length - 1; i >= 0; i--) {
    const p = state.particles[i];
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 1 - dt * 1.4;
    p.vy = p.vy * (1 - dt * 1.4) + (p.shape === 'confetti' ? 150 * dt : 0);
    p.rot += dt * 7;
    if (p.life <= 0) state.particles.splice(i, 1);
  }

  if (state.mode === 'countdown') {
    state.countdownTimer += dt;
    const step = 3 - Math.floor(state.countdownTimer / 0.85);
    if (step !== state.countdown && step >= 1) {
      state.countdown = step;
      audio.countBeep(false);
    }
    if (state.countdownTimer >= 2.55) {
      state.mode = 'race';
      state.countdown = 0;
      setBanner('GO!', '3 laps — first across the line wins', '#43d95e', 1.4);
      audio.countBeep(true);
    }
  } else if (state.mode === 'race' || state.mode === 'results') {
    if (state.mode === 'race') state.raceTime += dt;
    stepRace(dt, true);
    if (state.finishTimer > 0) {
      state.finishTimer -= dt;
      if (state.finishTimer <= 0) state.mode = 'results';
    }
  } else if (state.mode === 'title') {
    // Karts idle on the grid behind the title panel.
    for (const kart of state.karts) kart.wobble += dt;
  }
  updateCamera(dt);
  audio.setEngine(
    Math.min(1, Math.abs(state.player.speed) / 438),
    state.mode === 'race',
    state.player.boostTimer > 0,
  );
  audio.updateMusic(dt, state.mode === 'race' || state.mode === 'countdown');
}

// ------------------------------------------------------------- staging
// Deterministic scenes for screenshots (?shot=race|grid|drift|finish) and
// for the automated playtest. Real renders of the real game state.
function placeKart(kart, arcFromStart, lateral, lapBase, speed) {
  const startArc = arcOfIndex(track, track.startIdx);
  const p = pointAt(track, startArc + arcFromStart, lateral);
  kart.x = p.x; kart.y = p.y; kart.angle = p.angle; kart.slip = 0;
  kart.trackIdx = p.idx;
  kart.lastArc = arcOfIndex(track, p.idx);
  kart.raceDist = lapBase + arcFromStart;
  kart.lap = Math.min(TOTAL_LAPS, Math.floor(kart.raceDist / track.length) + 1);
  kart.speed = speed;
}

function stageShot(name) {
  resetRace();
  const L = track.length;
  const [player, mabel, pip, ziggy, noor, bram, suki, otto] = state.karts;
  if (name === 'grid') {
    state.mode = 'countdown';
    state.countdown = 2;
    state.countdownTimer = 0.9;
    state.camera = { x: player.x + 130, y: player.y - 30, scale: 0.98 };
  } else if (name === 'race') {
    const base = L + L * 0.30 - 300; // lap 2, item row just ahead
    placeKart(mabel, L * 0.30 - 98, -34, L, 402);
    placeKart(noor, L * 0.30 - 145, 38, L, 398);
    placeKart(player, L * 0.30 - 193, -8, L, 418);
    placeKart(pip, L * 0.30 - 278, 44, L, 392);
    placeKart(ziggy, L * 0.30 - 363, -48, L, 388);
    placeKart(suki, L * 0.30 - 438, 20, L, 384);
    placeKart(bram, L * 0.30 - 533, -20, L, 378);
    placeKart(otto, L * 0.30 - 618, 52, L, 372);
    void base;
    player.item = 'chili';
    player.boostTimer = 0.8;
    mabel.item = 'peel';
    const peelAt = pointAt(track, arcOfIndex(track, track.startIdx) + L * 0.30 - 38, 30);
    state.peels.push({ x: peelAt.x, y: peelAt.y, age: 3, owner: 1 });
    const spAt = pointAt(track, arcOfIndex(track, track.startIdx) + L * 0.30 - 70, -38);
    state.sprockets.push({ x: spAt.x, y: spAt.y, angle: spAt.angle, speed: 640, life: 3, owner: 0 });
    state.raceTime = 31.4;
    player.bestLap = 29.8;
    state.mode = 'race';
    state.camera = { x: player.x + 70, y: player.y - 40, scale: 0.98 };
  } else if (name === 'drift') {
    placeKart(noor, L * 0.585, 30, 2 * L, 366);
    placeKart(player, L * 0.585 - 105, -26, 2 * L, 392);
    placeKart(ziggy, L * 0.585 - 205, 42, 2 * L, 380);
    placeKart(mabel, L * 0.585 - 300, -44, 2 * L, 374);
    placeKart(pip, L * 0.585 - 420, 14, 2 * L, 368);
    placeKart(suki, L * 0.585 - 530, -18, 2 * L, 362);
    placeKart(bram, L * 0.585 - 650, 48, 2 * L, 356);
    placeKart(otto, L * 0.585 - 760, -52, 2 * L, 350);
    player.item = 'bubble';
    player.shieldTimer = 6;
    player.drifting = true;
    player.driftDir = 1;
    player.driftCharge = 1.0;
    player.slip = 0.5;
    for (let i = 0; i < 26; i++) {
      state.particles.push({
        x: player.x - Math.cos(player.angle) * (24 + i * 5) + (Math.random() - 0.5) * 22,
        y: player.y - Math.sin(player.angle) * (24 + i * 5) + (Math.random() - 0.5) * 22,
        vx: 0, vy: 0, life: 0.9, maxLife: 0.9,
        color: i % 3 ? '#ffb02e' : '#dfe9f2', size: 6,
        shape: 'dot', layer: 'back', rot: 0, grow: true,
      });
    }
    state.raceTime = 58.2;
    player.bestLap = 28.9;
    state.mode = 'race';
    setBanner('FINAL LAP!', 'Drift charged — release for mini-turbo', '#ff7eb6', 3);
    state.camera = { x: player.x + 70, y: player.y, scale: 1.04 };
  } else if (name === 'finish') {
    placeKart(player, 26, -14, 3 * L - 26, 430);
    player.raceDist = 3 * L + 26;
    player.finished = true;
    player.finishTime = 88.4;
    player.bestLap = 28.6;
    player.lap = TOTAL_LAPS;
    placeKart(mabel, -95, 36, 2 * L, 404);
    placeKart(noor, -185, -42, 2 * L, 396);
    placeKart(ziggy, -285, 18, 2 * L, 390);
    placeKart(pip, -390, -24, 2 * L, 384);
    placeKart(suki, -500, 46, 2 * L, 378);
    placeKart(bram, -615, -50, 2 * L, 372);
    placeKart(otto, -730, 8, 2 * L, 366);
    state.raceTime = 88.4;
    state.mode = 'race';
    setBanner('🏁 FINISH!', 'You crossed the line 1st', '#7ac74f', 3.4);
    confetti(player.x, player.y - 40, 130);
    state.camera = { x: player.x + 60, y: player.y, scale: 1.0 };
  }
  state.standings = rankKarts(state.karts);
}

// ---------------------------------------------------------------- input
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  audio.unlock();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyM') state.muted = audio.toggleMute();
  if (state.mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) startCountdown();
  else if (state.mode === 'results' && (e.code === 'Enter' || e.code === 'Space')) startCountdown();
  else if (e.code === 'Space' && state.mode === 'race') useItem(state.player);
  else if ((e.code === 'KeyP' || e.code === 'Escape') && (state.mode === 'race' || state.mode === 'countdown')) {
    pausedFrom = state.mode;
    state.mode = 'paused';
  } else if ((e.code === 'KeyP' || e.code === 'Escape') && state.mode === 'paused') {
    state.mode = pausedFrom;
  } else if (e.code === 'KeyR' && state.mode !== 'title') {
    startCountdown();
  }
});
window.addEventListener('keyup', (e) => keys.delete(e.code));

function canvasPoint(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((e.clientY - rect.top) / rect.height) * VIEW_H,
  };
}
function inRect(p, r) {
  return p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
}
canvas.addEventListener('pointerdown', (e) => {
  audio.unlock();
  const p = canvasPoint(e);
  if (state.mode === 'title' && inRect(p, TITLE_BUTTON)) startCountdown();
  else if (state.mode === 'results' && inRect(p, RESULTS_BUTTON)) startCountdown();
  else if (state.mode === 'race') {
    // Clicking the item slot fires the item; holding elsewhere drifts.
    if (p.x > VIEW_W - 262 && p.y > VIEW_H - 132) useItem(state.player);
    else mouseDrift = true;
  }
});
window.addEventListener('pointerup', () => { mouseDrift = false; });

// ------------------------------------------------------------------ loop
resetRace();
if (shot) stageShot(shot);
let last = performance.now();
let frames = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  // Two physics substeps keep kart contact stable at low frame rates.
  update(dt / 2);
  update(dt / 2);
  drawGame(ctx, state);
  frames++;
  if (frames === 4) window.__shotReady = true;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Playtest hook: a small read-only snapshot for automated checks.
window.__kartState = () => ({
  mode: state.mode,
  raceTime: state.raceTime,
  player: {
    x: state.player.x, y: state.player.y, speed: state.player.speed,
    lap: state.player.lap, position: state.player.position,
    item: state.player.item, raceDist: state.player.raceDist,
    surface: state.player.surface, finished: state.player.finished,
    angle: state.player.angle,
    target: pointAt(track, state.player.lastArc + 190, 0),
  },
  standings: state.standings.map((k) => k.name),
});
