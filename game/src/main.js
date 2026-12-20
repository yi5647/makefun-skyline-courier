// Skyline Courier — a tiny original flight game.
// Chase view over procedural mountains: fly through every glowing ring,
// then bring the little courier plane back down onto the runway.
// Controls: Arrow keys / WASD steer, Shift / Control throttle, Space brake,
// Enter start / restart, M mute. Mouse drag also banks and pitches.

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';

let W = 0, H = 0, DPR = 1;
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
}
window.addEventListener('resize', resize); resize();

// ---------- deterministic terrain ----------
function terrainH(x, z) {
  const dRunway = Math.hypot(x, Math.max(0, Math.abs(z) - 260));
  const flat = Math.min(1, Math.max(0, (dRunway - 90) / 260));
  let h = 26 * Math.sin(x * 0.004 + 1.7) * Math.cos(z * 0.003 - 0.6)
        + 17 * Math.sin(x * 0.011 - z * 0.007)
        + 9 * Math.cos(z * 0.017 + x * 0.005);
  const ridge = Math.max(0, Math.sin(x * 0.0016 + z * 0.0011) - 0.25) * 150;
  return (h + ridge) * flat - 4 * (1 - flat);
}
const RUNWAY = { halfW: 16, halfL: 260 };
function onRunway(x, z) { return Math.abs(x) < RUNWAY.halfW && Math.abs(z) < RUNWAY.halfL; }

// Rings form a gentle circuit out over the valley and back.
const RING_DEFS = [
  [0, 95, -520], [260, 130, -980], [640, 165, -1250], [980, 140, -820],
  [1050, 115, -260], [760, 150, 260], [330, 120, 620], [0, 85, 520],
];

// ---------- state ----------
const S = {
  mode: 'title', // title | play | end
  x: 0, y: 70, z: 420, heading: Math.PI, speed: 62, throttle: 0.62,
  pitch: 0, roll: 0, vy: 0, ring: 0, score: 0, time: 150, t: 0,
  message: '', messageT: 0, result: '', muted: false, shake: 0,
};
function reset() {
  S.mode = 'play'; S.x = 0; S.y = 72; S.z = 430; S.heading = Math.PI;
  S.speed = 64; S.throttle = 0.62; S.pitch = 0; S.roll = 0; S.vy = 0;
  S.ring = 0; S.score = 0; S.time = 150; S.message = 'Fly through the gold ring!';
  S.messageT = 4; S.result = ''; S.shake = 0;
  announce('Takeoff. Fly through the gold ring.');
}
function announce(text) { if (statusEl) statusEl.textContent = text; }

// ---------- input ----------
const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
  if (e.code === 'Enter' && S.mode !== 'play') { reset(); startAudio(); }
  if (e.code === 'KeyM') S.muted = !S.muted;
});
window.addEventListener('keyup', (e) => keys.delete(e.code));
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; if (S.mode !== 'play') { reset(); startAudio(); } });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  S.rollTarget = Math.max(-1, Math.min(1, (e.clientX - drag.x) / 160));
  S.pitchTarget = Math.max(-1, Math.min(1, (drag.y - e.clientY) / 160));
});
window.addEventListener('pointerup', () => { drag = null; S.rollTarget = 0; S.pitchTarget = 0; });
S.rollTarget = 0; S.pitchTarget = 0;

// ---------- tiny engine hum (WebAudio, no assets) ----------
let audio = null, osc = null, gain = null;
function startAudio() {
  if (audio || SHOT) return;
  try {
    audio = new (window.AudioContext || window.webkitAudioContext)();
    osc = audio.createOscillator(); osc.type = 'sawtooth';
    const filter = audio.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 420;
    gain = audio.createGain(); gain.gain.value = 0.0;
    osc.connect(filter).connect(gain).connect(audio.destination); osc.start();
  } catch { audio = null; }
}
function beep(freq, dur = 0.16, vol = 0.12) {
  if (!audio || S.muted) return;
  const o = audio.createOscillator(), g = audio.createGain();
  o.type = 'sine'; o.frequency.value = freq;
  g.gain.setValueAtTime(vol, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
}

// ---------- simulation ----------
function step(dt) {
  S.t += dt;
  if (S.messageT > 0) S.messageT -= dt;
  if (S.mode !== 'play') return;
  const left = keys.has('ArrowLeft') || keys.has('KeyA');
  const right = keys.has('ArrowRight') || keys.has('KeyD');
  const up = keys.has('ArrowUp') || keys.has('KeyW');
  const down = keys.has('ArrowDown') || keys.has('KeyS');
  const rollIn = (right ? 1 : 0) - (left ? 1 : 0) + S.rollTarget;
  const pitchIn = (up ? 1 : 0) - (down ? 1 : 0) + S.pitchTarget;
  S.roll += (Math.max(-1, Math.min(1, rollIn)) - S.roll) * Math.min(1, dt * 4.5);
  S.pitch += (Math.max(-1, Math.min(1, pitchIn)) - S.pitch) * Math.min(1, dt * 3.5);
  if (keys.has('ShiftLeft') || keys.has('ShiftRight')) S.throttle = Math.min(1, S.throttle + dt * 0.55);
  if (keys.has('ControlLeft') || keys.has('ControlRight')) S.throttle = Math.max(0, S.throttle - dt * 0.55);
  const targetSpeed = 34 + S.throttle * 78 - S.pitch * 13;
  S.speed += (targetSpeed - S.speed) * Math.min(1, dt * 0.8);
  if (keys.has('Space')) S.speed = Math.max(26, S.speed - dt * 34);
  S.heading += S.roll * dt * (0.62 - Math.min(0.25, S.speed / 700));
  S.vy = S.pitch * (S.speed * 0.34) - Math.max(0, 46 - S.speed) * 0.55;
  S.x += Math.sin(S.heading) * S.speed * dt;
  S.z += Math.cos(S.heading) * S.speed * dt;
  S.y += S.vy * dt;
  S.y = Math.min(S.y, 420);
  S.time -= dt;
  if (S.time <= 0) return finish(false, 'Out of daylight. The parcels wait until tomorrow.');

  // Ring capture: close to the ring centre while roughly aligned.
  if (S.ring < RING_DEFS.length) {
    const [rx, ry, rz] = RING_DEFS[S.ring];
    const d = Math.hypot(S.x - rx, S.y - ry, S.z - rz);
    if (d < 34) {
      S.ring += 1; S.score += 250; S.time += 6; beep(880); setTimeout(() => beep(1320), 110);
      S.message = S.ring >= RING_DEFS.length
        ? 'All rings clear — land on the runway!'
        : `Ring ${S.ring}/${RING_DEFS.length}  +250  (+6s)`;
      S.messageT = 3.2; announce(S.message);
    }
  }
  const ground = terrainH(S.x, S.z);
  if (S.y <= ground + 3) {
    if (onRunway(S.x, S.z) && Math.abs(S.vy) < 16 && S.speed < 78) {
      const bonus = S.ring >= RING_DEFS.length ? 500 + Math.round(S.time) * 5 : 120;
      S.score += bonus;
      return finish(true, S.ring >= RING_DEFS.length
        ? `Textbook landing. Delivery complete, +${bonus}.`
        : `Down safe on the strip, +${bonus}. Rings still out there.`);
    }
    S.shake = 1; beep(90, 0.5, 0.2);
    return finish(false, 'That was terrain, not a runway. The courier walks home.');
  }
  if (osc && gain) {
    osc.frequency.value = 55 + S.throttle * 75 + S.speed * 0.25;
    gain.gain.value = S.muted ? 0 : 0.028 + S.throttle * 0.03;
  }
}
function finish(won, text) {
  S.mode = 'end'; S.result = text; S.won = won;
  if (gain) gain.gain.value = 0;
  announce(text);
}

// ---------- projection ----------
// Camera sits behind/above the plane, looking along heading.
function project(x, y, z) {
  const dx = x - S.x, dy = y - S.y, dz = z - S.z;
  const sin = Math.sin(S.heading), cos = Math.cos(S.heading);
  const fwd = dx * sin + dz * cos;          // ahead of the plane
  const side = dx * cos - dz * sin;         // to the right
  if (fwd < 6) return null;
  const f = Math.min(W, H) * 1.05;
  const horizon = H * 0.46 + S.pitch * H * 0.10;
  return {
    x: W / 2 + (side / fwd) * f + S.roll * -26,
    y: horizon - (dy / fwd) * f,
    d: fwd, s: f / fwd,
  };
}
function poly(points, fill) {
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
  ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
}

// ---------- scenery ----------
function drawSky() {
  const g = ctx.createLinearGradient(0, 0, 0, H * 0.62);
  g.addColorStop(0, '#274b7a'); g.addColorStop(0.55, '#7fb2d9'); g.addColorStop(1, '#f6d9a8');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H * 0.62);
  ctx.fillStyle = '#63904a'; ctx.fillRect(0, H * 0.62, W, H * 0.38);
  // sun, fixed in world direction so it swings as you turn
  const sunA = 2.35 - S.heading;
  const sx = W / 2 + Math.sin(sunA) * W * 0.42;
  const sy = H * 0.30 - Math.cos(sunA) * H * 0.05;
  const sg = ctx.createRadialGradient(sx, sy, 4, sx, sy, 130);
  sg.addColorStop(0, 'rgba(255,244,200,0.95)'); sg.addColorStop(0.25, 'rgba(255,214,140,0.55)');
  sg.addColorStop(1, 'rgba(255,214,140,0)');
  ctx.fillStyle = sg; ctx.beginPath(); ctx.arc(sx, sy, 130, 0, 7); ctx.fill();
  // drifting clouds: soft ellipses at fixed world spots
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  for (let i = 0; i < 26; i++) {
    const cx = ((i * 613) % 3600) - 1800, cz = ((i * 977) % 3600) - 1800;
    const p = project(cx, 300 + (i % 5) * 26, cz);
    if (!p || p.d > 2600) continue;
    const r = Math.max(6, p.s * 46);
    ctx.beginPath();
    ctx.ellipse(p.x, p.y, r * 1.9, r * 0.55, 0, 0, 7);
    ctx.ellipse(p.x + r * 0.8, p.y - r * 0.3, r * 1.1, r * 0.5, 0, 0, 7);
    ctx.fill();
  }
  // far mountain silhouette ring
  ctx.beginPath();
  for (let i = 0; i <= 48; i++) {
    const a = S.heading + (i / 48 - 0.5) * 1.9;
    const peak = 120 + 90 * Math.abs(Math.sin(a * 3.1 + 1.2)) + 40 * Math.sin(a * 7.7);
    const px = (i / 48) * W, py = H * 0.50 - peak * (H / 900) + S.pitch * H * 0.10;
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);
  }
  ctx.lineTo(W, H * 0.56); ctx.lineTo(0, H * 0.56); ctx.closePath();
  ctx.fillStyle = 'rgba(84,110,140,0.55)'; ctx.fill();
}

function groundColor(h, checker) {
  if (h > 95) return checker ? '#dfe7ee' : '#cdd9e4';       // snow
  if (h > 55) return checker ? '#7d7466' : '#6f6657';        // rock
  if (h > 18) return checker ? '#5d7d4a' : '#52703f';        // high meadow
  return checker ? '#6f9a52' : '#63904a';                    // valley grass
}
function drawGround() {
  const sin = Math.sin(S.heading), cos = Math.cos(S.heading);
  const rows = [];
  for (let d = 40; d <= 1500; d += d < 300 ? 45 : d < 800 ? 90 : 170) rows.push(d);
  const cols = [];
  for (let c = -8; c <= 8; c++) cols.push(c);
  const grid = rows.map((d) => cols.map((c) => {
    const side = c * (34 + d * 0.055);
    const x = S.x + sin * d + cos * side;
    const z = S.z + cos * d - sin * side;
    return { x, z, h: terrainH(x, z), p: project(x, terrainH(x, z), z) };
  }));
  for (let r = grid.length - 2; r >= 0; r--) {
    for (let c = 0; c < cols.length - 1; c++) {
      const a = grid[r][c], b = grid[r][c + 1], e = grid[r + 1][c + 1], f = grid[r + 1][c];
      if (!a.p || !b.p || !e.p || !f.p) continue;
      const h = (a.h + b.h + e.h + f.h) / 4;
      poly([a.p, b.p, e.p, f.p], groundColor(h, (r + c) % 2 === 0));
    }
  }
  drawRunway();
  drawTrees(sin, cos);
}
function drawRunway() {
  const corners = [
    [-RUNWAY.halfW, -RUNWAY.halfL], [RUNWAY.halfW, -RUNWAY.halfL],
    [RUNWAY.halfW, RUNWAY.halfL], [-RUNWAY.halfW, RUNWAY.halfL],
  ].map(([x, z]) => project(x, 0.5, z));
  if (corners.some((p) => !p)) return;
  poly(corners, '#3c4148');
  // centreline dashes + threshold bars
  ctx.fillStyle = '#f4f6f8';
  for (let z = -240; z <= 240; z += 48) {
    const a = project(-1.1, 0.7, z), b = project(1.1, 0.7, z);
    const c = project(1.1, 0.7, z + 22), d = project(-1.1, 0.7, z + 22);
    if (a && b && c && d) poly([a, b, c, d], '#f4f6f8');
  }
  for (const zEdge of [-252, 252]) {
    for (let i = -3; i <= 3; i++) {
      if (i === 0) continue;
      const a = project(i * 4 - 1.2, 0.7, zEdge), b = project(i * 4 + 1.2, 0.7, zEdge);
      const c = project(i * 4 + 1.2, 0.7, zEdge + (zEdge < 0 ? 18 : -18));
      const d = project(i * 4 - 1.2, 0.7, zEdge + (zEdge < 0 ? 18 : -18));
      if (a && b && c && d) poly([a, b, c, d], '#f4f6f8');
    }
  }
  // little hangar + windsock beside the strip
  const hp = project(52, 0, 120);
  if (hp && hp.d < 1400) {
    const s = hp.s;
    ctx.fillStyle = '#8a4f3a'; ctx.fillRect(hp.x - 16 * s, hp.y - 11 * s, 32 * s, 11 * s);
    ctx.fillStyle = '#6e3d2c';
    ctx.beginPath(); ctx.moveTo(hp.x - 18 * s, hp.y - 11 * s);
    ctx.lineTo(hp.x, hp.y - 19 * s); ctx.lineTo(hp.x + 18 * s, hp.y - 11 * s);
    ctx.closePath(); ctx.fill();
  }
}
function drawTrees(sin, cos) {
  for (let i = 0; i < 130; i++) {
    const x = ((i * 733) % 3200) - 1600, z = ((i * 1049) % 3200) - 1600;
    if (onRunway(x, z) || Math.abs(x) < 60) continue;
    const h = terrainH(x, z);
    if (h > 70) continue;
    const p = project(x, h, z);
    if (!p || p.d > 1150 || p.d < 30) continue;
    const s = p.s * (7 + (i % 4));
    ctx.fillStyle = '#4a3826'; ctx.fillRect(p.x - s * 0.08, p.y - s * 0.5, s * 0.16, s * 0.5);
    ctx.fillStyle = i % 3 ? '#2f5d33' : '#3a6e3c';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - s * 1.9); ctx.lineTo(p.x - s * 0.55, p.y - s * 0.4);
    ctx.lineTo(p.x + s * 0.55, p.y - s * 0.4); ctx.closePath(); ctx.fill();
  }
}

function drawRings() {
  if (S.mode === 'title') return;
  RING_DEFS.forEach(([rx, ry, rz], i) => {
    if (i < S.ring) return;
    const active = i === S.ring;
    const p = project(rx, ry, rz);
    if (!p) return;
    const r = Math.max(4, p.s * 30);
    const pulse = active ? 1 + Math.sin(S.t * 5) * 0.05 : 1;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, 7);
    ctx.lineWidth = Math.max(2, p.s * 3.2);
    ctx.strokeStyle = active ? '#ffd23e' : 'rgba(255,255,255,0.45)';
    ctx.stroke();
    ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, 7);
    ctx.lineWidth = Math.max(1, p.s * 1.1);
    ctx.strokeStyle = active ? '#fff3b0' : 'rgba(255,255,255,0.25)';
    ctx.stroke();
    if (active) {
      ctx.fillStyle = '#ffd23e';
      ctx.font = `700 ${Math.max(12, Math.min(22, p.s * 9))}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`${Math.round(p.d)} m`, p.x, p.y - r - 12);
    }
  });
  // guide arrow to the active ring when it is off-screen / behind
  if (S.mode === 'play' && S.ring < RING_DEFS.length) {
    const [rx, , rz] = RING_DEFS[S.ring];
    const want = Math.atan2(rx - S.x, rz - S.z);
    let diff = want - S.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 0.55) {
      const ax = W / 2 + Math.sign(diff) * Math.min(W * 0.36, Math.abs(diff) * W * 0.3);
      ctx.save(); ctx.translate(ax, H * 0.30); ctx.rotate(Math.sign(diff) * Math.PI / 2);
      ctx.fillStyle = '#ffd23e';
      ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(13, 12); ctx.lineTo(-13, 12);
      ctx.closePath(); ctx.fill(); ctx.restore();
    }
  }
}

// ---------- the plane (chase view) ----------
function drawPlane() {
  const cx = W / 2, cy = H * 0.72 + Math.sin(S.t * 2.1) * 3;
  const s = Math.min(W, H) / 620;
  ctx.save(); ctx.translate(cx, cy); ctx.rotate(S.roll * 0.55); ctx.scale(s, s);
  // tail fin
  ctx.fillStyle = '#c33d2e';
  ctx.beginPath(); ctx.moveTo(-6, -34); ctx.lineTo(4, -78); ctx.lineTo(20, -76);
  ctx.lineTo(14, -30); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2f4f6';
  ctx.beginPath(); ctx.moveTo(-2, -52); ctx.lineTo(7, -76); ctx.lineTo(15, -75);
  ctx.lineTo(10, -50); ctx.closePath(); ctx.fill();
  // wings
  const wingGrad = ctx.createLinearGradient(-190, 0, 190, 0);
  wingGrad.addColorStop(0, '#b9c6d4'); wingGrad.addColorStop(0.5, '#eef3f8');
  wingGrad.addColorStop(1, '#b9c6d4');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-196, 26); ctx.lineTo(-58, -2); ctx.lineTo(58, -2); ctx.lineTo(196, 26);
  ctx.lineTo(188, 40); ctx.lineTo(52, 16); ctx.lineTo(-52, 16); ctx.lineTo(-188, 40);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#c33d2e';
  ctx.fillRect(-196, 24, 34, 13); ctx.fillRect(162, 24, 34, 13);
  // tailplane
  ctx.fillStyle = '#d7e0ea';
  ctx.beginPath();
  ctx.moveTo(-74, 30); ctx.lineTo(-16, 14); ctx.lineTo(16, 14); ctx.lineTo(74, 30);
  ctx.lineTo(70, 40); ctx.lineTo(-70, 40); ctx.closePath(); ctx.fill();
  // fuselage
  const body = ctx.createLinearGradient(0, -60, 0, 46);
  body.addColorStop(0, '#ffffff'); body.addColorStop(0.7, '#dfe8f2'); body.addColorStop(1, '#aebfd2');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, -4, 27, 52, 0, 0, 7); ctx.fill();
  ctx.fillStyle = '#c33d2e'; ctx.fillRect(-27, 18, 54, 9);
  // canopy with a lit instrument glint
  const canopy = ctx.createLinearGradient(0, -52, 0, -8);
  canopy.addColorStop(0, '#9fd4ef'); canopy.addColorStop(1, '#2c5f83');
  ctx.fillStyle = canopy;
  ctx.beginPath(); ctx.ellipse(0, -30, 16, 24, 0, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath(); ctx.ellipse(-6, -40, 5, 10, -0.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#7dff9a'; ctx.fillRect(-9, -14, 4, 3); ctx.fillRect(2, -14, 4, 3);
  ctx.fillStyle = '#ffd23e'; ctx.fillRect(-3, -9, 6, 3);
  // propeller blur disc hint at the nose (seen edge-on from behind)
  ctx.fillStyle = 'rgba(240,246,252,0.35)';
  ctx.beginPath(); ctx.ellipse(0, -56, 30, 5, 0, 0, 7); ctx.fill();
  ctx.restore();
}

// ---------- HUD ----------
function panel(x, y, w, h) {
  ctx.fillStyle = 'rgba(8,18,32,0.55)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.stroke();
}
function drawHUD() {
  const headingDeg = ((S.heading * 180 / Math.PI) % 360 + 360) % 360;
  const knots = Math.round(S.speed * 1.94);
  const feet = Math.max(0, Math.round((S.y - terrainH(S.x, S.z)) * 3.28));
  ctx.textAlign = 'left'; ctx.fillStyle = '#eaf3fb';
  panel(16, 16, 196, 116);
  ctx.font = '700 12px system-ui, sans-serif'; ctx.fillStyle = '#9fc3e8';
  ctx.fillText('ALTITUDE AGL', 30, 38); ctx.fillText('AIRSPEED', 30, 82);
  ctx.font = '800 25px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(`${feet} ft`, 30, 66); ctx.fillText(`${knots} kt`, 30, 110);
  // throttle bar
  panel(16, 144, 196, 44);
  ctx.font = '700 12px system-ui, sans-serif'; ctx.fillStyle = '#9fc3e8';
  ctx.fillText('THROTTLE  Shift / Ctrl', 30, 164);
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(30, 172, 168, 8);
  ctx.fillStyle = '#ffd23e'; ctx.fillRect(30, 172, 168 * S.throttle, 8);
  // score / rings / time
  panel(W - 212, 16, 196, 116);
  ctx.textAlign = 'right';
  ctx.font = '700 12px system-ui, sans-serif'; ctx.fillStyle = '#9fc3e8';
  ctx.fillText('SCORE', W - 30, 38); ctx.fillText('RINGS', W - 30, 82); ctx.fillText('DAYLIGHT', W - 130, 38);
  ctx.font = '800 25px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(String(S.score), W - 30, 66);
  ctx.fillText(`${S.ring}/${RING_DEFS.length}`, W - 30, 110);
  ctx.fillStyle = S.time < 25 ? '#ff7a6b' : '#ffffff';
  ctx.fillText(`${Math.max(0, Math.ceil(S.time))}s`, W - 130, 66);
  // compass tape
  const cw = Math.min(420, W * 0.5), cx0 = W / 2 - cw / 2;
  panel(cx0, 16, cw, 46);
  ctx.textAlign = 'center'; ctx.font = '700 14px system-ui, sans-serif';
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((Math.round(headingDeg / 15) * 15 + d) % 360 + 360) % 360;
    const x = W / 2 + (d - (headingDeg % 15)) * (cw / 130);
    ctx.fillStyle = names[deg] ? '#ffd23e' : 'rgba(234,243,251,0.75)';
    ctx.fillText(names[deg] || String(deg).padStart(3, '0'), x, 38);
    ctx.fillRect(x - 1, 46, 2, 8);
  }
  ctx.fillStyle = '#ff5a4e';
  ctx.beginPath(); ctx.moveTo(W / 2 - 7, 62); ctx.lineTo(W / 2 + 7, 62);
  ctx.lineTo(W / 2, 50); ctx.closePath(); ctx.fill();
  ctx.font = '800 15px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(`HDG ${String(Math.round(headingDeg)).padStart(3, '0')}°`, W / 2, 82);
  // artificial horizon, bottom centre
  const hx = W / 2, hy = H - 64;
  ctx.save();
  ctx.beginPath(); ctx.arc(hx, hy, 42, 0, 7); ctx.clip();
  ctx.translate(hx, hy); ctx.rotate(-S.roll * 0.7); ctx.translate(0, S.pitch * 26);
  ctx.fillStyle = '#4a90c4'; ctx.fillRect(-60, -70, 120, 70);
  ctx.fillStyle = '#7a5a36'; ctx.fillRect(-60, 0, 120, 70);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(-60, -1, 120, 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(hx, hy, 42, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#ffd23e'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(hx - 26, hy); ctx.lineTo(hx - 8, hy);
  ctx.lineTo(hx, hy + 7); ctx.lineTo(hx + 8, hy); ctx.lineTo(hx + 26, hy); ctx.stroke();
  // Stall / terrain warnings, the two ways a courier day ends early.
  const warn = S.speed < 44 ? 'STALL — nose down, throttle up!'
    : feet < 90 && !onRunway(S.x, S.z) ? 'LOW — terrain ahead!'
    : '';
  if (warn && S.mode === 'play' && Math.floor(S.t * 2) % 2 === 0) {
    ctx.textAlign = 'center'; ctx.font = '900 24px system-ui, sans-serif';
    ctx.fillStyle = '#ff5a4e'; ctx.fillText(warn, W / 2, H * 0.62);
  }
  if (S.messageT > 0 && S.message) {
    ctx.textAlign = 'center';
    ctx.font = '800 26px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(8,18,32,0.45)';
    const tw = ctx.measureText(S.message).width + 44;
    ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, H * 0.16, tw, 46, 12); ctx.fill();
    ctx.fillStyle = '#ffe98a'; ctx.fillText(S.message, W / 2, H * 0.16 + 32);
  }
}

function drawTitle() {
  ctx.fillStyle = 'rgba(6,14,26,0.42)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.min(84, W * 0.09)}px system-ui, sans-serif`;
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 4;
  ctx.fillText('SKYLINE COURIER', W / 2, H * 0.30);
  ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
  ctx.font = '600 21px system-ui, sans-serif'; ctx.fillStyle = '#ffe98a';
  ctx.fillText('Thread 8 gold rings over the valley, then land on the strip.', W / 2, H * 0.30 + 44);
  ctx.font = '500 17px system-ui, sans-serif'; ctx.fillStyle = '#eaf3fb';
  ctx.fillText('Arrow keys / WASD — bank & pitch      Shift / Ctrl — throttle      Space — brake', W / 2, H * 0.30 + 86);
  ctx.fillText('Drag with the mouse to steer.  M mutes the engine.', W / 2, H * 0.30 + 114);
  const pulse = 0.75 + Math.sin(S.t * 4) * 0.25;
  ctx.font = '800 24px system-ui, sans-serif';
  ctx.fillStyle = `rgba(255,210,62,${pulse})`;
  ctx.fillText('Press ENTER to take off', W / 2, H * 0.30 + 168);
}
function drawEnd() {
  ctx.fillStyle = 'rgba(6,14,26,0.5)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center';
  ctx.font = `900 ${Math.min(64, W * 0.07)}px system-ui, sans-serif`;
  ctx.fillStyle = S.won ? '#8dff9e' : '#ff9a8a';
  ctx.fillText(S.won ? 'DELIVERY DONE' : 'FLIGHT OVER', W / 2, H * 0.34);
  ctx.font = '600 21px system-ui, sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText(S.result, W / 2, H * 0.34 + 46);
  ctx.font = '800 30px system-ui, sans-serif'; ctx.fillStyle = '#ffe98a';
  ctx.fillText(`Score ${S.score}   ·   Rings ${S.ring}/${RING_DEFS.length}`, W / 2, H * 0.34 + 98);
  ctx.font = '700 20px system-ui, sans-serif'; ctx.fillStyle = '#eaf3fb';
  ctx.fillText('Press ENTER to fly again', W / 2, H * 0.34 + 146);
}

// ---------- screenshot poses (real renders of this code) ----------
function applyShot() {
  if (!SHOT) return;
  S.t = 2.4;
  if (SHOT === 'title') { S.mode = 'title'; S.x = 0; S.y = 95; S.z = 430; S.heading = Math.PI; }
  if (SHOT === 'play') {
    S.mode = 'play'; S.x = 40; S.y = 112; S.z = -60; S.heading = Math.PI - 0.22;
    S.roll = -0.35; S.pitch = 0.18; S.speed = 88; S.throttle = 0.78;
    S.ring = 0; S.score = 0; S.time = 141; S.message = 'Fly through the gold ring!'; S.messageT = 3;
  }
  if (SHOT === 'ring') {
    S.mode = 'play'; S.x = 560; S.y = 158; S.z = -1080; S.heading = Math.atan2(640 - 560, -1250 + 1080);
    S.roll = 0.28; S.pitch = 0.05; S.speed = 96; S.throttle = 0.85;
    S.ring = 2; S.score = 500; S.time = 118; S.message = 'Ring 2/8  +250  (+6s)'; S.messageT = 3;
  }
  if (SHOT === 'land') {
    S.mode = 'play'; S.x = 6; S.y = 86; S.z = 560; S.heading = Math.PI;
    S.roll = 0.04; S.pitch = -0.22; S.speed = 58; S.throttle = 0.34;
    S.ring = 8; S.score = 2000; S.time = 64;
    S.message = 'All rings clear — land on the runway!'; S.messageT = 3;
  }
}
applyShot();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!SHOT) step(dt); else S.t += dt * 0.15;
  ctx.save();
  if (S.shake > 0) { ctx.translate((Math.random() - 0.5) * 14 * S.shake, (Math.random() - 0.5) * 10 * S.shake); S.shake -= dt * 2; }
  drawSky(); drawGround(); drawRings(); drawPlane();
  ctx.restore();
  if (S.mode === 'title') drawTitle();
  else { drawHUD(); if (S.mode === 'end') drawEnd(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
