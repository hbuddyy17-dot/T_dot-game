// T_dot — 움직임이 곧 선이 되는 플랫포머 (프로토타입)
(() => {
'use strict';

const T = TILE, VW = 960, VH = 540, TAU = Math.PI * 2, DT = 1 / 120;
const UI = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif';

// ---------- 튜닝 값 ----------
const GRAV = 2000, JUMP_V = 650, RUN = 250, ACC_G = 2400, ACC_A = 1900, FRIC = 2800, MAX_FALL = 900;
const COYOTE = 0.1, JBUF = 0.13, APEX_HANG = 0.55, TAP = 0.12;   // TAP: 이보다 짧게 누르면 '톡'(그냥 점프)
const PW = 20, PH = 22, PR = 11;            // 플레이어 판정 박스 / 반지름
const INK_MAX = 100, PEN_BASE = 10, INK_PER_PX = 0.1, INK_REGEN = 28, CAPTURE_INK = 30;
const LINE_LIFE = 9, MAX_LINES = 4;
const LOOP_MIN_AREA = 600;

const COL = {
  paper: '#f4efe4', grid: 'rgba(47,111,219,0.10)', grid2: 'rgba(47,111,219,0.18)',
  ink: '#1b1b2f', blue: '#2b59c3', blueSoft: 'rgba(43,89,195,0.55)',
  red: '#d94a2b', gold: '#e0a526', block: '#e3d7bd', hatch: 'rgba(27,27,47,0.14)',
  walker: '#ef8354', flyer: '#8e6bbf', note: '#fff3a6',
};

// ---------- 캔버스 ----------
const cvs = document.getElementById('game');
const ctx = cvs.getContext('2d');
let RS = 1;
function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const s = Math.min(window.innerWidth / VW, window.innerHeight / VH);
  cvs.style.width = Math.floor(VW * s) + 'px';
  cvs.style.height = Math.floor(VH * s) + 'px';
  cvs.width = Math.max(1, Math.floor(VW * s * dpr));
  cvs.height = Math.max(1, Math.floor(VH * s * dpr));
  RS = cvs.width / VW;
}
addEventListener('resize', resize);
resize();

// ---------- 입력 ----------
// 실제 입력(realKeys)과 시범 영상용 입력(demoKeys)을 분리하고, 게임 로직은 keys/pressed를 통해 읽는다
// 점프와 펜은 하나의 버튼(act)이다: 땅에서 톡 = 점프, 땅에서 꾹 = 선을 그으며 점프, 공중에서 누르기 = 선 긋기
const realKeys = { left: false, right: false, act: false };
const realPressed = { act: false, start: false, restart: false, menu: false, skip: false, replay: false };
let keys = realKeys, pressed = realPressed;
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'act', KeyZ: 'act', ArrowUp: 'act', KeyW: 'act', KeyJ: 'act',
  KeyX: 'act', KeyK: 'act', ShiftLeft: 'act', ShiftRight: 'act',
};
function press(k) {
  if (!realKeys[k] && k === 'act') realPressed.act = true;
  realKeys[k] = true;
}
addEventListener('keydown', (e) => {
  audioInit();
  if (state === 'title') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') sel = 'pc';
    if (e.code === 'ArrowRight' || e.code === 'KeyD') sel = 'mobile';
  }
  if (state === 'stages') {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') stageSel = Math.max(0, stageSel - 1);
    if (e.code === 'ArrowRight' || e.code === 'KeyD') stageSel = Math.min(LEVELS.length - 1, stageSel + 1);
  }
  if (e.code === 'Escape') realPressed.menu = true;
  if (e.code === 'Enter') realPressed.skip = true;
  if (e.code === 'KeyH') realPressed.replay = true;
  const k = KEYMAP[e.code];
  if (k) { press(k); e.preventDefault(); }
  if (e.code === 'Enter' || e.code === 'Space') realPressed.start = true;
  if (e.code === 'KeyR') realPressed.restart = true;
});
addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code];
  if (k) { realKeys[k] = false; e.preventDefault(); }
});
addEventListener('blur', () => { for (const k in realKeys) realKeys[k] = false; });

// ---------- 기기 선택 (PC / 모바일) ----------
const touchEl = document.getElementById('touch');
const detected = (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) ? 'mobile' : 'pc';
let device = detected;
try { const v = localStorage.getItem('tdot.device'); if (v === 'pc' || v === 'mobile') device = v; } catch (e) { /* 저장소 없음 */ }
let sel = device;                 // 시작 화면에서 현재 고른 카드
let isTouch = device === 'mobile';
function setDevice(d) {
  device = sel = d; isTouch = d === 'mobile';
  try { localStorage.setItem('tdot.device', d); } catch (e) { /* 저장 못 해도 진행 */ }
}
const CARDS = [
  { id: 'pc', x: VW / 2 - 290, y: 262, w: 270, h: 150, name: 'PC', sub: '키보드로 조작' },
  { id: 'mobile', x: VW / 2 + 20, y: 262, w: 270, h: 150, name: '모바일', sub: '화면 터치 버튼으로 조작' },
];
const cardAt = (q) => CARDS.find((c) => q.x >= c.x && q.x <= c.x + c.w && q.y >= c.y && q.y <= c.y + c.h);
// 기기별 조작 표기 (표지판, 안내문에 사용)
function txt(str) {
  const m = isTouch ? { MOVE: '◀▶', JUMP: '▲', PEN: '▲ 버튼을' } : { MOVE: '←→', JUMP: 'Space', PEN: 'Space를' };
  return str.replace(/\{MOVE\}/g, m.MOVE).replace(/\{JUMP\}/g, m.JUMP).replace(/\{PEN를\}/g, m.PEN);
}
let tap = null;
function toCanvas(e) {
  const r = cvs.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * VW) / r.width, y: ((e.clientY - r.top) * VH) / r.height };
}
document.getElementById('menuBtn').addEventListener('pointerdown', (e) => { e.preventDefault(); realPressed.menu = true; });
touchEl.querySelectorAll('.tb').forEach((b) => {
  const k = b.dataset.k;
  const down = (e) => { e.preventDefault(); audioInit(); press(k); b.classList.add('act'); };
  const up = (e) => { e.preventDefault(); realKeys[k] = false; b.classList.remove('act'); };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('pointerleave', up);
});
cvs.addEventListener('pointerdown', (e) => { audioInit(); tap = toCanvas(e); });
cvs.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  if (state === 'stages') {
    const c = stageCardAt(toCanvas(e));
    if (c) stageSel = c.i;
    cvs.style.cursor = c && unlocked(c.i) ? 'pointer' : '';
    return;
  }
  if (state !== 'title') return;
  const c = cardAt(toCanvas(e));
  if (c) sel = c.id;
  cvs.style.cursor = c ? 'pointer' : '';
});

// ---------- 사운드 (WebAudio 합성) ----------
let AC = null;
function audioInit() {
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    else if (AC.state === 'suspended') AC.resume();
  } catch (e) { /* 소리 없이 진행 */ }
}
function tone(f, dur, type = 'square', vol = 0.06, f2 = null, delay = 0) {
  if (!AC) return;
  const t = AC.currentTime + delay;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(AC.destination);
  o.start(t); o.stop(t + dur + 0.02);
}
const SFX = {
  jump: () => tone(420, 0.12, 'square', 0.04, 760),
  dot: () => tone(1250, 0.06, 'sine', 0.06, 1700),
  pen: () => tone(300, 0.05, 'triangle', 0.05, 520),
  solid: () => tone(520, 0.09, 'triangle', 0.07, 260),
  perch: () => tone(660, 0.08, 'triangle', 0.07, 900),
  capture: () => { tone(880, 0.12, 'sine', 0.08, 1760); tone(1320, 0.22, 'sine', 0.06, 2200, 0.1); },
  hurt: () => tone(220, 0.25, 'sawtooth', 0.06, 80),
  check: () => { tone(660, 0.08, 'sine', 0.07); tone(990, 0.14, 'sine', 0.07, null, 0.08); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'square', 0.05, null, i * 0.12)),
  fizzle: () => tone(300, 0.15, 'sine', 0.04, 150),
};

// ---------- 기하 유틸 ----------
function segInter(p1, p2, p3, p4) {
  const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
  if (Math.abs(d) < 1e-9) return null;
  const ua = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
  const ub = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
  if (ua > 0 && ua < 1 && ub > 0 && ub < 1) return { x: p1.x + ua * (p2.x - p1.x), y: p1.y + ua * (p2.y - p1.y) };
  return null;
}
function polyArea(P) {
  let a = 0;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += (P[j].x + P[i].x) * (P[j].y - P[i].y);
  return Math.abs(a / 2);
}
function pip(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const a = P[i], b = P[j];
    if ((a.y > y) !== (b.y > y) && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}
function enclosed(P, e) {
  const top = e.y - e.h, cy = e.y - e.h / 2, hw = e.w / 2 - 3;
  if (pip(P, e.x, cy)) return true;
  let n = 0;
  if (pip(P, e.x - hw, top + 3)) n++;
  if (pip(P, e.x + hw, top + 3)) n++;
  if (pip(P, e.x - hw, e.y - 3)) n++;
  if (pip(P, e.x + hw, e.y - 3)) n++;
  return n >= 2;
}
function segRect(a, b, r) {
  const inR = (q) => q.x >= r.x0 && q.x <= r.x1 && q.y >= r.y0 && q.y <= r.y1;
  if (inR(a) || inR(b)) return true;
  const c = [{ x: r.x0, y: r.y0 }, { x: r.x1, y: r.y0 }, { x: r.x1, y: r.y1 }, { x: r.x0, y: r.y1 }];
  for (let i = 0; i < 4; i++) if (segInter(a, b, c[i], c[(i + 1) % 4])) return true;
  return false;
}
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
function hash(x, y) {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

// ---------- 월드 ----------
let grid, LW, LH;
function isSolid(tx, ty) {
  if (tx < 0 || tx >= LW) return true;
  if (ty < 0 || ty >= LH) return false;
  const v = grid[ty][tx];
  return v === 1 || v === 4;
}
function tileAt(tx, ty) {
  if (tx < 0 || tx >= LW || ty < 0 || ty >= LH) return 0;
  return grid[ty][tx];
}

let state = 'title', stateT = 0, time = 0, shake = 0, deadMsg = '';
let p, lines, stroke, loops, enemies, dots, parts, checkpoints, goal, signs, cam, stats, respawn, ink, hp, toast, gates;
let curStage = 0;

// ---------- 진행 상황 (튜토리얼 → 스테이지 해금) ----------
// cleared: 깬 스테이지 중 가장 높은 번호(-1 = 아직 튜토리얼도 안 깸), best: 스테이지별 최고 기록(초)
let progress = { cleared: -1, best: {} };
try {
  const v = JSON.parse(localStorage.getItem('tdot.progress') || 'null');
  if (v && typeof v.cleared === 'number') progress = { cleared: v.cleared, best: v.best || {} };
} catch (e) { /* 저장소 없음 */ }
function saveProgress() { try { localStorage.setItem('tdot.progress', JSON.stringify(progress)); } catch (e) { /* 저장 못 해도 진행 */ } }
const unlocked = (i) => i === 0 || progress.cleared >= i - 1;
let stageSel = 1, firstClear = false;

function newGame(i = curStage) {
  curStage = i;
  const L = buildLevel(i);
  grid = L.grid; LW = L.W; LH = L.H;
  gates = L.gates.map((g) => ({ ...g }));
  enemies = L.enemies.map((e) => ({ ...e, alive: true, t: Math.random() * 6, vy: 0, flipCD: 0, onGround: false }));
  dots = L.dots.map((d) => ({ ...d, taken: false, t: Math.random() * 6 }));
  checkpoints = L.checkpoints.map((c) => ({ ...c, on: false }));
  goal = L.goal; signs = L.signs;
  respawn = { ...L.start };
  stats = { dots: 0, total: dots.length, caps: 0, enemies: enemies.length, deaths: 0, time: 0 };
  hp = 3; parts = []; toast = null;
  tut = { seen: new Set(), active: null, cur: null, t: 0 };
  spawnPlayer();
  cam = { x: clamp(p.x - VW * 0.42, 0, LW * T - VW), y: clamp(p.y - VH * 0.6, 0, LH * T - VH) };
}

function spawnPlayer() {
  p = { x: respawn.x, y: respawn.y, vx: 0, vy: 0, onGround: true, gType: 'tile', face: 1,
        coyote: 0, sx: 1, sy: 1, inv: 0, justJumped: false };
  lines = []; stroke = null; loops = []; ink = INK_MAX;
}

function say(text, dur = 1.6) { toast = { text, t: dur }; }

// ---------- 파티클 ----------
function burst(x, y, color, n, speed = 220) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, s = speed * (0.3 + Math.random() * 0.7);
    parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 80, life: 0.5 + Math.random() * 0.4, max: 0.9, color, size: 2 + Math.random() * 3, g: 700 });
  }
}
function puff(x, y, n) {
  for (let i = 0; i < n; i++) {
    parts.push({ x: x + (Math.random() - 0.5) * 14, y, vx: (Math.random() - 0.5) * 120, vy: -Math.random() * 60, life: 0.35, max: 0.35, color: 'rgba(27,27,47,0.35)', size: 2 + Math.random() * 2, g: 0 });
  }
}
function seekers(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    parts.push({ x, y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, life: 1.4, max: 1.4, color: COL.blue, size: 4, seek: true });
  }
}
function updateParts(dt) {
  for (const q of parts) {
    q.life -= dt;
    if (q.seek && p) {
      const tx = p.x, ty = p.y - PR;
      q.vx += (tx - q.x) * 14 * dt; q.vy += (ty - q.y) * 14 * dt;
      q.vx *= 0.94; q.vy *= 0.94;
      if (Math.hypot(tx - q.x, ty - q.y) < 12) q.life = 0;
    } else q.vy += (q.g || 0) * dt;
    q.x += q.vx * dt; q.y += q.vy * dt;
  }
  parts = parts.filter((q) => q.life > 0);
}

// ---------- 선(굳은 잉크) ----------
function eachSeg(fn) {
  for (const ln of lines) {
    const P = ln.pts;
    for (let i = 0; i < P.length - 1; i++) fn(P[i], P[i + 1], ln);
    if (ln.pad) fn(ln.pad[0], ln.pad[1], ln);   // 공중에서 떼며 생긴 받침
  }
}
// x 위치에서 [y-up, y+down] 범위 안의 설 수 있는 선 높이 (가장 가까운 것)
// 모든 잉크는 밟을 수 있다: 발 폭(x±FOOT) 안에 들어온 선분의 가장 높은 점이 디딤 높이.
// 그래서 세로선이면 그 꼭대기에, 가파른 선이면 비탈을 따라 설 수 있다.
const FOOT = 10;   // 몸 폭(PW/2)과 같다
function segTop(a, b, x) {
  const x0 = x - FOOT, x1 = x + FOOT;
  const mn = Math.min(a.x, b.x), mx = Math.max(a.x, b.x);
  if (mx < x0 || mn > x1) return null;
  if (mx - mn < 0.001) return Math.min(a.y, b.y);
  const yAt = (q) => a.y + ((q - a.x) / (b.x - a.x)) * (b.y - a.y);
  return Math.min(yAt(Math.max(x0, mn)), yAt(Math.min(x1, mx)));
}
// 발 폭 안에 이어져 들어온 선 조각(run)마다 가장 높은 점 하나만 디딤 후보가 된다.
// (세로선을 이루는 짧은 선분들을 하나씩 밟고 '엘리베이터'처럼 올라가지 않게)
function eachTop(x, fn) {
  for (const ln of lines) {
    const P = ln.pts;
    let run = null;
    for (let i = 0; i < P.length - 1; i++) {
      const sy = segTop(P[i], P[i + 1], x);
      if (sy === null) { if (run !== null) fn(run); run = null; continue; }
      run = run === null ? sy : Math.min(run, sy);
    }
    if (run !== null) fn(run);
    if (ln.pad) { const sy = segTop(ln.pad[0], ln.pad[1], x); if (sy !== null) fn(sy); }
  }
}
// x 위치에서 [y-up, y+down] 범위 안의 디딤 높이 중 가장 높은 것
function lineSupport(x, y, up, down) {
  let best = null;
  eachTop(x, (sy) => {
    if (sy < y - up || sy > y + down) return;
    if (best === null || sy < best) best = sy;
  });
  return best;
}
function dissolve(ln) {
  const Q = ln.pad ? ln.pts.concat(ln.pad) : ln.pts;
  for (let i = 0; i < Q.length; i += 3) {
    const q = Q[i];
    parts.push({ x: q.x, y: q.y, vx: (Math.random() - 0.5) * 40, vy: 20 + Math.random() * 40, life: 0.6, max: 0.6, color: COL.blueSoft, size: 3, g: 200 });
  }
}

// ---------- 플레이어 ----------
function land(type) {
  if (!p.onGround && p.vy > 350) { p.sx = 1.3; p.sy = 0.72; puff(p.x, p.y, 4); }
  p.vy = 0; p.onGround = true; p.gType = type;
}
function tileSupport() {
  if (Math.abs(p.y - Math.round(p.y / T) * T) > 0.6) return false;
  const ty = Math.round(p.y / T);
  return isSolid(Math.floor((p.x - PW / 2 + 1) / T), ty) || isSolid(Math.floor((p.x + PW / 2 - 1) / T), ty);
}
function collideX() {
  const ty0 = Math.floor((p.y - PH) / T), ty1 = Math.floor((p.y - 0.01) / T);
  if (p.vx > 0) {
    const tx = Math.floor((p.x + PW / 2) / T);
    for (let ty = ty0; ty <= ty1; ty++) if (isSolid(tx, ty)) { p.x = tx * T - PW / 2 - 0.001; p.vx = 0; return; }
  } else if (p.vx < 0) {
    const tx = Math.floor((p.x - PW / 2) / T);
    for (let ty = ty0; ty <= ty1; ty++) if (isSolid(tx, ty)) { p.x = (tx + 1) * T + PW / 2 + 0.001; p.vx = 0; return; }
  }
}
function collideY() {
  const tx0 = Math.floor((p.x - PW / 2 + 0.001) / T), tx1 = Math.floor((p.x + PW / 2 - 0.001) / T);
  if (p.vy > 0) {
    const ty = Math.floor(p.y / T);
    for (let tx = tx0; tx <= tx1; tx++) if (isSolid(tx, ty)) { p.y = ty * T; land('tile'); return; }
  } else if (p.vy < 0) {
    const ty = Math.floor((p.y - PH) / T);
    for (let tx = tx0; tx <= tx1; tx++) if (isSolid(tx, ty)) { p.y = (ty + 1) * T + PH; p.vy = 0; return; }
  }
}
function groundFollow() {
  const onTile = tileSupport();
  if (p.gType === 'tile' && onTile) {
    const ls = lineSupport(p.x, p.y, 8, 0);
    if (ls !== null && ls < p.y - 0.5) { p.y = ls; p.gType = 'line'; }
    return;
  }
  const ls = lineSupport(p.x, p.y, 8, 8);
  if (ls !== null) {
    p.y = ls; p.gType = 'line';
    const ty = Math.floor((p.y - 1) / T);
    if (isSolid(Math.floor((p.x - PW / 2 + 1) / T), ty) || isSolid(Math.floor((p.x + PW / 2 - 1) / T), ty)) {
      p.y = ty * T; p.gType = 'tile';
    }
    return;
  }
  if (onTile) { p.gType = 'tile'; return; }
  p.onGround = false; p.vy = 0;
}
// 점프 꼭대기 근처에서 발보다 살짝 위(14px 이내)에 선이 있으면 그 위로 올려 준다.
// (공중 발판은 점프 최고 높이에 생기므로, 이게 없으면 떨어진 뒤 다시 못 올라간다)
const ASSIST = 14;
function ledgeAssist() {
  if (p.vy < -150 || p.vy > 260) return;
  const ls = lineSupport(p.x, p.y, ASSIST, 0);
  if (ls !== null && ls < p.y - 0.5) { p.y = ls; land('line'); }
}
function landLines(prevY) {
  let best = null;
  eachTop(p.x, (sy) => {
    if (prevY <= sy + 0.5 && p.y >= sy && (best === null || sy < best)) best = sy;
  });
  if (best !== null) { p.y = best; land('line'); }
}

function updatePlayer(dt) {
  const dir = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (dir) {
    const turning = p.vx !== 0 && Math.sign(p.vx) !== dir;
    p.vx += dir * (p.onGround ? ACC_G : ACC_A) * (turning ? 1.6 : 1) * dt;
    if (Math.abs(p.vx) > RUN) p.vx = Math.sign(p.vx) * Math.max(RUN, Math.abs(p.vx) - FRIC * dt);
    p.face = dir;
  } else {
    const f = (p.onGround ? FRIC : 500) * dt;
    p.vx = Math.abs(p.vx) <= f ? 0 : p.vx - Math.sign(p.vx) * f;
  }

  // 점프: 땅(또는 코요테 타임)에서 버튼을 누르면 항상 같은 높이로 뛴다
  p.justJumped = false;
  p.coyote = p.onGround ? COYOTE : p.coyote - dt;
  let doJump = pressed.act && p.coyote > 0 && !stroke;
  // 착지 직전에 누른 경우(점프 버퍼): 공중에서 시작된 짧은 선을 취소하고 점프로 처리
  if (!doJump && stroke && stroke.air && stroke.age < JBUF && p.onGround && stroke.len < 24) { cancelStroke(); doJump = true; }
  if (doJump) {
    p.takeoff = { x: p.x, y: p.y };
    p.vy = -JUMP_V; p.onGround = false; p.coyote = 0; p.justJumped = true;
    p.sx = 0.75; p.sy = 1.3; SFX.jump(); puff(p.x, p.y, 3);
  }

  if (!p.onGround) {
    let g = GRAV;
    if (Math.abs(p.vy) < 90 && keys.act) g *= APEX_HANG;
    p.vy = Math.min(p.vy + g * dt, MAX_FALL);
  }

  p.x += p.vx * dt;
  collideX();

  const prevY = p.y;
  if (p.onGround) groundFollow();
  else {
    p.y += p.vy * dt;
    collideY();
    if (!p.onGround && p.vy >= 0) landLines(prevY);
    if (!p.onGround) ledgeAssist();
  }

  // 찌그러짐/늘어남
  if (!p.onGround) { const s = 1 + Math.min(Math.abs(p.vy) / 4000, 0.15); p.sy += (s - p.sy) * 0.2; p.sx += (1 / s - p.sx) * 0.2; }
  p.sx += (1 - p.sx) * Math.min(1, dt * 12);
  p.sy += (1 - p.sy) * Math.min(1, dt * 12);

  if (p.inv > 0) p.inv -= dt;
  if (p.onGround && p.gType === 'tile' && !stroke) ink = Math.min(INK_MAX, ink + INK_REGEN * dt);

  // 가시
  const tx0 = Math.floor((p.x - PW / 2) / T), tx1 = Math.floor((p.x + PW / 2) / T);
  const ty0 = Math.floor((p.y - PH) / T), ty1 = Math.floor((p.y - 0.5) / T);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const v = tileAt(tx, ty), inX = p.x + PW / 2 > tx * T + 3 && p.x - PW / 2 < tx * T + T - 3;
    if (v === 2 && inX && p.y > ty * T + T - 14) hurt(tx * T + T / 2, true);
    if (v === 3 && inX && p.y - PH < ty * T + 14) { hurt(tx * T + T / 2); if (p.vy < 0) p.vy = 200; }
  }
}

function hurt(fromX, spike = false) {
  if (p.inv > 0 || state !== 'play') return;
  hp--; p.inv = 1.3; shake = 0.25; SFX.hurt();
  const d = Math.sign(p.x - fromX) || -p.face;
  p.vx = d * 280; p.vy = spike ? -560 : -420; p.onGround = false;
  if (stroke) { stroke = null; say('펜을 놓쳤다!', 1); }
  burst(p.x, p.y - PR, COL.red, 10);
  if (hp <= 0) die('잉크가 다 번졌다…');
}
function die(msg) {
  state = 'dead'; stateT = 0; stats.deaths++; deadMsg = msg; stroke = null;
  burst(p.x, Math.min(p.y, LH * T) - PR, COL.ink, 18, 300);
}

// ---------- 펜 ----------
function candidatePoly() {
  // 지금 펜을 떼면 닫히는 다각형 (유효하지 않으면 null)
  if (!stroke || stroke.pts.length < 4 || stroke.len < 60) return null;
  const P = stroke.pts.concat([{ x: p.x, y: p.y }]);
  const chord = dist(P[0], P[P.length - 1]);
  const closed = (stroke.startGrounded && p.onGround) || chord <= stroke.len * 0.4;
  if (!closed || polyArea(P) < LOOP_MIN_AREA) return null;
  return P;
}
function enemiesIn(P) {
  let minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
  for (const q of P) { minx = Math.min(minx, q.x); maxx = Math.max(maxx, q.x); miny = Math.min(miny, q.y); maxy = Math.max(maxy, q.y); }
  return enemies.filter((e) => e.alive && e.x > minx - 20 && e.x < maxx + 20 && e.y > miny - 10 && e.y - e.h < maxy + 10 && enclosed(P, e));
}
function makeLoop(P, caught) {
  for (const e of caught) {
    e.alive = false; stats.caps++;
    burst(e.x, e.y - e.h / 2, e.type === 'walker' ? COL.walker : COL.flyer, 16, 260);
    seekers(e.x, e.y - e.h / 2, 8);
  }
  for (const d of dots) if (!d.taken && pip(P, d.x, d.y)) takeDot(d);
  loops.push({ pts: P, t: 0 });
  ink = Math.min(INK_MAX, ink + CAPTURE_INK * caught.length);
  shake = 0.15; SFX.capture();
  say(caught.length > 1 ? `${caught.length}마리 한꺼번에 포획!` : '포획!', 1.1);
}
function cancelStroke() { ink = Math.min(INK_MAX, ink + stroke.spent); stroke = null; }
function updatePen() {
  if (!stroke && keys.act && p.justJumped) {
    // 땅에서 누름 → 점프와 함께 '대기 중' 선 시작. TAP보다 오래 누르고 있으면 선으로 확정, 톡 떼면 취소(그냥 점프)
    if (ink >= PEN_BASE) {
      ink -= PEN_BASE;
      stroke = { pts: [{ ...p.takeoff }], len: 0, spent: PEN_BASE, startGrounded: true, gold: 0, age: 0, pending: true, air: false };
    }
  } else if (!stroke && pressed.act && !p.onGround) {
    // 공중에서 누름 → 그 자리부터 선 긋기 (톡 누르면 발밑에 작은 발판)
    if (ink >= PEN_BASE) {
      ink -= PEN_BASE;
      stroke = { pts: [{ x: p.x, y: p.y }], len: 0, spent: PEN_BASE, startGrounded: false, gold: 0, age: 0, pending: false, air: true };
      SFX.pen();
    } else { SFX.fizzle(); say('잉크가 부족해요', 0.9); }
  }
  if (!stroke) return;
  stroke.age += DT;
  if (!keys.act) {
    if (stroke.pending) { cancelStroke(); return; }   // 톡: 선 없이 점프만
    releaseStroke(); return;
  }
  if (stroke.pending && stroke.age >= TAP) { stroke.pending = false; SFX.pen(); }

  const P = stroke.pts, last = P[P.length - 1];
  const d = Math.hypot(p.x - last.x, p.y - last.y);
  if (d >= 4) {
    const np = { x: p.x, y: p.y };
    // 궤적이 스스로 교차하면 그 고리 안의 적을 즉시 포획
    for (let i = 0; i < P.length - 3; i++) {
      const I = segInter(last, np, P[i], P[i + 1]);
      if (!I) continue;
      const poly = [I].concat(P.slice(i + 1));
      if (polyArea(poly) < LOOP_MIN_AREA) continue;
      const caught = enemiesIn(poly);
      if (caught.length) { ink = Math.max(0, ink - d * INK_PER_PX); makeLoop(poly, caught); stroke = null; return; }
    }
    P.push(np); stroke.len += d; ink -= d * INK_PER_PX; stroke.spent += d * INK_PER_PX;
    if (ink <= 0) { ink = 0; releaseStroke(); return; }
  }
  const cand = candidatePoly();
  stroke.gold = cand ? enemiesIn(cand).length : 0;
}
// 뾰족하게 솟은 선(제자리 점프로 그린 세로선 등)의 꼭대기에는 작은 받침을 달아 준다.
// 그래야 바늘 끝 같은 꼭대기에도 올라가 설 수 있다.
function peakCap(P) {
  let t = P[0];
  for (const q of P) if (q.y < t.y) t = q;
  for (const q of P) if (q.y < t.y + 24 && Math.abs(q.x - t.x) > 10) return undefined;
  return [{ x: t.x - 16, y: t.y }, { x: t.x + 16, y: t.y }];
}
function releaseStroke() {
  const s = stroke; stroke = null;
  const P = s.pts, last = P[P.length - 1];
  const cand = (() => { stroke = s; const c = candidatePoly(); stroke = null; return c; })();
  if (cand) {
    const caught = enemiesIn(cand);
    if (caught.length) { makeLoop(cand, caught); return; }
  }
  if (Math.hypot(p.x - last.x, p.y - last.y) > 0.5) P.push({ x: p.x, y: p.y });
  if (!p.onGround && p.vy > -160) {
    // 공중에서 떼면 펜촉 받침이 생겨 그 자리에 선다
    var pad = [{ x: p.x - 16, y: p.y }, { x: p.x + 16, y: p.y }];
    p.vx = 0; land('line'); p.sx = 1.25; p.sy = 0.8; SFX.perch();
  } else if (s.len < 10) { stroke = s; cancelStroke(); SFX.fizzle(); return; }
  else { SFX.solid(); pad = peakCap(P); }
  lines.push({ pts: P, pad, life: LINE_LIFE });
  while (lines.length > MAX_LINES) dissolve(lines.shift());
}

// ---------- 적 ----------
function updateEnemies(dt) {
  const pb = { x0: p.x - PW / 2 + 3, x1: p.x + PW / 2 - 3, y0: p.y - PH + 3, y1: p.y - 2 };
  for (const e of enemies) {
    if (!e.alive) continue;
    e.t += dt;
    if (e.type === 'walker') {
      e.vy = Math.min(e.vy + GRAV * dt, MAX_FALL);
      const dir = Math.sign(e.vx);
      const nx = e.x + e.vx * dt;
      const front = nx + dir * e.w / 2;
      const ftx = Math.floor(front / T);
      const wall = isSolid(ftx, Math.floor((e.y - 2) / T)) || isSolid(ftx, Math.floor((e.y - e.h) / T)) || tileAt(ftx, Math.floor((e.y - 2) / T)) === 2;
      const ground = isSolid(ftx, Math.floor((e.y + 2) / T));
      let blocked = false;
      e.flipCD -= dt;
      if (e.flipCD <= 0) {
        const fx = e.x + dir * e.w / 2;
        const r = { x0: Math.min(fx, front) - 1, x1: Math.max(fx, front) + 1, y0: e.y - e.h, y1: e.y - 4 };
        eachSeg((a, b) => { if (!blocked && segRect(a, b, r)) blocked = true; });
      }
      if (wall || (e.onGround && !ground) || blocked) {
        e.vx = -e.vx; e.flipCD = 0.3;
        if (blocked) puff(front, e.y - e.h / 2, 3);
      } else e.x = nx;
      e.y += e.vy * dt;
      const ty = Math.floor(e.y / T);
      if (e.vy > 0 && isSolid(Math.floor(e.x / T), ty)) { e.y = ty * T; e.vy = 0; e.onGround = true; }
    } else {
      e.x = e.x0 + Math.sin(e.t * 1.3) * e.range;
      e.y = e.y0 + Math.sin(e.t * 2.9) * 12;
      e.vx = Math.cos(e.t * 1.3);
    }
    if (state === 'play' && e.x + e.w / 2 - 3 > pb.x0 && e.x - e.w / 2 + 3 < pb.x1 && e.y - 2 > pb.y0 && e.y - e.h + 3 < pb.y1) hurt(e.x);
  }
}

// ---------- 수집물 / 체크포인트 / 골 ----------
function takeDot(d) {
  d.taken = true; stats.dots++; ink = Math.min(INK_MAX, ink + 6); SFX.dot();
  burst(d.x, d.y, COL.ink, 5, 120);
}
function updateWorld(dt) {
  for (const d of dots) {
    d.t += dt;
    if (!d.taken && Math.hypot(p.x - d.x, p.y - PR - d.y) < 20) takeDot(d);
  }
  for (const c of checkpoints) {
    if (!c.on && Math.abs(p.x - c.x) < 40 && Math.abs(p.y - c.y) < 64) {
      for (const o of checkpoints) if (o.x < c.x) o.on = true;
      c.on = true; respawn = { x: c.x, y: c.y }; ink = INK_MAX; SFX.check(); say('체크포인트!', 1);
    }
  }
  for (const ln of lines) ln.life -= dt;
  for (const ln of lines) if (ln.life <= 0) dissolve(ln);
  lines = lines.filter((ln) => ln.life > 0);
  for (const lp of loops) lp.t += dt;
  loops = loops.filter((lp) => lp.t < 0.7);
  for (const gt of gates) {
    if (gt.open || stats.caps < gt.need) continue;
    gt.open = true;
    for (let y = gt.y0; y <= gt.y1; y++) { grid[y][gt.x] = 0; if (y % 2 === 0) burst(gt.x * T + T / 2, y * T + T / 2, COL.ink, 3, 160); }
    SFX.check(); shake = 0.2; say('잉크 자물쇠가 풀렸어요!', 1.6);
  }
  if (!demoMode && Math.hypot(p.x - goal.x, p.y - PR - (goal.y - 40)) < 40) {
    state = 'clear'; stateT = 0; SFX.win(); burst(goal.x, goal.y - 40, COL.gold, 40, 360);
    firstClear = progress.cleared < curStage;
    if (firstClear) progress.cleared = curStage;
    const b = progress.best[curStage];
    if (!b || stats.time < b) progress.best[curStage] = Math.round(stats.time * 10) / 10;
    saveProgress();
  }
  if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
}

function updateCamera(dt) {
  const tx = p.x - VW * 0.42 + p.face * 30;
  const ty = p.y - VH * 0.6;
  cam.x += (tx - cam.x) * Math.min(1, dt * 6);
  cam.y += (ty - cam.y) * Math.min(1, dt * 5);
  cam.x = clamp(cam.x, 0, LW * T - VW);
  cam.y = clamp(cam.y, 0, LH * T - VH);
}

// ---------- 튜토리얼: 구간에 도착 → 설명 → 시범 → 따라 하기 ----------
// 시범은 녹화가 아니라 실제 게임 물리를 스크립트 입력으로 돌린 것이다.
// 시작 전에 게임 상태를 통째로 저장해 두고, 끝나면 그대로 되돌린다.
const TX = (t) => t * T + T / 2;
let tut = null, demoMode = false, demo = null, snap = null, tutorialsOn = true, bannerBox = null;
const demoKeys = { left: false, right: false, act: false };
const demoPressed = { act: false, start: false, restart: false, menu: false, skip: false, replay: false };
function dk(k, v) { if (v && !demoKeys[k] && k === 'act') demoPressed.act = true; demoKeys[k] = v; }
const apex = () => !p.onGround && p.vy > -40;
const onTile = () => p.onGround && p.gType === 'tile';
function placeP(x, y) { Object.assign(p, { x, y, vx: 0, vy: 0, onGround: true, gType: 'tile', face: 1, inv: 0, sx: 1, sy: 1 }); stroke = null; }
function noEnemies() { for (const e of enemies) e.alive = false; }
const markY0 = () => { demo.y0 = p.y; };
const fallingBack = () => p.vy > 0 && p.y >= demo.y0 - 4;

const TAP_S = 0.06;   // 시범에서 '톡' 누르는 시간
const ZONES = [
  {
    id: 'wall', title: '벽 오르기: 공중에 서기',
    body: ['{PEN를} 꾹 누르고 있으면, 뛰어오르며 지나온 길이 선이 돼요.', '꼭대기에서 떼면 그 선 위에 그대로 서요.', '선 위에서 톡 누르면 점프! 벽을 넘어요.'],
    hint: '꾹 → 꼭대기에서 떼기 → 톡 눌러 점프',
    trigger: () => p.x > TX(18), endX: TX(41),
    setup: () => { noEnemies(); placeP(TX(22), 512); },
    steps: [
      { k: {}, min: 0.6, say: '벽이 높아서 그냥은 못 올라가요' },
      { k: { act: 1 }, min: 0.1, until: apex, say: '꾹! 선을 그으며 뛰어올라요' },
      { k: {}, min: 0.8, say: '꼭대기에서 떼기! 선 위에 섰어요' },
      { k: { right: 1, act: 1 }, max: TAP_S, say: '톡! 점프해서 벽 위로' },
      { k: { right: 1 }, until: onTile, max: 2, say: '톡! 점프해서 벽 위로' },
      { k: { right: 1 }, min: 0.3, say: '성공!' },
    ],
    done: () => onTile() && p.y <= 352 && p.x > 25 * T,
  },
  {
    id: 'pit', title: '구덩이 건너기: 디딤돌 만들기',
    body: ['구덩이 끝에서 꾹 눌러 뛰어요.', '떨어지는 중에 떼면, 그 높이에 디딤돌이 생겨요.', '디딤돌 위에서 또 꾹 → 떨어지다가 떼기를 반복해요.'],
    hint: '꾹 → 떨어지다가 떼기 → 또 꾹!',
    trigger: () => p.x > TX(37) && p.y <= 353, endX: TX(57),
    setup: () => { noEnemies(); placeP(TX(39), 352); },
    steps: [
      { k: {}, min: 0.5, say: '구덩이가 너무 넓어요' },
      { k: { right: 1 }, until: () => p.x > TX(40) + 4, max: 1, say: '구덩이 끝까지 달려가서…' },
      { k: { right: 1, act: 1 }, min: 0.15, start: markY0, until: fallingBack, max: 1.5, say: '꾹! 뛰어올랐다가…' },
      { k: {}, min: 0.8, say: '떨어지다가 떼기! 디딤돌 위에 섰어요' },
      { k: { right: 1, act: 1 }, min: 0.15, start: markY0, until: () => fallingBack() || onTile(), max: 1.5, say: '디딤돌에서 한 번 더 꾹!' },
      { k: { right: 1 }, until: onTile, max: 2, say: '떼고 건너편에 착지!' },
      { k: { right: 1 }, min: 0.3, say: '성공!' },
    ],
    done: () => p.x > 50 * T && onTile(),
  },
  {
    id: 'capture', title: '적 가두기: 밟지 말고 감싸기',
    body: ['이 게임에선 적을 밟아도 소용없어요.', '적 앞에서 꾹 눌러 뛰어넘고 착지하면, 선과 땅이 적을 감싸요.', '선이 금색으로 바뀌었을 때 떼면 포획!'],
    hint: '적 앞에서 꾹 → 넘어서 착지 → 금색이면 떼기',
    trigger: () => p.x > TX(54), endX: TX(72),
    setup: () => {
      const w = enemies[0];
      for (const e of enemies) if (e !== w) e.alive = false;
      Object.assign(w, { alive: true, x: TX(64), y: 352, vx: -55, vy: 0, flipCD: 0, onGround: true });
      placeP(TX(57), 352);
    },
    steps: [
      { k: {}, min: 0.6, say: '적이 다가와요' },
      { k: { right: 1 }, until: () => enemies[0].x - p.x < 80, max: 3, say: '적에게 다가가서…' },
      { k: { right: 1, act: 1 }, min: 0.2, until: () => p.onGround, max: 2, say: '꾹! 적을 뛰어넘어요' },
      { k: { act: 1 }, min: 0.35, say: '착지! 선이 금색이 됐죠?' },
      { k: {}, min: 1.0, say: '떼면 포획!' },
    ],
    done: () => !enemies[0].alive,
  },
  {
    id: 'climb', title: '높은 벽: 톡 톡, 두 번 누르기',
    body: ['톡 눌러 점프하고, 공중에서 한 번 더 톡!', '그 자리에 작은 발판이 생겨서 바로 설 수 있어요.', '두 번 반복하면 계단처럼 올라가요.'],
    hint: '톡(점프) → 꼭대기에서 또 톡(발판) → 반복',
    trigger: () => p.x > TX(99) && p.y <= 353, endX: TX(112),
    setup: () => { noEnemies(); placeP(TX(102), 352); },
    steps: [
      { k: {}, min: 0.6, say: '이번엔 벽이 훨씬 높아요' },
      { k: { act: 1 }, max: TAP_S, say: '톡! 점프하고' },
      { k: {}, until: apex, max: 1, say: '톡! 점프하고' },
      { k: { act: 1 }, max: TAP_S, say: '꼭대기에서 또 톡 → 발판!' },
      { k: {}, min: 0.5, say: '꼭대기에서 또 톡 → 발판!' },
      { k: { act: 1 }, max: TAP_S, say: '한 번 더: 톡!' },
      { k: {}, until: apex, max: 1, say: '한 번 더: 톡!' },
      { k: { act: 1 }, max: TAP_S, say: '또 톡 → 2층 발판!' },
      { k: {}, min: 0.5, say: '또 톡 → 2층 발판!' },
      { k: { right: 1, act: 1 }, max: TAP_S, say: '톡! 벽 위로' },
      { k: { right: 1 }, until: onTile, max: 2, say: '톡! 벽 위로' },
      { k: { right: 1 }, min: 0.3, say: '성공!' },
    ],
    done: () => onTile() && p.y <= 129,
  },
];
const INTRO_TIME = 3.4;

function startIntro(z) { tut.cur = z; tut.t = 0; state = 'intro'; }
function startDemo(z) {
  snap = structuredClone({ p, lines, stroke, loops, enemies, dots, checkpoints, respawn, ink, hp, stats, cam, toast });
  demoMode = true;
  demo = { z, i: 0, st: 0, started: false, end: 0, y0: 0, ok: false };
  parts = []; lines = []; loops = []; ink = INK_MAX; toast = null;
  for (const k in demoKeys) demoKeys[k] = false;
  z.setup();
  cam.x = clamp(p.x - VW * 0.42 + 30, 0, LW * T - VW);
  cam.y = clamp(p.y - VH * 0.6, 0, LH * T - VH);
  state = 'demo';
}
function endDemo() {
  const z = demo.z;
  z.ok = demo.ok;
  ({ p, lines, stroke, loops, enemies, dots, checkpoints, respawn, ink, hp, stats, cam, toast } = snap);
  snap = null; demo = null; demoMode = false; parts = [];
  tut.active = z; state = 'play';
  say('이제 직접 해보세요!', 1.8);
}
function demoTick(dt) {
  const steps = demo.z.steps, s = steps[demo.i];
  if (!s) {
    if (demo.end === 0) { demo.ok = demo.z.done(); for (const k in demoKeys) dk(k, false); }
    demo.end += dt;
    return demo.end > 0.7;
  }
  if (!demo.started) {
    demo.started = true; demo.st = 0;
    if (s.start) s.start();
    for (const k of ['left', 'right', 'act']) dk(k, !!s.k[k]);
  }
  demo.st += dt;
  if ((demo.st >= (s.min || 0) && (!s.until || s.until())) || demo.st >= (s.max || 4)) { demo.i++; demo.started = false; }
  return false;
}
function demoCaption() {
  const steps = demo.z.steps;
  return steps[Math.min(demo.i, steps.length - 1)].say;
}
function checkTutorials() {
  if (!tutorialsOn) return;
  const a = tut.active;
  if (a) {
    if (a.done()) { tut.active = null; say('잘했어요!', 1.4); SFX.check(); return; }
    if (p.x > a.endX) tut.active = null;
    if (realPressed.replay || (tap && bannerBox && tap.x >= bannerBox.x && tap.x <= bannerBox.x + bannerBox.w && tap.y >= bannerBox.y && tap.y <= bannerBox.y + bannerBox.h)) {
      startDemo(a); return;
    }
  }
  for (const z of ZONES) {
    if (!tut.seen.has(z.id) && z.trigger()) {
      tut.seen.add(z.id); tut.active = null;
      if (z.done()) continue;   // 이미 해낸 구간이면 건너뜀
      startIntro(z); return;
    }
  }
}
function simulate(dt) {
  updatePlayer(dt);
  updatePen();
  updateEnemies(dt);
  updateWorld(dt);
  updateParts(dt);
  updateCamera(dt);
}

// ---------- 스테이지 선택 ----------
function startStage(i) {
  newGame(i); state = 'play'; stateT = 0;
  if (i > 0) say(`${LEVELS[i].name} · ${LEVELS[i].sub}`, 1.8);
}
function openStages(selI) {
  state = 'stages'; stroke = null; toast = null;
  if (selI === undefined) { selI = 0; for (let i = 0; i < LEVELS.length; i++) if (unlocked(i)) selI = i; }
  stageSel = selI;
}
const SCARD_W = 166, SCARD_H = 238, SCARD_GAP = 16;
function stageCards() {
  const n = LEVELS.length, total = n * SCARD_W + (n - 1) * SCARD_GAP, x0 = (VW - total) / 2;
  return LEVELS.map((L, i) => ({ i, x: x0 + i * (SCARD_W + SCARD_GAP), y: 170, w: SCARD_W, h: SCARD_H }));
}
const BACK_BTN = { x: 20, y: 20, w: 120, h: 40 };
const inBox = (q, b) => q.x >= b.x && q.x <= b.x + b.w && q.y >= b.y && q.y <= b.y + b.h;
const stageCardAt = (q) => stageCards().find((c) => q.x >= c.x && q.x <= c.x + c.w && q.y >= c.y && q.y <= c.y + c.h);
// 스테이지 카드에 들어갈 미니 지도 (처음 한 번만 그려 둔다)
const thumbs = [];
function stageThumb(i) {
  if (thumbs[i]) return thumbs[i];
  const L = buildLevel(i), s = 2, c = document.createElement('canvas');
  c.width = L.W * s; c.height = L.H * s;
  const g = c.getContext('2d');
  for (let y = 0; y < L.H; y++) for (let x = 0; x < L.W; x++) {
    const v = L.grid[y][x];
    if (!v) continue;
    g.fillStyle = v === 1 ? COL.ink : v === 4 ? COL.blue : COL.red;
    g.fillRect(x * s, y * s, s, s);
  }
  g.fillStyle = COL.gold; g.fillRect(L.goal.x / T * s - 3, L.goal.y / T * s - 8, 6, 8);
  g.fillStyle = COL.blue; g.beginPath(); g.arc(L.start.x / T * s, L.start.y / T * s - 3, 3, 0, TAU); g.fill();
  return (thumbs[i] = c);
}

// ---------- 메인 업데이트 ----------
function update(dt) {
  time += dt;
  if (shake > 0) shake -= dt;
  if (state === 'title') {
    let pick = null;
    if (tap) { const c = cardAt(tap); if (c) pick = c.id; }
    else if (pressed.start) pick = sel;
    if (pick) {
      setDevice(pick); cvs.style.cursor = '';
      if (progress.cleared < 0) startStage(0); else openStages();
    }
  } else if (state === 'stages') {
    let pick = null;
    if (tap && inBox(tap, BACK_BTN)) pressed.menu = true;
    else if (tap) { const c = stageCardAt(tap); if (c) { stageSel = c.i; pick = c.i; } }
    else if (pressed.start) pick = stageSel;
    if (pressed.menu) { state = 'title'; sel = device; }
    else if (pick !== null) {
      if (unlocked(pick)) { startStage(pick); cvs.style.cursor = ''; }
      else { say('앞 스테이지를 먼저 깨야 열려요', 1.4); SFX.hurt(); }
    }
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
  } else if (pressed.menu) {
    if (demo) endDemo();
    stroke = null;
    if (progress.cleared >= 0) openStages(); else { state = 'title'; sel = device; }
  } else if (state === 'intro') {
    tut.t += dt;
    if (tut.t > INTRO_TIME || realPressed.skip || tap) startDemo(tut.cur);
  } else if (state === 'demo') {
    if (realPressed.skip || tap) endDemo();
    else {
      keys = demoKeys; pressed = demoPressed;
      const finished = demoTick(dt);
      if (!finished) simulate(dt);
      for (const k in demoPressed) demoPressed[k] = false;
      keys = realKeys; pressed = realPressed;
      if (finished || p.y > LH * T + 80) endDemo();
    }
  } else if (state === 'play') {
    stats.time += dt;
    if (pressed.restart) { spawnPlayer(); say('다시!', 0.8); }
    simulate(dt);
    if (p.y > LH * T + 80 && state === 'play') { hp--; die('떨어졌다!'); }
    if (state === 'play' && curStage === 0) checkTutorials();
  } else if (state === 'dead') {
    stateT += dt;
    updateParts(dt);
    for (const lp of loops) lp.t += dt;
    if (stateT > 1.1) {
      if (hp <= 0) hp = 3;
      spawnPlayer(); state = 'play';
    }
  } else if (state === 'clear') {
    stateT += dt;
    updateParts(dt);
    if (stateT > 1 && (pressed.start || tap)) {
      if (curStage === 0 || curStage + 1 >= LEVELS.length) openStages(curStage === 0 ? 1 : curStage);
      else startStage(curStage + 1);
    }
  }
  for (const k in pressed) pressed[k] = false;
  tap = null;
  touchEl.classList.toggle('on', isTouch && (state === 'play' || state === 'dead' || state === 'clear'));
}

// ---------- 그리기 ----------
function path(P, ox = 0, oy = 0) {
  ctx.beginPath();
  ctx.moveTo(P[0].x + ox, P[0].y + oy);
  for (let i = 1; i < P.length; i++) ctx.lineTo(P[i].x + ox, P[i].y + oy);
}
function drawGrid(cx, cy) {
  ctx.lineWidth = 1;
  for (const [step, col] of [[T / 2, COL.grid], [T * 4, COL.grid2]]) {
    ctx.strokeStyle = col;
    ctx.beginPath();
    for (let x = -((cx % step) + step) % step; x < VW; x += step) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, VH); }
    for (let y = -((cy % step) + step) % step; y < VH; y += step) { ctx.moveTo(0, y + 0.5); ctx.lineTo(VW, y + 0.5); }
    ctx.stroke();
  }
  // 공책 여백선
  const mx = 64 - cx * 0.2;
  ctx.strokeStyle = 'rgba(217,74,43,0.25)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(mx, 0); ctx.lineTo(mx, VH); ctx.stroke();
}
function vj(x, y) { return { x: x * T + (hash(x, y) - 0.5) * 3.5, y: y * T + (hash(y + 999, x) - 0.5) * 3.5 }; }
function drawTiles(cx, cy) {
  const tx0 = Math.max(0, Math.floor(cx / T)), tx1 = Math.min(LW - 1, Math.floor((cx + VW) / T));
  const ty0 = Math.max(0, Math.floor(cy / T)), ty1 = Math.min(LH - 1, Math.floor((cy + VH) / T));
  ctx.fillStyle = COL.block;
  ctx.beginPath();
  for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) if (grid[y][x] === 1) ctx.rect(x * T - 0.5, y * T - 0.5, T + 1, T + 1);
  ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = COL.hatch; ctx.lineWidth = 1.5; ctx.beginPath();
  for (let k = Math.floor((cx + cy) / 10) * 10 - 10; k < cx + cy + VW + VH + 10; k += 10) {
    ctx.moveTo(k - cy, cy); ctx.lineTo(k - cy - VH - 10, cy + VH + 10);
  }
  ctx.stroke(); ctx.restore();

  ctx.strokeStyle = COL.ink; ctx.lineWidth = 3; ctx.lineCap = 'round'; ctx.beginPath();
  const edge = (ax, ay, bx, by) => { const a = vj(ax, ay), b = vj(bx, by); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); };
  for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
    if (grid[y][x] !== 1) continue;
    if (y > 0 && !isSolid(x, y - 1)) edge(x, y, x + 1, y);
    if (y < LH - 1 && !isSolid(x, y + 1)) edge(x, y + 1, x + 1, y + 1);
    if (!isSolid(x - 1, y)) edge(x, y, x, y + 1);
    if (!isSolid(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
  }
  ctx.stroke();

  // 가시
  ctx.fillStyle = COL.red; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2; ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
    if (grid[y][x] !== 2) continue;
    const by = y * T + T;
    for (let i = 0; i < 3; i++) {
      const bx = x * T + 2 + i * 9.3;
      ctx.moveTo(bx, by); ctx.lineTo(bx + 4.6, by - 16 - hash(x, i) * 4); ctx.lineTo(bx + 9.3, by); ctx.closePath();
    }
  }
  // 천장 가시 (아래를 향한다)
  for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
    if (grid[y][x] !== 3) continue;
    const by = y * T;
    for (let i = 0; i < 3; i++) {
      const bx = x * T + 2 + i * 9.3;
      ctx.moveTo(bx, by); ctx.lineTo(bx + 4.6, by + 16 + hash(x, i + 5) * 4); ctx.lineTo(bx + 9.3, by); ctx.closePath();
    }
  }
  ctx.fill(); ctx.stroke();

  // 잉크 자물쇠 문: 적을 N마리 잡으면 열린다
  for (const gt of gates) {
    if (gt.open) continue;
    const x = gt.x * T, y0 = gt.y0 * T, h = (gt.y1 - gt.y0 + 1) * T;
    if (x + T < cx - 4 || x > cx + VW + 4) continue;
    ctx.fillStyle = '#2b3570'; ctx.fillRect(x + 3, y0, T - 6, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 2; ctx.beginPath();
    for (let k = y0 + 8; k < y0 + h; k += 16) { ctx.moveTo(x + 5, k); ctx.lineTo(x + T - 5, k + 8); }
    ctx.stroke();
    ctx.strokeStyle = COL.ink; ctx.lineWidth = 3; ctx.strokeRect(x + 3, y0, T - 6, h);
    const left = Math.max(0, gt.need - stats.caps);
    const ly = clamp(p.y - 40, y0 + 30, y0 + h - 30), lx = x + T / 2;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(lx, ly - 14, 9, Math.PI, 0); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(lx - 15, ly - 14, 30, 26, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.font = `800 15px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(left), lx, ly);
    ctx.font = `700 12px ${UI}`; ctx.fillStyle = '#fff';
    ctx.fillText('잡기', lx, ly + 26);
    ctx.textBaseline = 'alphabetic';
  }
}
function drawSign(s) {
  ctx.font = `600 15px ${UI}`;
  s = { ...s, lines: s.lines.map(txt) };
  const w = Math.max(...s.lines.map((l) => ctx.measureText(l).width)) + 28, h = s.lines.length * 21 + 18;
  const x = s.x - w / 2, y = s.y - s.lift - h;
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x, y + h); ctx.stroke();
  ctx.save(); ctx.translate(s.x, y + h / 2); ctx.rotate((hash(s.x, 3) - 0.5) * 0.04); ctx.translate(-s.x, -(y + h / 2));
  ctx.fillStyle = 'rgba(27,27,47,0.12)'; ctx.fillRect(x + 4, y + 5, w, h);
  ctx.fillStyle = COL.note; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(224,165,38,0.35)'; ctx.fillRect(x + w / 2 - 22, y - 7, 44, 14);
  ctx.fillStyle = COL.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  s.lines.forEach((l, i) => ctx.fillText(l, s.x, y + 11 + i * 21));
  ctx.restore();
}
function drawCheckpoint(c) {
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x, c.y - 48); ctx.stroke();
  const wave = Math.sin(time * 6) * 3;
  ctx.fillStyle = c.on ? COL.red : '#fff';
  ctx.beginPath(); ctx.moveTo(c.x, c.y - 48); ctx.quadraticCurveTo(c.x + 14, c.y - 44 + wave, c.x + 26, c.y - 40); ctx.lineTo(c.x, c.y - 30); ctx.closePath();
  ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
}
function drawGoal() {
  const x = goal.x, y = goal.y - 40;
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(224,165,38,0.18)'; ctx.beginPath(); ctx.arc(0, 0, 36, 0, TAU); ctx.fill();
  ctx.rotate(time * 0.8);
  ctx.setLineDash([10, 8]); ctx.strokeStyle = COL.gold; ctx.lineWidth = 4;
  ctx.beginPath(); ctx.arc(0, 0, 34, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
  ctx.rotate(-time * 1.6);
  ctx.fillStyle = COL.gold; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5; ctx.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 9 : 20, a = (i / 10) * TAU - Math.PI / 2; ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = COL.ink; ctx.font = `700 16px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('도착', x, goal.y - 86);
}
function drawDots() {
  for (const d of dots) {
    if (d.taken) continue;
    const y = d.y + Math.sin(d.t * 3) * 3;
    ctx.strokeStyle = 'rgba(27,27,47,0.3)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(d.x, y, 8 + Math.sin(d.t * 4) * 1.5, 0, TAU); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(d.x, y, 4.5, 0, TAU); ctx.fill();
  }
}
function drawLines() {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const ln of lines) {
    const a = ln.life < 2 ? (Math.floor(ln.life * 8) % 2 ? 0.35 : 0.9) : 1;
    ctx.globalAlpha = a;
    path(ln.pts, 2, 5); ctx.strokeStyle = 'rgba(27,27,47,0.18)'; ctx.lineWidth = 6; ctx.stroke();
    if (ln.pad) { path(ln.pad, 2, 5); ctx.stroke(); }
    path(ln.pts, 0, 2.5); ctx.strokeStyle = COL.blue; ctx.lineWidth = 5; ctx.stroke();
    if (ln.pad) { path(ln.pad, 0, 3); ctx.lineWidth = 7; ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  for (const lp of loops) {
    const k = 1 - lp.t / 0.7;
    path(lp.pts); ctx.closePath();
    ctx.fillStyle = `rgba(224,165,38,${0.35 * k})`; ctx.fill();
    ctx.strokeStyle = `rgba(224,165,38,${k})`; ctx.lineWidth = 5 + (1 - k) * 8; ctx.stroke();
  }
  if (stroke && !stroke.pending) {
    const P = stroke.pts.concat([{ x: p.x, y: p.y }]);
    const gold = stroke.gold > 0;
    if (gold) {
      path(P); ctx.closePath(); ctx.fillStyle = 'rgba(224,165,38,0.18)'; ctx.fill();
      ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(224,165,38,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(P[P.length - 1].x, P[P.length - 1].y + 2); ctx.lineTo(P[0].x, P[0].y + 2); ctx.stroke();
    }
    ctx.setLineDash([9, 6]); ctx.lineDashOffset = -time * 60;
    path(P, 0, 2.5); ctx.strokeStyle = gold ? COL.gold : COL.blueSoft; ctx.lineWidth = 4; ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
  }
}
function drawWalker(e) {
  const dir = Math.sign(e.vx) || 1, bob = Math.abs(Math.sin(e.t * 10)) * 2;
  ctx.save(); ctx.translate(e.x, e.y);
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
  ctx.beginPath();
  const st = Math.sin(e.t * 10) * 4;
  ctx.moveTo(-6, -4); ctx.lineTo(-6 + st, 0); ctx.moveTo(6, -4); ctx.lineTo(6 - st, 0); ctx.stroke();
  ctx.fillStyle = COL.walker;
  ctx.beginPath(); ctx.ellipse(0, -e.h / 2 - 2 - bob, e.w / 2, e.h / 2, 0, 0, TAU); ctx.fill(); ctx.stroke();
  const ey = -e.h / 2 - 5 - bob;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(dir * 3 - 4, ey, 3.6, 0, TAU); ctx.arc(dir * 3 + 4, ey, 3.6, 0, TAU); ctx.fill();
  ctx.fillStyle = COL.ink;
  ctx.beginPath(); ctx.arc(dir * 4.5 - 4, ey + 0.5, 1.8, 0, TAU); ctx.arc(dir * 4.5 + 4, ey + 0.5, 1.8, 0, TAU); ctx.fill();
  ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(dir * 3 - 8, ey - 6); ctx.lineTo(dir * 3 - 1, ey - 3.5); ctx.moveTo(dir * 3 + 8, ey - 6); ctx.lineTo(dir * 3 + 1, ey - 3.5); ctx.stroke();
  ctx.restore();
}
function drawFlyer(e) {
  const dir = e.vx >= 0 ? 1 : -1, flap = Math.sin(e.t * 18);
  ctx.save(); ctx.translate(e.x, e.y - e.h / 2);
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.2; ctx.lineJoin = 'round';
  ctx.fillStyle = '#c9b6e8';
  for (const s of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(s * 4, -2); ctx.lineTo(s * 18, -8 - flap * 8); ctx.lineTo(s * 13, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  ctx.fillStyle = COL.flyer;
  ctx.beginPath(); ctx.ellipse(0, 0, 9, 10, 0, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(dir * 3, -2, 3.4, 0, TAU); ctx.fill();
  ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(dir * 4.2, -2, 1.7, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawEnemies() {
  for (const e of enemies) {
    if (!e.alive) continue;
    if (stroke && stroke.gold) {
      const cand = candidatePoly();
      if (cand && enclosed(cand, e)) { ctx.save(); ctx.translate((Math.random() - 0.5) * 3, 0); (e.type === 'walker' ? drawWalker : drawFlyer)(e); ctx.restore(); continue; }
    }
    (e.type === 'walker' ? drawWalker : drawFlyer)(e);
  }
}
function drawPlayer() {
  if (!demoMode && p.inv > 0 && Math.floor(p.inv * 20) % 2 === 0) return;
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.sx, p.sy);
  if (stroke && !stroke.pending) { // 펜촉
    ctx.fillStyle = COL.blue; ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(4, -2); ctx.lineTo(0, 5); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(0, -PR, PR, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.arc(-4, -PR - 5, 3.2, 0, TAU); ctx.fill();
  const lx = p.face * 3.2, look = clamp(p.vy / 600, -1, 1) * 1.5;
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.ellipse(lx - 3.6, -PR - 1 + look, 2.6, 3.4, 0, 0, TAU); ctx.ellipse(lx + 3.6, -PR - 1 + look, 2.6, 3.4, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = COL.ink;
  ctx.beginPath(); ctx.arc(lx - 3.6 + p.face, -PR - 0.5 + look, 1.4, 0, TAU); ctx.arc(lx + 3.6 + p.face, -PR - 0.5 + look, 1.4, 0, TAU); ctx.fill();
  ctx.restore();
}
function drawParts() {
  for (const q of parts) {
    ctx.globalAlpha = clamp(q.life / q.max, 0, 1);
    ctx.fillStyle = q.color; ctx.beginPath(); ctx.arc(q.x, q.y, q.size, 0, TAU); ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function heart(x, y, s, full) {
  ctx.beginPath();
  ctx.moveTo(x, y + s * 0.3);
  ctx.bezierCurveTo(x, y, x - s * 0.5, y, x - s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x - s * 0.5, y + s * 0.6, x, y + s * 0.78, x, y + s);
  ctx.bezierCurveTo(x, y + s * 0.78, x + s * 0.5, y + s * 0.6, x + s * 0.5, y + s * 0.3);
  ctx.bezierCurveTo(x + s * 0.5, y, x, y, x, y + s * 0.3);
  if (full) { ctx.fillStyle = COL.red; ctx.fill(); }
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5; ctx.stroke();
}
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }
function drawHUD() {
  ctx.fillStyle = 'rgba(244,239,228,0.9)'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(14, 14, 372, 58, 10); ctx.fill(); ctx.stroke();
  for (let i = 0; i < 3; i++) heart(38 + i * 30, 28, 22, i < hp);
  // 잉크 바
  ctx.fillStyle = COL.ink; ctx.font = `700 14px ${UI}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('잉크', 140, 34);
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2;
  ctx.strokeRect(176, 27, 120, 14);
  ctx.fillStyle = ink < PEN_BASE ? COL.red : COL.blue; ctx.fillRect(178, 29, 116 * (ink / INK_MAX), 10);
  ctx.fillStyle = 'rgba(27,27,47,0.5)'; ctx.fillRect(178 + 116 * (PEN_BASE / INK_MAX), 27, 1.5, 14);
  ctx.fillStyle = COL.ink; ctx.font = `600 13px ${UI}`;
  ctx.fillText(`● ${stats.dots}/${stats.total}   포획 ${stats.caps}/${stats.enemies}`, 140, 58);
  ctx.textAlign = 'right'; ctx.fillText(fmtTime(stats.time), 374, 58);
  {
    const L = LEVELS[curStage], t = `${L.name} · ${L.sub}`;
    ctx.font = `700 13px ${UI}`; ctx.textAlign = 'left';
    const w = ctx.measureText(t).width + 20;
    ctx.fillStyle = 'rgba(244,239,228,0.9)'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(14, 78, w, 24, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.fillText(t, 24, 90);
  }
  if (!isTouch) {
    ctx.textAlign = 'right'; ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.65)';
    ctx.fillText('←→ 이동 · Space 톡 = 점프, 꾹 = 선 긋기 · R 다시 · Esc 메뉴', VW - 16, 26);
  }
  if (toast) {
    ctx.globalAlpha = clamp(toast.t * 3, 0, 1);
    ctx.font = `800 26px ${UI}`; ctx.textAlign = 'center';
    const ty = tut && tut.active && state === 'play' ? 156 : 110;
    const tw = ctx.measureText(toast.text).width + 40;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(VW / 2 - tw / 2, ty - 24, tw, 44, 22); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.textBaseline = 'middle'; ctx.fillText(toast.text, VW / 2, ty);
    ctx.textBaseline = 'alphabetic';
    ctx.globalAlpha = 1;
  }
}
function drawPanel(title, rows, foot) {
  ctx.fillStyle = 'rgba(27,27,47,0.45)'; ctx.fillRect(0, 0, VW, VH);
  const w = 440, h = 120 + rows.length * 34, x = (VW - w) / 2, y = (VH - h) / 2;
  ctx.fillStyle = COL.note; ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = COL.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 34px ${UI}`; ctx.fillText(title, VW / 2, y + 44);
  ctx.font = `600 18px ${UI}`;
  rows.forEach((r, i) => ctx.fillText(r, VW / 2, y + 92 + i * 34));
  ctx.font = `600 15px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.7)';
  ctx.fillText(foot, VW / 2, y + h - 22);
}
function drawDeviceIcon(id, x, y) {
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5; ctx.fillStyle = '#fff';
  if (id === 'pc') {
    ctx.beginPath(); ctx.roundRect(x - 48, y - 22, 96, 44, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 8 - r; c++) ctx.fillRect(x - 40 + r * 5 + c * 10.5, y - 15 + r * 10, 7, 6);
    ctx.fillRect(x - 22, y + 13, 44, 4);
  } else {
    ctx.beginPath(); ctx.roundRect(x - 20, y - 32, 40, 64, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#dfe8fb'; ctx.fillRect(x - 14, y - 24, 28, 42);
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(x, y + 25, 2.6, 0, TAU); ctx.fill();
    ctx.fillStyle = COL.blue; ctx.beginPath(); ctx.arc(x - 6, y + 10, 3.5, 0, TAU); ctx.arc(x + 7, y + 10, 3.5, 0, TAU); ctx.fill();
  }
}
function drawCard(c) {
  const on = sel === c.id, lift = on ? -5 : 0, cx = c.x + c.w / 2;
  ctx.save(); ctx.translate(0, lift);
  ctx.fillStyle = 'rgba(27,27,47,0.15)'; ctx.beginPath(); ctx.roundRect(c.x + 5, c.y + 7 - lift, c.w, c.h, 14); ctx.fill();
  ctx.fillStyle = on ? '#e3ebfc' : '#fffdf7'; ctx.strokeStyle = on ? COL.blue : COL.ink; ctx.lineWidth = on ? 4 : 2.5;
  ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, 14); ctx.fill(); ctx.stroke();
  drawDeviceIcon(c.id, cx, c.y + 50);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 24px ${UI}`; ctx.fillText(c.name, cx, c.y + 113);
  ctx.font = `600 14px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.7)'; ctx.fillText(c.sub, cx, c.y + 136);
  if (c.id === detected) {
    ctx.font = `700 12px ${UI}`;
    const t = '이 기기 추천', w = ctx.measureText(t).width + 16;
    ctx.fillStyle = COL.red; ctx.beginPath(); ctx.roundRect(c.x + c.w - w - 10, c.y + 10, w, 22, 11); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(t, c.x + c.w - w / 2 - 10, c.y + 25);
  }
  ctx.restore();
}
function drawTitle() {
  drawGrid(time * 20, 0);
  // 제목 뒤로 점이 선을 그리며 날아다닌다
  const P = [];
  for (let s = time - 2.2; s <= time; s += 0.02) P.push({ x: VW / 2 + Math.sin(s * 0.9) * 400, y: 330 + Math.sin(s * 1.8) * 120 });
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  path(P, 0, 0); ctx.strokeStyle = COL.blue; ctx.lineWidth = 6; ctx.stroke();
  const h = P[P.length - 1];
  ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(h.x, h.y - 10, 14, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(h.x - 3, h.y - 12, 3, 0, TAU); ctx.arc(h.x + 5, h.y - 12, 3, 0, TAU); ctx.fill();

  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 92px ${UI}`; ctx.fillText('T_dot', VW / 2, 135);
  ctx.font = `600 22px ${UI}`; ctx.fillText('움직임이 곧 선이 되는 플랫포머', VW / 2, 176);
  ctx.font = `700 18px ${UI}`; ctx.fillText('어떤 기기로 플레이하나요?', VW / 2, 236);
  for (const c of CARDS) drawCard(c);

  ctx.textAlign = 'center'; ctx.font = `600 15px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
  ctx.fillText(sel === 'mobile'
    ? '◀▶ 이동  ·  ▲ 톡 = 점프  ·  ▲ 꾹 = 선을 그으며 점프'
    : '←→ 이동  ·  Space 톡 = 점프  ·  Space 꾹 = 선을 그으며 점프', VW / 2, 458);
  if (Math.floor(time * 2) % 2 === 0) {
    ctx.font = `800 20px ${UI}`; ctx.fillStyle = COL.red;
    ctx.fillText(detected === 'mobile' ? '원하는 카드를 눌러 시작' : '←→로 고르고 Enter  ·  카드를 클릭해도 시작돼요', VW / 2, 496);
  }
}
function drawStages() {
  drawGrid(time * 20, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 44px ${UI}`; ctx.fillText('스테이지 선택', VW / 2, 92);
  ctx.font = `600 17px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
  ctx.fillText('스테이지마다 지형이 달라요. 하나를 깨면 다음 스테이지가 열려요.', VW / 2, 128);
  for (const c of stageCards()) {
    const L = LEVELS[c.i], on = stageSel === c.i, open = unlocked(c.i), done = progress.cleared >= c.i;
    const lift = on ? -6 : 0, cx = c.x + c.w / 2;
    ctx.save(); ctx.translate(0, lift);
    ctx.fillStyle = 'rgba(27,27,47,0.15)'; ctx.beginPath(); ctx.roundRect(c.x + 5, c.y + 7 - lift, c.w, c.h, 14); ctx.fill();
    ctx.fillStyle = !open ? '#e7e1d3' : on ? '#e3ebfc' : '#fffdf7';
    ctx.strokeStyle = on ? COL.blue : COL.ink; ctx.lineWidth = on ? 4 : 2.5;
    ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, 14); ctx.fill(); ctx.stroke();
    // 미니 지도
    const th = stageThumb(c.i), bw = c.w - 24, bh = 110, bx = c.x + 12, by = c.y + 14;
    ctx.fillStyle = '#fff'; ctx.fillRect(bx, by, bw, bh);
    const sc = Math.min(bw / th.width, bh / th.height), tw = th.width * sc, thh = th.height * sc;
    ctx.globalAlpha = open ? 1 : 0.25;
    ctx.drawImage(th, bx + (bw - tw) / 2, by + (bh - thh) / 2, tw, thh);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5; ctx.strokeRect(bx, by, bw, bh);
    if (!open) {
      ctx.fillStyle = COL.ink; ctx.strokeStyle = COL.ink; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.arc(cx, by + bh / 2 - 8, 11, Math.PI, 0); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(cx - 17, by + bh / 2 - 8, 34, 28, 5); ctx.fill();
    }
    ctx.textAlign = 'center'; ctx.fillStyle = open ? COL.ink : 'rgba(27,27,47,0.45)';
    ctx.font = `800 21px ${UI}`; ctx.fillText(L.name, cx, c.y + 158);
    ctx.font = `600 15px ${UI}`; ctx.fillText(L.sub, cx, c.y + 182);
    ctx.font = `700 13px ${UI}`;
    if (done) {
      ctx.fillStyle = COL.blue;
      const b = progress.best[c.i];
      ctx.fillText(b ? `클리어 · 최고 ${fmtTime(b)}` : '클리어', cx, c.y + 214);
    } else if (open) {
      ctx.fillStyle = COL.red; ctx.fillText(c.i === 0 ? '여기서 시작!' : '새로 열림!', cx, c.y + 214);
    } else {
      ctx.fillStyle = 'rgba(27,27,47,0.45)'; ctx.fillText(c.i === 1 ? '튜토리얼을 깨면 열려요' : '잠김', cx, c.y + 214);
    }
    ctx.restore();
  }
  ctx.textAlign = 'center'; ctx.font = `700 17px ${UI}`; ctx.fillStyle = COL.ink;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(BACK_BTN.x, BACK_BTN.y, BACK_BTN.w, BACK_BTN.h, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = COL.ink; ctx.font = `700 15px ${UI}`; ctx.fillText('← 처음 화면', BACK_BTN.x + BACK_BTN.w / 2, BACK_BTN.y + 26);
  ctx.font = `700 17px ${UI}`;
  ctx.fillText(isTouch ? '카드를 눌러 시작' : '←→로 고르고 Enter  ·  카드를 클릭해도 돼요  ·  Esc 처음 화면', VW / 2, 470);
  if (toast) {
    ctx.font = `800 22px ${UI}`; ctx.fillStyle = COL.red; ctx.globalAlpha = clamp(toast.t * 3, 0, 1);
    ctx.fillText(toast.text, VW / 2, 438); ctx.globalAlpha = 1;
  }
}
function drawInputs(y) {
  const items = isTouch
    ? [['left', '◀', 52], ['right', '▶', 52], ['act', '▲', 64]]
    : [['left', '←', 48], ['right', '→', 48], ['act', 'Space', 120]];
  const gap = 12, total = items.reduce((a, it) => a + it[2], 0) + gap * (items.length - 1);
  let x = VW / 2 - total / 2;
  ctx.fillStyle = 'rgba(244,239,228,0.92)'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x - 18, y - 36, total + 36, 92, 14); ctx.fill(); ctx.stroke();
  for (const [k, label, w] of items) {
    const on = demoKeys[k], h = isTouch ? w : 44, sc = on ? 0.92 : 1;
    ctx.save(); ctx.translate(x + w / 2, y); ctx.scale(sc, sc);
    ctx.fillStyle = on ? COL.blue : '#fff'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
    ctx.beginPath();
    if (isTouch) ctx.arc(0, 0, h / 2, 0, TAU); else ctx.roundRect(-w / 2, -h / 2, w, h, 8);
    ctx.fill(); ctx.stroke();
    ctx.fillStyle = on ? '#fff' : COL.ink; ctx.font = `800 ${label.length > 2 ? 16 : 20}px ${UI}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, 0, 1);
    ctx.restore();
    ctx.fillStyle = on ? COL.blue : 'rgba(27,27,47,0.6)'; ctx.font = `700 13px ${UI}`; ctx.textAlign = 'center';
    ctx.fillText(k === 'act' ? (on ? '누르는 중' : '점프 · 선') : { left: '왼쪽', right: '오른쪽' }[k], x + w / 2, y + (isTouch && k === 'act' ? 46 : 40));
    x += w + gap;
  }
}
function drawIntro() {
  const z = tut.cur;
  ctx.fillStyle = 'rgba(27,27,47,0.42)'; ctx.fillRect(0, 0, VW, VH);
  const w = 600, h = 250, x = (VW - w) / 2, y = (VH - h) / 2 - 10;
  ctx.fillStyle = 'rgba(27,27,47,0.2)'; ctx.fillRect(x + 6, y + 8, w, h);
  ctx.fillStyle = COL.note; ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = COL.red; ctx.font = `800 14px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('새로운 구간', VW / 2, y + 30);
  ctx.fillStyle = COL.ink; ctx.font = `800 30px ${UI}`; ctx.fillText(z.title, VW / 2, y + 66);
  ctx.font = `600 17px ${UI}`;
  z.body.forEach((l, i) => ctx.fillText(txt(l), VW / 2, y + 112 + i * 28));
  const k = Math.min(1, tut.t / INTRO_TIME);
  ctx.fillStyle = 'rgba(27,27,47,0.15)'; ctx.fillRect(x + 40, y + h - 40, w - 80, 8);
  ctx.fillStyle = COL.blue; ctx.fillRect(x + 40, y + h - 40, (w - 80) * k, 8);
  ctx.fillStyle = 'rgba(27,27,47,0.7)'; ctx.font = `600 14px ${UI}`;
  ctx.fillText(`곧 시범을 보여줄게요  ·  ${isTouch ? '화면을 누르면' : 'Enter를 누르면'} 바로 보기`, VW / 2, y + h - 16);
}
function drawDemoOverlay() {
  ctx.strokeStyle = 'rgba(217,74,43,0.85)'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, VW - 8, VH - 8);
  const cap = demoCaption();
  ctx.font = `800 24px ${UI}`;
  const w = ctx.measureText(cap).width + 130, x = (VW - w) / 2, y = 88;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, 50, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = COL.red; ctx.beginPath(); ctx.roundRect(x + 12, y + 12, 62, 26, 13); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = `800 14px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('시범', x + 43, y + 26);
  ctx.fillStyle = COL.ink; ctx.font = `800 24px ${UI}`; ctx.textAlign = 'left';
  ctx.fillText(cap, x + 92, y + 26);
  drawInputs(VH - 74);
  ctx.textAlign = 'right'; ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.7)';
  ctx.fillText(isTouch ? '화면을 누르면 건너뛰기' : 'Enter: 건너뛰기', VW - 20, VH - 20);
}
function drawBanner() {
  bannerBox = null;
  if (!tut || !tut.active || state !== 'play') return;
  const a = tut.active, more = isTouch ? '눌러서 시범 다시 보기' : 'H: 시범 다시 보기';
  ctx.textBaseline = 'middle';
  ctx.font = `800 16px ${UI}`; const w1 = ctx.measureText(a.hint).width;
  ctx.font = `600 13px ${UI}`; const w2 = ctx.measureText(more).width;
  const w = w1 + w2 + 130, h = 40, x = (VW - w) / 2, y = 84;
  ctx.fillStyle = COL.note; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = COL.blue; ctx.beginPath(); ctx.roundRect(x + 8, y + 8, 76, 24, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = `800 13px ${UI}`; ctx.textAlign = 'center'; ctx.fillText('따라 해보기', x + 46, y + 20);
  ctx.fillStyle = COL.ink; ctx.font = `800 16px ${UI}`; ctx.textAlign = 'left'; ctx.fillText(a.hint, x + 96, y + 21);
  ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.font = `600 13px ${UI}`; ctx.textAlign = 'right'; ctx.fillText(more, x + w - 14, y + 21);
  bannerBox = { x, y, w, h };
}
function render() {
  ctx.setTransform(RS, 0, 0, RS, 0, 0);
  ctx.fillStyle = COL.paper; ctx.fillRect(0, 0, VW, VH);
  if (state === 'title') { drawTitle(); return; }
  if (state === 'stages') { drawStages(); return; }
  const sh = shake > 0 ? 6 * shake : 0;
  const cx = Math.round(cam.x + (Math.random() - 0.5) * sh), cy = Math.round(cam.y + (Math.random() - 0.5) * sh);
  drawGrid(cx, cy);
  ctx.save(); ctx.translate(-cx, -cy);
  drawTiles(cx, cy);
  for (const s of signs) if (s.x > cx - 300 && s.x < cx + VW + 300) drawSign(s);
  for (const c of checkpoints) drawCheckpoint(c);
  drawGoal();
  drawDots();
  drawLines();
  drawEnemies();
  if (state !== 'dead') drawPlayer();
  drawParts();
  ctx.restore();
  drawHUD();
  drawBanner();
  if (state === 'intro') drawIntro();
  if (state === 'demo') drawDemoOverlay();
  if (state === 'dead') {
    ctx.fillStyle = `rgba(27,27,47,${Math.min(0.5, stateT)})`; ctx.fillRect(0, 0, VW, VH);
    ctx.font = `800 34px ${UI}`; ctx.textAlign = 'center'; ctx.fillStyle = COL.paper; ctx.fillText(deadMsg, VW / 2, VH / 2);
  }
  if (state === 'clear') {
    const tutDone = curStage === 0, last = curStage + 1 >= LEVELS.length;
    const rows = [
      `시간  ${fmtTime(stats.time)}${progress.best[curStage] === Math.round(stats.time * 10) / 10 ? '  (최고 기록!)' : ''}`,
      `점  ${stats.dots} / ${stats.total}    포획  ${stats.caps} / ${stats.enemies}`,
      `넘어짐  ${stats.deaths}회`,
    ];
    if (tutDone && firstClear) rows.push('이제 본격적인 스테이지가 열렸어요!');
    if (last && !tutDone) rows.push('모든 스테이지를 깼어요! 대단해요');
    const next = tutDone || last ? '스테이지 목록으로' : '다음 스테이지';
    drawPanel(tutDone ? '튜토리얼 완료!' : `${LEVELS[curStage].name} 클리어!`, rows,
      stateT > 1 ? (isTouch ? `화면을 눌러 ${next}` : `Enter ${next}  ·  Esc 목록`) : '');
  }
}

// ---------- 루프 ----------
let last = performance.now(), acc = 0, manual = false;
function frame(now) {
  acc += Math.min(0.1, (now - last) / 1000); last = now;
  if (manual) acc = 0;
  while (acc >= DT) { update(DT); acc -= DT; }
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// 디버그/테스트용 훅
window.TDOT = { get state() { return state; }, get p() { return p; }, get ink() { return ink; }, set ink(v) { ink = v; }, get lines() { return lines; }, get stats() { return stats; }, get hp() { return hp; }, get enemies() { return enemies; }, get stroke() { return stroke; }, get device() { return device; }, get sel() { return sel; },
  keys: realKeys, pressed: realPressed, set manual(v) { manual = v; }, set tutorials(v) { tutorialsOn = v; },
  get tut() { return tut; }, get stage() { return curStage; }, get gates() { return gates; }, get progress() { return progress; }, get stageSel() { return stageSel; },
  startStage(i) { startStage(i); }, openStages(i) { openStages(i); }, levels: LEVELS, zones: ZONES, get demoCaption() { return demo ? demoCaption() : null; }, step(n = 1) { for (let i = 0; i < n; i++) update(DT); render(); }, cand: () => candidatePoly() };
})();
