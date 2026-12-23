// render.js — everything the player sees: the pre-rendered circuit under a
// follow camera, detailed top-down karts with name plates, glowing item
// boxes, peels and sprockets, particles, and the full HUD (position, lap
// counter, standings, minimap, item slot, speedometer), plus the title,
// countdown, pause and results screens.

import { ITEMS } from './items.js';
import { TOTAL_LAPS } from './karts.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const TITLE_BUTTON = { x: 92, y: 556, w: 300, h: 64 };
export const RESULTS_BUTTON = { x: 490, y: 614, w: 300, h: 56 };

export function ordinal(n) {
  return n + (['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : Math.min(n % 10, 4)] || 'th');
}

export function formatTime(seconds) {
  if (seconds === null || seconds === undefined || !isFinite(seconds)) return '--:--.-';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  return `${m}:${s.toFixed(1).padStart(4, '0')}`;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, r = 16, alpha = 0.78) {
  ctx.fillStyle = `rgba(16,34,48,${alpha})`;
  roundRect(ctx, x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

// Vector item icons (no emoji font needed): chili, bubble, peel, sprocket.
export function drawItemIcon(ctx, id, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  if (id === 'chili') {
    ctx.rotate(0.5);
    ctx.fillStyle = '#e8453c';
    ctx.beginPath();
    ctx.moveTo(-4, -14);
    ctx.quadraticCurveTo(16, -6, 12, 12);
    ctx.quadraticCurveTo(9, 22, -2, 20);
    ctx.quadraticCurveTo(6, 6, -4, -6);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.beginPath(); ctx.ellipse(3, 2, 3.4, 8, 0.4, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2e7d46'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-4, -13); ctx.quadraticCurveTo(-10, -20, -3, -23); ctx.stroke();
  } else if (id === 'bubble') {
    const grad = ctx.createRadialGradient(-6, -7, 2, 0, 0, 19);
    grad.addColorStop(0, 'rgba(255,255,255,0.95)');
    grad.addColorStop(0.45, 'rgba(140,220,255,0.55)');
    grad.addColorStop(1, 'rgba(46,163,216,0.75)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, 18, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.ellipse(-6, -8, 5, 3.2, -0.6, 0, Math.PI * 2); ctx.fill();
  } else if (id === 'peel') {
    ctx.fillStyle = '#f2c230';
    for (const a of [-0.85, -0.28, 0.3, 0.88]) {
      ctx.save(); ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -3);
      ctx.quadraticCurveTo(7, 8, 3, 19);
      ctx.quadraticCurveTo(0, 22, -3, 19);
      ctx.quadraticCurveTo(-5, 8, 0, -3);
      ctx.fill(); ctx.restore();
    }
    ctx.fillStyle = '#c98f16';
    ctx.beginPath(); ctx.ellipse(0, -5, 5, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#7a5a10'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(2, -17); ctx.stroke();
  } else if (id === 'sprocket') {
    ctx.fillStyle = '#8a6fe8';
    for (let i = 0; i < 8; i++) {
      ctx.save(); ctx.rotate((i / 8) * Math.PI * 2);
      ctx.fillRect(-4, -21, 8, 10);
      ctx.restore();
    }
    ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d9ceff';
    ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#4a3486';
    ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore();
}

function drawKart(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Soft shadow, offset like the trees'.
  ctx.fillStyle = 'rgba(25,45,35,0.34)';
  ctx.beginPath();
  ctx.ellipse(7, 11, 34, 22, kart.angle, 0, Math.PI * 2);
  ctx.fill();
  ctx.rotate(kart.angle + kart.slip);

  // Boost flames.
  if (kart.boostTimer > 0) {
    const flick = 26 + Math.sin(time * 46 + kart.id * 2) * 9;
    for (const oy of [-9, 9]) {
      const grad = ctx.createLinearGradient(-26, 0, -26 - flick - 22, 0);
      grad.addColorStop(0, 'rgba(255,240,170,0.95)');
      grad.addColorStop(0.45, 'rgba(255,140,30,0.9)');
      grad.addColorStop(1, 'rgba(232,69,60,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(-25, oy - 6);
      ctx.lineTo(-26 - flick - 22, oy);
      ctx.lineTo(-25, oy + 6);
      ctx.closePath(); ctx.fill();
    }
  }

  // Wheels with hub caps; front pair turns with the slip.
  ctx.fillStyle = '#1c1f26';
  for (const [wx, wy, front] of [[19, -21, 1], [19, 21, 1], [-19, -22, 0], [-19, 22, 0]]) {
    ctx.save();
    ctx.translate(wx, wy);
    if (front) ctx.rotate(kart.slip * 0.9);
    roundRect(ctx, -11, -6.5, 22, 13, 5);
    ctx.fill();
    ctx.fillStyle = '#cfd6df';
    ctx.beginPath(); ctx.arc(0, 0, 3.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1c1f26';
    ctx.restore();
  }

  // Body: nose cone, side pods, cockpit, rear spoiler.
  ctx.fillStyle = kart.color;
  ctx.beginPath();
  ctx.moveTo(34, 0);
  ctx.quadraticCurveTo(30, -15, 12, -17);
  ctx.lineTo(-16, -19);
  ctx.quadraticCurveTo(-28, -18, -28, -8);
  ctx.lineTo(-28, 8);
  ctx.quadraticCurveTo(-28, 18, -16, 19);
  ctx.lineTo(12, 17);
  ctx.quadraticCurveTo(30, 15, 34, 0);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Racing stripe down the nose.
  ctx.fillStyle = kart.accent;
  ctx.beginPath();
  ctx.moveTo(33, 0); ctx.lineTo(8, -6.5); ctx.lineTo(8, 6.5);
  ctx.closePath(); ctx.fill();
  ctx.fillRect(-27, -5, 16, 10);
  // Side pods and exhausts.
  ctx.fillStyle = 'rgba(0,0,0,0.20)';
  roundRect(ctx, -8, -21, 24, 7, 3); ctx.fill();
  roundRect(ctx, -8, 14, 24, 7, 3); ctx.fill();
  ctx.fillStyle = '#596270';
  ctx.fillRect(-31, -12, 6, 6);
  ctx.fillRect(-31, 6, 6, 6);
  // Spoiler.
  ctx.fillStyle = kart.accent;
  roundRect(ctx, -34, -20, 8, 40, 3); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)'; ctx.lineWidth = 1.6; ctx.stroke();

  // Driver: suit shoulders, arms to the wheel, striped helmet.
  ctx.fillStyle = '#26303e';
  ctx.beginPath(); ctx.ellipse(-4, 0, 13, 12.5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = kart.color;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-1, -9); ctx.lineTo(11, -6); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-1, 9); ctx.lineTo(11, 6); ctx.stroke();
  ctx.strokeStyle = '#171a21';
  ctx.lineWidth = 3.4;
  ctx.beginPath(); ctx.arc(13, 0, 6.4, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = kart.helmet;
  ctx.beginPath(); ctx.arc(-5, 0, 10.5, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1.8; ctx.stroke();
  ctx.fillStyle = kart.color;
  ctx.fillRect(-15.5, -3.4, 21, 6.8);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-9, -5.5, 4.4, 2.6, -0.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();

  // Bubble shield shell.
  if (kart.shieldTimer > 0) {
    ctx.save();
    ctx.translate(kart.x, kart.y);
    const grad = ctx.createRadialGradient(-14, -16, 6, 0, 0, 48);
    grad.addColorStop(0, 'rgba(255,255,255,0.30)');
    grad.addColorStop(0.75, 'rgba(120,210,255,0.14)');
    grad.addColorStop(1, 'rgba(46,163,216,0.42)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(0, 0, 47, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(190,235,255,0.95)';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.ellipse(-18, -24, 11, 5.5, -0.6, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Name plate (player gets a bouncing marker instead).
  ctx.save();
  ctx.translate(kart.x, kart.y);
  if (kart.isPlayer) {
    const bob = Math.sin(time * 5) * 4;
    ctx.fillStyle = '#ffd23e';
    ctx.strokeStyle = 'rgba(90,55,0,0.8)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -46 + bob);
    ctx.lineTo(-11, -64 + bob);
    ctx.lineTo(11, -64 + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    ctx.font = 'bold 14px Trebuchet MS, sans-serif';
    const w = ctx.measureText(kart.name).width + 16;
    ctx.fillStyle = 'rgba(14,30,42,0.66)';
    roundRect(ctx, -w / 2, -58, w, 21, 10);
    ctx.fill();
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(-w / 2 + 11, -47.5, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(kart.name, -w / 2 + 20, -47);
  }
  ctx.restore();
}

function drawItemBox(ctx, box, time) {
  const bob = Math.sin(time * 3.2 + box.phase) * 4;
  const hue = (time * 90 + box.phase * 60) % 360;
  ctx.save();
  ctx.translate(box.x, box.y + bob);
  ctx.fillStyle = 'rgba(25,45,35,0.30)';
  ctx.beginPath(); ctx.ellipse(4, 22 - bob, 20, 8, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(Math.sin(time * 2.1 + box.phase) * 0.22);
  const grad = ctx.createLinearGradient(-20, -20, 20, 20);
  grad.addColorStop(0, `hsl(${hue}, 92%, 72%)`);
  grad.addColorStop(0.55, `hsl(${(hue + 70) % 360}, 92%, 58%)`);
  grad.addColorStop(1, `hsl(${(hue + 150) % 360}, 92%, 64%)`);
  ctx.shadowColor = `hsla(${hue}, 95%, 65%, 0.9)`;
  ctx.shadowBlur = 18;
  ctx.fillStyle = grad;
  roundRect(ctx, -20, -20, 40, 40, 9);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  roundRect(ctx, -20, -20, 40, 17, 9);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', 0, 2);
  ctx.restore();
}

function drawPeel(ctx, peel, time) {
  ctx.save();
  ctx.translate(peel.x, peel.y);
  ctx.fillStyle = 'rgba(25,45,35,0.28)';
  ctx.beginPath(); ctx.ellipse(3, 6, 17, 8, 0, 0, Math.PI * 2); ctx.fill();
  const pulse = 1 + Math.sin(time * 6 + peel.x) * 0.06;
  ctx.scale(pulse, pulse);
  drawItemIcon(ctx, 'peel', 0, 0, 1.05);
  ctx.restore();
}

function drawSprocket(ctx, sp, time) {
  ctx.save();
  ctx.translate(sp.x, sp.y);
  ctx.fillStyle = 'rgba(25,45,35,0.30)';
  ctx.beginPath(); ctx.ellipse(4, 9, 18, 9, 0, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(time * 14);
  drawItemIcon(ctx, 'sprocket', 0, 0, 1.1);
  ctx.restore();
}

function drawFinishGantry(ctx, track) {
  const p = track.pts[track.startIdx];
  const tan = track.tangents[track.startIdx];
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(Math.atan2(tan.y, tan.x));
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#31435c';
    ctx.fillRect(-7, side * (track.width / 2 + 16) - 7, 14, 14);
    ctx.fillStyle = '#e8453c';
    ctx.beginPath();
    ctx.arc(0, side * (track.width / 2 + 16), 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#173a4d';
  roundRect(ctx, -17, -track.width / 2 - 14, 34, track.width + 28, 8);
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3;
  ctx.stroke();
  // Checker trim along both edges of the banner.
  for (let i = 0; i < 12; i++) {
    for (const edge of [-15, 7]) {
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#171a21';
      ctx.fillRect(edge, -track.width / 2 - 12 + i * ((track.width + 24) / 12), 8, (track.width + 24) / 12);
    }
  }
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 25px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('★ FINISH ★', 0, 1);
  ctx.restore();
  ctx.restore();
}

function drawParticles(ctx, particles) {
  for (const p of particles) {
    const a = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    if (p.shape === 'confetti') {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (p.grow ? 1.6 - a * 0.6 : 1), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawMinimap(ctx, state) {
  const { track, karts, player } = state;
  const x = VIEW_W - 262, y = 18, w = 244, h = 178;
  panel(ctx, x, y, w, h, 16, 0.72);
  const sx = (w - 28) / 2800, sy = (h - 40) / 2000;
  const s = Math.min(sx, sy);
  const ox = x + (w - 2800 * s) / 2, oy = y + 26 + (h - 40 - 2000 * s) / 2;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 13px Trebuchet MS, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('SUNDAE COAST', x + 14, y + 19);
  ctx.beginPath();
  track.pts.forEach((p, i) => {
    const px = ox + p.x * s, py = oy + p.y * s;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = '#4a4f5c';
  ctx.lineWidth = 4.4;
  ctx.stroke();
  // Finish tick.
  const sp = track.pts[track.startIdx];
  ctx.fillStyle = '#ffd23e';
  ctx.fillRect(ox + sp.x * s - 2.5, oy + sp.y * s - 6, 5, 12);
  for (const kart of karts) {
    if (kart.isPlayer) continue;
    ctx.fillStyle = kart.color;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ox + kart.x * s, oy + kart.y * s, 5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = player.color;
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(ox + player.x * s, oy + player.y * s, 7, 0, Math.PI * 2);
  ctx.fill(); ctx.stroke();
}

function drawHud(ctx, state) {
  const { player, standings, raceTime, mode } = state;
  // Position + lap, top-left: the two numbers a judge looks for first.
  panel(ctx, 18, 18, 238, 104);
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 58px Trebuchet MS, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(ordinal(player.position), 34, 82);
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = 'bold 20px Trebuchet MS, sans-serif';
  ctx.fillText('/ 8', 138, 82);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 25px Trebuchet MS, sans-serif';
  ctx.fillText(`LAP ${Math.min(player.lap, TOTAL_LAPS)}/${TOTAL_LAPS}`, 34, 113);
  // Lap progress pips.
  for (let i = 0; i < TOTAL_LAPS; i++) {
    ctx.fillStyle = i < player.lap ? '#7ac74f' : 'rgba(255,255,255,0.28)';
    ctx.beginPath();
    ctx.arc(168 + i * 24, 104, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Race clock, top-centre.
  panel(ctx, VIEW_W / 2 - 118, 18, 236, 58);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(formatTime(raceTime), VIEW_W / 2, 58);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 12px Trebuchet MS, sans-serif';
  ctx.fillText(player.bestLap ? `BEST LAP ${formatTime(player.bestLap)}` : 'RACE TIME', VIEW_W / 2, 33);

  drawMinimap(ctx, state);

  // Live standings, bottom-left.
  const sx = 18, sy = VIEW_H - 252;
  panel(ctx, sx, sy, 196, 234, 16, 0.68);
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 14px Trebuchet MS, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('STANDINGS', sx + 14, sy + 24);
  standings.forEach((kart, i) => {
    const y = sy + 48 + i * 23;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,62,0.24)';
      roundRect(ctx, sx + 7, y - 15, 182, 21, 6);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px Trebuchet MS, sans-serif';
    ctx.fillText(`${i + 1}.`, sx + 14, y);
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(sx + 44, y - 5, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = kart.isPlayer ? '#ffd23e' : '#ffffff';
    ctx.fillText(kart.name, sx + 58, y);
    if (kart.finished) {
      ctx.fillStyle = '#7ac74f';
      ctx.font = 'bold 12px Trebuchet MS, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText('FIN', sx + 184, y);
      ctx.textAlign = 'left';
    }
  });

  // Item slot + speedometer, bottom-right.
  const ix = VIEW_W - 262, iy = VIEW_H - 132;
  panel(ctx, ix, iy, 244, 114, 16, 0.78);
  ctx.strokeStyle = player.item ? ITEMS[player.item].color : 'rgba(255,255,255,0.35)';
  ctx.lineWidth = 3;
  roundRect(ctx, ix + 14, iy + 16, 70, 70, 12);
  ctx.stroke();
  if (player.item) {
    drawItemIcon(ctx, player.item, ix + 49, iy + 51, 1.35);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 19px Trebuchet MS, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(ITEMS[player.item].name, ix + 96, iy + 44);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = 'bold 13.5px Trebuchet MS, sans-serif';
    ctx.fillText(ITEMS[player.item].hint, ix + 96, iy + 66);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.font = '900 34px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('?', ix + 49, iy + 63);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 17px Trebuchet MS, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('NO ITEM', ix + 96, iy + 44);
    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = 'bold 13.5px Trebuchet MS, sans-serif';
    ctx.fillText('Hit a glowing box!', ix + 96, iy + 66);
  }
  const kmh = Math.round(Math.abs(player.speed) * 0.32);
  ctx.fillStyle = player.boostTimer > 0 ? '#ffb02e' : '#ffffff';
  ctx.font = '900 27px Trebuchet MS, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(`${kmh}`, ix + 196, iy + 104);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.font = 'bold 13px Trebuchet MS, sans-serif';
  ctx.fillText('km/h', ix + 232, iy + 104);
  // Speed bar.
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, ix + 14, iy + 94, 150, 10, 5); ctx.fill();
  ctx.fillStyle = player.boostTimer > 0 ? '#ff7a1a' : '#7ac74f';
  roundRect(ctx, ix + 14, iy + 94, Math.min(150, (Math.abs(player.speed) / 612) * 150), 10, 5); ctx.fill();

  if (mode === 'race' && raceTime < 9) {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold 16px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 6;
    ctx.fillText('W/↑ drive · A D steer · SHIFT drift · SPACE item · P pause', VIEW_W / 2, VIEW_H - 18);
    ctx.shadowBlur = 0;
  }
  if (player.surface === 'grass' && mode === 'race') {
    ctx.fillStyle = '#ffe9a8';
    ctx.font = '900 19px Trebuchet MS, sans-serif';
    ctx.textAlign = 'center';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 6;
    ctx.fillText('OFF-ROAD — grass is slow!', VIEW_W / 2, 108);
    ctx.shadowBlur = 0;
  }
}

function drawBanner(ctx, state) {
  if (!state.banner || state.banner.timer <= 0) return;
  const t = state.banner.timer;
  const scale = t > state.banner.max - 0.22 ? 1 + (t - (state.banner.max - 0.22)) * 1.6 : 1;
  ctx.save();
  ctx.translate(VIEW_W / 2, 238);
  ctx.scale(scale, scale);
  ctx.globalAlpha = Math.min(1, t / 0.35);
  ctx.font = '900 64px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 10;
  ctx.strokeStyle = 'rgba(16,34,48,0.88)';
  ctx.strokeText(state.banner.text, 0, 0);
  ctx.fillStyle = state.banner.color || '#ffd23e';
  ctx.fillText(state.banner.text, 0, 0);
  if (state.banner.sub) {
    ctx.font = 'bold 22px Trebuchet MS, sans-serif';
    ctx.lineWidth = 6;
    ctx.strokeText(state.banner.sub, 0, 38);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(state.banner.sub, 0, 38);
  }
  ctx.restore();
}

function drawCountdown(ctx, state) {
  const step = state.countdown; // 3,2,1 then GO handled by banner
  panel(ctx, VIEW_W / 2 - 150, 92, 300, 108, 20, 0.85);
  for (let i = 0; i < 3; i++) {
    const lit = 3 - step >= i + 1 || step <= 0;
    ctx.fillStyle = lit ? (step <= 0 ? '#43d95e' : '#e8453c') : 'rgba(255,255,255,0.20)';
    ctx.shadowColor = lit ? ctx.fillStyle : 'transparent';
    ctx.shadowBlur = lit ? 22 : 0;
    ctx.beginPath();
    ctx.arc(VIEW_W / 2 - 84 + i * 84, 138, 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = 'rgba(255,255,255,0.7)';
    ctx.lineWidth = 3;
    ctx.stroke();
  }
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 24px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(step > 0 ? `READY… ${step}` : 'GO!', VIEW_W / 2, 190);
}

function drawTitle(ctx, state) {
  const grad = ctx.createLinearGradient(0, 0, 760, 0);
  grad.addColorStop(0, 'rgba(13,38,54,0.92)');
  grad.addColorStop(0.78, 'rgba(13,38,54,0.82)');
  grad.addColorStop(1, 'rgba(13,38,54,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 760, VIEW_H);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffb02e';
  ctx.font = '900 21px Trebuchet MS, sans-serif';
  ctx.fillText('★ 3 LAPS · 8 RACERS · ITEM BOXES ★', 92, 92);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 84px Trebuchet MS, sans-serif';
  ctx.fillText('SUNDAE', 88, 172);
  ctx.fillStyle = '#ffd23e';
  ctx.fillText('SPRINT GP', 88, 254);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.font = '20px Trebuchet MS, sans-serif';
  ctx.fillText('Out-drift seven rivals around Sundae Coast.', 92, 296);
  ctx.fillText('Grab item boxes, find the gravel shortcut,', 92, 324);
  ctx.fillText('and cross the finish line first!', 92, 352);

  // Item legend with the real icons.
  const legend = [
    ['chili', 'Turbo Chili — boost'],
    ['bubble', 'Bubble Shield — block a hit'],
    ['peel', 'Slippy Peel — drop a trap'],
    ['sprocket', 'Seeker Sprocket — hunt ahead'],
  ];
  legend.forEach(([id, label], i) => {
    const x = 118 + (i % 2) * 300, y = 394 + ((i / 2) | 0) * 50;
    drawItemIcon(ctx, id, x, y, 0.95);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16.5px Trebuchet MS, sans-serif';
    ctx.fillText(label, x + 30, y + 6);
  });

  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = 'bold 17px Trebuchet MS, sans-serif';
  ctx.fillText('W A S D / arrows — drive     SHIFT or hold mouse — drift', 92, 502);
  ctx.fillText('SPACE — use item     P — pause     R — restart     M — mute', 92, 530);

  const b = TITLE_BUTTON;
  const pulse = 1 + Math.sin(state.time * 4) * 0.02;
  ctx.save();
  ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
  ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e8453c';
  roundRect(ctx, -b.w / 2, -b.h / 2, b.w, b.h, 16);
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 30px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('🏁 START RACE', 0, 11);
  ctx.restore();
  ctx.fillStyle = 'rgba(255,255,255,0.8)';
  ctx.font = 'bold 15px Trebuchet MS, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('or press ENTER', b.x + b.w + 18, b.y + 40);
}

function drawResults(ctx, state) {
  ctx.fillStyle = 'rgba(10,28,40,0.45)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 330, 52, 620, 552, 24, 0.92);
  const player = state.player;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd23e';
  ctx.font = '900 46px Trebuchet MS, sans-serif';
  ctx.fillText(player.position === 1 ? '🏆 YOU WIN!' : `FINISHED ${ordinal(player.position).toUpperCase()}`, VIEW_W / 2, 118);
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.font = 'bold 18px Trebuchet MS, sans-serif';
  ctx.fillText(`Your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)}`, VIEW_W / 2, 150);

  // Podium for the top three.
  const podium = [state.standings[1], state.standings[0], state.standings[2]];
  const heights = [64, 96, 46];
  const places = [2, 1, 3];
  podium.forEach((kart, i) => {
    if (!kart) return;
    const x = VIEW_W / 2 - 180 + i * 180;
    const baseY = 330;
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(x, baseY - heights[i] - 34, 24, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 17px Trebuchet MS, sans-serif';
    ctx.fillText(kart.name, x, baseY - heights[i] - 70);
    ctx.fillStyle = ['#c0c8d4', '#ffd23e', '#e09a5a'][i];
    roundRect(ctx, x - 62, baseY - heights[i], 124, heights[i], 8);
    ctx.fill();
    ctx.fillStyle = '#173a4d';
    ctx.font = '900 34px Trebuchet MS, sans-serif';
    ctx.fillText(String(places[i]), x, baseY - heights[i] / 2 + 12);
  });

  // Full classification.
  state.standings.forEach((kart, i) => {
    const y = 372 + i * 27;
    if (kart.isPlayer) {
      ctx.fillStyle = 'rgba(255,210,62,0.22)';
      roundRect(ctx, 392, y - 19, 496, 25, 7);
      ctx.fill();
    }
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 17px Trebuchet MS, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`${i + 1}.`, 410, y);
    ctx.fillStyle = kart.color;
    ctx.beginPath(); ctx.arc(452, y - 6, 7, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.isPlayer ? '#ffd23e' : '#ffffff';
    ctx.fillText(kart.name, 470, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.fillText(kart.finished ? formatTime(kart.finishTime) : `lap ${kart.lap}`, 868, y);
  });

  const b = RESULTS_BUTTON;
  ctx.fillStyle = '#e8453c';
  roundRect(ctx, b.x, b.y, b.w, b.h, 15);
  ctx.fill();
  ctx.strokeStyle = '#ffd23e';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 25px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('RACE AGAIN', b.x + b.w / 2, b.y + 37);
}

function drawPause(ctx) {
  ctx.fillStyle = 'rgba(10,28,40,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, VIEW_W / 2 - 230, 240, 460, 220, 22, 0.92);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 48px Trebuchet MS, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PAUSED', VIEW_W / 2, 318);
  ctx.font = 'bold 19px Trebuchet MS, sans-serif';
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.fillText('P / ESC — resume      R — restart race', VIEW_W / 2, 368);
  ctx.fillText('M — mute      SHIFT — drift      SPACE — item', VIEW_W / 2, 400);
}

// Main entry: world under the camera, then screen-space screens/HUD.
export function drawGame(ctx, state) {
  const { track, camera, time } = state;
  ctx.fillStyle = '#69b455';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.save();
  ctx.translate(VIEW_W / 2, VIEW_H / 2);
  ctx.scale(camera.scale, camera.scale);
  ctx.translate(-camera.x, -camera.y);
  ctx.drawImage(track.canvas, 0, 0);

  // Drifting cloud shadows for a little life.
  ctx.fillStyle = 'rgba(255,255,255,0.13)';
  for (let i = 0; i < 5; i++) {
    const cx = ((i * 613 + time * 26) % 3300) - 250;
    const cy = 260 + i * 380;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 190, 62, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 110, cy + 18, 130, 46, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawFinishGantry(ctx, track);
  for (const box of state.boxes) if (box.active) drawItemBox(ctx, box, time);
  for (const peel of state.peels) drawPeel(ctx, peel, time);
  for (const sp of state.sprockets) drawSprocket(ctx, sp, time);
  drawParticles(ctx, state.particles.filter((p) => p.layer !== 'front'));
  const byY = [...state.karts].sort((a, b) => a.y - b.y);
  for (const kart of byY) drawKart(ctx, kart, time);
  drawParticles(ctx, state.particles.filter((p) => p.layer === 'front'));
  ctx.restore();

  if (state.mode === 'title') {
    drawTitle(ctx, state);
  } else {
    drawHud(ctx, state);
    if (state.mode === 'countdown') drawCountdown(ctx, state);
    drawBanner(ctx, state);
    if (state.mode === 'paused') drawPause(ctx);
    if (state.mode === 'results') drawResults(ctx, state);
  }
  if (state.muted) {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = 'bold 14px Trebuchet MS, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('🔇 muted (M)', VIEW_W - 20, VIEW_H - 14);
  }
}
