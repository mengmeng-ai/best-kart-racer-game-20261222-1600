// track.js — the Sundae Coast circuit: a closed Catmull-Rom spline, its
// pre-rendered top-down artwork (grass, kerbs, asphalt, pond, grandstand),
// the gravel shortcut, boost pads, item-box rows and surface queries.

export const WORLD_W = 2800;
export const WORLD_H = 2000;
export const TRACK_WIDTH = 176;

// Control points of the circuit, clockwise from the start straight.
const CONTROL = [
  [700, 1580], [1250, 1605], [1750, 1515], [2150, 1620], [2460, 1400],
  [2380, 1040], [2040, 905], [2140, 615], [2460, 425], [2140, 235],
  [1650, 335], [1300, 195], [905, 335], [555, 235], [330, 525],
  [525, 825], [355, 1125], [485, 1425],
];

// Deterministic little RNG so the scenery is the same every load.
export function seededRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return [
    0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
    0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
  ];
}

export function buildTrack() {
  const per = 40;
  const pts = [];
  for (let i = 0; i < CONTROL.length; i++) {
    const p0 = CONTROL[(i - 1 + CONTROL.length) % CONTROL.length];
    const p1 = CONTROL[i];
    const p2 = CONTROL[(i + 1) % CONTROL.length];
    const p3 = CONTROL[(i + 2) % CONTROL.length];
    for (let j = 0; j < per; j++) {
      const [x, y] = catmullRom(p0, p1, p2, p3, j / per);
      pts.push({ x, y });
    }
  }
  const n = pts.length;
  const cum = [0];
  for (let i = 1; i <= n; i++) {
    const a = pts[i - 1], b = pts[i % n];
    cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const length = cum[n];
  const tangents = pts.map((p, i) => {
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: (b.x - a.x) / d, y: (b.y - a.y) / d };
  });
  const normals = tangents.map((t) => ({ x: -t.y, y: t.x }));

  // The start/finish line sits on the bottom straight.
  let startIdx = 0, best = 1e18;
  pts.forEach((p, i) => {
    const d = (p.x - 1010) ** 2 + (p.y - 1595) ** 2;
    if (d < best) { best = d; startIdx = i; }
  });

  // Gravel shortcut cutting the top-right hairpin (slower surface, shorter line).
  const shortcut = [];
  {
    const a = { x: 2115, y: 655 }, c = { x: 2245, y: 430 }, b = { x: 2185, y: 255 };
    for (let i = 0; i <= 40; i++) {
      const t = i / 40;
      shortcut.push({
        x: (1 - t) * (1 - t) * a.x + 2 * (1 - t) * t * c.x + t * t * b.x,
        y: (1 - t) * (1 - t) * a.y + 2 * (1 - t) * t * c.y + t * t * b.y,
      });
    }
  }

  const track = {
    pts, tangents, normals, cum, length, startIdx, shortcut,
    width: TRACK_WIDTH,
    itemRows: [0.10, 0.30, 0.52, 0.72, 0.90].map((f) => (startIdx + Math.floor(f * n)) % n),
    boostIdx: [0.18, 0.44, 0.63, 0.83].map((f) => (startIdx + Math.floor(f * n)) % n),
    canvas: null,
  };
  track.canvas = renderTrackArt(track);
  return track;
}

// Position on the centreline at arc distance s (wraps), shifted sideways.
export function pointAt(track, s, lateral = 0) {
  const n = track.pts.length;
  let d = ((s % track.length) + track.length) % track.length;
  let lo = 0, hi = n;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (track.cum[mid + 1] < d) lo = mid + 1; else hi = mid;
  }
  const i = lo % n;
  const segLen = Math.max(1, track.cum[lo + 1] - track.cum[lo]);
  const t = (d - track.cum[lo]) / segLen;
  const a = track.pts[i], b = track.pts[(i + 1) % n];
  const nor = track.normals[i], tan = track.tangents[i];
  return {
    x: a.x + (b.x - a.x) * t + nor.x * lateral,
    y: a.y + (b.y - a.y) * t + nor.y * lateral,
    angle: Math.atan2(tan.y, tan.x),
    idx: i,
  };
}

export function arcOfIndex(track, idx) {
  return track.cum[((idx % track.pts.length) + track.pts.length) % track.pts.length];
}

// Nearest centreline sample, searching a window around the hint first so a
// kart cutting the infield cannot teleport its race progress.
export function nearestIndex(track, x, y, hint = -1) {
  const n = track.pts.length;
  let bestI = 0, bestD = Infinity;
  const scan = (i) => {
    const p = track.pts[((i % n) + n) % n];
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < bestD) { bestD = d; bestI = ((i % n) + n) % n; }
  };
  if (hint >= 0) {
    for (let k = -70; k <= 70; k++) scan(hint + k);
    if (bestD < 420 * 420) return { idx: bestI, dist: Math.sqrt(bestD) };
  }
  bestD = Infinity;
  for (let i = 0; i < n; i += 2) scan(i);
  return { idx: bestI, dist: Math.sqrt(bestD) };
}

export function distToShortcut(track, x, y) {
  let best = Infinity;
  for (const p of track.shortcut) {
    const d = (p.x - x) ** 2 + (p.y - y) ** 2;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

// 'asphalt' | 'gravel' (shortcut) | 'grass' (slow) for a world position.
export function surfaceAt(track, x, y, nearDist) {
  if (nearDist <= track.width / 2 + 6) return 'asphalt';
  if (distToShortcut(track, x, y) < 62) return 'gravel';
  return 'grass';
}

// Curvature ahead of a sample: how much the heading turns over the next
// stretch. AI drivers brake for it; the minimap ignores it.
export function curvatureAhead(track, idx, span = 46) {
  const n = track.pts.length;
  const a = track.tangents[((idx % n) + n) % n];
  const b = track.tangents[(((idx + span) % n) + n) % n];
  return Math.acos(Math.max(-1, Math.min(1, a.x * b.x + a.y * b.y)));
}

// ---------------------------------------------------------------- artwork
function ribbon(ctx, track, width, style) {
  const n = track.pts.length;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const p = track.pts[i % n], nor = track.normals[i % n];
    const x = p.x + nor.x * width / 2, y = p.y + nor.y * width / 2;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  for (let i = n; i >= 0; i--) {
    const p = track.pts[i % n], nor = track.normals[i % n];
    ctx.lineTo(p.x - nor.x * width / 2, p.y - nor.y * width / 2);
  }
  ctx.closePath();
  ctx.fillStyle = style;
  ctx.fill();
}

function kerbBand(ctx, track) {
  // Alternating red/white kerb segments just outside the asphalt edge.
  const n = track.pts.length;
  for (let i = 0; i < n; i += 4) {
    ctx.beginPath();
    for (const side of [1, -1]) {
      for (let k = 0; k <= 4; k++) {
        const j = (i + k) % n;
        const p = track.pts[j], nor = track.normals[j];
        const r = track.width / 2 + 13;
        const x = p.x + nor.x * r * side, y = p.y + nor.y * r * side;
        if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      for (let k = 4; k >= 0; k--) {
        const j = (i + k) % n;
        const p = track.pts[j], nor = track.normals[j];
        const r = track.width / 2 - 2;
        ctx.lineTo(p.x + nor.x * r * side, p.y + nor.y * r * side);
      }
      ctx.closePath();
    }
    ctx.fillStyle = (i / 4) % 2 === 0 ? '#e8453c' : '#f6f2e8';
    ctx.fill();
  }
}

function drawTree(ctx, rng, x, y, s) {
  ctx.fillStyle = 'rgba(30,70,35,0.28)';
  ctx.beginPath(); ctx.ellipse(x + 10 * s, y + 14 * s, 30 * s, 20 * s, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(x - 4 * s, y - 4 * s, 8 * s, 16 * s);
  const greens = ['#2e7d46', '#359453', '#43a95e', '#2a6e3e'];
  for (let i = 0; i < 5; i++) {
    const a = rng() * Math.PI * 2, r = rng() * 17 * s;
    ctx.fillStyle = greens[(rng() * greens.length) | 0];
    ctx.beginPath();
    ctx.arc(x + Math.cos(a) * r, y - 12 * s + Math.sin(a) * r * 0.7, (20 - i * 2.2) * s, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.20)';
  ctx.beginPath(); ctx.arc(x - 9 * s, y - 24 * s, 9 * s, 0, Math.PI * 2); ctx.fill();
}

function roundSign(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.moveTo(x + 8, y);
  ctx.arcTo(x + w, y, x + w, y + h, 8);
  ctx.arcTo(x + w, y + h, x, y + h, 8);
  ctx.arcTo(x, y + h, x, y, 8);
  ctx.arcTo(x, y, x + w, y, 8);
  ctx.closePath();
  ctx.fill();
}

function renderTrackArt(track) {
  const c = document.createElement('canvas');
  c.width = WORLD_W; c.height = WORLD_H;
  const ctx = c.getContext('2d');
  const rng = seededRng(20261222);

  // Mown grass with diagonal stripes.
  ctx.fillStyle = '#69b455';
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  ctx.save();
  ctx.translate(WORLD_W / 2, WORLD_H / 2);
  ctx.rotate(-0.42);
  for (let i = -30; i < 30; i++) {
    if (i % 2 === 0) continue;
    ctx.fillStyle = 'rgba(255,255,220,0.07)';
    ctx.fillRect(i * 130, -2400, 130, 4800);
  }
  ctx.restore();
  // Flower speckles and worn patches.
  const petal = ['#ffd7e8', '#fff3a6', '#ffffff', '#ffb3c7'];
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = petal[(rng() * petal.length) | 0];
    ctx.globalAlpha = 0.5 + rng() * 0.5;
    ctx.beginPath();
    ctx.arc(rng() * WORLD_W, rng() * WORLD_H, 1.6 + rng() * 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Pond inside the top loop, with a sandy rim.
  const pond = (rx, ry, style) => {
    ctx.beginPath(); ctx.ellipse(1380, 660, rx, ry, -0.18, 0, Math.PI * 2);
    ctx.fillStyle = style; ctx.fill();
  };
  pond(360, 205, '#e8d29a');
  pond(335, 182, '#4fb3d9');
  pond(285, 148, '#63c2e4');
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  for (let i = 0; i < 7; i++) {
    const y = 560 + i * 34;
    ctx.beginPath();
    ctx.moveTo(1130 + rng() * 90, y);
    ctx.quadraticCurveTo(1380, y - 14, 1560 + rng() * 70, y);
    ctx.stroke();
  }

  // Gravel shortcut ribbon.
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath();
  track.shortcut.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.strokeStyle = '#c9a86a'; ctx.lineWidth = 118; ctx.stroke();
  ctx.strokeStyle = '#dbbd82'; ctx.lineWidth = 96; ctx.stroke();
  for (let i = 0; i < 260; i++) {
    const p = track.shortcut[(rng() * track.shortcut.length) | 0];
    ctx.fillStyle = rng() < 0.5 ? 'rgba(140,105,55,0.5)' : 'rgba(255,240,200,0.55)';
    ctx.beginPath();
    ctx.arc(p.x + (rng() - 0.5) * 92, p.y + (rng() - 0.5) * 92, 1.5 + rng() * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Track shadow, kerbs, asphalt, edge lines, centre dashes.
  ctx.save();
  ctx.translate(10, 16);
  ribbon(ctx, track, track.width + 34, 'rgba(35,70,40,0.30)');
  ctx.restore();
  kerbBand(ctx, track);
  ribbon(ctx, track, track.width, '#4a4f5c');
  ribbon(ctx, track, track.width - 26, '#565c6b');
  ctx.setLineDash([]);
  for (const side of [1, -1]) {
    ctx.beginPath();
    const n = track.pts.length;
    for (let i = 0; i <= n; i++) {
      const p = track.pts[i % n], nor = track.normals[i % n];
      const r = (track.width / 2 - 9) * side;
      const x = p.x + nor.x * r, y = p.y + nor.y * r;
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 5;
    ctx.stroke();
  }
  ctx.beginPath();
  track.pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
  ctx.setLineDash([26, 34]);
  ctx.strokeStyle = 'rgba(255,224,130,0.55)';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.setLineDash([]);
  // Rubbered-in dark patches on the racing line.
  for (let i = 0; i < 130; i++) {
    const idx = (rng() * track.pts.length) | 0;
    const p = track.pts[idx], nor = track.normals[idx];
    const lat = (rng() - 0.5) * 90;
    ctx.fillStyle = 'rgba(28,30,38,0.16)';
    ctx.beginPath();
    ctx.ellipse(p.x + nor.x * lat, p.y + nor.y * lat, 26 + rng() * 40, 9 + rng() * 10,
      Math.atan2(track.tangents[idx].y, track.tangents[idx].x), 0, Math.PI * 2);
    ctx.fill();
  }

  // Boost pads: orange chevrons.
  for (const idx of track.boostIdx) {
    const p = track.pts[idx], tan = track.tangents[idx];
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(tan.y, tan.x));
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = k === 1 ? '#ffb02e' : '#ff7a1a';
      ctx.beginPath();
      const x = -44 + k * 40;
      ctx.moveTo(x, -52); ctx.lineTo(x + 30, 0); ctx.lineTo(x, 52);
      ctx.lineTo(x + 14, 0); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  // Start/finish checker band and grid slots behind it.
  const sIdx = track.startIdx;
  const sp = track.pts[sIdx], sn = track.normals[sIdx], st = track.tangents[sIdx];
  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.rotate(Math.atan2(st.y, st.x));
  const cell = 22;
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 8; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#171a21' : '#f8f8f8';
      ctx.fillRect(-cell + row * cell, -track.width / 2 + col * cell, cell, cell);
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 4;
  for (let slot = 0; slot < 8; slot++) {
    const row = (slot / 2) | 0, col = slot % 2;
    ctx.strokeRect(-118 - row * 92, col === 0 ? -74 : 18, 72, 56);
  }
  ctx.restore();
  void sn;

  // Grandstand + flags along the start straight (south side).
  ctx.fillStyle = 'rgba(30,60,40,0.25)';
  ctx.fillRect(812, 1768, 430, 96);
  ctx.fillStyle = '#f2e7d5';
  ctx.fillRect(800, 1752, 430, 96);
  const seatCols = ['#e8453c', '#ffb02e', '#2ea3d8', '#7ac74f', '#b678e8'];
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < 34; i++) {
      ctx.fillStyle = seatCols[(rng() * seatCols.length) | 0];
      ctx.beginPath();
      ctx.arc(820 + i * 12 + rng() * 4, 1772 + r * 19, 4.6, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#31435c';
  ctx.fillRect(790, 1736, 450, 16);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 15px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SUNDAE SPRINT GP', 1015, 1749);

  // Trees and rocks kept clear of the racing surface.
  const clearOfTrack = (x, y, r) => {
    for (let i = 0; i < track.pts.length; i += 3) {
      const p = track.pts[i];
      if ((p.x - x) ** 2 + (p.y - y) ** 2 < r * r) return false;
    }
    return distToShortcut(track, x, y) > r - 30;
  };
  let planted = 0, guard = 0;
  while (planted < 150 && guard++ < 4000) {
    const x = 50 + rng() * (WORLD_W - 100), y = 50 + rng() * (WORLD_H - 100);
    if (!clearOfTrack(x, y, 165)) continue;
    if (Math.hypot((x - 1380) / 370, (y - 660) / 215) < 1.05) continue; // not in the pond
    if (x > 760 && x < 1270 && y > 1700 && y < 1890) continue; // not on the grandstand
    drawTree(ctx, rng, x, y, 0.75 + rng() * 0.85);
    planted++;
  }
  for (let i = 0; i < 46; i++) {
    const x = 60 + rng() * (WORLD_W - 120), y = 60 + rng() * (WORLD_H - 120);
    if (!clearOfTrack(x, y, 135)) continue;
    ctx.fillStyle = '#9aa3ad';
    ctx.beginPath();
    ctx.ellipse(x, y, 12 + rng() * 18, 8 + rng() * 10, rng() * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(x - 5, y - 4, 7, 4, -0.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Wooden sign marking the gravel shortcut's entry.
  ctx.save();
  ctx.translate(1992, 742);
  ctx.rotate(-0.32);
  ctx.fillStyle = '#7a5230';
  ctx.fillRect(-4, 0, 8, 42);
  ctx.fillStyle = '#a9743f';
  roundSign(ctx, -74, -34, 148, 38);
  ctx.fillStyle = '#fff7e0';
  ctx.font = '900 19px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('SHORTCUT →', 0, -9);
  ctx.restore();

  // Corner cones on the outside of the tightest bends.
  ctx.fillStyle = '#ff7a1a';
  for (const idx of [70, 210, 330, 470, 590, 660]) {
    const p = track.pts[idx % track.pts.length], nor = track.normals[idx % track.pts.length];
    for (let k = -1; k <= 1; k++) {
      const x = p.x + nor.x * (track.width / 2 + 34) + track.tangents[idx % track.pts.length].x * k * 44;
      const y = p.y + nor.y * (track.width / 2 + 34) + track.tangents[idx % track.pts.length].y * k * 44;
      ctx.beginPath();
      ctx.moveTo(x, y - 13); ctx.lineTo(x - 9, y + 10); ctx.lineTo(x + 9, y + 10);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(x - 5, y - 2, 10, 4);
      ctx.fillStyle = '#ff7a1a';
    }
  }
  return c;
}
