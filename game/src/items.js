// items.js — the pickups that make comebacks happen: glowing item boxes on
// the racing line hand out a Turbo Chili (boost), a Bubble Shield, a Slippy
// Peel to drop behind you, or a Seeker Sprocket that hunts the kart ahead.
// Trailing racers draw stronger items, leaders mostly get peels.

import { pointAt } from './track.js';

export const ITEMS = {
  chili: { name: 'Turbo Chili', color: '#e8453c', hint: 'SPACE — fiery boost' },
  bubble: { name: 'Bubble Shield', color: '#2ea3d8', hint: 'SPACE — block a hit' },
  peel: { name: 'Slippy Peel', color: '#f2c230', hint: 'SPACE — drop a trap' },
  sprocket: { name: 'Seeker Sprocket', color: '#8a6fe8', hint: 'SPACE — hunt ahead' },
};

// Weighted draw by race position (1 = leading). Rubber-band by design:
// the back of the field gets the tools to fight back into the race.
export function rollItem(position, fieldSize, rng = Math.random) {
  const backness = fieldSize <= 1 ? 0 : (position - 1) / (fieldSize - 1);
  const weights = [
    ['peel', 46 - backness * 30],
    ['bubble', 24],
    ['chili', 18 + backness * 30],
    ['sprocket', 4 + backness * 26],
  ];
  let total = 0;
  for (const [, w] of weights) total += w;
  let roll = rng() * total;
  for (const [id, w] of weights) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return 'peel';
}

// Four boxes across the track at each item row; they respawn after a while.
export function makeItemBoxes(track) {
  const boxes = [];
  for (const idx of track.itemRows) {
    const s = track.cum[idx];
    for (const lateral of [-57, -19, 19, 57]) {
      const p = pointAt(track, s, lateral);
      boxes.push({ x: p.x, y: p.y, active: true, respawn: 0, phase: Math.random() * Math.PI * 2 });
    }
  }
  return boxes;
}

export function updateItemBoxes(boxes, dt) {
  for (const box of boxes) {
    if (!box.active) {
      box.respawn -= dt;
      if (box.respawn <= 0) box.active = true;
    }
  }
}

// A dropped peel: sits on the asphalt until someone drives over it.
export function dropPeel(peels, kart) {
  peels.push({
    x: kart.x - Math.cos(kart.angle) * 46,
    y: kart.y - Math.sin(kart.angle) * 46,
    age: 0,
    owner: kart.id,
  });
}

// A fired sprocket: homes gently toward the nearest kart ahead of its owner.
export function fireSprocket(sprockets, kart) {
  sprockets.push({
    x: kart.x + Math.cos(kart.angle) * 44,
    y: kart.y + Math.sin(kart.angle) * 44,
    angle: kart.angle,
    speed: 640,
    life: 4.5,
    owner: kart.id,
  });
}

// Advance sprockets; returns hit events [{victim, by}] for the caller to apply.
export function updateSprockets(sprockets, karts, dt) {
  const hits = [];
  for (let i = sprockets.length - 1; i >= 0; i--) {
    const sp = sprockets[i];
    sp.life -= dt;
    // Steer toward the closest rival in front of the sprocket.
    let target = null, bestD = 620;
    for (const kart of karts) {
      if (kart.id === sp.owner || kart.finished) continue;
      const dx = kart.x - sp.x, dy = kart.y - sp.y;
      const d = Math.hypot(dx, dy);
      const ahead = Math.cos(sp.angle) * dx + Math.sin(sp.angle) * dy;
      if (d < bestD && ahead > -40) { bestD = d; target = kart; }
    }
    if (target) {
      const want = Math.atan2(target.y - sp.y, target.x - sp.x);
      let turn = want - sp.angle;
      while (turn > Math.PI) turn -= Math.PI * 2;
      while (turn < -Math.PI) turn += Math.PI * 2;
      sp.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, turn));
    }
    sp.x += Math.cos(sp.angle) * sp.speed * dt;
    sp.y += Math.sin(sp.angle) * sp.speed * dt;
    let consumed = sp.life <= 0;
    for (const kart of karts) {
      if (kart.id === sp.owner) continue;
      if (Math.hypot(kart.x - sp.x, kart.y - sp.y) < 34) {
        hits.push({ victim: kart, by: sp.owner });
        consumed = true;
        break;
      }
    }
    if (consumed) sprockets.splice(i, 1);
  }
  return hits;
}

// Peels that a kart (not freshly the dropper) has run over.
export function peelHits(peels, karts, dt) {
  const hits = [];
  for (const peel of peels) peel.age += dt;
  for (let i = peels.length - 1; i >= 0; i--) {
    const peel = peels[i];
    if (peel.age > 45) { peels.splice(i, 1); continue; }
    for (const kart of karts) {
      if (kart.id === peel.owner && peel.age < 1.2) continue;
      if (Math.hypot(kart.x - peel.x, kart.y - peel.y) < 30) {
        hits.push({ victim: kart, by: peel.owner });
        peels.splice(i, 1);
        break;
      }
    }
  }
  return hits;
}
