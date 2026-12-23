// karts.js — the eight racers of the Sundae Sprint GP, their arcade driving
// model (grip, drift charge, off-road drag, spins, shields, boosts), the
// AI rivals who chase a racing line and brake for corners, and the race
// progress maths that turns centreline samples into laps and positions.

import { arcOfIndex, curvatureAhead, nearestIndex, pointAt, surfaceAt } from './track.js';

export const TOTAL_LAPS = 3;

export const RACER_DEFS = [
  { name: 'YOU', color: '#e8453c', accent: '#ffd23e', helmet: '#fff3f3', player: true },
  { name: 'Mabel', color: '#2ea3d8', accent: '#ffffff', helmet: '#ffe9a8', skill: 0.985 },
  { name: 'Pip', color: '#7ac74f', accent: '#1e5c38', helmet: '#ffffff', skill: 0.962 },
  { name: 'Ziggy', color: '#ffb02e', accent: '#7a3b12', helmet: '#31435c', skill: 0.972 },
  { name: 'Noor', color: '#b678e8', accent: '#ffe9ff', helmet: '#2b2140', skill: 0.978 },
  { name: 'Bram', color: '#31435c', accent: '#ffb02e', helmet: '#e8453c', skill: 0.952 },
  { name: 'Suki', color: '#ff7eb6', accent: '#ffffff', helmet: '#7a1f4d', skill: 0.968 },
  { name: 'Otto', color: '#19b8a6', accent: '#083f3a', helmet: '#fff3a6', skill: 0.958 },
];

const PLAYER_TOP = 438;
const BOOST_TOP = 612;

export function makeKarts(track) {
  const startArc = arcOfIndex(track, track.startIdx);
  return RACER_DEFS.map((def, i) => {
    // Two-wide grid behind the line; the player starts 4th, mid-pack.
    const order = [3, 0, 1, 2, 4, 5, 6, 7][i];
    const row = (order / 2) | 0, col = order % 2;
    const gridArc = startArc - 82 - row * 92;
    const p = pointAt(track, gridArc, col === 0 ? -46 : 46);
    return {
      id: i,
      name: def.name,
      color: def.color,
      accent: def.accent,
      helmet: def.helmet,
      isPlayer: !!def.player,
      skill: def.skill ?? 1,
      x: p.x, y: p.y, angle: p.angle, slip: 0,
      speed: 0,
      trackIdx: p.idx,
      lastArc: arcOfIndex(track, p.idx),
      // Left column of each grid row sits a nose ahead, so positions
      // match the visual grid order exactly.
      raceDist: wrapDelta(arcOfIndex(track, p.idx) - startArc, track.length) + (col === 0 ? 7 : -7),
      lap: 1,
      position: order + 1,
      item: null,
      boostTimer: 0,
      shieldTimer: 0,
      spinTimer: 0,
      driftCharge: 0,
      drifting: false,
      driftDir: 0,
      surface: 'asphalt',
      laneSeed: Math.random() * Math.PI * 2,
      lane: (col === 0 ? -34 : 34),
      itemTimer: 2 + Math.random() * 4,
      padCooldown: 0,
      finished: false,
      finishTime: null,
      bestLap: null,
      lapStart: 0,
      wobble: Math.random() * Math.PI * 2,
    };
  });
}

export function wrapDelta(d, length) {
  let r = ((d % length) + length) % length;
  if (r > length / 2) r -= length;
  return r;
}

// Fold a kart's new centreline sample into its unwrapped race distance,
// lap count and finish state. Returns 'lap' | 'final-lap' | 'finish' | null.
export function updateProgress(kart, track, raceTime) {
  const near = nearestIndex(track, kart.x, kart.y, kart.trackIdx);
  kart.trackIdx = near.idx;
  kart.surface = surfaceAt(track, kart.x, kart.y, near.dist);
  const arc = arcOfIndex(track, near.idx);
  const delta = wrapDelta(arc - kart.lastArc, track.length);
  kart.lastArc = arc;
  // A kart can only gain so much ground per frame; this stops infield
  // cuts from registering as progress.
  kart.raceDist += Math.max(-30, Math.min(30, delta));
  if (kart.finished) return null;
  const lapNow = Math.max(1, Math.floor(kart.raceDist / track.length) + 1);
  if (kart.raceDist >= TOTAL_LAPS * track.length) {
    kart.finished = true;
    kart.finishTime = raceTime;
    kart.lap = TOTAL_LAPS;
    return 'finish';
  }
  if (lapNow > kart.lap) {
    const lapTime = raceTime - kart.lapStart;
    if (raceTime > 20 && (kart.bestLap === null || lapTime < kart.bestLap)) {
      kart.bestLap = lapTime;
    }
    kart.lapStart = raceTime;
    kart.lap = lapNow;
    return lapNow === TOTAL_LAPS ? 'final-lap' : 'lap';
  }
  return null;
}

export function rankKarts(karts) {
  const sorted = [...karts].sort((a, b) => {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.raceDist - a.raceDist;
  });
  sorted.forEach((kart, i) => { kart.position = i + 1; });
  return sorted;
}

// One physics step for a kart given driver input
// { throttle: -1..1, steer: -1..1, drift: bool }.
export function driveKart(kart, input, dt, events) {
  const boosting = kart.boostTimer > 0;
  if (kart.boostTimer > 0) kart.boostTimer -= dt;
  if (kart.shieldTimer > 0) kart.shieldTimer -= dt;
  if (kart.padCooldown > 0) kart.padCooldown -= dt;

  if (kart.spinTimer > 0) {
    kart.spinTimer -= dt;
    kart.angle += dt * 11;
    kart.speed *= Math.max(0, 1 - dt * 3.2);
    kart.drifting = false;
    kart.driftCharge = 0;
  } else {
    const surfaceTop = kart.surface === 'grass' ? 205 : kart.surface === 'gravel' ? 335 : PLAYER_TOP;
    const top = boosting ? BOOST_TOP : surfaceTop * (kart.isPlayer ? 1 : kart.skill + 0.035);
    if (input.throttle > 0) {
      kart.speed += (boosting ? 520 : 315) * input.throttle * dt;
    } else if (input.throttle < 0) {
      kart.speed += (kart.speed > 12 ? -560 : -210) * -input.throttle * dt;
    }
    // Drag toward the surface's top speed; grass grabs hard.
    const drag = kart.surface === 'grass' ? 1.9 : 0.55;
    if (kart.speed > top) kart.speed = Math.max(top, kart.speed - (kart.speed - top) * drag * dt * 2.2);
    kart.speed -= kart.speed * 0.16 * dt;
    kart.speed = Math.max(-150, Math.min(BOOST_TOP + 40, kart.speed));

    const speed01 = Math.min(1, Math.abs(kart.speed) / PLAYER_TOP);
    const steerAuthority = 0.35 + speed01 * 0.85;
    const wantDrift = input.drift && Math.abs(input.steer) > 0.25 && kart.speed > 215 && kart.surface === 'asphalt';
    if (wantDrift && !kart.drifting) {
      kart.drifting = true;
      kart.driftDir = Math.sign(input.steer);
      kart.driftCharge = 0;
    }
    if (kart.drifting) {
      if (!input.drift || kart.speed < 150) {
        // Release: a charged drift pays out as a mini-turbo.
        if (kart.driftCharge > 0.55) {
          kart.boostTimer = Math.max(kart.boostTimer, 0.45 + kart.driftCharge * 0.55);
          if (kart.isPlayer) events.push('drift-boost');
        }
        kart.drifting = false;
        kart.driftCharge = 0;
      } else {
        kart.driftCharge = Math.min(1.4, kart.driftCharge + dt);
        kart.speed -= kart.speed * 0.10 * dt;
      }
    }
    const turnRate = (kart.drifting ? 3.35 : 2.45) * steerAuthority;
    const steer = kart.drifting
      ? kart.driftDir * (0.72 + Math.max(0, input.steer * kart.driftDir) * 0.45)
      : input.steer;
    kart.angle += steer * turnRate * dt * Math.sign(kart.speed || 1);
    const targetSlip = kart.drifting ? kart.driftDir * 0.52 : input.steer * speed01 * 0.10;
    kart.slip += (targetSlip - kart.slip) * Math.min(1, dt * 9);
  }

  kart.x += Math.cos(kart.angle) * kart.speed * dt;
  kart.y += Math.sin(kart.angle) * kart.speed * dt;
  kart.x = Math.max(46, Math.min(2800 - 46, kart.x));
  kart.y = Math.max(46, Math.min(2000 - 46, kart.y));
}

// AI driver: chase a point on the racing line ahead, brake for curvature,
// sidestep for a kart directly in front, mild rubber-banding to the player
// so the pack stays in the fight without ever feeling scripted.
export function aiInput(kart, track, karts, player, dt) {
  const lookahead = 120 + Math.abs(kart.speed) * 0.52;
  let lane = Math.sin(kart.laneSeed + kart.raceDist / 620) * 24 + ((kart.id % 3) - 1) * 27;
  for (const other of karts) {
    if (other === kart) continue;
    const ahead = other.raceDist - kart.raceDist;
    if (ahead > 6 && ahead < 120 && Math.hypot(other.x - kart.x, other.y - kart.y) < 92) {
      lane += kart.x < other.x ? -52 : 52; // swing out to overtake
    }
  }
  lane = Math.max(-62, Math.min(62, lane));
  const target = pointAt(track, kart.lastArc + lookahead, lane);
  const want = Math.atan2(target.y - kart.y, target.x - kart.x);
  let diff = want - kart.angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;

  const curve = curvatureAhead(track, kart.trackIdx, 52);
  let targetSpeed = (PLAYER_TOP + 26) * kart.skill - curve * 235;
  const gap = player.raceDist - kart.raceDist;
  targetSpeed += Math.max(-16, Math.min(26, gap / 55)); // rubber band
  if (kart.finished) targetSpeed = 250;
  targetSpeed = Math.max(228, targetSpeed);

  kart.itemTimer -= dt;
  return {
    throttle: kart.speed < targetSpeed ? 1 : (kart.speed > targetSpeed + 55 ? -0.7 : 0.25),
    steer: Math.max(-1, Math.min(1, diff * 2.1)),
    drift: Math.abs(diff) > 0.62 && kart.speed > 300,
    useItem: kart.item !== null && kart.itemTimer <= 0,
  };
}

// Soft kart-on-kart contact: push apart, scrub speed, report player bumps.
export function resolveKartCollisions(karts, events) {
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i], b = karts[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d === 0 || d >= 48) continue;
      const push = (48 - d) / 2 + 0.6;
      const nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
      const closing = Math.abs(a.speed - b.speed);
      // Only a real shunt scrubs speed; rubbing doors in a pack must not
      // grind the whole field to a halt frame after frame.
      if (closing > 70) { a.speed *= 0.96; b.speed *= 0.96; }
      if ((a.isPlayer || b.isPlayer) && closing > 90) events.push('bump');
    }
  }
}

// A hit lands unless a bubble shield eats it. Returns what happened.
export function applyHit(kart) {
  if (kart.finished) return 'ignored';
  if (kart.shieldTimer > 0) {
    kart.shieldTimer = 0;
    return 'blocked';
  }
  if (kart.spinTimer > 0) return 'ignored';
  kart.spinTimer = 1.15;
  kart.boostTimer = 0;
  return 'spun';
}
