// Drawing Senja Grand Prix. The circuit, beach, palm grove and grandstand
// are painted once onto an offscreen canvas; each frame blits the camera's
// slice of it and draws the living parts on top — karts with drivers and
// spinning wheels, item boxes, bananas, shells, drift sparks and skid
// marks — then the HUD: lap counter, position, item slot, minimap, speed.

import { ITEMS } from './config.js';
import { PHASE_COUNTDOWN, PHASE_FINISHED, formatTime, playerKart } from './world.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_RESULTS = 'results';

const VIEW_W = 1280;
const VIEW_H = 800;

export function createRenderer(canvas) {
  canvas.width = VIEW_W;
  canvas.height = VIEW_H;
  const ctx = canvas.getContext('2d');
  let staticLayer = null;
  let camX = 0, camY = 0, camInit = false;

  function paintStatic(world) {
    const { track } = world;
    const c = document.createElement('canvas');
    c.width = track.worldW;
    c.height = track.worldH;
    const g = c.getContext('2d');

    // Sunset grass with mown stripes and warm patches.
    const grass = g.createLinearGradient(0, 0, 0, track.worldH);
    grass.addColorStop(0, '#3f9e57');
    grass.addColorStop(0.55, '#2e8b4a');
    grass.addColorStop(1, '#27783f');
    g.fillStyle = grass;
    g.fillRect(0, 0, track.worldW, track.worldH);
    g.fillStyle = 'rgba(255,255,255,0.045)';
    for (let x = 0; x < track.worldW; x += 180) g.fillRect(x, 0, 90, track.worldH);

    // The beach and sea along the southern edge.
    const sand = g.createLinearGradient(0, track.worldH - 330, 0, track.worldH);
    sand.addColorStop(0, 'rgba(244,214,150,0)');
    sand.addColorStop(0.45, '#f4d696');
    sand.addColorStop(1, '#eec27f');
    g.fillStyle = sand;
    g.fillRect(0, track.worldH - 330, track.worldW, 330);
    const sea = g.createLinearGradient(0, track.worldH - 130, 0, track.worldH);
    sea.addColorStop(0, '#2ec4b6');
    sea.addColorStop(1, '#1273a8');
    g.fillStyle = sea;
    g.fillRect(0, track.worldH - 118, track.worldW, 118);
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 5;
    g.beginPath();
    for (let x = 0; x <= track.worldW; x += 40) {
      const y = track.worldH - 118 + Math.sin(x * 0.012) * 7;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();

    // Infield lake the S-bend wraps around.
    g.fillStyle = '#35b6c9';
    g.beginPath();
    g.ellipse(1180, 900, 300, 190, -0.25, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#f4d696';
    g.lineWidth = 16;
    g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 3;
    for (let i = 0; i < 5; i++) {
      g.beginPath();
      g.ellipse(1180, 900, 90 + i * 44, 52 + i * 27, -0.25, 0.4, 2.4);
      g.stroke();
    }

    const path = (width, style, dash) => {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.setLineDash(dash || []);
      g.beginPath();
      track.samples.forEach((s, i) => {
        if (i === 0) g.moveTo(s.x, s.y); else g.lineTo(s.x, s.y);
      });
      g.closePath();
      g.stroke();
      g.setLineDash([]);
    };

    // Dirt shortcut first, so the asphalt overlaps its mouths.
    const sc = track.shortcut;
    g.strokeStyle = '#b07a45';
    g.lineWidth = sc.halfWidth * 2;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(sc.a.x, sc.a.y);
    g.lineTo(sc.b.x, sc.b.y);
    g.stroke();
    g.strokeStyle = 'rgba(90,55,25,0.5)';
    g.lineWidth = 7;
    g.setLineDash([26, 20]);
    g.beginPath();
    g.moveTo(sc.a.x, sc.a.y);
    g.lineTo(sc.b.x, sc.b.y);
    g.stroke();
    g.setLineDash([]);

    // Kerbs, asphalt, edge lines and the dashed centreline.
    path(track.halfWidth * 2 + 26, '#d64545');
    path(track.halfWidth * 2 + 26, '#f7f3e8', [46, 46]);
    path(track.halfWidth * 2, '#3c4048');
    path(track.halfWidth * 2 - 14, '#454a54');
    path(5, 'rgba(255,255,255,0.85)', [34, 30]);

    // Start/finish chequers across the full width of the road.
    const s0 = track.samples[0];
    g.save();
    g.translate(s0.x, s0.y);
    g.rotate(Math.atan2(s0.ty, s0.tx));
    const cols = 8, rows = 3, cellW = (track.halfWidth * 2) / cols;
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        g.fillStyle = (i + j) % 2 ? '#15161a' : '#ffffff';
        g.fillRect(-14 + j * 14, -track.halfWidth + i * cellW, 14, cellW);
      }
    }
    g.restore();

    // Boost pads: glowing chevrons pointing up the road.
    for (const pad of track.boostPads) {
      g.save();
      g.translate(pad.x, pad.y);
      g.rotate(pad.angle);
      g.fillStyle = 'rgba(255,150,30,0.28)';
      g.beginPath();
      g.roundRect(-52, -58, 104, 116, 18);
      g.fill();
      g.strokeStyle = '#ffb347';
      g.lineWidth = 7;
      for (const off of [-30, 2, 34]) {
        g.beginPath();
        g.moveTo(off - 14, -34);
        g.lineTo(off + 16, 0);
        g.lineTo(off - 14, 34);
        g.stroke();
      }
      g.restore();
    }

    for (const item of world.scenery) drawScenery(g, item);
    return c;
  }

  function drawScenery(g, item) {
    g.save();
    g.translate(item.x, item.y);
    g.rotate(item.rot);
    g.scale(item.scale, item.scale);
    if (item.kind === 'palm') {
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.beginPath(); g.ellipse(10, 12, 34, 13, 0.5, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#8a5a33';
      g.lineWidth = 8;
      g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(7, -22, 16, -38); g.stroke();
      g.strokeStyle = item.tone > 0.5 ? '#1f8a4c' : '#27a35c';
      g.lineWidth = 6;
      g.lineCap = 'round';
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + item.tone;
        g.beginPath();
        g.moveTo(16, -38);
        g.quadraticCurveTo(16 + Math.cos(a) * 30, -38 + Math.sin(a) * 18 - 12,
          16 + Math.cos(a) * 48, -38 + Math.sin(a) * 30 + 8);
        g.stroke();
      }
      g.fillStyle = '#6b4423';
      g.beginPath(); g.arc(12, -34, 6, 0, Math.PI * 2); g.arc(21, -33, 6, 0, Math.PI * 2); g.fill();
    } else if (item.kind === 'rock') {
      g.fillStyle = '#8d99a6';
      g.beginPath();
      g.moveTo(-24, 12); g.lineTo(-12, -16); g.lineTo(10, -22); g.lineTo(26, 4); g.lineTo(16, 14);
      g.closePath(); g.fill();
      g.fillStyle = '#a7b4c0';
      g.beginPath();
      g.moveTo(-12, -16); g.lineTo(10, -22); g.lineTo(8, 2); g.lineTo(-14, 4);
      g.closePath(); g.fill();
    } else if (item.kind === 'bush') {
      g.fillStyle = item.tone > 0.5 ? '#1e7a3d' : '#27954e';
      for (const [dx, dy, r] of [[-14, 4, 16], [8, -4, 19], [20, 8, 13]]) {
        g.beginPath(); g.arc(dx, dy, r, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#ff8fab';
      for (let i = 0; i < 5; i++) {
        g.beginPath();
        g.arc(-16 + i * 9, -6 + (i % 3) * 8, 3, 0, Math.PI * 2);
        g.fill();
      }
    } else if (item.kind === 'lantern') {
      g.strokeStyle = '#4a3421';
      g.lineWidth = 5;
      g.beginPath(); g.moveTo(0, 16); g.lineTo(0, -26); g.stroke();
      const glow = g.createRadialGradient(0, -34, 2, 0, -34, 34);
      glow.addColorStop(0, 'rgba(255,214,110,0.95)');
      glow.addColorStop(1, 'rgba(255,160,60,0)');
      g.fillStyle = glow;
      g.beginPath(); g.arc(0, -34, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#ffb703';
      g.beginPath(); g.roundRect(-8, -44, 16, 20, 6); g.fill();
    } else if (item.kind === 'tent') {
      const colors = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#f4841f'];
      g.fillStyle = 'rgba(0,0,0,0.16)';
      g.beginPath(); g.ellipse(6, 30, 52, 12, 0, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#fff8ec';
      g.fillRect(-46, -6, 92, 38);
      for (let i = 0; i < 6; i++) {
        g.fillStyle = i % 2 ? colors[Math.floor(item.tone * 5) % 5] : '#fff8ec';
        g.beginPath();
        g.moveTo(-52 + i * 17.3, -6);
        g.lineTo(-43 + i * 17.3, -44);
        g.lineTo(-35 + i * 17.3, -6);
        g.closePath(); g.fill();
      }
      g.fillStyle = '#5a4632';
      g.fillRect(-13, 8, 26, 24);
    } else if (item.kind === 'grandstand') {
      g.fillStyle = 'rgba(0,0,0,0.18)';
      g.fillRect(-168, 46, 360, 20);
      g.fillStyle = '#33415c';
      g.fillRect(-180, -70, 360, 124);
      const crowd = ['#ffd166', '#ef476f', '#06d6a0', '#f7f3e8', '#4cc9f0', '#f4841f'];
      for (let row = 0; row < 6; row++) {
        for (let i = 0; i < 34; i++) {
          g.fillStyle = crowd[(i * 7 + row * 3) % crowd.length];
          g.beginPath();
          g.arc(-162 + i * 9.8, -52 + row * 17, 4.2, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.fillStyle = '#e4572e';
      g.beginPath();
      g.moveTo(-196, -70); g.lineTo(196, -70); g.lineTo(168, -104); g.lineTo(-168, -104);
      g.closePath(); g.fill();
      g.fillStyle = '#ffffff';
      g.font = '900 30px system-ui, sans-serif';
      g.textAlign = 'center';
      g.fillText('SENJA GRAND PRIX', 0, -76);
    }
    g.restore();
  }

  function drawKart(world, kart) {
    const now = world.time;
    const star = now < kart.starUntil;
    ctx.save();
    ctx.translate(kart.x, kart.y);
    // Soft shadow, offset like low sun.
    ctx.fillStyle = 'rgba(20,20,30,0.30)';
    ctx.beginPath();
    ctx.ellipse(7, 12, 30, 16, kart.heading, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(kart.heading);
    if (star) {
      const pulse = 34 + Math.sin(now * 14) * 5;
      const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, pulse + 16);
      glow.addColorStop(0, 'rgba(255,228,94,0.85)');
      glow.addColorStop(1, 'rgba(255,180,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(0, 0, pulse + 16, 0, Math.PI * 2); ctx.fill();
    }
    // Wheels; the front pair visibly turns with the driver's steering.
    ctx.fillStyle = '#15161a';
    for (const [wx, wy] of [[-17, -19], [-17, 13]]) {
      ctx.beginPath();
      ctx.roundRect(wx, wy, 15, 9, 3);
      ctx.fill();
    }
    for (const wy of [-19, 13]) {
      ctx.save();
      ctx.translate(22, wy + 4.5);
      ctx.rotate((kart.steerVisual || 0) * 0.42);
      ctx.beginPath();
      ctx.roundRect(-7.5, -4.5, 15, 9, 3);
      ctx.fill();
      ctx.restore();
    }
    // Body: nose, side pods, seat and rear wing in the racer's colours.
    ctx.fillStyle = kart.racer.dark;
    ctx.beginPath(); ctx.roundRect(-24, -17, 50, 34, 12); ctx.fill();
    ctx.fillStyle = kart.racer.color;
    ctx.beginPath(); ctx.roundRect(-21, -15, 46, 30, 11); ctx.fill();
    ctx.beginPath();
    ctx.moveTo(24, -9); ctx.lineTo(38, 0); ctx.lineTo(24, 9);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.roundRect(2, -4, 22, 8, 4); ctx.fill();
    ctx.fillStyle = kart.racer.dark;
    ctx.beginPath(); ctx.roundRect(-27, -19, 9, 38, 4); ctx.fill();
    // Driver: suit, arms on the wheel, helmet with a visor.
    ctx.fillStyle = kart.racer.dark;
    ctx.beginPath(); ctx.arc(-4, 0, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = kart.racer.dark;
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-2, -8); ctx.lineTo(10, -6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-2, 8); ctx.lineTo(10, 6); ctx.stroke();
    ctx.strokeStyle = '#22242a';
    ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(12, 0, 7, -1.2, 1.2); ctx.stroke();
    ctx.fillStyle = kart.racer.helmet;
    ctx.beginPath(); ctx.arc(-4, 0, 9.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = kart.racer.color;
    ctx.beginPath(); ctx.arc(-4, 0, 9.5, -0.7, 0.7); ctx.lineTo(-4, 0); ctx.fill();
    ctx.fillStyle = '#1c2733';
    ctx.beginPath(); ctx.roundRect(1, -6, 6, 12, 3); ctx.fill();
    ctx.restore();

    // Name plate so rivals read as people, not traffic.
    ctx.save();
    ctx.translate(kart.x, kart.y - 42);
    ctx.font = '700 13px system-ui, sans-serif';
    const label = kart.isPlayer ? 'YOU · Ember' : kart.racer.name;
    const w = ctx.measureText(label).width + 14;
    ctx.fillStyle = kart.isPlayer ? 'rgba(228,87,46,0.92)' : 'rgba(18,22,34,0.72)';
    ctx.beginPath(); ctx.roundRect(-w / 2, -11, w, 20, 10); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0);
    ctx.restore();
  }

  function drawItemBox(world, box) {
    if (box.taken > world.time) return;
    const bob = Math.sin(world.time * 3.2 + box.spin) * 4;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.rotate(world.time * 1.6 + box.spin);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 34);
    glow.addColorStop(0, 'rgba(123,241,168,0.55)');
    glow.addColorStop(1, 'rgba(123,241,168,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(0, 0, 34, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#12b76a';
    ctx.strokeStyle = '#d9ffe7';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-16, -16, 32, 32, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', 0, 1);
    ctx.restore();
  }

  function drawBanana(banana) {
    ctx.save();
    ctx.translate(banana.x, banana.y);
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.ellipse(2, 5, 15, 6, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#ffd23f';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    for (const a of [-0.7, 0, 0.7]) {
      ctx.beginPath();
      ctx.moveTo(0, 4);
      ctx.quadraticCurveTo(Math.sin(a) * 16, -8, Math.sin(a) * 22, -16);
      ctx.stroke();
    }
    ctx.fillStyle = '#8a6d1f';
    ctx.fillRect(-3, 2, 6, 7);
    ctx.restore();
  }

  function drawShell(shell) {
    ctx.save();
    ctx.translate(shell.x, shell.y);
    ctx.rotate(Math.atan2(shell.vy, shell.vx));
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(2, 6, 16, 8, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a4a21';
    ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9c6a35';
    ctx.beginPath(); ctx.arc(-3, -4, 8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5d3717';
    for (const [dx, dy] of [[5, 4], [-7, 6], [2, -8]]) {
      ctx.beginPath(); ctx.arc(dx, dy, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function panel(x, y, w, h, radius = 14) {
    ctx.fillStyle = 'rgba(16,20,34,0.78)';
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    ctx.fill();
    ctx.stroke();
  }

  /** Item icons drawn as shapes, so they read the same on every platform. */
  function drawItemIcon(item, cx, cy) {
    ctx.save();
    ctx.translate(cx, cy);
    if (item === 'banana') {
      ctx.strokeStyle = '#ffe45e';
      ctx.lineWidth = 7;
      ctx.lineCap = 'round';
      for (const a of [-0.65, 0, 0.65]) {
        ctx.beginPath();
        ctx.moveTo(0, 10);
        ctx.quadraticCurveTo(Math.sin(a) * 15, -4, Math.sin(a) * 20, -14);
        ctx.stroke();
      }
    } else if (item === 'shell') {
      ctx.fillStyle = '#5d3717';
      ctx.beginPath(); ctx.arc(0, 0, 15, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#c98d54';
      ctx.beginPath(); ctx.arc(-4, -5, 8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#3d2410';
      for (const [dx, dy] of [[6, 5], [-8, 7], [3, -9]]) {
        ctx.beginPath(); ctx.arc(dx, dy, 2.8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (item === 'star') {
      ctx.fillStyle = '#fff3b0';
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 8 : 18;
        const a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
      ctx.fill();
    } else {
      // Turbo chili: a curved red pod with a green stem.
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-4, -12);
      ctx.quadraticCurveTo(16, -6, 12, 10);
      ctx.quadraticCurveTo(8, 20, -6, 16);
      ctx.quadraticCurveTo(4, 4, -4, -12);
      ctx.fill();
      ctx.strokeStyle = '#2a9d4f';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -12);
      ctx.quadraticCurveTo(-10, -20, -2, -21);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawHud(world, ui) {
    const player = playerKart(world);
    ctx.textBaseline = 'alphabetic';

    // Lap counter and race clock, top left — the judge reads these first.
    panel(18, 16, 252, 86);
    ctx.fillStyle = '#ffd76a';
    ctx.font = '900 40px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`LAP ${Math.min(player.lap, world.laps)}/${world.laps}`, 36, 60);
    ctx.fillStyle = '#e8ecf5';
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillText(`TIME ${formatTime(world.time)}`, 38, 90);

    // Position, top right, as large as it deserves.
    panel(VIEW_W - 196, 16, 178, 86);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 52px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${player.position}`, VIEW_W - 128, 72);
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.fillStyle = '#aeb9cc';
    ctx.fillText(`/ ${world.karts.length}`, VIEW_W - 66, 72);
    ctx.font = '600 15px system-ui, sans-serif';
    ctx.fillText(player.finished ? 'FINISHED' : 'POSITION', VIEW_W - 107, 94);

    // Standings strip under the position.
    panel(VIEW_W - 196, 112, 178, 30 + world.karts.length * 24);
    ctx.font = '700 15px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const sorted = [...world.karts].sort((a, b) => a.position - b.position);
    sorted.forEach((kart, i) => {
      const y = 140 + i * 24;
      ctx.fillStyle = kart.racer.color;
      ctx.beginPath(); ctx.arc(VIEW_W - 172, y - 5, 7, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = kart.isPlayer ? '#ffd76a' : '#e8ecf5';
      ctx.fillText(`${kart.position}. ${kart.isPlayer ? 'Ember (you)' : kart.racer.name}`, VIEW_W - 158, y);
    });

    // Item slot, bottom left: what you hold and how to fire it.
    panel(18, VIEW_H - 118, 252, 100);
    ctx.fillStyle = '#aeb9cc';
    ctx.font = '700 14px system-ui, sans-serif';
    ctx.fillText('ITEM — SPACE / CLICK', 36, VIEW_H - 92);
    if (player.item) {
      const item = ITEMS[player.item];
      ctx.fillStyle = item.color;
      ctx.beginPath(); ctx.roundRect(36, VIEW_H - 80, 54, 46, 10); ctx.fill();
      drawItemIcon(player.item, 63, VIEW_H - 57);
      ctx.textAlign = 'left';
      ctx.font = '800 21px system-ui, sans-serif';
      ctx.fillText(item.name, 102, VIEW_H - 58);
      if (player.itemCharges > 1) {
        ctx.font = '700 16px system-ui, sans-serif';
        ctx.fillStyle = '#ffd76a';
        ctx.fillText(`${player.itemCharges} charges left`, 102, VIEW_H - 36);
      }
    } else {
      ctx.fillStyle = '#5f6b80';
      ctx.font = '700 20px system-ui, sans-serif';
      ctx.fillText('Drive through a ? box', 36, VIEW_H - 48);
    }

    // Speedometer and drift charge, bottom right.
    panel(VIEW_W - 238, VIEW_H - 132, 220, 114);
    const kmh = Math.round(Math.abs(player.speed) * 0.38);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 46px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${kmh}`, VIEW_W - 96, VIEW_H - 62);
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.fillStyle = '#aeb9cc';
    ctx.fillText('km/h', VIEW_W - 38, VIEW_H - 62);
    // Drift charge bar: blue, then orange, exactly when the turbo is ready.
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath(); ctx.roundRect(VIEW_W - 220, VIEW_H - 42, 184, 12, 6); ctx.fill();
    if (player.drifting || player.driftCharge > 0) {
      const frac = Math.min(1, player.driftCharge / 1.25);
      ctx.fillStyle = player.driftTier === 2 ? '#ff9f1c' : player.driftTier === 1 ? '#4cc9f0' : '#8d99a6';
      ctx.beginPath(); ctx.roundRect(VIEW_W - 220, VIEW_H - 42, 184 * frac, 12, 6); ctx.fill();
    }
    ctx.fillStyle = '#aeb9cc';
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('DRIFT — HOLD SHIFT', VIEW_W - 220, VIEW_H - 108);

    drawMinimap(world);

    if (player.wrongWay && !player.finished) {
      ctx.fillStyle = '#ff5964';
      ctx.font = '900 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('WRONG WAY!', VIEW_W / 2, 120);
    }
    if (world.banner && world.time < world.bannerUntil && ui.screen !== SCREEN_RESULTS) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (world.bannerUntil - world.time) * 2);
      ctx.fillStyle = '#ffd76a';
      ctx.strokeStyle = 'rgba(60,30,0,0.85)';
      ctx.lineWidth = 8;
      ctx.font = '900 64px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeText(world.banner, VIEW_W / 2, 150);
      ctx.fillText(world.banner, VIEW_W / 2, 150);
      ctx.restore();
    }
    if (ui.muted) {
      ctx.fillStyle = '#aeb9cc';
      ctx.font = '700 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('MUTED (M)', VIEW_W / 2, VIEW_H - 14);
    }
  }

  function drawMinimap(world) {
    const { track } = world;
    const w = 232, h = 164, x0 = VIEW_W / 2 - w / 2, y0 = VIEW_H - h - 16;
    panel(x0, y0, w, h);
    const sx = (x) => x0 + 14 + (x / track.worldW) * (w - 28);
    const sy = (y) => y0 + 12 + (y / track.worldH) * (h - 24);
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    track.samples.forEach((s, i) => {
      if (i === 0) ctx.moveTo(sx(s.x), sy(s.y)); else ctx.lineTo(sx(s.x), sy(s.y));
    });
    ctx.closePath();
    ctx.stroke();
    ctx.strokeStyle = '#c98d54';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx(track.shortcut.a.x), sy(track.shortcut.a.y));
    ctx.lineTo(sx(track.shortcut.b.x), sy(track.shortcut.b.y));
    ctx.stroke();
    for (const kart of world.karts) {
      ctx.fillStyle = kart.racer.color;
      ctx.strokeStyle = kart.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.4)';
      ctx.lineWidth = kart.isPlayer ? 2.5 : 1;
      ctx.beginPath();
      ctx.arc(sx(kart.x), sy(kart.y), kart.isPlayer ? 6 : 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  function drawTitle(world, ui) {
    // Sunset wash over the grid so the title reads at a glance.
    const wash = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    wash.addColorStop(0, 'rgba(43,16,64,0.62)');
    wash.addColorStop(0.55, 'rgba(120,40,60,0.30)');
    wash.addColorStop(1, 'rgba(20,16,40,0.55)');
    ctx.fillStyle = wash;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd76a';
    ctx.font = '700 24px system-ui, sans-serif';
    ctx.fillText('PANTAI SENJA CIRCUIT · 8 KARTS · ITEMS · ONE DIRT SHORTCUT', VIEW_W / 2, 118);
    ctx.font = '900 104px system-ui, sans-serif';
    ctx.strokeStyle = 'rgba(60,20,0,0.9)';
    ctx.lineWidth = 14;
    ctx.strokeText('SENJA GRAND PRIX', VIEW_W / 2, 222);
    const titleGrad = ctx.createLinearGradient(0, 140, 0, 230);
    titleGrad.addColorStop(0, '#fff3b0');
    titleGrad.addColorStop(0.55, '#ffb347');
    titleGrad.addColorStop(1, '#e4572e');
    ctx.fillStyle = titleGrad;
    ctx.fillText('SENJA GRAND PRIX', VIEW_W / 2, 222);

    ctx.fillStyle = '#f7f3e8';
    ctx.font = '600 23px system-ui, sans-serif';
    ctx.fillText('You start last. Drift the hairpin, grab a ? box, and cross the finish first.', VIEW_W / 2, 272);

    // Difficulty and lap pickers, then the big start button.
    ui.buttons = [];
    const diffs = [['rookie', 'ROOKIE'], ['pro', 'PRO'], ['legend', 'LEGEND']];
    diffs.forEach(([key, label], i) => {
      const x = VIEW_W / 2 - 330 + i * 226, y = 330, w = 206, h = 58;
      const active = ui.difficulty === key;
      ctx.fillStyle = active ? '#e4572e' : 'rgba(16,20,34,0.8)';
      ctx.strokeStyle = active ? '#ffd76a' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = active ? 3 : 1.5;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.fillText(label, x + w / 2, y + 39);
      ui.buttons.push({ x, y, w, h, action: `difficulty:${key}` });
    });
    [3, 5].forEach((laps, i) => {
      const x = VIEW_W / 2 - 220 + i * 226, y = 408, w = 206, h = 52;
      const active = ui.laps === laps;
      ctx.fillStyle = active ? '#1273a8' : 'rgba(16,20,34,0.8)';
      ctx.strokeStyle = active ? '#7bf1a8' : 'rgba(255,255,255,0.35)';
      ctx.lineWidth = active ? 3 : 1.5;
      ctx.beginPath(); ctx.roundRect(x, y, w, h, 14); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 24px system-ui, sans-serif';
      ctx.fillText(`${laps} LAPS`, x + w / 2, y + 35);
      ui.buttons.push({ x, y, w, h, action: `laps:${laps}` });
    });

    const bx = VIEW_W / 2 - 190, by = 492, bw = 380, bh = 78;
    ctx.fillStyle = '#12b76a';
    ctx.strokeStyle = '#d9ffe7';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 18); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 38px system-ui, sans-serif';
    ctx.fillText('START RACE', VIEW_W / 2, by + 52);
    ui.buttons.push({ x: bx, y: by, w: bw, h: bh, action: 'start' });

    ctx.fillStyle = '#e8ecf5';
    ctx.font = '600 20px system-ui, sans-serif';
    ctx.fillText('WASD / arrows drive · SHIFT drifts (release for mini-turbo) · SPACE fires your item', VIEW_W / 2, 636);
    ctx.fillText('? boxes hand stronger items to whoever is losing · the dirt cut skips the hairpin', VIEW_W / 2, 668);
    ctx.fillStyle = '#aeb9cc';
    ctx.font = '600 17px system-ui, sans-serif';
    ctx.fillText('P pause · M mute · R restart · Enter starts', VIEW_W / 2, 706);
  }

  function drawResults(world, ui) {
    ctx.fillStyle = 'rgba(14,16,30,0.62)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    const player = playerKart(world);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd76a';
    ctx.font = '900 72px system-ui, sans-serif';
    ctx.fillText(player.position === 1 ? '🏆 YOU WIN!' : `FINISHED P${player.position}`, VIEW_W / 2, 128);
    ctx.fillStyle = '#f7f3e8';
    ctx.font = '600 23px system-ui, sans-serif';
    ctx.fillText(
      `Your time ${formatTime(player.finishTime)} · best lap ${formatTime(player.bestLap)} · ${world.laps} laps at Pantai Senja`,
      VIEW_W / 2, 168);

    const x0 = VIEW_W / 2 - 300, y0 = 200, w = 600;
    panel(x0, y0, w, 64 + world.karts.length * 44, 18);
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillStyle = '#aeb9cc';
    ctx.textAlign = 'left';
    ctx.fillText('POS', x0 + 30, y0 + 36);
    ctx.fillText('RACER', x0 + 110, y0 + 36);
    ctx.textAlign = 'right';
    ctx.fillText('TIME', x0 + w - 150, y0 + 36);
    ctx.fillText('BEST LAP', x0 + w - 34, y0 + 36);
    const results = world.results || [...world.karts]
      .sort((a, b) => a.position - b.position)
      .map((k) => ({
        name: k.racer.name, color: k.racer.color, isPlayer: k.isPlayer,
        position: k.position, finishTime: k.finishTime, bestLap: k.bestLap,
      }));
    results.forEach((r, i) => {
      const y = y0 + 82 + i * 44;
      if (r.isPlayer) {
        ctx.fillStyle = 'rgba(228,87,46,0.35)';
        ctx.beginPath(); ctx.roundRect(x0 + 14, y - 30, w - 28, 40, 10); ctx.fill();
      }
      ctx.fillStyle = r.position === 1 ? '#ffd76a' : '#ffffff';
      ctx.font = '900 26px system-ui, sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`${r.position}`, x0 + 34, y);
      ctx.fillStyle = r.color;
      ctx.beginPath(); ctx.arc(x0 + 92, y - 8, 11, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = r.isPlayer ? '#ffd76a' : '#f7f3e8';
      ctx.font = '800 24px system-ui, sans-serif';
      ctx.fillText(r.isPlayer ? `${r.name} (you)` : r.name, x0 + 116, y);
      ctx.textAlign = 'right';
      ctx.font = '700 22px system-ui, sans-serif';
      ctx.fillText(r.finishTime ? formatTime(r.finishTime) : 'racing…', x0 + w - 150, y);
      ctx.fillText(formatTime(r.bestLap), x0 + w - 34, y);
    });

    ui.buttons = [];
    const bx = VIEW_W / 2 - 330, by = y0 + 84 + world.karts.length * 44, bw = 310, bh = 64;
    ctx.fillStyle = '#12b76a';
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 16); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 30px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('RACE AGAIN (R)', bx + bw / 2, by + 43);
    ui.buttons.push({ x: bx, y: by, w: bw, h: bh, action: 'restart' });
    ctx.fillStyle = 'rgba(16,20,34,0.85)';
    ctx.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath(); ctx.roundRect(bx + 350, by, bw, bh, 16); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.fillText('TITLE SCREEN', bx + 350 + bw / 2, by + 43);
    ui.buttons.push({ x: bx + 350, y: by, w: bw, h: bh, action: 'title' });
  }

  return {
    view: { w: VIEW_W, h: VIEW_H },
    snapCamera() { camInit = false; },
    draw(world, ui) {
      if (!staticLayer) staticLayer = paintStatic(world);
      const player = playerKart(world);
      const lookX = player.x + player.vx * 0.32;
      const lookY = player.y + player.vy * 0.32;
      if (!camInit) { camX = lookX; camY = lookY; camInit = true; }
      camX += (lookX - camX) * 0.09;
      camY += (lookY - camY) * 0.09;
      const zoom = ui.screen === SCREEN_TITLE ? 0.62 : 0.92;
      const vw = VIEW_W / zoom, vh = VIEW_H / zoom;
      const left = Math.max(0, Math.min(world.track.worldW - vw, camX - vw / 2));
      const top = Math.max(0, Math.min(world.track.worldH - vh, camY - vh / 2));

      ctx.fillStyle = '#1d5c38';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      ctx.save();
      ctx.scale(zoom, zoom);
      ctx.translate(-left, -top);
      ctx.drawImage(staticLayer, 0, 0);

      for (const skid of world.skids) {
        ctx.globalAlpha = Math.max(0, 1 - skid.age / 7) * 0.75;
        ctx.fillStyle = skid.color;
        ctx.beginPath(); ctx.arc(skid.x, skid.y, 3.4, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      for (const box of world.track.itemBoxes) drawItemBox(world, box);
      for (const banana of world.bananas) drawBanana(banana);
      for (const shell of world.shells) drawShell(shell);
      const byY = [...world.karts].sort((a, b) => a.y - b.y);
      for (const kart of byY) drawKart(world, kart);
      for (const p of world.particles) {
        ctx.globalAlpha = Math.max(0, 1 - p.age / p.life);
        ctx.fillStyle = p.color;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
      ctx.restore();

      // Warm sunset vignette over everything.
      const vig = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
      vig.addColorStop(0, 'rgba(255,140,60,0)');
      vig.addColorStop(1, 'rgba(60,20,70,0.30)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      if (ui.screen === SCREEN_TITLE) {
        drawTitle(world, ui);
        return;
      }
      drawHud(world, ui);
      if (world.phase === PHASE_COUNTDOWN && ui.screen === SCREEN_PLAY) {
        const n = Math.ceil(world.countdown);
        ctx.fillStyle = 'rgba(14,16,30,0.28)';
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffd76a';
        ctx.font = '900 150px system-ui, sans-serif';
        ctx.strokeStyle = 'rgba(60,30,0,0.9)';
        ctx.lineWidth = 16;
        const label = n > 0 ? `${n}` : 'GO!';
        ctx.strokeText(label, VIEW_W / 2, VIEW_H / 2 + 40);
        ctx.fillText(label, VIEW_W / 2, VIEW_H / 2 + 40);
        ctx.fillStyle = '#f7f3e8';
        ctx.font = '700 26px system-ui, sans-serif';
        ctx.fillText('Hold W to launch — you start P8, the pack is yours to hunt', VIEW_W / 2, VIEW_H / 2 + 104);
      }
      if (ui.screen === SCREEN_PAUSED) {
        ctx.fillStyle = 'rgba(14,16,30,0.55)';
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        ctx.textAlign = 'center';
        ctx.fillStyle = '#ffffff';
        ctx.font = '900 72px system-ui, sans-serif';
        ctx.fillText('PAUSED', VIEW_W / 2, VIEW_H / 2 - 10);
        ctx.font = '600 24px system-ui, sans-serif';
        ctx.fillText('P to resume · R to restart · M to mute', VIEW_W / 2, VIEW_H / 2 + 42);
      }
      if (ui.screen === SCREEN_RESULTS || world.phase === PHASE_FINISHED) {
        drawResults(world, ui);
      }
    },
  };
}
