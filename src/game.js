// T_dot — 움직임이 곧 선이 되는 플랫포머 (프로토타입)
(() => {
'use strict';

const T = TILE, VW = 960, VH = 540, TAU = Math.PI * 2, DT = 1 / 120;
const UI = '"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",system-ui,sans-serif';

// ---------- 튜닝 값 ----------
const GRAV = 2000, JUMP_V = 650, RUN = 250, ACC_G = 2400, ACC_A = 1900, FRIC = 2800, MAX_FALL = 900;
const COYOTE = 0.1, JBUF = 0.13, APEX_HANG = 0.55, TAP = 0.14;   // TAP: 이보다 짧게 누르면 '톡'(그냥 점프)
const PW = 20, PH = 22, PR = 11;            // 플레이어 판정 박스 / 반지름
// 잉크: 선 한 번 시작 7, 1px마다 0.07 (예전 10 / 0.1보다 약 40% 더 그릴 수 있다)
const INK_MAX = 100, PEN_BASE = 8.5, INK_PER_PX = 0.085, INK_REGEN = 30, CAPTURE_INK = 30;   // 처음엔 빠듯하게, 업그레이드로 넓힌다
const LINE_LIFE = 6.5, MAX_LINES = 4;   // 선이 남아 있는 시간 (업그레이드 '오래가는 선'으로 늘어난다)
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
const realKeys = { left: false, right: false, act: false, down: false };
const realPressed = { act: false, start: false, restart: false, menu: false, skip: false, replay: false, up: false, down: false, left: false, right: false };
let keys = realKeys, pressed = realPressed;
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down',
  Space: 'act', KeyZ: 'act', ArrowUp: 'act', KeyW: 'act', KeyJ: 'act',
  KeyX: 'act', KeyK: 'act', ShiftLeft: 'act', ShiftRight: 'act',
};
// 같이 하기(한 화면 멀티)용 입력 칸: 키보드 두 벌(k1, k2), 게임패드(g0~g3), 모바일 화면 왼쪽/오른쪽(t1, t2)
const SLOT_KEYS = {
  KeyA: ['k1', 'left'], KeyD: ['k1', 'right'], KeyW: ['k1', 'act'], Space: ['k1', 'act'], KeyS: ['k1', 'down'],
  ArrowLeft: ['k2', 'left'], ArrowRight: ['k2', 'right'], ArrowUp: ['k2', 'act'], ArrowDown: ['k2', 'down'],
};
const slots = {};
function slot(id) { return slots[id] || (slots[id] = { id, keys: { left: false, right: false, act: false, down: false }, pressed: { act: false, left: false, right: false, down: false } }); }
function slotKey(id, k, v) {
  const s = slot(id);
  if (v && !s.keys[k]) s.pressed[k] = true;
  s.keys[k] = v;
}
const SLOT_NAMES = { k1: 'A D + W (S 내려가기)', k2: '← → + ↑ (↓ 내려가기)', t1: '왼쪽 버튼', t2: '오른쪽 버튼', g0: '게임패드 1', g1: '게임패드 2', g2: '게임패드 3', g3: '게임패드 4' };
function pollPads() {
  const pads = (navigator.getGamepads && navigator.getGamepads()) || [];
  for (let i = 0; i < 4; i++) {
    const g = pads[i];
    if (!g) continue;
    const b = (n) => !!(g.buttons[n] && g.buttons[n].pressed);
    slotKey('g' + i, 'left', g.axes[0] < -0.45 || b(14));
    slotKey('g' + i, 'right', g.axes[0] > 0.45 || b(15));
    slotKey('g' + i, 'act', b(0) || b(1) || b(12));
    slotKey('g' + i, 'down', g.axes[1] > 0.5 || b(13));
  }
}
function press(k) {
  if (!realKeys[k] && k === 'act') realPressed.act = true;
  realKeys[k] = true;
}
addEventListener('keydown', (e) => {
  audioInit();
  if (e.target && e.target.id === 'nameIn') {   // 이름 칸에 글자를 쓰는 중: 게임 키로 쓰지 않는다
    if ((e.key === 'Enter') && !e.isComposing) { e.preventDefault(); nameOk(); }
    else if (e.key === 'Escape') { e.preventDefault(); nameBack(); }
    return;
  }
  if (e.code === 'Escape') realPressed.menu = true;
  if (e.code === 'Enter') realPressed.skip = true;
  if (e.code === 'KeyH') realPressed.replay = true;
  if (!e.repeat) {
    if (e.code === 'ArrowUp' || e.code === 'KeyW') realPressed.up = true;
    if (e.code === 'ArrowDown' || e.code === 'KeyS') realPressed.down = true;
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') realPressed.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') realPressed.right = true;
  }
  const k = KEYMAP[e.code];
  if (k) { press(k); e.preventDefault(); }
  const sk = SLOT_KEYS[e.code];
  if (sk) slotKey(sk[0], sk[1], true);
  if (e.code === 'Enter' || e.code === 'Space') realPressed.start = true;
  if (e.code === 'KeyR') realPressed.restart = true;
});
addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code];
  if (k) { realKeys[k] = false; e.preventDefault(); }
  const sk = SLOT_KEYS[e.code];
  if (sk) slotKey(sk[0], sk[1], false);
});
addEventListener('blur', () => {
  for (const k in realKeys) realKeys[k] = false;
  for (const id in slots) for (const k in slots[id].keys) slots[id].keys[k] = false;
});

// ---------- 기기 선택 (PC / 모바일) ----------
const touchEl = document.getElementById('touch');
const touch2El = document.getElementById('touch2');
const detected = (matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window) ? 'mobile' : 'pc';
let device = detected;
let isTouch = device === 'mobile';
function setDevice(d) {
  device = d; isTouch = d === 'mobile';
  if (save) { save.device = d; storeLocal(); }
}
// 기기별 조작 표기 (표지판, 안내문에 사용). 같이 하기에서는 사람마다 키가 달라서 일반 이름으로 쓴다
function txt(str) {
  const m = mode !== 'single' && !net ? { MOVE: '이동키', JUMP: '점프키', PEN: '점프키를' }
    : isTouch ? { MOVE: '◀▶', JUMP: '▲', PEN: '▲ 버튼을' } : { MOVE: '←→', JUMP: 'Space', PEN: 'Space를' };
  return str.replace(/\{MOVE\}/g, m.MOVE).replace(/\{JUMP\}/g, m.JUMP).replace(/\{PEN를\}/g, m.PEN);
}
let tap = null, hover = null;
function toCanvas(e) {
  const r = cvs.getBoundingClientRect();
  return { x: ((e.clientX - r.left) * VW) / r.width, y: ((e.clientY - r.top) * VH) / r.height };
}
for (const el of document.querySelectorAll('.menuBtn')) el.addEventListener('pointerdown', (e) => { e.preventDefault(); realPressed.menu = true; });
// 십자 패드: 누른 자리(손가락을 밀면 그 방향)로 ◀ ▶ ▼ 를 정한다. 손가락 여러 개도 된다
function dpadSetup(el, set) {
  const ptrs = new Map();
  const dirAt = (e) => {
    const r = el.getBoundingClientRect(), a = r.width / 3, dx = e.clientX - (r.left + 1.5 * a), dy = e.clientY - (r.top + a);
    if (dy > a * 0.4 && dy > Math.abs(dx) * 0.8) return 'down';
    if (Math.abs(dx) < a * 0.22 && dy < a * 0.4) return null;
    return dx < 0 ? 'left' : 'right';
  };
  const apply = () => {
    const on = new Set(ptrs.values());
    for (const k of ['left', 'right', 'down']) { set(k, on.has(k)); el.querySelector(`.arm[data-k=${k}]`).classList.toggle('on', on.has(k)); }
  };
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); audioInit(); try { el.setPointerCapture(e.pointerId); } catch (er) { /* 없음 */ } ptrs.set(e.pointerId, dirAt(e)); apply(); });
  el.addEventListener('pointermove', (e) => { if (ptrs.has(e.pointerId)) { ptrs.set(e.pointerId, dirAt(e)); apply(); } });
  const up = (e) => { if (ptrs.delete(e.pointerId)) apply(); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
}
dpadSetup(touchEl.querySelector('.dpad'), (k, on) => { if (on) press(k); else realKeys[k] = false; });
touch2El.querySelectorAll('.dpad').forEach((el) => dpadSetup(el, (k, on) => slotKey(el.dataset.s, k, on)));
// 혼자 할 때 버튼 (#touch)
touchEl.querySelectorAll('.tb').forEach((b) => {
  const k = b.dataset.k;
  const down = (e) => { e.preventDefault(); audioInit(); press(k); b.classList.add('on'); };
  const up = (e) => { e.preventDefault(); realKeys[k] = false; b.classList.remove('on'); };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('pointerleave', up);
});
// 같이 할 때 버튼 (#touch2): 화면 왼쪽은 1P(t1), 오른쪽은 2P(t2)
touch2El.querySelectorAll('.tb').forEach((b) => {
  const k = b.dataset.k, s = b.dataset.s;
  const down = (e) => { e.preventDefault(); audioInit(); slotKey(s, k, true); b.classList.add('on'); };
  const up = (e) => { e.preventDefault(); slotKey(s, k, false); b.classList.remove('on'); };
  b.addEventListener('pointerdown', down);
  b.addEventListener('pointerup', up);
  b.addEventListener('pointercancel', up);
  b.addEventListener('pointerleave', up);
});
cvs.addEventListener('pointerdown', (e) => {
  audioInit(); tap = toCanvas(e);
  Object.assign(ptr, tap, { down: true, grab: null });
  try { cvs.setPointerCapture(e.pointerId); } catch (er) { /* 없음 */ }
});
cvs.addEventListener('pointermove', (e) => {
  if (ptr.down) Object.assign(ptr, toCanvas(e));
  if (e.pointerType !== 'mouse') return;
  hover = toCanvas(e);
  cvs.style.cursor = hitAt(hover) || (state === 'color' && Math.hypot(hover.x - WHEEL.x, hover.y - WHEEL.y) < WHEEL.r) ? 'pointer' : '';
});
const ptrUp = () => { ptr.down = false; };
cvs.addEventListener('pointerup', ptrUp);
cvs.addEventListener('pointercancel', ptrUp);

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
  return v === 1 || v === 4 || (v === 5 && !crumbleDown(tx, ty));
}
// 무너지는 발판: 밟으면 흔들리다 떨어지고, 잠시 뒤 다시 생긴다
let crumbles = new Map(), saws = [];
const crumbleDown = (tx, ty) => { const c = crumbles.get(ty * 10000 + tx); return !!(c && c.down > 0); };
function stepOnCrumble(tx, ty) {
  if (tileAt(tx, ty) !== 5) return;
  const k = ty * 10000 + tx;
  if (!crumbles.has(k)) crumbles.set(k, { tx, ty, shake: 0.55, down: 0 });
}
function updateHazards(dt) {
  for (const [k, c] of crumbles) {
    if (c.shake > 0 && (c.shake -= dt) <= 0) {
      c.down = 3.5; SFX.fizzle();
      for (let i = 0; i < 6; i++) parts.push({ x: c.tx * T + 4 + Math.random() * 24, y: c.ty * T + Math.random() * 20, vx: (Math.random() - 0.5) * 60, vy: 40 + Math.random() * 80, life: 0.7, max: 0.7, color: '#b7895a', size: 3 + Math.random() * 3, g: 900 });
    } else if (c.down > 0 && (c.down -= dt) <= 0) {
      const blocked = players.some((pl) => pl.p && Math.abs(pl.p.x - (c.tx * T + T / 2)) < T / 2 + PW / 2 && pl.p.y > c.ty * T && pl.p.y - PH < (c.ty + 1) * T);
      if (blocked) c.down = 0.3; else crumbles.delete(k);
    }
  }
  for (const sw of saws) {
    sw.t += dt;
    const a = (1 - Math.cos((sw.t / sw.period) * TAU)) / 2;
    sw.x = sw.x0 + (sw.x1 - sw.x0) * a; sw.y = sw.y0 + (sw.y1 - sw.y0) * a;
  }
}
function tileAt(tx, ty) {
  if (tx < 0 || tx >= LW || ty < 0 || ty >= LH) return 0;
  return grid[ty][tx];
}

let state = 'title', stateT = 0, time = 0, shake = 0, deadMsg = '';
let p, lines, stroke, loops, enemies, dots, parts, checkpoints, goal, signs, cam, stats, respawn, ink, hp, toast, gates;
let curStage = 0;

// ---------- 플레이어 기록 (펜 색깔마다 따로 저장) ----------
const PROFILES = [
  { id: 'blue', name: '파랑이', col: '#2b59c3', soft: 'rgba(43,89,195,0.55)' },
  { id: 'green', name: '초록이', col: '#24945a', soft: 'rgba(36,148,90,0.55)' },
  { id: 'purple', name: '보라', col: '#8a4fd0', soft: 'rgba(138,79,208,0.55)' },
  { id: 'pink', name: '분홍이', col: '#e0508f', soft: 'rgba(224,80,143,0.55)' },
];
const PROF = Object.fromEntries(PROFILES.map((q) => [q.id, q]));
// 꾸미기: 눈 모양과 아이템 (그림은 아래 '꾸미기' 부분)
const EYES = [
  ['normal', '기본'], ['sparkle', '반짝반짝'], ['angry', '화남'], ['sly', '음흉'], ['sleepy', '졸림'],
  ['happy', '헤헤'], ['dot', '콩알'], ['wink', '윙크'], ['wow', '깜짝'],
  ['heart', '하트눈'], ['star', '별눈'], ['teary', '울먹'], ['lashes', '속눈썹'], ['squint', '질끈'],
  ['dizzy', '어질어질'], ['ko', '기절'], ['meh', '시큰둥'],
];
const ITEMS = [
  ['none', '없음'], ['cap', '펜 뚜껑'], ['crown', '왕관'], ['party', '파티 고깔'], ['bow', '리본'], ['beanie', '비니'],
  ['tophat', '실크햇'], ['flower', '꽃핀'], ['sprout', '새싹'], ['cat', '고양이 귀'], ['halo', '천사 링'], ['ballcap', '야구모자'],
  ['shades', '선글라스'], ['stars', '별 파티안경'], ['hearts', '하트 안경'], ['round', '동글 안경'], ['3d', '3D 안경'],
  ['stache', '콧수염'], ['bowtie', '나비넥타이'], ['phones', '헤드폰'],
];
const EYE_IDS = new Set(EYES.map((e) => e[0])), ITEM_IDS = new Set(ITEMS.map((e) => e[0]));
const DEF_LOOK = { item: 'cap', eyes: 'normal' };
// 알갱이로 사는 업그레이드 (펜마다 따로). 올가미 배틀에서는 공평하게 모두 기본값
// 값은 레벨이 오를수록 가파르게 오른다 (뒤로 갈수록 한 번 올리는 데 알갱이가 더 든다)
const upCost = (base, step, sq) => (l) => Math.round(base + l * step + l * l * sq);
const UPGRADES = [
  { id: 'tank', name: '큰 잉크통', max: 10, cost: upCost(6, 5, 1), info: (l) => `잉크 ${INK_MAX + l * 10}` },
  { id: 'thrift', name: '알뜰 펜', max: 10, cost: upCost(6, 5, 1), info: (l) => `잉크 ${100 - l * 4}%만 써요` },
  { id: 'last', name: '오래가는 선', max: 8, cost: upCost(6, 5, 1.2), info: (l) => `선 ${(LINE_LIFE + l * 0.5).toFixed(1)}초` },
  { id: 'heart', name: '하트', max: 5, cost: upCost(15, 12, 3), info: (l) => `하트 ${3 + l}개` },
  { id: 'refill', name: '빨리 차는 잉크', max: 10, cost: upCost(5, 4, 0.8), info: (l) => `채우기 ${100 + l * 12}%` },
  { id: 'magnet', name: '알갱이 자석', max: 5, cost: upCost(8, 8, 2), info: (l) => (l ? `${20 + l * 12}px까지 끌어와요` : '닿아야 먹어요') },
];
const BASE_ST = { inkMax: INK_MAX, inkMul: 1, hpMax: 3, regen: 1, mag: 0, life: LINE_LIFE };
function statsOf(id, fair) {
  const u = (!fair && save && save.recs[id] && save.recs[id].up) || {}, L = (k) => u[k] | 0;
  return { inkMax: INK_MAX + 10 * L('tank'), inkMul: 1 - 0.04 * L('thrift'), hpMax: 3 + L('heart'), regen: 1 + 0.12 * L('refill'), mag: L('magnet'), life: LINE_LIFE + 0.5 * L('last') };
}
const lookOf = (id) => { const r = save && save.recs[id]; return { item: r && ITEM_IDS.has(r.item) ? r.item : 'cap', eyes: r && EYE_IDS.has(r.eyes) ? r.eyes : 'normal' }; };
// 펜 색은 색상환으로 마음대로 바꿀 수 있다 (rec.color). 이름은 고른 색에서 지어 준다
const HEX_RE = /^#[0-9a-f]{6}$/i;
function hexRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function rgbHex(r, g, b) { return '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join(''); }
function hsvRgb(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5) * 255, f(3) * 255, f(1) * 255];
}
function rgbHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, mx ? d / mx : 0, mx];
}
// 종이 위에서 잘 보이도록 너무 밝은 색은 조금 어둡게
function inkSafe(hex) {
  let [r, g, b] = hexRgb(hex);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum > 0.62) { const k = 0.62 / lum; r *= k; g *= k; b *= k; }
  return rgbHex(r, g, b);
}
const softOf = (hex) => { const [r, g, b] = hexRgb(hex); return `rgba(${r},${g},${b},0.55)`; };
const HUE_NAMES = [[12, '빨강이'], [38, '주황이'], [64, '노랑이'], [95, '연두'], [165, '초록이'], [195, '청록이'], [214, '하늘이'], [256, '파랑이'], [292, '보라'], [338, '분홍이'], [361, '빨강이']];
function colorName(hex) {
  const [h, s, v] = rgbHsv(...hexRgb(hex));
  if (v < 0.32 || (s < 0.25 && v < 0.45)) return '까망이';
  if (s < 0.18) return '회색이';
  if (h >= 20 && h < 45 && v < 0.6) return '갈색이';
  return HUE_NAMES.find(([lim]) => h < lim)[1];
}
const profCol = (id) => { const r = save && save.recs[id]; return r && r.color ? r.color : PROF[id] ? PROF[id].col : '#888888'; };
const profName = (id) => { const r = save && save.recs[id]; return r && r.color ? colorName(r.color) : PROF[id] ? PROF[id].name : '친구'; };
// 플레이어 이름: 보이지 않는 글자를 빼고 12글자까지
const tidyName = (v) => String(v).replace(new RegExp('[' + String.fromCharCode(0) + '-' + String.fromCharCode(31) + String.fromCharCode(127) + '-' + String.fromCharCode(159) + String.fromCharCode(8203) + '-' + String.fromCharCode(8207) + String.fromCharCode(8232) + '-' + String.fromCharCode(8238) + String.fromCharCode(65279) + ']', 'g'), '').trim().slice(0, 12);
const blankRec = () => ({ cleared: -1, best: {}, plays: 0, clears: 0, caps: 0, dots: 0, deaths: 0, time: 0, bGames: 0, bWins: 0, bPoints: 0, coop: 0, bank: 0, up: {} });
function blankSave() { return { v: 2, at: 0, last: 'blue', device: null, name: '', recs: Object.fromEntries(PROFILES.map((q) => [q.id, blankRec()])) }; }
function normSave(v) {
  const sv = blankSave();
  if (!v || typeof v !== 'object') return sv;
  sv.at = +v.at || 0; if (PROF[v.last]) sv.last = v.last;
  if (v.device === 'pc' || v.device === 'mobile') sv.device = v.device;
  if (typeof v.name === 'string') sv.name = tidyName(v.name);
  for (const q of PROFILES) if (v.recs && v.recs[q.id]) Object.assign(sv.recs[q.id], v.recs[q.id]);
  for (const q of PROFILES) {
    const r = sv.recs[q.id];
    if (r.color !== undefined && !(typeof r.color === 'string' && HEX_RE.test(r.color))) delete r.color;
    if (r.item !== undefined && !ITEMS.some((e) => e[0] === r.item)) delete r.item;
    if (r.eyes !== undefined && !EYES.some((e) => e[0] === r.eyes)) delete r.eyes;
    if ((+v.v || 1) < 2) {   // v1 → v2: 맨 앞에 쉬운 '풀밭 산책'이 들어와 스테이지 번호가 하나씩 밀렸다
      if (r.cleared >= 1) r.cleared++;
      const b = {}; for (const k in r.best || {}) b[+k >= 1 ? +k + 1 : k] = r.best[k];
      r.best = b;
    }
    r.bank = Math.max(0, Math.floor(+r.bank || 0));
    const up = {}; for (const u of UPGRADES) { const l = r.up && r.up[u.id]; if (Number.isFinite(+l) && +l > 0) up[u.id] = Math.min(u.max, Math.floor(+l)); }
    r.up = up;
  }
  return sv;
}
// 저장은 플레이어가 고를 때만 한다. 아직 저장 안 한 변화가 있으면 dirty = true
// (나갈 때 "저장할까요?"를 묻고, 창을 닫으면 브라우저가 한 번 더 확인한다)
let save = null, savedJSON = '', dirty = false, pendingSave = null, cloudRef = null, cloudBusy = false, cloudAgain = false;
const LS = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* 저장소 없음 */ } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { /* 저장소 없음 */ } },
};
function loadSave() {
  let v = null;
  try { v = JSON.parse(LS.get('tdot.save') || 'null'); } catch (e) { v = null; }
  save = normSave(v);
  if (!v) {   // 예전 버전 진행 상황을 파랑이 기록으로 옮겨 온다
    try { const o = JSON.parse(LS.get('tdot.progress') || 'null'); if (o && typeof o.cleared === 'number') { save.recs.blue.cleared = o.cleared; save.recs.blue.best = o.best || {}; } } catch (e) { /* 없음 */ }
    const d = LS.get('tdot.device'); if (d === 'pc' || d === 'mobile') save.device = d;
  }
  savedJSON = JSON.stringify(save);
  try { const pv = JSON.parse(LS.get('tdot.pending') || 'null'); if (pv && (+pv.at || 0) >= save.at) pendingSave = normSave(pv); } catch (e) { /* 없음 */ }
  if (save.device) { device = save.device; isTouch = device === 'mobile'; }
}
function storeLocal() { if (!dirty) { savedJSON = JSON.stringify(save); LS.set('tdot.save', savedJSON); } }
function markDirty() { dirty = true; }
function saveNow(quiet = false) {
  save.at = Date.now();
  savedJSON = JSON.stringify(save);
  LS.set('tdot.save', savedJSON); LS.del('tdot.pending');
  dirty = false; pendingSave = null;
  pushCloud();
  if (!quiet) { say('기록을 저장했어요!', 1.4); SFX.check(); }
}
function discardChanges() {   // 마지막으로 저장한 기록으로 되돌린다
  save = normSave(JSON.parse(savedJSON)); dirty = false; LS.del('tdot.pending');
}
function backupPending() { if (dirty) { save.at = Date.now(); LS.set('tdot.pending', JSON.stringify(save)); } }
addEventListener('pagehide', backupPending);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') backupPending(); });
addEventListener('beforeunload', (e) => { if (!dirty) return; backupPending(); e.preventDefault(); e.returnValue = ''; });
// 로그인한 사람이면 기록을 계정에도 보관한다 (다른 기기에서도 이어 하기). 없으면 이 기기에만 저장
function pushCloud() {
  if (!cloudRef) return;
  if (cloudBusy) { cloudAgain = true; return; }
  cloudBusy = true;
  Promise.resolve(cloudRef.set({ json: savedJSON, at: save.at })).catch(() => {}).finally(() => { cloudBusy = false; if (cloudAgain) { cloudAgain = false; pushCloud(); } });
}
(async () => {
  try {
    if (!window.claude || typeof window.claude.use !== 'function') return;
    const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
    if (!db || !user) return;
    const id = await user.id();
    if (!id) return;
    const ref = db.doc(`data/users/${id}/save`);
    const snap = await ref.get();
    cloudRef = ref;
    if (snap.exists) {
      const d = snap.data();
      const c = d && typeof d.json === 'string' ? normSave(JSON.parse(d.json)) : null;
      if (c && c.at > save.at && !dirty) { save = c; savedJSON = JSON.stringify(save); LS.set('tdot.save', savedJSON); say('계정에 저장된 기록을 불러왔어요', 1.6); }
      else if (save.at > (c ? c.at : 0)) pushCloud();
    } else if (save.at > 0) pushCloud();
  } catch (e) { /* 계정 저장 없이 진행 */ }
})();
const remoteRecs = {};
const rec = (id) => save.recs[id] || remoteRecs[id] || (remoteRecs[id] = blankRec());
loadSave();

// ---------- 플레이어 (같이 하기: 한 화면에 여러 명) ----------
// 게임 로직은 '지금 처리 중인 플레이어'를 전역 p/ink/stroke/hp/keys/pressed로 읽는다.
// 여러 명일 때는 use(pl)로 한 명씩 불러와 처리하고 keep()으로 되돌려 놓는다.
let players = [], cur = null, mode = 'single';   // mode: 'single' | 'coop' | 'battle'
let seats = [];                                   // 같이 하기 대기실의 자리 { slot, prof, ready }
function makePlayer(n, slotId, profId) {
  const col = profCol(profId), st = statsOf(profId, mode === 'battle');
  const sl = slotId === 'all' ? { keys: realKeys, pressed: realPressed } : slot(slotId);
  return { n, slot: slotId, prof: profId, name: profName(profId), col, soft: softOf(col), look: lookOf(profId), keys: sl.keys, pressed: sl.pressed, st,
           p: null, ink: st.inkMax, stroke: null, hp: st.hpMax, arrived: false, deadT: 0, score: 0, caps: 0, falls: 0 };
}
let ST = BASE_ST;   // 지금 처리 중인 플레이어의 업그레이드 능력치
function use(pl) { cur = pl; p = pl.p; ink = pl.ink; stroke = pl.stroke; hp = pl.hp; keys = pl.keys; pressed = pl.pressed; ST = pl.st || BASE_ST; }
function keep() { if (!cur) return; cur.p = p; cur.ink = ink; cur.stroke = stroke; cur.hp = hp; }
const activePlayers = () => players.filter((pl) => !pl.arrived && pl.deadT <= 0);
function eachPlayer(fn, list = activePlayers()) {
  const was = cur;
  for (const pl of list) { use(pl); fn(pl); keep(); }
  if (was) use(was);
}
const unlockedFor = (cl, i) => i === 0 || cl >= i - 1;
function teamCleared() { return players.length ? Math.max(...players.map((pl) => rec(pl.prof).cleared)) : -1; }
// 같이 하기에서는 튜토리얼을 건너뛸 수 있으니 스테이지 1은 늘 열려 있다
const unlocked = (i) => unlockedFor(Math.max(0, teamCleared()), i);   // 튜토리얼은 고르기라 스테이지 1은 늘 열려 있다
let stageSel = 1, firstClear = false, bestNow = false;

function newGame(i = curStage, L = buildLevel(i)) {
  curStage = i;
  grid = L.grid; LW = L.W; LH = L.H;
  gates = L.gates.map((g) => ({ ...g }));
  crumbles = new Map();
  saws = (L.saws || []).map((sw) => ({ ...sw, t: sw.phase || 0, x: sw.x0, y: sw.y0 }));
  const D = LEVELS[i] || {}, spd = D.speed || 1;   // 스테이지마다 몬스터 빠르기·모습·알갱이 수가 다르다
  enemies = L.enemies.map((e) => ({ ...e, vx: (e.vx || 0) * spd, spd, skin: D.skin || 0, drops: (D.drops || 3) + (e.type === 'flyer' ? 1 : 0),
    alive: true, t: Math.random() * 6, vy: 0, flipCD: 0, onGround: false }));
  dots = L.dots.map((d) => ({ ...d, taken: false, t: Math.random() * 6 }));
  checkpoints = L.checkpoints.map((c) => ({ ...c, on: false }));
  goal = L.goal; signs = L.signs; spawns = L.spawns || null;
  respawn = { ...L.start };
  stats = { dots: 0, total: dots.length, caps: 0, enemies: enemies.length, deaths: 0, time: 0 };
  parts = []; toast = null;
  tut = { seen: new Set(), active: null, cur: null, t: 0 };
  for (const pl of players) { rec(pl.prof).plays++; pl.score = 0; pl.caps = 0; pl.falls = 0; if (!pl.remote) pl.st = statsOf(pl.prof, mode === 'battle'); }
  drops = []; for (const pl of players) pl.earned = 0;
  // 땅 바로 위에 떠 있는 점은 점프 안 해도 먹을 수 있게 땅 높이로 내린다
  for (const d of dots) {
    const tx = Math.floor(d.x / T);
    for (let ty = Math.floor(d.y / T) + 1; ty < LH && ty * T - d.y <= 72; ty++) {
      const v = tileAt(tx, ty);
      if (v === 1) { d.y = ty * T - 13; break; }
      if (v) break;
    }
    d.ox = d.x; d.oy = d.y;
  }
  spawnPlayer();
  const c = camTarget();
  cam = { x: clamp(c.x - VW / 2, 0, LW * T - VW), y: clamp(c.y - VH * 0.6, 0, LH * T - VH) };
}
let spawns = null;
function freeX(x, y) {   // 벽 속이면 출발점 쪽으로 당긴다
  const ty = Math.floor((y - 4) / T);
  return isSolid(Math.floor((x - PW / 2) / T), ty) || isSolid(Math.floor((x + PW / 2) / T), ty) ? respawn.x : x;
}
function placePlayer(pl, x, y, inv = 0) {
  pl.p = { x, y, vx: 0, vy: 0, onGround: true, gType: 'tile', face: x < LW * T / 2 ? 1 : -1, coyote: 0, sx: 1, sy: 1, inv, justJumped: false };
  pl.stroke = null; pl.ink = (pl.st || BASE_ST).inkMax; pl.deadT = 0;
  if (pl === cur) use(pl);
}
function spawnPlayer() {   // 모두 출발점(또는 체크포인트)에서 다시 시작
  players.forEach((pl) => {
    const i = pl.n;
    if (spawns) { const sp = spawns[i % spawns.length]; placePlayer(pl, sp.x, sp.y); }
    else placePlayer(pl, freeX(respawn.x + (i - (players.length - 1) / 2) * 26, respawn.y), respawn.y);
    pl.hp = (pl.st || BASE_ST).hpMax; pl.arrived = false;
  });
  lines = []; loops = [];
  use(players[0]);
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
    parts.push({ x, y, vx: Math.cos(a) * 260, vy: Math.sin(a) * 260, life: 1.4, max: 1.4, color: cur ? cur.col : COL.blue, size: 4, seek: cur });
  }
}
function updateParts(dt) {
  for (const q of parts) {
    q.life -= dt;
    if (q.seek && q.seek.p) {
      const tx = q.seek.p.x, ty = q.seek.p.y - PR;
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
  const cut = p && p.dropT > 0 ? p.dropY + 3 : -1e9;   // 아래키로 내려가는 중: 지금 선보다 높은 선은 무시
  if (cut > -1e9) { const f0 = fn; fn = (sy) => { if (sy > cut) f0(sy); }; }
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
    parts.push({ x: q.x, y: q.y, vx: (Math.random() - 0.5) * 40, vy: 20 + Math.random() * 40, life: 0.6, max: 0.6, color: ln.soft || COL.blueSoft, size: 3, g: 200 });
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

  // 아래키: 선(잉크) 위에 서 있을 때만, 그 선을 빠져나와 아래로 내려간다
  if (p.dropT > 0) p.dropT -= dt;
  if (keys.down && p.onGround && p.gType === 'line' && !stroke) {
    p.dropY = p.y; p.dropT = 0.28; p.onGround = false; p.vy = 80; p.y += 1; p.coyote = 0;
    p.sx = 0.85; p.sy = 1.15; puff(p.x, p.y, 3);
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
  if (p.onGround && p.gType === 'tile' && !stroke) ink = Math.min(ST.inkMax, ink + INK_REGEN * ST.regen * (lvNow().regen || 1) * dt);

  // 가시
  const tx0 = Math.floor((p.x - PW / 2) / T), tx1 = Math.floor((p.x + PW / 2) / T);
  const ty0 = Math.floor((p.y - PH) / T), ty1 = Math.floor((p.y - 0.5) / T);
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
    const v = tileAt(tx, ty), inX = p.x + PW / 2 > tx * T + 3 && p.x - PW / 2 < tx * T + T - 3;
    if (v === 2 && inX && p.y > ty * T + T - 14) hurt(tx * T + T / 2, true);
    if (v === 3 && inX && p.y - PH < ty * T + 14) { hurt(tx * T + T / 2); if (p.vy < 0) p.vy = 200; }
  }
}

// 잉크 쓰는 양: 업그레이드(알뜰 펜) × 스테이지 (튜토리얼은 연습이라 넉넉하게)
// 스테이지마다 잉크 규칙이 다르다 (배틀은 모두 기본): ink 쓰는 양 배수, drain 누르고 있는 동안 초당 닳는 양, life 선 시간, regen 차는 속도 배수
const lvNow = () => (mode !== 'battle' && LEVELS[curStage]) || {};
const inkMulNow = () => ST.inkMul * (lvNow().ink || 1);
const lineLifeNow = () => (lvNow().life || LINE_LIFE) + ((ST.life || LINE_LIFE) - LINE_LIFE);
// 한 번 맞을 때 깎이는 하트 (뒤 스테이지일수록 많이)
const dmgNow = () => (mode === 'battle' ? 0 : (LEVELS[curStage] && LEVELS[curStage].dmg) || 1);
function hurt(fromX, spike = false) {
  if (p.inv > 0 || state !== 'play') return;
  if (mode !== 'battle') hp = Math.max(0, hp - dmgNow());
  p.inv = 1.3; shake = 0.25; SFX.hurt();
  const d = Math.sign(p.x - fromX) || -p.face;
  p.vx = d * 280; p.vy = spike ? -560 : -420; p.onGround = false;
  if (stroke) { stroke = null; say('펜을 놓쳤다!', 1); }
  burst(p.x, p.y - PR, COL.red, 10);
  if (hp <= 0) die('잉크가 다 번졌다…');
}
function die(msg) {
  stats.deaths++; stroke = null;
  if (cur) { rec(cur.prof).deaths++; markDirty(); }
  burst(p.x, Math.min(p.y, LH * T) - PR, cur ? cur.col : COL.ink, 18, 300);
  if (mode === 'single') { state = 'dead'; stateT = 0; deadMsg = msg; return; }
  // 같이 하기: 그 사람만 잠깐 빠졌다가 다시 들어온다
  cur.deadT = mode === 'battle' ? 1.0 : 1.4; cur.deadMsg = msg;
  say(`${cur.name}: ${msg}`, 1.2);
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
// 올가미 배틀: 다른 플레이어도 가둘 수 있다
function rivalsIn(P) {
  if (mode !== 'battle') return [];
  return players.filter((o) => o !== cur && o.deadT <= 0 && o.p.inv <= 0 && enclosed(P, { x: o.p.x, y: o.p.y, w: PW, h: PH }));
}
function makeLoop(P, caught, rivals = []) {
  if (net) net.lp = { id: (net.lp ? net.lp.id : 0) + 1, enc: encPts(P, 40), t: time };
  for (const o of rivals) {
    cur.score++; cur.caps++;
    if (o.remote && net) { net.hits[o.peer] = (net.hits[o.peer] || 0) + 1; o.ghostT = time + 0.8; }
    o.deadT = 1.1; o.deadMsg = '갇혔다!'; o.stroke = null; o.trapped = { pts: P, t: 0, by: cur.col };
    burst(o.p.x, o.p.y - PR, o.col, 18, 280);
    seekers(o.p.x, o.p.y - PR, 6);
  }
  if (rivals.length) say(`${cur.name} → ${rivals.map((o) => o.name).join(', ')} 가두기!`, 1.3);
  for (const e of caught) {
    e.alive = false; stats.caps++;
    if (net) net.cap.add(enemies.indexOf(e));
    if (cur) { rec(cur.prof).caps++; cur.caps++; markDirty(); }
    burst(e.x, e.y - e.h / 2, enemyCol(e), 16, 260);
    seekers(e.x, e.y - e.h / 2, 8);
    popText(e.x, e.y - e.h - 6, '뿅!', cur ? cur.col : COL.ink, 22);
    if (!demoMode) spawnDrops(e.x, e.y - e.h / 2, e.drops || 3);
  }
  for (const d of dots) if (!d.taken && pip(P, d.x, d.y)) takeDot(d);
  loops.push({ pts: P, t: 0 });
  ink = Math.min(ST.inkMax, ink + CAPTURE_INK * (caught.length + rivals.length));
  shake = 0.15; SFX.capture();
  if (caught.length) say(caught.length > 1 ? `${caught.length}마리 한꺼번에 포획!` : '포획!', 1.1);
}
function cancelStroke() { ink = Math.min(ST.inkMax, ink + stroke.spent); stroke = null; }
function updatePen() {
  if (!stroke && keys.act && p.justJumped) {
    // 땅에서 누름 → 점프와 함께 '대기 중' 선 시작. TAP보다 오래 누르고 있으면 선으로 확정, 톡 떼면 취소(그냥 점프)
    const pb = PEN_BASE * inkMulNow();
    if (ink >= pb) {
      ink -= pb;
      stroke = { pts: [{ ...p.takeoff }], len: 0, spent: pb, startGrounded: true, gold: 0, age: 0, pending: true, air: false };
    }
  } else if (!stroke && pressed.act && !p.onGround) {
    // 공중에서 누름 → 그 자리부터 선 긋기 (톡 누르면 발밑에 작은 발판)
    const pb = PEN_BASE * inkMulNow();
    if (ink >= pb) {
      ink -= pb;
      stroke = { pts: [{ x: p.x, y: p.y }], len: 0, spent: pb, startGrounded: false, gold: 0, age: 0, pending: false, air: true };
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
  if (!stroke.pending && lvNow().drain) {   // 꾹 누르고만 있어도 잉크가 닳는다
    const dr = lvNow().drain * inkMulNow() * DT;
    ink -= dr; stroke.spent += dr;
    if (ink <= 0) { ink = 0; releaseStroke(); return; }
  }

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
      const caught = enemiesIn(poly), rv = rivalsIn(poly);
      if (caught.length || rv.length) { ink = Math.max(0, ink - d * INK_PER_PX * inkMulNow()); makeLoop(poly, caught, rv); stroke = null; return; }
    }
    P.push(np); stroke.len += d; ink -= d * INK_PER_PX * inkMulNow(); stroke.spent += d * INK_PER_PX * inkMulNow();
    if (ink <= 0) { ink = 0; releaseStroke(); return; }
  }
  const cand = candidatePoly();
  stroke.gold = cand ? enemiesIn(cand).length + rivalsIn(cand).length : 0;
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
    const caught = enemiesIn(cand), rv = rivalsIn(cand);
    if (caught.length || rv.length) { makeLoop(cand, caught, rv); return; }
  }
  if (Math.hypot(p.x - last.x, p.y - last.y) > 0.5) P.push({ x: p.x, y: p.y });
  if (!p.onGround && p.vy > -160) {
    // 공중에서 떼면 펜촉 받침이 생겨 그 자리에 선다
    var pad = [{ x: p.x - 16, y: p.y }, { x: p.x + 16, y: p.y }];
    p.vx = 0; land('line'); p.sx = 1.25; p.sy = 0.8; SFX.perch();
  } else if (s.len < 10) { stroke = s; cancelStroke(); SFX.fizzle(); return; }
  else { SFX.solid(); pad = peakCap(P); }
  const own = cur ? cur.n : 0;
  lines.push({ id: ++lineSeq, pts: P, pad, life: lineLifeNow(), l0: lineLifeNow(), owner: own, col: cur ? cur.col : COL.blue, soft: cur ? cur.soft : COL.blueSoft });
  const mine = lines.filter((l) => l.owner === own);   // 한 사람당 최대 MAX_LINES개
  if (mine.length > MAX_LINES) { dissolve(mine[0]); lines.splice(lines.indexOf(mine[0]), 1); }
}

// ---------- 적 ----------
function updateEnemies(dt) {
  for (const e of enemies) {
    if (!e.alive) continue;
    e.t += dt * (e.type === 'flyer' ? e.spd || 1 : 1);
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
  }
}
function enemyContact() {
  const pb = { x0: p.x - PW / 2 + 3, x1: p.x + PW / 2 - 3, y0: p.y - PH + 3, y1: p.y - 2 };
  for (const e of enemies) {
    if (e.alive && state === 'play' && e.x + e.w / 2 - 3 > pb.x0 && e.x - e.w / 2 + 3 < pb.x1 && e.y - 2 > pb.y0 && e.y - e.h + 3 < pb.y1) hurt(e.x);
  }
}

// ---------- 수집물 / 체크포인트 / 골 ----------
// 알갱이(점)는 펜마다 지갑(rec.bank)에 모여 업그레이드에 쓴다. 배틀과 시범에서는 모이지 않는다
let drops = [], demoDrops = null;
function bankDot(n = 1) {
  if (!cur || cur.remote || mode === 'battle' || demoMode) return;
  rec(cur.prof).bank += n; cur.earned = (cur.earned || 0) + n; markDirty();
}
function popText(x, y, txt, color = COL.ink, size = 16) {
  parts.push({ x, y, vx: 0, vy: -70, life: 0.8, max: 0.8, color, txt, size, g: 0 });
}
function takeDot(d) {
  d.taken = true; d.respawnT = 7; stats.dots++; ink = Math.min(ST.inkMax, ink + 6); SFX.dot();
  if (net && mode === 'coop') net.got.add(dots.indexOf(d));
  if (cur) { rec(cur.prof).dots++; markDirty(); }
  bankDot(1);
  burst(d.x, d.y, COL.ink, 5, 120);
}
// 가둔 몬스터는 '뿅!' 하고 사라지며 알갱이를 몇 개 떨어뜨린다
function spawnDrops(x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.45 + (Math.random() - 0.5) * 0.25, sp = 300 + Math.random() * 90;
    drops.push({ x, y, vx: Math.cos(a) * sp * 0.9, vy: Math.sin(a) * sp, t: 0, life: 14, rest: false });
  }
}
function dropFloor(x, y0, y1) {   // y0→y1로 내려가는 동안 처음 닿는 바닥 높이
  for (let ty = Math.floor(y0 / T); ty <= Math.floor(y1 / T); ty++) if (isSolid(Math.floor(x / T), ty) && ty * T >= y0 - 0.5) return ty * T;
  const ls = lineSupport(x, y0, 0.5, y1 - y0 + 0.5);
  return ls;
}
function updateDrops(dt) {
  for (const d of drops) {
    d.t += dt; d.life -= dt;
    if (d.rest) {   // 받치던 선이 사라지면 다시 떨어진다
      if (dropFloor(d.x, d.y, d.y + 2) === null) d.rest = false;
      continue;
    }
    d.vy = Math.min(d.vy + 1100 * dt, 520); d.vx *= 1 - 1.4 * dt;
    const nx = d.x + d.vx * dt;
    if (isSolid(Math.floor(nx / T), Math.floor((d.y - 4) / T))) d.vx *= -0.5; else d.x = nx;
    const ny = d.y + d.vy * dt;
    if (d.vy > 0) {
      const fl = dropFloor(d.x, d.y, ny);
      if (fl !== null) { d.y = fl; if (d.vy > 160) { d.vy *= -0.38; d.vx *= 0.7; } else { d.vy = 0; d.vx = 0; d.rest = true; } continue; }
    } else if (isSolid(Math.floor(d.x / T), Math.floor((ny - 9) / T))) { d.vy = 0; continue; }
    d.y = ny;
    if (d.y > LH * T + 60) d.life = 0;
  }
  drops = drops.filter((d) => d.life > 0);
}
// 플레이어 한 명이 닿는 것들 (점, 체크포인트, 도착)
function playerWorld() {
  const reach = 20 + ST.mag * 12, hx = p.x, hy = p.y - PR;
  if (p.onGround && p.gType === 'tile') {
    const ty = Math.floor((p.y + 1) / T);
    stepOnCrumble(Math.floor((p.x - PW / 2 + 1) / T), ty); stepOnCrumble(Math.floor((p.x + PW / 2 - 1) / T), ty);
  }
  for (const sw of saws) if (Math.hypot(hx - sw.x, hy - sw.y) < sw.r + PR - 2) hurt(sw.x);
  for (const d of dots) {
    if (d.taken) continue;
    const dx = hx - d.x, dy = hy - d.y, dd = Math.hypot(dx, dy);
    if (dd < 20) takeDot(d);
    else if (dd < reach && mode !== 'battle') { const k = Math.min(dd - 4, 520 * DT) / dd; d.x += dx * k; d.y += dy * k; }   // 알갱이 자석
  }
  if (!demoMode) for (const d of drops) {
    if (d.t < 0.35 || d.life <= 0) continue;
    const dx = hx - d.x, dy = hy - (d.y - 5), dd = Math.hypot(dx, dy);
    if (dd < 22) {
      d.life = 0; ink = Math.min(ST.inkMax, ink + 3); SFX.dot(); bankDot(1);
      burst(d.x, d.y - 5, COL.ink, 4, 110); popText(d.x, d.y - 14, '+1', cur ? cur.col : COL.ink, 13);
    } else if (dd < reach + 10) { const k = Math.min(dd - 4, 520 * DT) / dd; d.x += dx * k; d.y += dy * k; d.rest = false; d.vy = Math.min(d.vy, 0); }
  }
  for (const c of checkpoints) {
    if (!c.on && Math.abs(p.x - c.x) < 40 && Math.abs(p.y - c.y) < 64) {
      for (const o of checkpoints) if (o.x < c.x) o.on = true;
      c.on = true; respawn = { x: c.x, y: c.y }; ink = ST.inkMax; SFX.check(); say('체크포인트!', 1);
    }
  }
  if (goal && !demoMode && Math.hypot(p.x - goal.x, p.y - PR - (goal.y - 40)) < 40) {
    if (mode === 'single') { stageClear(); return; }
    cur.arrived = true; stroke = null; SFX.check(); burst(goal.x, goal.y - 40, cur.col, 24, 300);
    const left = players.filter((o) => !o.arrived && o !== cur).length;
    if (left === 0) stageClear();
    else say(`${cur.name} 도착! 친구 ${left}명을 기다려요`, 1.8);
  }
}
function stageClear() {
  state = 'clear'; stateT = 0; focusId = 'next'; SFX.win(); burst(goal.x, goal.y - 40, COL.gold, 40, 360);
  firstClear = false; bestNow = false;
  const tm = Math.round(stats.time * 10) / 10;
  for (const pl of players) {
    const r = rec(pl.prof);
    if (r.cleared < curStage) { r.cleared = curStage; firstClear = true; }
    if (!r.best[curStage] || tm < r.best[curStage]) { r.best[curStage] = tm; bestNow = true; }
    r.clears++; if (mode === 'coop') r.coop++;
  }
  markDirty();
}
function updateWorld(dt) {
  for (const d of dots) {
    d.t += dt;
    if (mode === 'battle' && d.taken && (d.respawnT -= dt) <= 0) { d.taken = false; if (d.ox !== undefined) { d.x = d.ox; d.y = d.oy; } }   // 배틀에서는 점이 다시 생긴다
  }
  for (const ln of lines) ln.life -= dt;
  for (const ln of lines) if (ln.life <= 0) dissolve(ln);
  lines = lines.filter((ln) => ln.life > 0);
  for (const lp of loops) lp.t += dt;
  loops = loops.filter((lp) => lp.t < 0.7);
  updateDrops(dt);
  updateHazards(dt);
  if (net && mode === 'coop') stats.caps = enemies.filter((e) => !e.alive).length;   // 온라인: 팀 전체 포획 수
  for (const gt of gates) {
    if (gt.open || stats.caps < gt.need) continue;
    gt.open = true;
    for (let y = gt.y0; y <= gt.y1; y++) { grid[y][gt.x] = 0; if (y % 2 === 0) burst(gt.x * T + T / 2, y * T + T / 2, COL.ink, 3, 160); }
    SFX.check(); shake = 0.2; say('잉크 자물쇠가 풀렸어요!', 1.6);
  }
  if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
}

// 카메라가 따라갈 곳: 혼자면 그 플레이어(앞쪽을 조금 더), 같이 하면 아직 도착 안 한 사람들의 가운데
function camTarget() {
  let list = players.filter((pl) => pl.p && !pl.arrived && (demoMode ? pl === players[0] : true));
  if (net) list = list.includes(players[0]) ? [players[0]] : list.slice(0, 1);   // 온라인: 내 점을 따라간다 (도착하면 친구를 구경)
  if (!list.length) return goal ? { x: goal.x, y: goal.y } : { x: LW * T / 2, y: LH * T / 2 };
  if (list.length === 1) { const q = list[0].p; return { x: q.x + VW * 0.08 + q.face * 30, y: q.y }; }
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const pl of list) { x0 = Math.min(x0, pl.p.x); x1 = Math.max(x1, pl.p.x); y0 = Math.min(y0, pl.p.y); y1 = Math.max(y1, pl.p.y); }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}
function updateCamera(dt) {
  const c = camTarget();
  const tx = c.x - VW / 2, ty = c.y - VH * 0.6;
  cam.x += (tx - cam.x) * Math.min(1, dt * 6);
  cam.y += (ty - cam.y) * Math.min(1, dt * 5);
  cam.x = clamp(cam.x, 0, LW * T - VW);
  cam.y = clamp(cam.y, 0, LH * T - VH);
}
// 같이 하기: 앞선 사람(도착점에 가장 가까운 사람)
function leader(except) {
  const list = activePlayers().filter((pl) => pl !== except && pl.p.onGround);
  if (!list.length || !goal) return null;
  const dg = (pl) => Math.hypot(pl.p.x - goal.x, pl.p.y - goal.y);
  return list.sort((a, b) => dg(a) - dg(b))[0];
}
// 너무 멀리 떨어지면 뒤처진 사람을 앞선 사람 옆으로 데려온다 (한 화면에 다 보이도록)
function keepTogether() {
  const list = activePlayers();
  if (list.length < 2) return;
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const pl of list) { x0 = Math.min(x0, pl.p.x); x1 = Math.max(x1, pl.p.x); y0 = Math.min(y0, pl.p.y); y1 = Math.max(y1, pl.p.y); }
  if (x1 - x0 < VW - 120 && y1 - y0 < VH - 110) return;
  const lead = leader(null);
  if (!lead) return;
  const dg = (pl) => Math.hypot(pl.p.x - goal.x, pl.p.y - goal.y);
  const back = list.filter((pl) => pl !== lead).sort((a, b) => dg(b) - dg(a))[0];
  puff(back.p.x, back.p.y, 6);
  placePlayer(back, lead.p.x, lead.p.y, 1.2);
  back.p.y = lead.p.y; back.p.gType = lead.p.gType;
  puff(back.p.x, back.p.y, 6);
  say(`${back.name}, 이리 와요!`, 1.1);
}
function respawnOne(pl) {
  let x = respawn.x, y = respawn.y;
  if (mode === 'battle' && spawns) {   // 다른 사람과 가장 먼 출발점에서
    let best = null, bd = -1;
    for (const sp of spawns) {
      const d = Math.min(...players.filter((o) => o !== pl && o.p).map((o) => Math.hypot(o.p.x - sp.x, o.p.y - sp.y)));
      if (d > bd) { bd = d; best = sp; }
    }
    x = best.x; y = best.y;
  } else {
    const lead = leader(pl);
    if (lead && lead.p.gType === 'tile') { x = lead.p.x; y = lead.p.y; }
  }
  placePlayer(pl, x, y, mode === 'battle' ? 2 : 1.5);
  pl.hp = (pl.st || BASE_ST).hpMax; pl.trapped = null; puff(x, y, 6);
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
  keep(); use(players[0]);
  demoDrops = drops; drops = [];
  snap = structuredClone({ pls: players.map((pl) => ({ p: pl.p, ink: pl.ink, stroke: pl.stroke, hp: pl.hp, deadT: pl.deadT, arrived: pl.arrived })),
    lines, loops, enemies, dots, checkpoints, respawn, stats, cam, toast });
  demoMode = true;
  demo = { z, i: 0, st: 0, started: false, end: 0, y0: 0, ok: false };
  parts = []; lines = []; loops = []; ink = ST.inkMax; toast = null;
  for (const k in demoKeys) demoKeys[k] = false;
  z.setup();
  cam.x = clamp(p.x - VW * 0.42 + 30, 0, LW * T - VW);
  cam.y = clamp(p.y - VH * 0.6, 0, LH * T - VH);
  state = 'demo';
}
function endDemo() {
  const z = demo.z;
  z.ok = demo.ok;
  ({ lines, loops, enemies, dots, checkpoints, respawn, stats, cam, toast } = snap);
  players.forEach((pl, i) => Object.assign(pl, snap.pls[i]));
  use(players[0]);
  snap = null; demo = null; demoMode = false; parts = []; drops = demoDrops || [];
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
// 누구 한 명이라도 조건을 만족하면 true (혼자일 때는 그 사람)
function anyP(fn) {
  const was = cur; let r = false;
  for (const pl of activePlayers()) { use(pl); if (fn()) { r = true; break; } }
  if (was) use(was);
  return r;
}
function checkTutorials() {
  if (!tutorialsOn) return;
  const a = tut.active;
  if (a) {
    if (anyP(a.done)) { tut.active = null; say('잘했어요!', 1.4); SFX.check(); return; }
    if (anyP(() => p.x > a.endX)) tut.active = null;
    if (realPressed.replay || (tap && bannerBox && tap.x >= bannerBox.x && tap.x <= bannerBox.x + bannerBox.w && tap.y >= bannerBox.y && tap.y <= bannerBox.y + bannerBox.h)) {
      startDemo(a); return;
    }
  }
  for (const z of ZONES) {
    if (!tut.seen.has(z.id) && anyP(z.trigger)) {
      tut.seen.add(z.id); tut.active = null;
      if (anyP(z.done)) continue;   // 이미 해낸 구간이면 건너뜀
      startIntro(z); return;
    }
  }
}
function simulate(dt) {
  keep();
  const list = demoMode ? [players[0]] : activePlayers().filter((pl) => !pl.remote);
  for (const pl of list) {
    use(pl);
    if (demoMode) { keys = demoKeys; pressed = demoPressed; }
    else rec(pl.prof).time += dt;
    updatePlayer(dt);
    updatePen();
    enemyContact();
    playerWorld();
    if (!demoMode && state === 'play' && p.y > LH * T + 80) {
      if (mode === 'battle') { cur.falls++; if (cur.score > 0) cur.score--; die('떨어졌다! (-1점)'); }
      else { hp = Math.max(0, hp - dmgNow()); die('떨어졌다!'); }
    }
    keep();
    if (state !== 'play' && state !== 'demo') break;
  }
  if (!demoMode && mode !== 'single') {
    for (const pl of players) {
      if (pl.trapped) pl.trapped.t += dt;
      if (!pl.remote && pl.deadT > 0 && (pl.deadT -= dt) <= 0) respawnOne(pl);
    }
    if (mode === 'coop' && state === 'play' && !net) keepTogether();
  }
  for (const pl of demoMode ? [players[0]] : players) updateLook(pl, dt);
  use(players[0]);
  if (demoMode) { keys = demoKeys; pressed = demoPressed; }
  if (net && !net.host && mode === 'coop') followEnemies(dt); else updateEnemies(dt);
  updateWorld(dt);
  updateParts(dt);
  updateCamera(dt);
}

// ---------- 화면 버튼: 그릴 때 등록하고, 누르거나(터치/클릭) 키보드로 고른다 ----------
let ui = [], uiNext = [], focusId = 'single', dialog = null;
function btn(id, x, y, w, h, fn, nav = true) { uiNext.push({ id, x, y, w, h, fn, nav }); return focusId === id; }
const inBox = (q, b) => q.x >= b.x && q.x <= b.x + b.w && q.y >= b.y && q.y <= b.y + b.h;
const hitAt = (q) => (q ? ui.find((b) => inBox(q, b)) : null);
function uiInput(nav = true) {
  if (hover) { const b = hitAt(hover); if (b && b.nav) focusId = b.id; hover = null; }
  if (tap) { const b = hitAt(tap); if (b) { focusId = b.id; b.fn(); return true; } }
  if (!nav) return false;
  const list = ui.filter((b) => b.nav);
  if (!list.length) return false;
  let i = list.findIndex((b) => b.id === focusId);
  if (i < 0) { focusId = list[0].id; i = 0; }
  if (realPressed.left || realPressed.up) focusId = list[(i - 1 + list.length) % list.length].id;
  if (realPressed.right || realPressed.down) focusId = list[(i + 1) % list.length].id;
  if (realPressed.start) { const bb = list.find((q) => q.id === focusId); if (bb) { bb.fn(); return true; } }
  return false;
}
// 대화 상자: { title, body: [...], buttons: [{ label, fn }], cancel }
function openDialog(d) { dialog = d; focusId = 'dlg0'; }
function closeDialog() { dialog = null; }
function confirmLeave(go) {   // 저장 안 한 기록이 있으면 묻고 나간다
  if (!dirty) { go(); return; }
  openDialog({
    title: '기록을 저장할까요?', body: ['저장하지 않은 기록이 있어요.', '저장하지 않으면 마지막으로 저장한 때로 돌아가요.'],
    buttons: [
      { label: '저장하고 나가기', fn: () => { closeDialog(); saveNow(); go(); } },
      { label: '저장 안 함', fn: () => { closeDialog(); discardChanges(); go(); } },
      { label: '취소', fn: closeDialog },
    ],
  });
}
function goTitle() { confirmLeave(() => { netLeave(); state = 'title'; stroke = null; players = []; mode = 'single'; focusId = 'single'; }); }
function openPause() {
  if (net) {
    openDialog({
      title: '메뉴', body: ['온라인에서는 게임이 멈추지 않아요.', dirty ? '저장하지 않은 기록이 있어요.' : '기록은 모두 저장돼 있어요.'],
      buttons: [
        { label: '계속하기', fn: closeDialog },
        { label: '저장하기', fn: () => { saveNow(); dialog.body[1] = '기록은 모두 저장돼 있어요.'; } },
        ...(net.host ? [{ label: '모두 방으로', fn: () => { closeDialog(); netToRoom(); } }] : []),
        { label: '방 나가기', fn: () => { closeDialog(); netLeave(); openOnline(); } },
      ],
      cancel: closeDialog,
    });
    return;
  }
  const back = mode === 'battle' ? '모드 고르기' : '스테이지 목록';
  openDialog({
    title: '잠깐 멈춤', body: [dirty ? '저장하지 않은 기록이 있어요.' : '기록은 모두 저장돼 있어요.'],
    buttons: [
      { label: '계속하기', fn: closeDialog },
      { label: '저장하기', fn: () => { saveNow(); dialog.body = ['기록은 모두 저장돼 있어요.']; } },
      { label: back, fn: () => { closeDialog(); if (mode === 'battle') openModes(); else openStages(); } },
      { label: '처음 화면', fn: () => { closeDialog(); goTitle(); } },
    ],
    cancel: closeDialog,
  });
}

// ---------- 혼자 하기: 누구로 할까요? ----------
let profFor = 'single';   // 'single' | 'online'
// 혼자 하기는 내 캐릭터 하나만, 온라인은 고르기 없이 바로 내 방으로 (튜토리얼은 고르기)
function openProfiles(forWhat = 'single') {
  state = 'profiles'; profFor = forWhat; mode = 'single'; players = []; focusId = 'prof-me';
  if (forWhat === 'online') pickProfile(save.last);
}
function pickProfile(id) {
  save.last = id; storeLocal();
  mode = 'single'; players = [makePlayer(0, 'all', id)];
  const online = profFor === 'online';
  const go = () => { if (online) { players = []; openOnline(true); } else { players = [Object.assign(makePlayer(0, 'all', id), { name: myName() })]; openStages(); } };
  if (online) players = [];
  else players[0].name = myName();
  // 튜토리얼은 혼자 하기든 같이 하기든 고르기: 하거나 건너뛰거나 (건너뛰면 그 펜은 다시 묻지 않고, 스테이지 고르기에서 언제든 할 수 있다)
  if (rec(id).cleared < 0 && !rec(id).tutSkip) {
    openDialog({
      title: '튜토리얼을 할까요?',
      body: ['아직 튜토리얼을 안 했어요. 선 긋기 · 공중 발판 · 가두기를', online ? '먼저 배워 봐도 되고, 건너뛰고 바로 친구랑 놀아도 돼요.' : '먼저 배워 봐도 되고, 건너뛰고 바로 스테이지로 가도 돼요.'],
      buttons: [{ label: online ? '건너뛰고 같이 하기' : '건너뛰기', fn: () => { closeDialog(); rec(id).tutSkip = true; if (!dirty) storeLocal(); go(); } },
                { label: '튜토리얼 하기', fn: () => { closeDialog(); profFor = 'single'; mode = 'single'; players = [Object.assign(makePlayer(0, 'all', id), { name: myName() })]; startStage(0); } }],
      cancel: closeDialog,
    });
    return;
  }
  go();
}

// ---------- 이름 정하기 (처음 화면) ----------
// 캔버스 위에 진짜 입력 칸을 올려서 한글 입력과 폰 키보드가 그대로 된다
const nameIn = document.createElement('input');
nameIn.id = 'nameIn'; nameIn.type = 'text'; nameIn.maxLength = 12; nameIn.autocomplete = 'off'; nameIn.spellcheck = false;
nameIn.placeholder = '이름을 적어 주세요'; nameIn.setAttribute('aria-label', '플레이어 이름');
Object.assign(nameIn.style, { position: 'fixed', display: 'none', zIndex: 20, boxSizing: 'border-box', textAlign: 'center', border: '3px solid #1b1b2f',
  borderRadius: '14px', background: '#fffdf7', color: '#1b1b2f', outline: 'none', padding: '0 12px', userSelect: 'text', webkitUserSelect: 'text', touchAction: 'auto' });
document.body.appendChild(nameIn);
const NAME_BOX = { x: VW / 2 - 210, y: 214, w: 420, h: 64 };
let nameScr = null, nameAsked = false;
function openName(back, first = false) {
  nameScr = { back, first }; state = 'name'; focusId = 'nm-ok'; toast = null;
  nameIn.value = save.name || '';
  placeNameIn(); nameIn.style.display = 'block';
  try { nameIn.focus(); } catch (e) { /* 없음 */ }
}
function placeNameIn() {
  const r = cvs.getBoundingClientRect(), k = r.width / VW;
  Object.assign(nameIn.style, { left: r.left + NAME_BOX.x * k + 'px', top: r.top + NAME_BOX.y * k + 'px', width: NAME_BOX.w * k + 'px', height: NAME_BOX.h * k + 'px', fontSize: Math.max(16, 28 * k) + 'px', fontWeight: '800', fontFamily: 'inherit' });
}
function closeName() { nameIn.style.display = 'none'; nameIn.blur(); const b = nameScr ? nameScr.back : null; nameScr = null; if (b) b(); else state = 'title'; }
function nameOk() {
  if (state !== 'name') return;
  const v = tidyName(nameIn.value);
  if (!v) { say('이름을 한 글자 이상 적어 주세요', 1.4); SFX.hurt(); return; }
  save.name = v;
  if (dirty) markDirty(); else saveNow(true);
  SFX.check();
  closeName();
  say(`반가워요, ${v}!`, 1.6);
}
function nameBack() { if (state === 'name') closeName(); }
function updateName() {
  if (realPressed.menu) { nameBack(); return; }
  placeNameIn();
  if (document.activeElement !== nameIn) uiInput();   // 입력 칸에 글자를 쓰는 중이면 키보드는 입력 칸 차지
  else if (tap) uiInput(false);
}
function drawName() {
  drawGrid(time * 20, 0);
  const first = nameScr && nameScr.first;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 40px ${UI}`; ctx.fillText(first ? '반가워요! 이름이 뭐예요?' : '이름 바꾸기', VW / 2, 112);
  ctx.font = `600 16px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
  ctx.fillText('혼자 할 때와 온라인 친구들 화면에 이 이름이 보여요 (12글자까지)', VW / 2, 150);
  avatar(VW / 2, 186, 16, profCol(save.last), Math.sin(time * 2) > 0 ? 1 : -1, lookOf(save.last));
  // 입력 칸 자리 (진짜 입력 칸이 그 위에 올라간다)
  ctx.fillStyle = '#fffdf7'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(NAME_BOX.x, NAME_BOX.y, NAME_BOX.w, NAME_BOX.h, 14); ctx.fill(); ctx.stroke();
  const bw = 200, by = 318;
  const ok = btn('nm-ok', VW / 2 - bw - 8, by, bw, 50, nameOk);
  uiButton(VW / 2 - bw - 8, by, bw, 50, '이걸로 할래요!', ok, true);
  const bk = btn('nm-back', VW / 2 + 8, by, bw, 50, nameBack);
  uiButton(VW / 2 + 8, by, bw, 50, first ? '나중에 할게요' : '취소', bk);
  ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.textAlign = 'center';
  ctx.fillText('처음 화면에서 언제든 다시 바꿀 수 있어요', VW / 2, 404);
  if (toast) { ctx.font = `800 18px ${UI}`; ctx.fillStyle = COL.red; ctx.globalAlpha = clamp(toast.t * 3, 0, 1); ctx.fillText(toast.text, VW / 2, 296); ctx.globalAlpha = 1; }
}

// ---------- 꾸미기 방 ----------
let cust = null;
function openCustom(profId, back) {
  cust = { id: profId, tab: 'item', back, sim: { y: 0, vy: 0, ground: true, t: 0.6 }, acc: null };
  state = 'custom'; focusId = 'it-' + lookOf(profId).item;
}
function setLook(kind, v) {
  const r = rec(cust.id);
  if (kind === 'item') { if (v === 'cap') delete r.item; else r.item = v; }
  else if (v === 'normal') delete r.eyes; else r.eyes = v;
  markDirty(); SFX.pen();
  cust.sim.t = Math.min(cust.sim.t, 0.15);   // 고르면 바로 한 번 뛰어서 보여 준다
}
function closeCustom() { const b = cust.back; cust = null; b(); }
function updateCustom(dt) {
  if (realPressed.menu) { closeCustom(); return; }
  const S = cust.sim;
  if (S.ground) { if ((S.t -= dt) <= 0) { S.vy = -JUMP_V; S.ground = false; SFX.jump(); } }
  else {
    S.vy = Math.min(S.vy + GRAV * dt, MAX_FALL); S.y += S.vy * dt;
    if (S.y >= 0) { S.y = 0; S.vy = 0; S.ground = true; S.t = 1.4; }
  }
  const fake = { p: { onGround: S.ground, vy: S.vy, vx: 0, face: 1, x: 0, y: 0 }, acc: cust.acc };
  updateLook(fake, dt); cust.acc = fake.acc;
  uiInput();
}
function drawCustom() {
  drawGrid(time * 20, 0);
  const id = cust.id, col = profCol(id), lk = lookOf(id), S = cust.sim;
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 34px ${UI}`; ctx.fillText('꾸미기 방', VW / 2, 58);
  ctx.font = `600 14px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.7)';
  ctx.fillText('아이템은 하나만 쓸 수 있어요 · 뛰었다 내려오면 살짝 들썩!', VW / 2, 86);
  // 미리 보기
  const px = 40, py = 106, pw = 350, ph = 340, cx = px + pw / 2, R = 52, gy = py + ph - 58;
  sticker(px, py, pw, ph, false);
  const shadowK = 1 - Math.min(1, -S.y / 140);
  ctx.fillStyle = `rgba(27,27,47,${0.18 * shadowK})`; ctx.beginPath(); ctx.ellipse(cx, gy + 4, 46 * shadowK + 10, 7, 0, 0, TAU); ctx.fill();
  const L = []; for (let i = 0; i <= 20; i++) L.push({ x: cx - 120 + i * 12, y: gy + 4 + Math.sin(i * 1.3) * 1.2 });
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  path(L); ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.stroke();
  const a = cust.acc, blink = time % 3.6 < 0.12;
  const sq = S.ground && S.t > 1.25 ? 1 - (S.t - 1.25) * 1.6 : 1;   // 착지 순간 살짝 찌그러짐
  ctx.save(); ctx.translate(cx, gy); ctx.scale(2 - sq, sq);
  drawChar(0, -R + S.y * 1.1 / (sq || 1), R, col, { f: 1, item: lk.item, eyes: lk.eyes, blink, ly: clamp(S.vy / 600, -1, 1) * 1.5, off: a ? { x: a.x, y: a.y, rot: a.rot } : null });
  ctx.restore();
  ctx.textAlign = 'center'; ctx.fillStyle = col; ctx.font = `800 24px ${UI}`; ctx.fillText(profName(id), cx, py + ph - 18);
  // 탭
  const tabs = [['item', '아이템'], ['eyes', '눈 모양']];
  tabs.forEach(([k, label], i) => {
    const x = 430 + i * 170, y = 104, w = 160, h = 40, sel = cust.tab === k;
    const on = btn('tab-' + k, x, y, w, h, () => { cust.tab = k; SFX.pen(); });
    ctx.fillStyle = sel ? COL.ink : on ? '#e3ebfc' : '#fffdf7'; ctx.strokeStyle = on ? COL.blue : COL.ink; ctx.lineWidth = on ? 3.5 : 2.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 20); ctx.fill(); ctx.stroke();
    ctx.fillStyle = sel ? '#fff' : COL.ink; ctx.font = `800 16px ${UI}`; ctx.textBaseline = 'middle'; ctx.fillText(label, x + w / 2, y + h / 2 + 1); ctx.textBaseline = 'alphabetic';
  });
  // 고르기 칸
  const list = cust.tab === 'item' ? ITEMS : EYES, isItem = cust.tab === 'item';
  const cols = 6, tw = 78, th = isItem ? 84 : 96, gap = 8, gx = 430, gy0 = 156;
  list.forEach(([k, label], i) => {
    const x = gx + (i % cols) * (tw + gap), y = gy0 + Math.floor(i / cols) * (th + gap);
    const sel = (isItem ? lk.item : lk.eyes) === k;
    const on = btn((isItem ? 'it-' : 'ey-') + k, x, y, tw, th, () => setLook(cust.tab, k));
    ctx.fillStyle = sel ? '#e3ebfc' : '#fffdf7'; ctx.strokeStyle = on ? COL.blue : sel ? COL.blue : COL.ink; ctx.lineWidth = on ? 3.5 : sel ? 3 : 2;
    ctx.beginPath(); ctx.roundRect(x, y, tw, th, 12); ctx.fill(); ctx.stroke();
    drawChar(x + tw / 2, y + (isItem ? 44 : 46), isItem ? 16 : 21, col, { f: 1, item: isItem ? k : lk.item, eyes: isItem ? lk.eyes : k });
    ctx.fillStyle = COL.ink; ctx.font = `700 11px ${UI}`; ctx.textAlign = 'center'; ctx.fillText(label, x + tw / 2, y + th - 7);
    if (sel) { ctx.fillStyle = COL.blue; ctx.beginPath(); ctx.arc(x + tw - 9, y + 9, 7, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `800 10px ${UI}`; ctx.fillText('✓', x + tw - 9, y + 12.5); }
  });
  // 아래 버튼
  const done = btn('cu-done', px, 466, 170, 46, closeCustom);
  uiButton(px, 466, 170, 46, '다 했어요!', done, true);
  const cb = btn('cu-col', px + 180, 466, 170, 46, () => openColor(id, () => { state = 'custom'; focusId = 'cu-col'; }));
  uiButton(px + 180, 466, 170, 46, '색 바꾸기', cb);
  // 무지개 동그라미
  for (let k = 0; k < 6; k++) { ctx.fillStyle = rgbHex(...hsvRgb(k * 60, 0.75, 0.9)); ctx.beginPath(); ctx.moveTo(px + 206, 489); ctx.arc(px + 206, 489, 9, k * TAU / 6, (k + 1) * TAU / 6); ctx.fill(); }
  backButton(closeCustom);
  if (toast) { ctx.font = `800 18px ${UI}`; ctx.fillStyle = COL.red; ctx.globalAlpha = clamp(toast.t * 3, 0, 1); ctx.textAlign = 'center'; ctx.fillText(toast.text, cx, py + 30); ctx.globalAlpha = 1; }
}

// ---------- 업그레이드 작업실: 모은 알갱이로 펜을 키운다 ----------
let shop = null;
function openShop(profId, back) { shop = { id: profId, back, flash: {} }; state = 'shop'; focusId = 'up-' + UPGRADES[0].id; toast = null; }
function closeShop() { const b = shop.back; shop = null; b(); }
function buyUp(u) {
  const r = rec(shop.id), l = r.up[u.id] | 0;
  if (l >= u.max) { say('이미 최고 레벨이에요!', 1.2); SFX.fizzle(); return; }
  const c = u.cost(l);
  if (r.bank < c) { say(`알갱이가 ${c - r.bank}개 모자라요`, 1.4); SFX.hurt(); return; }
  r.bank -= c; r.up[u.id] = l + 1; markDirty(); SFX.check();
  shop.flash[u.id] = 0.6;
  say(l + 1 >= u.max ? `${u.name} 최고 레벨!` : `${u.name} Lv.${l + 1}!`, 1.2);
}
function updateShop(dt) {
  if (realPressed.menu) { closeShop(); return; }
  for (const k in shop.flash) shop.flash[k] = Math.max(0, shop.flash[k] - dt);
  uiInput();
}
function upIcon(id, x, y, col) {
  ctx.lineWidth = 2.5; ctx.strokeStyle = COL.ink; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (id === 'tank') {   // 잉크병
    ctx.fillStyle = '#fffdf7'; ctx.beginPath(); ctx.roundRect(x - 13, y - 8, 26, 22, 6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(x - 10, y + 1, 20, 10, 3); ctx.fill();
    ctx.fillStyle = COL.ink; ctx.fillRect(x - 6, y - 16, 12, 8);
  } else if (id === 'thrift') {   // 펜촉 + 작은 물방울
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x - 9, y - 14); ctx.lineTo(x + 9, y - 14); ctx.lineTo(x + 6, y + 4); ctx.lineTo(x, y + 14); ctx.lineTo(x - 6, y + 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x, y + 4); ctx.lineTo(x, y + 12); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y - 2, 2.5, 0, TAU); ctx.fill(); ctx.stroke();
  } else if (id === 'heart') heart(x, y - 11, 24, true);
  else if (id === 'refill') {   // 물방울 + 위 화살표
    ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x - 4, y - 15); ctx.bezierCurveTo(x - 4, y - 6, x - 15, y + 2, x - 15, y + 7);
    ctx.arc(x - 4, y + 7, 11, Math.PI, 0, true); ctx.bezierCurveTo(x + 7, y + 2, x - 4, y - 6, x - 4, y - 15); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 11, y + 10); ctx.lineTo(x + 11, y - 10); ctx.moveTo(x + 5, y - 4); ctx.lineTo(x + 11, y - 10); ctx.lineTo(x + 17, y - 4); ctx.stroke();
  } else if (id === 'last') {   // 구불 선 + 작은 시계
    ctx.strokeStyle = col; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(x - 16, y + 8); ctx.bezierCurveTo(x - 8, y - 12, x, y + 14, x + 6, y - 4); ctx.stroke();
    ctx.lineWidth = 2.2; ctx.strokeStyle = COL.ink; ctx.fillStyle = '#fffdf7'; ctx.beginPath(); ctx.arc(x + 9, y - 8, 8, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 9, y - 8); ctx.lineTo(x + 9, y - 13); ctx.moveTo(x + 9, y - 8); ctx.lineTo(x + 13, y - 6); ctx.stroke();
  } else if (id === 'magnet') {   // 말굽 자석
    ctx.lineWidth = 9; ctx.strokeStyle = COL.ink; ctx.beginPath(); ctx.arc(x, y - 2, 10, Math.PI, 0, false); ctx.lineTo(x + 10, y + 10); ctx.moveTo(x - 10, y - 2); ctx.lineTo(x - 10, y + 10); ctx.stroke();
    ctx.lineWidth = 5; ctx.strokeStyle = COL.red; ctx.beginPath(); ctx.arc(x, y - 2, 10, Math.PI, 0, false); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(x - 14, y + 7, 8, 5); ctx.fillRect(x + 6, y + 7, 8, 5);
  }
}
function drawShop() {
  drawGrid(time * 20, 0);
  const id = shop.id, r = rec(id), col = profCol(id);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 34px ${UI}`; ctx.fillText('업그레이드 작업실', VW / 2, 58);
  ctx.font = `600 14px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.7)';
  ctx.fillText('스테이지에서 모은 알갱이로 펜을 키워요 · 몬스터를 가두면 알갱이가 뿅! (올가미 배틀에서는 모두 기본 능력)', VW / 2, 86);
  // 지갑
  const wx = VW - 210, wy = 18;
  sticker(wx, wy, 190, 46, false);
  avatar(wx + 26, wy + 28, 13, col, 1, lookOf(id));
  dotIcon(wx + 60, wy + 24, 7);
  ctx.fillStyle = COL.ink; ctx.font = `800 22px ${UI}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(String(r.bank), wx + 74, wy + 25);
  ctx.font = `600 12px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.textAlign = 'right'; ctx.fillText('알갱이', wx + 180, wy + 26);
  // 업그레이드 줄
  const x0 = 70, w = VW - 140, h = 56, gap = 7, y0 = 104;
  UPGRADES.forEach((u, i) => {
    const y = y0 + i * (h + gap), l = r.up[u.id] | 0, maxed = l >= u.max, c = maxed ? 0 : u.cost(l), can = !maxed && r.bank >= c;
    const fl = shop.flash[u.id] || 0;
    ctx.fillStyle = fl > 0 ? `rgba(227,235,252,${0.6 + fl})` : '#fffdf7'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(x0, y, w, h, 12); ctx.fill(); ctx.stroke();
    upIcon(u.id, x0 + 36, y + h / 2 + 2, col);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = COL.ink;
    ctx.font = `800 18px ${UI}`; ctx.fillText(u.name, x0 + 68, y + 21);
    ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
    ctx.fillText(maxed ? `${u.info(l)} (최고!)` : `${u.info(l)}  →  ${u.info(l + 1)}`, x0 + 68, y + 44);
    // 레벨 칸
    const px = x0 + 330, pw = Math.min(26, 260 / u.max - 4);
    for (let k = 0; k < u.max; k++) {
      ctx.fillStyle = k < l ? col : 'rgba(27,27,47,0.08)'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.roundRect(px + k * (pw + 4), y + 22, pw, 18, 4); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = COL.ink; ctx.font = `800 13px ${UI}`; ctx.textAlign = 'left';
    ctx.fillText(`Lv.${l}/${u.max}`, px + u.max * (pw + 4) + 6, y + 32);
    // 사기 버튼
    const bw = 150, bx = x0 + w - bw - 10, by = y + 8, bh = h - 16;
    const on = btn('up-' + u.id, bx, by, bw, bh, () => buyUp(u));
    ctx.fillStyle = maxed ? 'rgba(27,27,47,0.08)' : on ? (can ? COL.blue : '#e3ebfc') : can ? '#e3ebfc' : '#fffdf7';
    ctx.strokeStyle = on ? COL.blue : COL.ink; ctx.lineWidth = on ? 3.5 : 2;
    ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, 12); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center'; ctx.font = `800 16px ${UI}`;
    if (maxed) { ctx.fillStyle = 'rgba(27,27,47,0.55)'; ctx.fillText('최고 레벨!', bx + bw / 2, by + bh / 2 + 1); }
    else {
      ctx.fillStyle = on && can ? '#fff' : can ? COL.ink : 'rgba(27,27,47,0.45)';
      ctx.fillText(`올리기  ${c}`, bx + bw / 2 - 8, by + bh / 2 + 1);
      const tw = ctx.measureText(`올리기  ${c}`).width;
      ctx.fillStyle = on && can ? '#fff' : COL.ink; ctx.beginPath(); ctx.arc(bx + bw / 2 - 8 + tw / 2 + 10, by + bh / 2 + 1, 5, 0, TAU); ctx.fill();
    }
  });
  backButton(closeShop);
  saveStatus(486);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.font = `700 15px ${UI}`; ctx.fillStyle = COL.ink;
  ctx.fillText(isTouch ? '버튼을 눌러 올려요' : '↑↓로 고르고 Enter  ·  클릭해도 돼요  ·  Esc 뒤로', VW / 2, 522);
  if (toast) {
    ctx.font = `800 20px ${UI}`; ctx.fillStyle = COL.red; ctx.globalAlpha = clamp(toast.t * 3, 0, 1);
    ctx.fillText(toast.text, VW / 2, 98 + UPGRADES.length * (h + gap) + 10); ctx.globalAlpha = 1;
  }
}

// ---------- 내 색 고르기 (색상환) ----------
// 원 안: 각도 = 색상, 가운데에서 멀수록 = 진하기.  오른쪽 막대 = 밝기
const WHEEL = { x: 250, y: 296, r: 150 }, VBAR = { x: 438, y: 150, w: 30, h: 292 };
const PRESETS = ['#2b59c3', '#3a9be0', '#1f9e9a', '#24945a', '#7cb518', '#e0a526', '#f07b2e', '#d8443a', '#e0508f', '#8a4fd0', '#7a5230', '#3a3a4a'];
let pick = null, ptr = { x: 0, y: 0, down: false, grab: null };
function openColor(profId, back) {
  const [h, sat, v] = rgbHsv(...hexRgb(profCol(profId)));
  pick = { id: profId, h, s: sat, v: clamp(v, 0.3, 1), back, was: state, wheelV: -1, wheel: null };
  state = 'color'; focusId = 'col-ok';
}
const pickHex = () => inkSafe(rgbHex(...hsvRgb(pick.h, pick.s, pick.v)));
function setPickHex(hex) { const [h, sat, v] = rgbHsv(...hexRgb(hex)); pick.h = h; pick.s = sat; pick.v = clamp(v, 0.3, 1); }
function closeColor(hex) {
  if (hex !== undefined) {
    const r = rec(pick.id);
    if (hex === null || hex.toLowerCase() === PROF[pick.id].col) delete r.color; else r.color = hex;
    markDirty(); SFX.check();
    say(`이제 ${profName(pick.id)}!`, 1.2);
  }
  const back = pick.back; pick = null; back();
}
function updateColor(dt) {
  if (realPressed.menu) { closeColor(); return; }
  if (realPressed.left || keys.left) pick.h = (pick.h - (realPressed.left ? 4 : 90 * dt) + 360) % 360;
  if (realPressed.right || keys.right) pick.h = (pick.h + (realPressed.right ? 4 : 90 * dt)) % 360;
  if (realPressed.up) pick.v = clamp(pick.v + 0.05, 0.3, 1);
  if (realPressed.down) pick.v = clamp(pick.v - 0.05, 0.3, 1);
  if (ptr.down) {
    if (!ptr.grab) {
      if (Math.hypot(ptr.x - WHEEL.x, ptr.y - WHEEL.y) <= WHEEL.r + 12) ptr.grab = 'wheel';
      else if (ptr.x >= VBAR.x - 14 && ptr.x <= VBAR.x + VBAR.w + 14 && ptr.y >= VBAR.y - 10 && ptr.y <= VBAR.y + VBAR.h + 10) ptr.grab = 'v';
      else ptr.grab = 'none';
    }
    if (ptr.grab === 'wheel') {
      const dx = ptr.x - WHEEL.x, dy = ptr.y - WHEEL.y;
      pick.h = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
      pick.s = clamp(Math.hypot(dx, dy) / WHEEL.r, 0, 1);
    } else if (ptr.grab === 'v') pick.v = clamp(1 - (ptr.y - VBAR.y) / VBAR.h, 0.3, 1);
  } else ptr.grab = null;
  if (uiInput(false)) return;
  if (realPressed.skip) closeColor(pickHex());
}
function wheelImage() {
  if (pick.wheel && Math.abs(pick.wheelV - pick.v) < 0.004) return pick.wheel;
  const R = WHEEL.r, n = R * 2, c = pick.wheel || document.createElement('canvas');
  c.width = n; c.height = n;
  const g = c.getContext('2d'), img = g.createImageData(n, n), d = img.data;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = x - R + 0.5, dy = y - R + 0.5, rr = Math.hypot(dx, dy), i = (y * n + x) * 4;
    if (rr > R) { d[i + 3] = 0; continue; }
    const [r, gg, b] = hsvRgb((Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360, rr / R, pick.v);
    d[i] = r; d[i + 1] = gg; d[i + 2] = b; d[i + 3] = rr > R - 1 ? 255 * (R - rr) : 255;
  }
  g.putImageData(img, 0, 0);
  pick.wheelV = pick.v; pick.wheel = c;
  return c;
}
function drawColor() {
  drawGrid(time * 20, 0);
  const hex = pickHex(), name = colorName(hex);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 34px ${UI}`; ctx.fillText('내 색 고르기', VW / 2, 62);
  ctx.font = `600 14px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.7)';
  ctx.fillText(isTouch ? '동그라미를 눌러 색을, 오른쪽 막대로 밝기를 골라요' : '동그라미를 클릭·끌어서 색을, 막대로 밝기를  ·  ←→ 색  ↑↓ 밝기  ·  Enter 완료', VW / 2, 90);
  // 색상환
  ctx.fillStyle = 'rgba(27,27,47,0.15)'; ctx.beginPath(); ctx.arc(WHEEL.x + 5, WHEEL.y + 7, WHEEL.r + 6, 0, TAU); ctx.fill();
  ctx.fillStyle = '#fffdf7'; ctx.beginPath(); ctx.arc(WHEEL.x, WHEEL.y, WHEEL.r + 8, 0, TAU); ctx.fill();
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 3; ctx.stroke();
  ctx.drawImage(wheelImage(), WHEEL.x - WHEEL.r, WHEEL.y - WHEEL.r);
  const a = pick.h * Math.PI / 180, kx = WHEEL.x + Math.cos(a) * pick.s * WHEEL.r, ky = WHEEL.y + Math.sin(a) * pick.s * WHEEL.r;
  ctx.fillStyle = hex; ctx.strokeStyle = '#fff'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(kx, ky, 12, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(kx, ky, 14, 0, TAU); ctx.stroke();
  // 밝기 막대
  const gr = ctx.createLinearGradient(0, VBAR.y, 0, VBAR.y + VBAR.h);
  gr.addColorStop(0, rgbHex(...hsvRgb(pick.h, pick.s, 1))); gr.addColorStop(1, rgbHex(...hsvRgb(pick.h, pick.s, 0.3)));
  ctx.fillStyle = gr; ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(VBAR.x, VBAR.y, VBAR.w, VBAR.h, 12); ctx.fill(); ctx.stroke();
  const vy = VBAR.y + (1 - (pick.v - 0.3) / 0.7) * VBAR.h;
  ctx.fillStyle = '#fffdf7'; ctx.beginPath(); ctx.roundRect(VBAR.x - 8, vy - 7, VBAR.w + 16, 14, 7); ctx.fill(); ctx.stroke();
  ctx.font = `700 12px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.fillText('밝게', VBAR.x + VBAR.w / 2, VBAR.y - 10); ctx.fillText('어둡게', VBAR.x + VBAR.w / 2, VBAR.y + VBAR.h + 22);
  // 미리 보기: 통통 뛰는 점 + 내 색 잉크 선
  const px = 530, pw = 390, py = 118;
  ctx.fillStyle = 'rgba(27,27,47,0.15)'; ctx.beginPath(); ctx.roundRect(px + 5, py + 7, pw, 196, 14); ctx.fill();
  ctx.fillStyle = '#fffdf7'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.roundRect(px, py, pw, 196, 14); ctx.fill(); ctx.stroke();
  const L = []; for (let i = 0; i <= 40; i++) { const t = i / 40; L.push({ x: px + 30 + t * 200, y: py + 150 - Math.sin(t * Math.PI) * 70 }); }
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  path(L, 2, 5); ctx.strokeStyle = 'rgba(27,27,47,0.18)'; ctx.lineWidth = 6; ctx.stroke();
  path(L, 0, 2.5); ctx.strokeStyle = hex; ctx.lineWidth = 5; ctx.stroke();
  ctx.setLineDash([9, 6]); ctx.lineDashOffset = -time * 60;
  ctx.beginPath(); ctx.moveTo(px + 30, py + 172); ctx.lineTo(px + 230, py + 172); ctx.strokeStyle = softOf(hex); ctx.lineWidth = 4; ctx.stroke();
  ctx.setLineDash([]); ctx.lineDashOffset = 0;
  const hop = Math.abs(Math.sin(time * 3.2)) * 26;
  avatar(px + 130, py + 80 - hop, 26, hex, Math.sin(time * 0.8) > 0 ? 1 : -1, lookOf(pick.id));
  ctx.textAlign = 'center'; ctx.fillStyle = hex; ctx.font = `800 30px ${UI}`; ctx.fillText(name, px + 312, py + 96);
  ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.fillText('색에 맞춰 이름도 바뀌어요', px + 312, py + 124);
  ctx.font = `700 13px ${UI}`; ctx.fillText(hex.toUpperCase(), px + 312, py + 148);
  // 추천 색
  PRESETS.forEach((c, i) => {
    const x = px + 12 + (i % 6) * 64, y = 336 + Math.floor(i / 6) * 46, sel = c === hex;
    btn('pre' + i, x, y, 52, 36, () => { setPickHex(c); SFX.pen(); }, false);
    ctx.fillStyle = c; ctx.strokeStyle = sel ? COL.ink : 'rgba(27,27,47,0.5)'; ctx.lineWidth = sel ? 4 : 2;
    ctx.beginPath(); ctx.roundRect(x, y, 52, 36, 10); ctx.fill(); ctx.stroke();
  });
  const by = 438, bws = [170, 110, 90];
  let bx = px;
  [['col-ok', '이 색으로!', () => closeColor(pickHex())], ['col-reset', '처음 색', () => setPickHex(PROF[pick.id].col)], ['col-no', '취소', () => closeColor()]].forEach(([id, label, fn], i) => {
    const on = btn(id, bx, by, bws[i], 48, fn, false);
    uiButton(bx, by, bws[i], 48, label, on || (i === 0 && focusId === 'col-ok'), i === 0);
    bx += bws[i] + 10;
  });
  backButton(() => closeColor());
  ctx.textAlign = 'center'; ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)';
  ctx.fillText('색을 바꿔도 기록은 그대로예요', px + pw / 2, 512);
}

// ---------- 같이 하기: 대기실 → (튜토리얼) → 모드 고르기 ----------
const joinSlots = () => (isTouch ? ['t1', 't2', 'g0', 'g1'] : ['k1', 'k2', 'g0', 'g1', 'g2', 'g3']);
const maxSeats = () => (isTouch ? 2 : 4);
function openLobby() {
  tutSkip = false;
  state = 'lobby'; mode = 'coop'; players = []; focusId = null;
  for (const id in slots) for (const k in slots[id].pressed) slots[id].pressed[k] = false;
  seats = seats.filter((st) => joinSlots().includes(st.slot)).map((st) => ({ ...st, ready: false }));
}
function freeProf(start, dir, me) {
  const used = new Set(seats.filter((st) => st !== me).map((st) => st.prof));
  let i = PROFILES.findIndex((q) => q.id === start);
  for (let n = 0; n < PROFILES.length; n++) { i = (i + dir + PROFILES.length) % PROFILES.length; if (!used.has(PROFILES[i].id)) return PROFILES[i].id; }
  return start;
}
function updateLobby() {
  for (const id of joinSlots()) {
    const sl = slots[id];
    if (!sl) continue;
    const st = seats.find((q) => q.slot === id);
    if (!st) {
      if (sl.pressed.act && seats.length < maxSeats()) {
        const want = seats.length === 0 ? save.last : PROFILES[0].id;
        const used = new Set(seats.map((q) => q.prof));
        seats.push({ slot: id, prof: used.has(want) ? freeProf(want, 1, null) : want, ready: false, t: time });
        SFX.check();
      }
      continue;
    }
    if (!st.ready && (sl.pressed.left || sl.pressed.right)) { st.prof = freeProf(st.prof, sl.pressed.left ? -1 : 1, st); SFX.pen(); }
    else if (sl.pressed.act) { st.ready = !st.ready; (st.ready ? SFX.perch : SFX.fizzle)(); }
  }
}
const canStart = () => seats.length >= 2 && seats.every((st) => st.ready);
function startMulti() {
  if (!canStart()) { say(seats.length < 2 ? '두 명 이상 들어와야 해요' : '모두 준비를 눌러야 해요', 1.4); return; }
  players = seats.map((st, i) => makePlayer(i, st.slot, st.prof));
  openModes();
}
// 튜토리얼은 같이 하기에서 고를 수 있다: 하거나, 건너뛰거나
let tutSkip = false;
const newbies = () => (tutSkip ? [] : players.filter((pl) => rec(pl.prof).cleared < 0));
function openModes() { state = 'modes'; mode = 'coop'; focusId = newbies().length ? 'tut' : 'coop'; }
function skipCoopTutorial() { tutSkip = true; SFX.pen(); openModes(); }
function startCoopTutorial() { mode = 'coop'; startStage(0); say('다 같이 튜토리얼부터! 모두 도착해야 끝나요', 2.4); }

// ---------- 올가미 배틀 ----------
let battle = null, battleRound = 0;
const BATTLE_TIME = 90;
function startBattle() {
  mode = 'battle';
  const A = ARENAS[battleRound % ARENAS.length];
  battleRound++;
  newGame(-1, A.build());
  battle = { t: BATTLE_TIME, count: 3, arena: A };
  state = 'play'; stateT = 0;
}
function endBattle() {
  state = 'battleEnd'; stateT = 0; SFX.win();
  const top = Math.max(...players.map((pl) => pl.score));
  for (const pl of players) {
    const r = rec(pl.prof);
    r.bGames++; r.bPoints += pl.score;   // 온라인 친구 기록은 임시(저장 안 됨)
    pl.won = pl.score === top && top > 0;
    if (pl.won) r.bWins++;
  }
  markDirty(); focusId = 'again';
}

// ---------- 스테이지 선택 ----------
function startStage(i) {
  if (!players.length) players = [makePlayer(0, 'all', save.last)];
  if (mode === 'battle') mode = 'coop';
  battle = null;
  newGame(i); state = 'play'; stateT = 0;
  if (i > 0) say(`${LEVELS[i].name} · ${LEVELS[i].sub}` + (LEVELS[i].life ? ` · 잉크 빠듯, 선은 ${LEVELS[i].life}초!` : ''), LEVELS[i].life ? 2.6 : 1.8);
}
function openStages(selI) {
  if (mode === 'battle') mode = 'coop';
  if (mode === 'coop' && !net && newbies().length) { openModes(); return; }
  state = 'stages'; stroke = null; toast = null; battle = null;
  if (selI === undefined) { selI = 0; for (let i = 0; i < LEVELS.length; i++) if (unlocked(i)) selI = i; }
  stageSel = selI; focusId = 'stage-' + selI;
}
const SCARD_H = 238, SCARD_GAP = 12;
function stageCards() {
  const n = LEVELS.length, cw = Math.min(166, (VW - 40 - (n - 1) * SCARD_GAP) / n), total = n * cw + (n - 1) * SCARD_GAP, x0 = (VW - total) / 2;
  return LEVELS.map((L, i) => ({ i, x: x0 + i * (cw + SCARD_GAP), y: 170, w: cw, h: SCARD_H }));
}
const BACK_BTN = { x: 20, y: 20, w: 120, h: 40 };
const stageCardAt = (q) => stageCards().find((c) => inBox(q, c));
function pickStage(i) {
  stageSel = i;
  if (net && i === 0) { say('튜토리얼은 혼자 하기나 한 기기에서 해요', 1.6); SFX.hurt(); return; }
  if (unlocked(i) && net) netStart({ m: 'coop', s: Math.max(1, i) });
  else if (unlocked(i)) startStage(i);
  else { say('앞 스테이지를 먼저 깨야 열려요', 1.4); SFX.hurt(); }
}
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
    g.fillStyle = v === 1 ? COL.ink : v === 4 ? COL.blue : v === 5 ? '#b7895a' : COL.red;
    g.fillRect(x * s, y * s, s, s);
  }
  g.fillStyle = COL.gold; g.fillRect(L.goal.x / T * s - 3, L.goal.y / T * s - 8, 6, 8);
  g.fillStyle = COL.blue; g.beginPath(); g.arc(L.start.x / T * s, L.start.y / T * s - 3, 3, 0, TAU); g.fill();
  return (thumbs[i] = c);
}
function clearNext() {
  if (net) { if (curStage + 1 < LEVELS.length) netStart({ m: 'coop', s: curStage + 1 }); else netOpenStages(); return; }
  if (mode === 'coop' && curStage === 0) { openModes(); return; }
  if (curStage === 0 || curStage + 1 >= LEVELS.length) openStages(curStage === 0 ? 1 : curStage);
  else startStage(curStage + 1);
}

// ---------- 같이 하기: 각자 기기로(온라인) / 한 기기에서 ----------
// 같이 하기는 각자 기기로(온라인)만. 예전 '같이 하기 고르기' 화면 대신 처음 화면으로
function openMultiPick() { netLeave(); goTitle(); }

// 온라인은 아티팩트의 실시간 방(room)을 서버로 쓴다.
// 방장이 방을 만들면 로비에 방이 보이고, 친구가 눌러 들어온다.
// 각 기기는 자기 점만 직접 움직이고, 위치·선·점수를 presence로 1초에 20번 보낸다.
// 적은 방장 기기가 움직이고, 스테이지와 모드는 방장이 고른다.
const NET_MAX = 4;   // 한 방 최대 인원 (화면에는 실제로 들어온 사람만 보인다)
// 초대 링크: 게임 주소 뒤에 #room-코드. 이 링크로 열면 그 방으로 바로 들어간다
// 아티팩트 안: claude room (초대받아 로그인한 사람끼리) · 일반 웹(GitHub Pages): 공개 릴레이 + P2P (링크만 있으면 누구나)
const ART_URL = 'https://claude.ai/artifact/6TwSAwxbRHb3gyvXveuSLL';
const WEB_URL = 'https://hbuddyy17-dot.github.io/T_dot-game/';
const IN_ART = !!(window.claude && typeof window.claude.use === 'function');
const GAME_URL = IN_ART || !/^https?:$/.test(location.protocol) ? (IN_ART ? ART_URL : WEB_URL) : location.origin + location.pathname;
const inviteUrl = (code) => `${GAME_URL}#room-${code}`;
function openWeb() { try { window.open(WEB_URL + (inviteCode ? '#room-' + inviteCode : ''), '_blank', 'noopener'); } catch (e) { /* 막히면 주소를 보고 직접 */ } }
const INVITE_RE = /^#room-([a-z0-9]{4})$/;
let net = null, netBusy = false, advKey = '', lineSeq = 0;
let inviteCode = null;
function readInvite() { const m = INVITE_RE.exec(location.hash || ''); if (m && !(net && net.code === m[1])) inviteCode = m[1]; }   // 내 방 주소는 초대가 아님
readInvite();
addEventListener('hashchange', () => { readInvite(); if (inviteCode && state === 'title') say('초대받은 방이 있어요!', 1.6); });
function setHash(h) { try { if (h) { if (location.hash !== '#' + h) location.hash = h; } else if (location.hash) history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* 주소를 못 바꿔도 괜찮다 */ } }
function copyInvite() {
  if (!net) return;
  const url = inviteUrl(net.code);
  const fail = () => say('복사가 안 돼요. 아래 링크를 직접 보내 주세요', 2.4);
  try { navigator.clipboard.writeText(url).then(() => say('초대 링크를 복사했어요! 친구에게 보내 주세요', 2), fail); } catch (e) { fail(); }
}
// 초대 링크로 들어왔으면: 온라인 화면에서 그 방이 보이는 대로 바로 들어간다
function tryInvite() {
  if (!inviteCode || net || netBusy || !roomApi) return;
  const rm = openRooms(true).find((q) => q.code === inviteCode);
  if (rm) { const c = inviteCode; inviteCode = null; enterRoom(c, rm.peer); }
}
let roomApi = null, roomState = 'wait', roomTried = false;   // 'wait' 연결 중 | 'ok' | 'none' 쓸 수 없음
// 아티팩트 안에서는 바로, 일반 웹에서는 온라인 화면에 처음 들어갈 때(또는 초대 링크로 열었을 때) 연결한다
async function connectRoom() {
  if (roomTried) return;
  roomTried = true;
  try {
    let r = null;
    if (IN_ART) r = await window.claude.use('room');
    else if (window.TdotWebRoom) r = await window.TdotWebRoom.lobby();
    if (!r) { roomState = 'none'; return; }
    roomApi = r; roomState = 'ok';
    r.onPeers(() => {}, () => { roomState = 'none'; roomApi = null; if (net) netEnd('연결이 끊겼어요'); });
  } catch (e) { roomState = 'none'; }
}
if (IN_ART || inviteCode) connectRoom();
const CODE_CH = 'abcdefghjkmnpqrstuvwxyz23456789', CODE_RE = /^[a-z0-9]{4}$/, PEER_RE = /^[A-Za-z0-9_-]{1,64}$/;
const BLANK_KEYS = { left: false, right: false, act: false, down: false }, BLANK_PRESSED = { act: false };
const BAD_CH = new RegExp('[' + [[0, 31], [127, 159], [173, 173], [8203, 8207], [8232, 8238], [8288, 8303], [65279, 65279]].map(([a, b]) => String.fromCharCode(a) + '-' + String.fromCharCode(b)).join('') + ']', 'g');
const cleanName = (v) => (typeof v === 'string' ? v.replace(BAD_CH, '').slice(0, 12) || '친구' : '친구');
const cleanCol = (v) => (typeof v === 'string' && HEX_RE.test(v) ? inkSafe(v) : '#888888');
const cleanLook = (it, ey) => ({ item: ITEM_IDS.has(it) ? it : 'cap', eyes: EYE_IDS.has(ey) ? ey : 'normal' });
const num = (v, a, b, d = 0) => (typeof v === 'number' && isFinite(v) ? clamp(v, a, b) : d);
// 좌표 묶음을 짧은 글자로 (점 하나 = 6글자)
const NOFF = 1000;
const b36 = (v) => clamp(Math.round(v) + NOFF, 0, 46655).toString(36).padStart(3, '0');
function encPts(P, maxN) {
  let Q = P;
  if (P.length > maxN) { Q = []; for (let i = 0; i < maxN; i++) Q.push(P[Math.round((i * (P.length - 1)) / (maxN - 1))]); }
  let o = '';
  for (const q of Q) o += b36(q.x) + b36(q.y);
  return o;
}
function decPts(str) {
  if (typeof str !== 'string' || str.length > 720 || str.length % 6 || !/^[0-9a-z]*$/.test(str)) return [];
  const out = [];
  for (let i = 0; i < str.length; i += 6) out.push({ x: parseInt(str.slice(i, i + 3), 36) - NOFF, y: parseInt(str.slice(i + 3, i + 6), 36) - NOFF });
  return out;
}
const myName = () => save.name || profName(save.last), myCol = () => profCol(save.last);

let autoRoom = false;   // 온라인에 처음 들어오면 내 방을 바로 만든다 (초대 링크로 왔으면 그 방으로)
function openOnline(auto = false) {
  netLeave();
  connectRoom();
  autoRoom = !!auto;
  state = 'online'; mode = 'single'; players = []; focusId = 'mk';
}
function openRooms(all) {
  if (!roomApi) return [];
  const out = [];
  for (const q of roomApi.peers()) {
    const h = q.presence && q.presence.h;
    if (q.sameTab || q.kind !== 'viewer' || !h || typeof h !== 'object' || !CODE_RE.test(h.c)) continue;
    out.push({ peer: q.peer, code: h.c, name: cleanName(h.n), col: cleanCol(h.col), lk: cleanLook(h.it, h.ey), k: num(h.k, 1, NET_MAX, 1) | 0, play: !!h.p, guest: !!q.guest });
  }
  return all ? out : out.slice(0, 5);
}
// 로비에 내 방을 알린다 (방장일 때만)
function advertise() {
  if (!roomApi) return;
  const lk = lookOf(save.last);
  const h = net && net.host ? { c: net.code, n: myName(), col: myCol(), it: lk.item, ey: lk.eyes, k: roster().length, p: net.g.ph === 'play' ? 1 : 0 } : null;
  const key = JSON.stringify(h);
  if (key === advKey) return;
  advKey = key;
  roomApi.presence({ h }).catch(() => {});
}
async function createRoom() {
  if (!roomApi || net || netBusy) return;
  let code = '';
  for (let i = 0; i < 4; i++) code += CODE_CH[Math.floor(Math.random() * CODE_CH.length)];
  await enterRoom(code, null);
}
async function enterRoom(code, hostPeer) {
  if (!roomApi || net || netBusy) return;
  netBusy = true;
  try {
    const r = await roomApi.join('tdot-' + code);
    net = { r, code, host: !hostPeer, hostPeer, me: null, ep: -1, gEp: -1, g: { ep: 0, ph: 'room', m: 'coop', s: 1, a: 0, ord: [] }, inGame: false,
            hits: {}, seen: {}, got: new Set(), cap: new Set(), pubT: 0, metaT: 0, metaKey: '', lostT: 0, firstSeen: {}, lp: null, popT: {}, inAt: time };
    r.onPeers(() => {}, () => netEnd('연결이 끊겼어요'));
    toRoomScreen();
    publishMeta(true);
    setHash('room-' + code);
    SFX.check();
    say(net.host ? '방을 만들었어요! 친구를 기다려요' : '방에 들어왔어요!', 1.6);
  } catch (e) {
    openDialog({ title: '방에 들어가지 못했어요', body: [e && e.code === 'not_permitted' ? '이 화면에서는 방을 쓸 수 없어요.' : '잠시 뒤에 다시 해 봐요.'], buttons: [{ label: '확인', fn: closeDialog }], cancel: closeDialog });
  }
  netBusy = false;
}
function netLeave() {
  if (!net) return;
  const r = net.r;
  net = null;
  Promise.resolve().then(() => r.leave()).catch(() => {});
  setHash(null);
  advertise();
}
function netEnd(msg) {
  if (!net) return;
  netLeave();
  players = []; mode = 'single'; battle = null; pick = null;
  state = 'online'; focusId = 'mk';
  openDialog({ title: msg, body: ['온라인 같이 하기 화면으로 돌아왔어요.'], buttons: [{ label: '확인', fn: closeDialog }], cancel: closeDialog });
}
function toRoomScreen() {
  if (!net) { openOnline(); return; }
  net.inGame = false; players = []; mode = 'coop'; battle = null; stroke = null; toast = null;
  net.ready = false;   // 판이 끝나고 방으로 오면 다시 준비
  state = 'room'; focusId = net.host ? 'm-coop' : 'r-ready';
}
// 방장 말고 모두 '준비 완료'를 눌렀나
const allReady = (ros) => ros.length >= 2 && ros.every((m) => m.host || m.rd);
function toggleReady() { if (!net || net.host) return; net.ready = !net.ready; publishMeta(true); (net.ready ? SFX.perch : SFX.fizzle)(); }
// 방에 있는 사람들 (방장 먼저, 그다음 들어온 순서)
function roster() {
  if (!net) return [];
  const out = [];
  for (const q of net.r.peers()) {
    if (q.kind !== 'viewer') continue;
    const pr = q.presence || {};
    if (q.sameTab) { out.push({ peer: q.peer, me: true, host: net.host, name: myName(), col: myCol(), lk: lookOf(save.last), cl: rec(save.last).cleared, rd: !!net.ready, t: net.firstSeen[q.peer] || 0 }); continue; }
    if (typeof pr.nm !== 'string' || !PEER_RE.test(q.peer)) continue;
    out.push({ peer: q.peer, me: false, host: q.peer === net.hostPeer, name: cleanName(pr.nm), col: cleanCol(pr.col), lk: cleanLook(pr.it, pr.ey), cl: num(pr.cl, -1, 99, -1) | 0, rd: !!pr.rd, jo: Array.isArray(pr.jo) ? pr.jo : null, guest: !!q.guest, t: net.firstSeen[q.peer] || 0 });
  }
  if (!out.some((m) => m.me)) out.push({ peer: net.me || '', me: true, host: net.host, name: myName(), col: myCol(), lk: lookOf(save.last), cl: rec(save.last).cleared, rd: !!net.ready, t: 0 });
  out.sort((a, b) => (b.host - a.host) || (a.t - b.t));
  return out;
}
function publishMeta(force = false) {
  const lk = lookOf(save.last);
  const m = { nm: myName(), col: myCol(), it: lk.item, ey: lk.eyes, cl: rec(save.last).cleared, rd: net.ready ? 1 : 0, jo: net.jo || null };
  if (net.host) m.g = net.g;
  const key = JSON.stringify(m);
  if (!force && key === net.metaKey) return;
  net.metaKey = key;
  net.r.presence(m).catch(() => {});
}
function cleanG(g) {
  const ord = Array.isArray(g.ord) ? g.ord.filter((x) => typeof x === 'string' && PEER_RE.test(x)).slice(0, NET_MAX) : [];
  return { ep: num(g.ep, 0, 1e9, 0) | 0, ph: g.ph === 'play' ? 'play' : 'room', m: g.m === 'battle' ? 'battle' : 'coop',
           s: clamp(num(g.s, 1, LEVELS.length - 1, 1) | 0, 1, LEVELS.length - 1), a: clamp(num(g.a, 0, ARENAS.length - 1, 0) | 0, 0, ARENAS.length - 1), ord };
}
// 방장: 게임 시작 / 방으로
function netStart(spec) {
  if (!net || !net.host) return;
  const ros0 = roster(), ord = ros0.map((m) => m.peer).filter(Boolean).slice(0, NET_MAX);
  if (ord.length < 2) { say('친구가 들어와야 시작할 수 있어요', 1.4); return; }
  if (state === 'room' && !allReady(ros0)) { say('모두 준비 완료를 눌러야 시작할 수 있어요', 1.6); return; }
  net.g = { ep: net.g.ep + 1, ph: 'play', m: spec.m, s: spec.s || 1, a: (spec.a || 0) % ARENAS.length, ord };
  publishMeta(true);
  applyGame(net.g);
}
function netToRoom() {
  if (!net) return;
  if (net.host) { net.g = { ep: net.g.ep + 1, ph: 'room', m: 'coop', s: 1, a: 0, ord: net.g.ord }; publishMeta(true); }
  toRoomScreen();
}
function netOpenStages() {   // 방장: 같이 깨기 스테이지 고르기
  if (!net || !net.host) return;
  const ros = roster();
  if (ros.length < 2) { say('친구가 들어와야 시작할 수 있어요', 1.4); return; }
  if (state === 'room' && !allReady(ros)) { say('모두 준비 완료를 눌러야 시작할 수 있어요', 1.6); return; }
  players = ros.map((m, i) => (m.me ? Object.assign(makePlayer(i, 'all', save.last), { peer: m.peer, name: myName() }) : makeRemote(i, m.peer, m)));
  mode = 'coop';
  openStages();
}
function makeRemote(n, peer, m) {
  const col = m ? m.col : '#888888';
  const pl = { n, slot: 'net', prof: 'r:' + peer, remote: true, peer, name: m ? m.name : '친구', col, soft: softOf(col), look: m ? m.lk : DEF_LOOK,
               keys: BLANK_KEYS, pressed: BLANK_PRESSED, p: null, ink: INK_MAX, stroke: null, hp: 3, arrived: false, deadT: 0,
               score: 0, caps: 0, falls: 0, lmap: new Map(), tgt: null, lastS: null, ghostT: 0, goneT: 0, lpSeen: null };
  rec(pl.prof).cleared = m ? m.cl : 0;
  return pl;
}
// 방장이 정한 대로 게임을 시작하거나 방으로 돌아간다
function applyGame(g) {
  if (g.ph === 'room') { if (net.inGame || (state !== 'room' && state !== 'color' && state !== 'custom' && state !== 'shop')) toRoomScreen(); return; }
  if (!net.me || !g.ord.includes(net.me)) { if (net.inGame) toRoomScreen(); return; }   // 다음 판부터
  if (state === 'color') pick = null;
  if (state === 'custom') cust = null;
  if (state === 'shop') shop = null;
  if (dialog) closeDialog();
  net.ep = g.ep; net.inGame = true;
  net.hits = {}; net.seen = {}; net.got = new Set(); net.cap = new Set(); net.lp = null; net.pubT = 0;
  const ros = roster(), info = (peer) => ros.find((m) => m.peer === peer);
  const list = g.ord.map((peer, i) => (peer === net.me ? Object.assign(makePlayer(i, 'all', save.last), { peer, name: myName() }) : makeRemote(i, peer, info(peer))));
  players = list.filter((pl) => !pl.remote).concat(list.filter((pl) => pl.remote));   // 내 점이 players[0]
  if (g.m === 'battle') {
    mode = 'battle';
    const A = ARENAS[g.a % ARENAS.length];
    newGame(-1, A.build());
    battle = { t: BATTLE_TIME, count: 3, arena: A, ai: g.a };
    state = 'play'; stateT = 0;
  } else { mode = 'coop'; startStage(g.s); }
}

// 내 상태 (1초에 20번 보낸다)
function encEnemies() { let o = ''; for (const e of enemies) o += e.alive ? b36(e.x) + b36(e.y) : '------'; return o; }
function myState() {
  const me = players[0], P = me.p;
  const s = { ep: net.ep, x: Math.round(P.x), y: Math.round(P.y), vx: Math.round(P.vx), vy: Math.round(P.vy), f: P.face < 0 ? -1 : 1,
              g: P.onGround ? (P.gType === 'line' ? 2 : 1) : 0, iv: P.inv > 0 ? 1 : 0, hp: me.hp, ink: Math.round(me.ink), hm: me.st.hpMax, im: me.st.inkMax,
              d: me.deadT > 0 ? 1 : 0, ar: me.arrived ? 1 : 0, sc: me.score };
  if (me.stroke && !me.stroke.pending) { s.st = encPts(me.stroke.pts.concat([{ x: P.x, y: P.y }]), 40); if (me.stroke.gold) s.sg = 1; }
  s.L = lines.filter((ln) => !ln.remote && ln.owner === me.n && ln.id).map((ln) => [ln.id, ln.enc || (ln.enc = encPts(ln.pts, 48)), ln.pad ? encPts(ln.pad, 2) : '', Math.round(ln.life * 10)]);
  if (mode === 'coop') {
    s.got = [...net.got];
    s.cp = []; checkpoints.forEach((c, i) => { if (c.on) s.cp.push(i); });
    if (net.cap.size) s.cap = [...net.cap];
    if (net.host) s.en = encEnemies();
  } else {
    const h = Object.entries(net.hits);
    if (h.length) s.hit = h;
  }
  if (net.lp && time - net.lp.t < 0.9) s.lp = [net.lp.id, net.lp.enc];
  let j = JSON.stringify(s);
  while (j.length > 3200 && s.L.length) { s.L.shift(); j = JSON.stringify(s); }
  if (j.length > 3200) { delete s.st; delete s.lp; }
  return s;
}
function syncRemoteLines(pl, L) {
  if (!Array.isArray(L)) L = [];
  const seen = new Set();
  for (const it of L.slice(0, 6)) {
    if (!Array.isArray(it) || !Number.isInteger(it[0])) continue;
    const id = it[0], life = num(it[3], 0, 200, 90) / 10;
    seen.add(id);
    let ln = pl.lmap.get(id);
    if (!ln) {
      const pts = decPts(it[1]);
      if (pts.length < 2) continue;
      const pad = it[2] ? decPts(it[2]) : [];
      ln = { pts, pad: pad.length === 2 ? pad : undefined, life, owner: pl.n, col: pl.col, soft: pl.soft, remote: true };
      pl.lmap.set(id, ln); lines.push(ln);
    } else if (lines.includes(ln)) ln.life = Math.min(ln.life, life + 0.3);
  }
  for (const [id, ln] of pl.lmap) {
    if (seen.has(id)) continue;
    pl.lmap.delete(id);
    const k = lines.indexOf(ln);
    if (k >= 0) { dissolve(ln); lines.splice(k, 1); }
  }
}
function dropRemote(pl) {
  for (const ln of pl.lmap.values()) { const k = lines.indexOf(ln); if (k >= 0) lines.splice(k, 1); }
  players.splice(players.indexOf(pl), 1);
  say(`${pl.name}이(가) 나갔어요`, 1.6);
}
function trappedBy(o) {
  const me = players[0];
  if (state !== 'play' || me.deadT > 0) return;
  me.deadT = 1.1; me.deadMsg = '갇혔다!'; me.stroke = null;
  me.trapped = o.loopPts ? { pts: o.loopPts, t: 0, by: o.col } : null;
  burst(me.p.x, me.p.y - PR, me.col, 18, 280); SFX.hurt(); shake = 0.2;
  say(`${o.name}에게 갇혔다!`, 1.3);
}
function applyRemote(pl, s) {
  const P = pl.p;
  const x = num(s.x, -900, 40000, P.x), y = num(s.y, -900, 40000, P.y);
  pl.tgt = { x, y, vx: num(s.vx, -2000, 2000), vy: num(s.vy, -3000, 3000), t: time };
  if (!pl.lastS || Math.hypot(x - P.x, y - P.y) > 240) { P.x = x; P.y = y; }
  pl.lastS = s;
  P.face = s.f === -1 ? -1 : 1; P.onGround = !!s.g; P.gType = s.g === 2 ? 'line' : 'tile'; P.inv = s.iv ? 1 : 0;
  P.vx = pl.tgt.vx; P.vy = pl.tgt.vy; P.sx = 1; P.sy = 1;
  pl.st = { ...BASE_ST, hpMax: num(s.hm, 1, 9, 3) | 0, inkMax: num(s.im, 50, 300, INK_MAX) };
  pl.hp = Math.round(num(s.hp, 0, pl.st.hpMax, 3) * 2) / 2; pl.ink = num(s.ink, 0, pl.st.inkMax, INK_MAX);
  if (s.d) pl.deadT = 1; else if (time > pl.ghostT) { if (pl.deadT > 0) puff(x, y, 6); pl.deadT = 0; }
  if (s.ar && !pl.arrived && goal) burst(goal.x, goal.y - 40, pl.col, 24, 300);
  pl.arrived = !!s.ar; pl.score = num(s.sc, 0, 999) | 0;
  const st = typeof s.st === 'string' ? decPts(s.st) : [];
  pl.stroke = st.length > 1 ? { pts: st.slice(0, -1), pending: false, gold: s.sg ? 1 : 0, len: 0 } : null;
  syncRemoteLines(pl, s.L);
  if (Array.isArray(s.lp) && s.lp[0] !== pl.lpSeen) {
    pl.lpSeen = s.lp[0];
    const pts = decPts(s.lp[1]);
    if (pts.length > 2) { loops.push({ pts, t: 0 }); pl.loopPts = pts; }
  }
  if (mode === 'coop') {
    if (Array.isArray(s.got)) for (const i of s.got.slice(0, 500)) { const d = Number.isInteger(i) && dots[i]; if (d && !d.taken) { d.taken = true; stats.dots++; burst(d.x, d.y, pl.col, 4, 100); } }
    if (Array.isArray(s.cp)) for (const i of s.cp.slice(0, 60)) { const c = Number.isInteger(i) && checkpoints[i]; if (c && !c.on) { c.on = true; if (c.x > respawn.x) respawn = { x: c.x, y: c.y }; } }
    if (net.host && Array.isArray(s.cap)) for (const i of s.cap.slice(0, 300)) { const e = Number.isInteger(i) && enemies[i]; if (e && e.alive) { e.alive = false; burst(e.x, e.y - e.h / 2, enemyCol(e), 12, 220); } }
    if (!net.host && pl.peer === net.hostPeer && typeof s.en === 'string' && /^[0-9a-z-]*$/.test(s.en)) {
      for (let i = 0; i < enemies.length && i * 6 + 6 <= s.en.length; i++) {
        const e = enemies[i], c = s.en.substr(i * 6, 6);
        if (c === '------') { if (e.alive) { e.alive = false; burst(e.x, e.y - e.h / 2, enemyCol(e), 12, 220); } continue; }
        if (!e.alive || c.includes('-')) continue;
        e.tx = parseInt(c.slice(0, 3), 36) - NOFF; e.ty = parseInt(c.slice(3), 36) - NOFF;
      }
    }
  } else if (Array.isArray(s.hit) && net.me) {
    for (const h of s.hit.slice(0, 8)) {
      if (!Array.isArray(h) || h[0] !== net.me) continue;
      const c = num(h[1], 0, 1e6) | 0;
      if (c > (net.seen[pl.peer] || 0)) { net.seen[pl.peer] = c; trappedBy(pl); }
    }
  }
}
// 방장이 아닌 기기: 방장이 보내 준 적 위치로 부드럽게
function followEnemies(dt) {
  const k = Math.min(1, dt * 12);
  for (const e of enemies) {
    if (!e.alive) continue;
    e.t += dt;
    if (e.tx === undefined) continue;
    const dx = e.tx - e.x;
    if (Math.abs(dx) > 0.3 && e.type === 'walker') e.vx = Math.sign(dx) * (Math.abs(e.vx) || 60);
    e.x += dx * k; e.y += (e.ty - e.y) * k;
  }
}
function netTick(dt) {
  if (!net) return;
  const peers = net.r.peers();
  for (const q of peers) if (!net.firstSeen[q.peer]) net.firstSeen[q.peer] = time + Math.random() * 1e-3;
  const meP = peers.find((q) => q.sameTab);
  if (meP) net.me = meP.peer;
  if (net.host && net.me) net.hostPeer = net.me;
  // 방장 확인 + 방장이 정한 것 따르기
  if (!net.host) {
    const hp = peers.find((q) => q.peer === net.hostPeer && !q.sameTab);
    if (!hp) { if ((net.lostT += dt) > 4) { netEnd('방장이 나갔어요'); return; } }
    else {
      net.lostT = 0;
      const g = hp.presence && hp.presence.g;
      if (g && typeof g === 'object') {
        const cg = cleanG(g);
        const isNew = cg.ep !== net.gEp;
        net.gEp = cg.ep; net.g = cg;
        if (isNew) applyGame(cg);
      }
    }
  } else if (net.g.ph === 'room' && net.me) {
    const ord = roster().map((m) => m.peer).filter(Boolean).slice(0, NET_MAX);
    if (ord.join() !== net.g.ord.join()) net.g = { ...net.g, ord };
  }
  if ((net.metaT -= dt) <= 0) { net.metaT = 0.25; publishMeta(); advertise(); }
  if (state === 'clear' || state === 'battleEnd') funTick();
  if (state === 'room') {
    for (const m of roster()) {
      if (m.peer in net.popT) continue;
      net.popT[m.peer] = time;
      if (!m.me && time - net.inAt > 0.8) { SFX.check(); say(`${m.name} 들어왔어요!`, 1.6); }
    }
  }
  if (!net || !net.inGame) return;
  // 친구들 상태 받기
  const byPeer = new Map(peers.map((q) => [q.peer, q]));
  for (const pl of players.slice()) {
    if (!pl.remote) continue;
    const q = byPeer.get(pl.peer);
    if (!q) { if ((pl.goneT += dt) > 3) dropRemote(pl); continue; }
    pl.goneT = 0;
    const s = q.presence && q.presence.s;
    if (s && typeof s === 'object' && s.ep === net.ep && s !== pl.lastS && pl.p) applyRemote(pl, s);
    if (pl.tgt && pl.p) {   // 받은 위치 쪽으로 부드럽게
      const age = Math.min(time - pl.tgt.t, 0.3), k = Math.min(1, dt * 18);   // 릴레이로 받을 땐 초당 4번이라 조금 더 앞질러 본다
      pl.p.x += (pl.tgt.x + pl.tgt.vx * age - pl.p.x) * k;
      pl.p.y += (pl.tgt.y + (pl.p.onGround ? 0 : pl.tgt.vy * age) - pl.p.y) * k;
    }
  }
  if (mode === 'coop' && state === 'play' && players.every((pl) => pl.arrived)) stageClear();
  // 내 상태 보내기
  if ((net.pubT -= dt) <= 0 && players[0] && players[0].p) {
    net.pubT = 0.05;
    net.r.presence({ s: myState() }).catch(() => {});
  }
  use(players[0]);
}

// ---------- 같이 하기 화면들 ----------
function bigCard(id, x, y, w, h, tag, tagCol, name, lines2, fn, locked = false) {
  const view = locked === 'view';   // 구경용: 누를 수는 없지만 또렷하게
  const on = !locked && btn(id, x, y, w, h, fn);
  const lift = sticker(x, y, w, h, on, locked && !view);
  ctx.save(); ctx.translate(0, lift); ctx.globalAlpha = view ? 0.92 : locked ? 0.45 : 1;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 13px ${UI}`; const tw = ctx.measureText(tag).width + 20;
  ctx.fillStyle = tagCol; ctx.beginPath(); ctx.roundRect(x + w / 2 - tw / 2, y + 16, tw, 24, 12); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(tag, x + w / 2, y + 28); ctx.textBaseline = 'alphabetic';
  const small = h < 180;
  ctx.fillStyle = COL.ink; ctx.font = `800 ${small ? 24 : 26}px ${UI}`; ctx.fillText(name, x + w / 2, y + (small ? 68 : 76));
  ctx.font = `600 ${small ? 14 : 15}px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.8)';
  lines2.forEach((l, k) => ctx.fillText(l, x + w / 2, y + (small ? 96 : 110) + k * (small ? 21 : 24)));
  ctx.restore();
  return on;
}
function meChip(back) {
  const x = 160, y = 20, w = 250, h = 40;
  ctx.fillStyle = '#fffdf7'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 20); ctx.fill(); ctx.stroke();
  avatar(x + 22, y + 23, 11, myCol(), 1, lookOf(save.last));
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = COL.ink; ctx.font = `800 15px ${UI}`;
  ctx.fillText(myName(), x + 42, y + 21);
  const bx = x + w - 96, on = btn('me-col', bx, y + 6, 88, 28, () => openCustom(save.last, back), false);
  ctx.fillStyle = on ? '#e3ebfc' : '#fff'; ctx.strokeStyle = on ? COL.blue : 'rgba(27,27,47,0.6)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(bx, y + 6, 88, 28, 14); ctx.fill(); ctx.stroke();
  ctx.fillStyle = COL.ink; ctx.font = `700 13px ${UI}`; ctx.textAlign = 'center'; ctx.fillText('꾸미기', bx + 44, y + 21);
  ctx.textBaseline = 'alphabetic';
}
function drawOnline() {
  drawGrid(time * 20, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 38px ${UI}`; ctx.fillText('온라인 같이 하기', VW / 2, 112);
  meChip(openOnline);
  if (roomState !== 'ok') {
    const wait = roomState === 'wait';
    ctx.fillStyle = COL.note; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(VW / 2 - 330, 150, 660, wait ? 110 : 210, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.font = `800 21px ${UI}`;
    ctx.fillText(wait ? '온라인에 연결하는 중…' + '.'.repeat(Math.floor(time * 2) % 3) : '지금은 온라인에 연결할 수 없어요', VW / 2, 192);
    ctx.font = `600 15px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.8)';
    const L = wait ? ['잠깐만 기다려 주세요.'] : IN_ART ? ['이 화면(공개 링크·로그인 안 함)에서는 방을 쓸 수 없어요.', '아래 웹 버전에서는 링크만 있으면 누구나 같이 놀아요:', WEB_URL] : ['인터넷 연결을 확인하고 다시 열어 주세요.', '학교·회사 와이파이가 막고 있으면 휴대폰 데이터로 해 보세요.'];
    L.forEach((l, i) => ctx.fillText(l, VW / 2, 226 + i * 26));
    if (!wait && IN_ART) { const won = btn('go-web', VW / 2 - 130, 390, 260, 48, openWeb); uiButton(VW / 2 - 130, 390, 260, 48, '웹 버전 열기 ↗', won, true); }
    backButton(openMultiPick);
    return;
  }
  if (inviteCode) {   // 초대받은 방을 찾는 중
    ctx.fillStyle = COL.note; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(VW / 2 - 300, 150, 600, 120, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.font = `800 21px ${UI}`; ctx.textAlign = 'center';
    ctx.fillText(`초대받은 방 ${inviteCode.toUpperCase()}을(를) 찾는 중` + '.'.repeat(Math.floor(time * 2) % 4), VW / 2, 196);
    ctx.font = `600 14px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
    ctx.fillText('방장이 방에 있으면 곧 들어가요. 방이 없어졌으면 아래를 눌러 다른 방을 골라요.', VW / 2, 226);
    const on = btn('inv-cancel', VW / 2 - 110, 300, 220, 46, () => { inviteCode = null; setHash(null); });
    uiButton(VW / 2 - 110, 300, 220, 46, '다른 방 고르기', on);
    backButton(() => { inviteCode = null; setHash(null); openMultiPick(); });
    return;
  }
  // 방 만들기
  const mx = 70, my = 150, mw = 300, mh = 250;
  const on = btn('mk', mx, my, mw, mh, createRoom);
  const lift = sticker(mx, my, mw, mh, on);
  ctx.save(); ctx.translate(0, lift);
  ctx.fillStyle = COL.blue; ctx.beginPath(); ctx.arc(mx + mw / 2, my + 80, 40, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(mx + mw / 2 - 18, my + 80); ctx.lineTo(mx + mw / 2 + 18, my + 80); ctx.moveTo(mx + mw / 2, my + 62); ctx.lineTo(mx + mw / 2, my + 98); ctx.stroke();
  ctx.fillStyle = COL.ink; ctx.font = `800 26px ${UI}`; ctx.textAlign = 'center'; ctx.fillText(netBusy ? '들어가는 중…' : '방 만들기', mx + mw / 2, my + 162);
  ctx.font = `600 14px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
  ctx.fillText('내가 방장! 모드와 스테이지를 골라요', mx + mw / 2, my + 192); ctx.fillText('친구 화면에 내 방이 보여요', mx + mw / 2, my + 216);
  ctx.restore();
  // 열린 방 목록
  const lx = 400, lw = 490;
  ctx.textAlign = 'left'; ctx.fillStyle = COL.ink; ctx.font = `800 19px ${UI}`; ctx.fillText('친구 방에 들어가기', lx, 166);
  const rooms = openRooms();
  if (!rooms.length) {
    ctx.setLineDash([8, 7]); ctx.strokeStyle = 'rgba(27,27,47,0.45)'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(lx, 182, lw, 120, 12); ctx.stroke(); ctx.setLineDash([]);
    ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.font = `700 16px ${UI}`;
    const linking = roomApi.connected && !roomApi.connected();
    ctx.fillText(linking ? '서버에 연결하는 중' + '.'.repeat(Math.floor(time * 2) % 4) : '아직 열린 방이 없어요', lx + lw / 2, 232);
    ctx.font = `600 14px ${UI}`; ctx.fillText(linking ? '몇 초 걸릴 수 있어요' : '친구가 방을 만들면 여기에 바로 보여요', lx + lw / 2, 260);
  }
  rooms.forEach((rm, i) => {
    const y = 182 + i * 62, full = rm.k >= NET_MAX;
    const ron = btn('room-' + rm.code, lx, y, lw, 52, () => (full ? say('방이 꽉 찼어요', 1.4) : enterRoom(rm.code, rm.peer)));
    ctx.fillStyle = ron ? '#e3ebfc' : '#fffdf7'; ctx.strokeStyle = ron ? COL.blue : COL.ink; ctx.lineWidth = ron ? 3.5 : 2.5;
    ctx.beginPath(); ctx.roundRect(lx, y, lw, 52, 12); ctx.fill(); ctx.stroke();
    avatar(lx + 30, y + 30, 14, rm.col, 1, rm.lk);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = COL.ink; ctx.font = `800 17px ${UI}`;
    ctx.fillText(`${rm.name}의 방`, lx + 56, y + 20);
    ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.65)';
    ctx.fillText(`${rm.code.toUpperCase()} · 지금 ${rm.k}명${rm.play ? ' · 게임 중 (다음 판부터)' : ''}`, lx + 56, y + 38);
    ctx.textAlign = 'right'; ctx.font = `800 15px ${UI}`; ctx.fillStyle = full ? COL.red : COL.blue;
    ctx.fillText(full ? '꽉 참' : '들어가기 ▶', lx + lw - 16, y + 27);
    ctx.textBaseline = 'alphabetic';
  });
  backButton(openMultiPick);
  ctx.textAlign = 'center'; ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)';
  ctx.fillText(`${roomApi.connected() ? '연결됨 ✓' : '다시 연결하는 중…'}  ·  친구도 이 게임을 열고 '온라인 같이 하기'에 들어와야 서로 보여요`, VW / 2, 440);
  saveStatus(470);
  if (toast) { ctx.font = `800 18px ${UI}`; ctx.fillStyle = COL.red; ctx.globalAlpha = clamp(toast.t * 3, 0, 1); ctx.fillText(toast.text, VW / 2, 510); ctx.globalAlpha = 1; }
}
function drawRoom() {
  drawGrid(time * 20, 0);
  const ros = roster(), host = net.host, inGameNow = net.g.ph === 'play';
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 36px ${UI}`; ctx.fillText(`방 ${net.code.toUpperCase()} · 지금 ${ros.length}명`, VW / 2, 66);
  ctx.font = `600 15px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
  ctx.fillText(host ? '초대 링크를 보내면 친구가 바로 들어와요. 모두 준비 완료를 누르면 모드를 골라 시작해요!' : inGameNow ? '지금 게임 중이에요. 다음 판부터 같이 해요!' : '모드는 방장이 골라요. 준비 완료를 누르고 기다려요!', VW / 2, 96);
  // 내 칸 + 남은 자리는 빈칸(점선). 초대 링크로 들어오는 대로 칸이 뿅 채워진다
  const n = NET_MAX;
  const w = 196, hh = 150, gap = 16, x0 = (VW - (n * w + (n - 1) * gap)) / 2, y = 116;
  for (let i = 0; i < n; i++) {
    const m = ros[i], x = x0 + i * (w + gap);
    if (!m) { emptySlot(x, y, w, hh, `${i + 1}P 들어올 사람?`, '초대 링크로 들어와요'); continue; }
    const pop = popScale(net.popT[m.peer]);
    ctx.save(); ctx.translate(x + w / 2, y + hh / 2); ctx.scale(pop, pop); ctx.translate(-(x + w / 2), -(y + hh / 2));
    sticker(x, y, w, hh, m.me);
    ctx.fillStyle = m.col; ctx.fillRect(x + 14, y + 12, w - 28, 7);
    avatar(x + w / 2, y + 62, 22, m.col, Math.sin(time * 2 + i) > 0 ? 1 : -1, m.lk);
    ctx.fillStyle = COL.ink; ctx.font = `800 18px ${UI}`; ctx.fillText(m.name + (m.me ? ' (나)' : ''), x + w / 2, y + 112);
    ctx.font = `700 12px ${UI}`; ctx.fillStyle = m.host ? COL.red : m.rd ? COL.blue : 'rgba(27,27,47,0.55)';
    ctx.fillText(m.host ? '방장' : `${i + 1}P · ${m.rd ? '준비 완료!' : '준비 중…'}`, x + w / 2, y + 134);
    if (!m.host) {   // 준비 도장
      const rx = x + w - 16, ry = y + 16;
      ctx.beginPath(); ctx.arc(rx, ry, 12, 0, TAU);
      ctx.fillStyle = m.rd ? COL.blue : '#fffdf7'; ctx.fill(); ctx.strokeStyle = m.rd ? COL.blue : 'rgba(27,27,47,0.35)'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = m.rd ? '#fff' : 'rgba(27,27,47,0.45)'; ctx.font = `800 ${m.rd ? 14 : 11}px ${UI}`; ctx.textBaseline = 'middle';
      ctx.fillText(m.rd ? '✓' : '…', rx, ry + 1); ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();
  }
  // 모드: 모두에게 보이고, 누르는 건 방장만 (모두 준비 완료해야)
  const ready = allReady(ros), ok = host && ready && !inGameNow;
  {
    const cw = 300, ch = 132, cy = 302;
    const coopC = [VW / 2 - cw - 12, cy, cw, ch, '클래식', COL.blue, '같이 깨기', ['스테이지를 함께 건너요', '모두 도착해야 클리어!']];
    const batC = [VW / 2 + 12, cy, cw, ch, '색다른 모드', COL.red, '올가미 배틀', ['90초 동안 서로를 선으로 가둬요', '가두면 +1점, 갇히면 잠깐 아웃!']];
    if (host) {
      bigCard('m-coop', ...coopC.slice(0, 4), ...coopC.slice(4), netOpenStages, !ok);
      bigCard('m-battle', ...batC.slice(0, 4), ...batC.slice(4), () => netStart({ m: 'battle', a: Math.floor(Math.random() * ARENAS.length) }), !ok);
    } else {   // 구경만: 어떤 모드가 있는지 보여 준다
      bigCard('v-coop', ...coopC.slice(0, 4), ...coopC.slice(4), () => {}, 'view');
      bigCard('v-battle', ...batC.slice(0, 4), ...batC.slice(4), () => {}, 'view');
    }
    const note = (l1, l2) => {   // 모드 카드를 가리지 않게 카드 위 한 줄로
      if (toast) return;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 14px ${UI}`;
      const t = `${l1}   ·   ${l2}`, tw = ctx.measureText(t).width + 28;
      ctx.fillStyle = COL.note; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.roundRect(VW / 2 - tw / 2, 270, tw, 26, 13); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COL.ink; ctx.fillText(t, VW / 2, 284); ctx.textBaseline = 'alphabetic';
    };
    const nReady = ros.filter((m) => !m.host && m.rd).length, nGuest = ros.filter((m) => !m.host).length;
    const dots3 = '.'.repeat(Math.floor(time * 2) % 4);
    if (host && ros.length < 2) note('친구가 한 명 이상 들어오면 시작할 수 있어요', '아래 "초대 링크 복사"를 눌러 친구에게 보내 주세요');
    else if (host && !ready) note(`친구들이 준비하는 중${dots3}  (${nReady}/${nGuest})`, '모두 준비 완료를 누르면 모드를 고를 수 있어요');
    else if (!host && inGameNow) note(`친구들이 노는 중${dots3}`, '다음 판부터 같이 해요');
    else if (!host) note(net.ready ? `방장이 모드를 고르는 중${dots3}` : '준비가 되면 준비 완료를 눌러요', `모드는 방장이 골라요 · 준비 ${nReady}/${nGuest}`);
  }
  const by = 440, bgap = 12, nb = host ? 3 : 4, bw = host ? 200 : 180;
  let bx = VW / 2 - (nb * bw + (nb - 1) * bgap) / 2;
  const rowBtn = (id, label, fn, primary, nav = true) => { const on = btn(id, bx, by, bw, 46, fn, nav); uiButton(bx, by, bw, 46, label, on, primary); bx += bw + bgap; };
  if (!host) {
    const on = btn('r-ready', bx, by, bw, 46, toggleReady, true);
    if (net.ready) { uiButton(bx, by, bw, 46, '✓ 준비 완료!', true, true); if (!on) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(bx + 4, by + 4, bw - 8, 38, 9); ctx.stroke(); } }
    else uiButton(bx, by, bw, 46, '준비 완료 누르기', on, true);
    bx += bw + bgap;
  }
  rowBtn('r-invite', '초대 링크 복사', copyInvite, host);
  rowBtn('r-col', '꾸미기', () => openCustom(save.last, () => (net ? toRoomScreen() : openOnline())), false);
  rowBtn('r-leave', '방 나가기', () => { netLeave(); openOnline(); }, false, false);
  ctx.textAlign = 'center'; ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)';
  ctx.fillText(`${net.r.connected() ? '연결됨 ✓' : '다시 연결하는 중…'}   ·   초대 링크: ${inviteUrl(net.code)}`, VW / 2, 510);
  ctx.font = `600 11px ${UI}`;
  ctx.fillText(IN_ART ? `친구도 claude.ai에 로그인해야 들어와요. 로그인 없이 누구나 하려면 웹 버전: ${WEB_URL}` : '링크를 받은 사람은 누구나 바로 들어와요 (가입·설치 없음)', VW / 2, 530);
  if (toast) { ctx.font = `800 18px ${UI}`; ctx.fillStyle = COL.red; ctx.globalAlpha = clamp(toast.t * 3, 0, 1); ctx.fillText(toast.text, VW / 2, 280); ctx.globalAlpha = 1; }
}

// ---------- 메인 업데이트 ----------
let restoreAsked = false;
function update(dt) {
  time += dt;
  if (shake > 0) shake -= dt;
  pollPads();
  keep();
  if (net) netTick(dt);
  if (dialog) {
    if (realPressed.menu) (dialog.cancel || closeDialog)();
    else uiInput();
    if (net && net.inGame && players.length) blindTick(dt);   // 온라인은 메뉴를 열어도 게임이 계속된다
  } else if (state === 'title') {
    if (pendingSave && !restoreAsked) {
      restoreAsked = true;
      openDialog({
        title: '저장 안 한 기록이 있어요', body: ['지난번에 저장하지 않고 게임을 끈 것 같아요.', '그때 기록을 저장할까요?'],
        buttons: [
          { label: '저장하기', fn: () => { closeDialog(); save = pendingSave; saveNow(); } },
          { label: '버리기', fn: () => { closeDialog(); pendingSave = null; LS.del('tdot.pending'); } },
        ],
      });
    } else if (!save.name && !nameAsked) { nameAsked = true; openName(() => { state = 'title'; focusId = inviteCode ? 'invite' : 'single'; }, true); }
    else {
      uiInput();
      if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
    }
  } else if (state === 'name') {
    updateName();
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
  } else if (state === 'shop') {
    updateShop(dt);
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
  } else if (state === 'custom') {
    updateCustom(dt);
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
  } else if (state === 'color') {
    updateColor(dt);
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
  } else if (state === 'profiles' || state === 'stages' || state === 'modes' || state === 'online' || state === 'room') {
    if (state === 'online') {
      tryInvite();
      if (autoRoom && !inviteCode && roomApi && !net && !netBusy) { autoRoom = false; createRoom(); }
    }
    if (realPressed.menu) {
      if (state === 'profiles') goTitle();
      else if (state === 'online') { inviteCode = null; goTitle(); }
      else if (state === 'room') { netLeave(); openOnline(); }
      else if (state === 'modes') openLobby();
      else if (net) netToRoom();
      else if (mode === 'coop') openModes();
      else openProfiles();
    } else uiInput();
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
  } else if (state === 'lobby') {
    if (realPressed.menu) openMultiPick();
    else {
      updateLobby();
      if (realPressed.skip) startMulti();
      uiInput(false);
    }
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
  } else if (state === 'intro') {
    tut.t += dt;
    if (tut.t > INTRO_TIME || realPressed.skip || realPressed.menu || tap) startDemo(tut.cur);
  } else if (state === 'demo') {
    if (realPressed.skip || realPressed.menu || tap) endDemo();
    else {
      const finished = demoTick(dt);
      if (!finished) simulate(dt);
      for (const k in demoPressed) demoPressed[k] = false;
      use(players[0]);
      if (finished || p.y > LH * T + 80) endDemo();
    }
  } else if (realPressed.menu && state === 'battleEnd' && !net) {
    openModes();
  } else if (realPressed.menu && (state === 'play' || state === 'dead' || state === 'clear' || state === 'battleEnd')) {
    openPause();
  } else {
    gameTick(dt);
    if ((state === 'clear' || state === 'battleEnd') && stateT > 1) uiInput();
  }
  for (const k in realPressed) realPressed[k] = false;
  for (const id in slots) for (const k in slots[id].pressed) slots[id].pressed[k] = false;
  tap = null;
  if (players.length) use(players[0]);
  const playing = !dialog && (state === 'play' || state === 'dead' || state === 'clear');
  touchEl.classList.toggle('on', isTouch && (mode === 'single' || !!net) && playing);
  touch2El.classList.toggle('on', isTouch && !net && ((mode !== 'single' && playing) || state === 'lobby'));
  touchEl.classList.toggle('net', !!net);
  touch2El.classList.toggle('lobby', state === 'lobby');
  touch2El.classList.toggle('play', state !== 'lobby');
  syncPads();
}
// 게임 화면 한 틱 (play / dead / clear / battleEnd)
function gameTick(dt) {
  if (state === 'play') {
    if (battle && battle.count > 0) { battle.count -= dt; updateParts(dt); }
    else {
      stats.time += dt;
      if (battle && (battle.t -= dt) <= 0) endBattle();
      else {
        if (mode === 'single' && realPressed.restart) { spawnPlayer(); say('다시!', 0.8); }
        simulate(dt);
        if (state === 'play' && curStage === 0 && mode !== 'battle') checkTutorials();
      }
    }
  } else if (state === 'dead') {
    stateT += dt;
    updateParts(dt);
    for (const lp of loops) lp.t += dt;
    if (stateT > 1.1) {
      if (hp <= 0) hp = ST.hpMax;
      spawnPlayer(); state = 'play';
    }
  } else if (state === 'clear' || state === 'battleEnd') {
    stateT += dt;
    updateParts(dt);
    if (net) { for (const ln of lines) ln.life -= dt; lines = lines.filter((ln) => ln.life > 0); }
  }
}
// 메뉴가 열려 있는 동안(온라인): 내 점은 손을 뗀 채로 게임만 흘러간다
function blindTick(dt) {
  if (!['play', 'clear', 'battleEnd'].includes(state)) return;
  const me = players[0], k = me.keys, pr = me.pressed;
  me.keys = BLANK_KEYS; me.pressed = BLANK_PRESSED; use(me);
  gameTick(dt);
  me.keys = k; me.pressed = pr; use(me);
}
// 터치 버튼 얼굴의 펜 뚜껑 색을 그 자리 플레이어 색으로 맞춘다
let padKey = '';
function syncPads() {
  const key = seats.map((q) => q.slot + profCol(q.prof)).join() + '|' + players.map((pl) => pl.slot + pl.col).join();
  if (key === padKey) return;
  padKey = key;
  for (const [sid, cls] of [['t1', 'p1'], ['t2', 'p2']]) {
    const pl = players.find((q) => q.slot === sid), st = seats.find((q) => q.slot === sid);
    const c = pl ? pl.col : st ? profCol(st.prof) : '#9a948a';
    const n = pl ? pl.n + 1 : st ? seats.indexOf(st) + 1 : null;
    touch2El.querySelector(`.tb.act[data-s=${sid}]`).style.setProperty('--pc', c);
    const w = touch2El.querySelector('.who.' + cls);
    w.style.background = c; w.textContent = n ? `${n}P` : '참가: ▲';
  }
  touchEl.style.setProperty('--pc', players[0] ? players[0].col : COL.blue);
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

  // 무너지는 발판 (금 간 나무 블록, 밟으면 덜덜)
  for (let y = ty0; y <= ty1; y++) for (let x = tx0; x <= tx1; x++) {
    if (grid[y][x] !== 5) continue;
    const c = crumbles.get(y * 10000 + x);
    if (c && c.down > 0) {   // 떨어진 자리: 점선만
      if (c.down < 0.8) { ctx.globalAlpha = 0.5 * (1 - c.down / 0.8); }
      else { ctx.setLineDash([4, 5]); ctx.strokeStyle = 'rgba(27,27,47,0.25)'; ctx.lineWidth = 1.5; ctx.strokeRect(x * T + 2, y * T + 2, T - 4, T - 4); ctx.setLineDash([]); continue; }
    }
    const j = c && c.shake > 0 ? Math.sin(time * 70 + x) * 1.6 : 0;
    const bx = x * T + j, by = y * T;
    ctx.fillStyle = '#d9a86a'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(bx + 1, by + 1, T - 2, T - 2, 4); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(27,27,47,0.45)'; ctx.lineWidth = 1.3; ctx.beginPath();
    ctx.moveTo(bx + 3, by + 11); ctx.lineTo(bx + T - 3, by + 11); ctx.moveTo(bx + 3, by + 21); ctx.lineTo(bx + T - 3, by + 21);
    ctx.moveTo(bx + 9 + hash(x, y) * 6, by + 2); ctx.lineTo(bx + 14, by + 9); ctx.lineTo(bx + 10, by + 17); ctx.lineTo(bx + 15, by + 26);
    ctx.moveTo(bx + 23, by + 12); ctx.lineTo(bx + 19 + hash(y, x) * 4, by + 19); ctx.stroke();
    ctx.globalAlpha = 1;
  }
  // 톱니: 정해진 길을 오가며 돈다. 닿으면 아파요
  for (const sw of saws) {
    if (sw.x + sw.r < cx - 40 || sw.x - sw.r > cx + VW + 40) continue;
    ctx.strokeStyle = 'rgba(27,27,47,0.22)'; ctx.lineWidth = 2; ctx.setLineDash([3, 6]);
    ctx.beginPath(); ctx.moveTo(sw.x0, sw.y0); ctx.lineTo(sw.x1, sw.y1); ctx.stroke(); ctx.setLineDash([]);
    ctx.save(); ctx.translate(sw.x, sw.y); ctx.rotate(time * 9);
    ctx.fillStyle = '#c9cbd6'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2; ctx.beginPath();
    const n = 10;
    for (let i = 0; i < n * 2; i++) { const a = (i / (n * 2)) * TAU, rr = i % 2 ? sw.r * 0.78 : sw.r; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.red; ctx.beginPath(); ctx.arc(0, 0, sw.r * 0.32, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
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
  if (!goal) return;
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
  for (const d of drops) {
    if (d.life < 2.5 && Math.floor(d.life * 8) % 2) continue;   // 사라지기 전 깜빡깜빡
    const y = d.y - 5 - (d.rest ? Math.abs(Math.sin(d.t * 4)) * 2 : 0);
    ctx.fillStyle = 'rgba(27,27,47,0.15)'; ctx.beginPath(); ctx.ellipse(d.x, d.y, 4, 1.5, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(d.x, y, 4.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(d.x - 1.5, y - 1.5, 1.3, 0, TAU); ctx.fill();
  }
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
    const a = ln.life < Math.min(2, (ln.l0 || 6) * 0.4) ? (Math.floor(ln.life * 8) % 2 ? 0.35 : 0.9) : 1;
    ctx.globalAlpha = a;
    path(ln.pts, 2, 5); ctx.strokeStyle = 'rgba(27,27,47,0.18)'; ctx.lineWidth = 6; ctx.stroke();
    if (ln.pad) { path(ln.pad, 2, 5); ctx.stroke(); }
    path(ln.pts, 0, 2.5); ctx.strokeStyle = ln.col || COL.blue; ctx.lineWidth = 5; ctx.stroke();
    if (ln.pad) { path(ln.pad, 0, 3); ctx.lineWidth = 7; ctx.stroke(); }
    ctx.globalAlpha = 1;
  }
  for (const lp of loops) {
    const k = 1 - lp.t / 0.7;
    path(lp.pts); ctx.closePath();
    ctx.fillStyle = `rgba(224,165,38,${0.35 * k})`; ctx.fill();
    ctx.strokeStyle = `rgba(224,165,38,${k})`; ctx.lineWidth = 5 + (1 - k) * 8; ctx.stroke();
  }
  for (const pl of players) {
    if (pl.deadT > 0 || pl.arrived) continue;
    use(pl);
    if (stroke && !stroke.pending) drawStroke(pl);
  }
  // 배틀에서 갇힌 사람
  for (const pl of players) {
    const tr = pl.trapped;
    if (!tr || tr.t > 0.9) continue;
    const k = 1 - tr.t / 0.9;
    path(tr.pts); ctx.closePath();
    ctx.fillStyle = `rgba(224,165,38,${0.3 * k})`; ctx.fill();
    ctx.strokeStyle = tr.by; ctx.globalAlpha = k; ctx.lineWidth = 5; ctx.stroke(); ctx.globalAlpha = 1;
  }
  if (players.length) use(players[0]);
}
function drawStroke(pl) {
  {
    const P = stroke.pts.concat([{ x: p.x, y: p.y }]);
    const gold = stroke.gold > 0;
    if (gold) {
      path(P); ctx.closePath(); ctx.fillStyle = 'rgba(224,165,38,0.18)'; ctx.fill();
      ctx.setLineDash([4, 6]); ctx.strokeStyle = 'rgba(224,165,38,0.8)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(P[P.length - 1].x, P[P.length - 1].y + 2); ctx.lineTo(P[0].x, P[0].y + 2); ctx.stroke();
    }
    ctx.setLineDash([9, 6]); ctx.lineDashOffset = -time * 60;
    path(P, 0, 2.5); ctx.strokeStyle = gold ? COL.gold : pl.soft; ctx.lineWidth = 4; ctx.stroke();
    ctx.setLineDash([]); ctx.lineDashOffset = 0;
  }
}
// 몬스터 모습: 스테이지가 올라갈수록 바뀐다 (LEVELS[i].skin)
// 걷는 몬스터: 콩벌레 → 무당벌레 → 고슴도치 → 뿔 달팽이 → 잉크 도깨비
// 나는 몬스터: 보라 날개 → 꿀벌 → 박쥐 → 까마귀 → 유령
const WALK_COL = ['#ef8354', '#d8443a', '#a0703c', '#7cb518', '#5b3c88'];
const FLY_COL = ['#8e6bbf', '#e0b526', '#4a4a5e', '#2b2b3a', '#dfe6ee'];
const enemyCol = (e) => (e.type === 'walker' ? WALK_COL : FLY_COL)[(e.skin || 0) % 5];
function eye(x, y, r, dir, pupil = 0.5) {
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(x + dir * r * 0.35, y + 0.4, r * pupil, 0, TAU); ctx.fill();
}
function drawWalker(e) {
  const dir = Math.sign(e.vx) || 1, bob = Math.abs(Math.sin(e.t * 10)) * 2, sk = (e.skin || 0) % 5, col = enemyCol(e);
  ctx.save(); ctx.translate(e.x, e.y);
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const st = Math.sin(e.t * 10) * 4, by = -e.h / 2 - 2 - bob;
  if (sk !== 3) { ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(-6 + st, 0); ctx.moveTo(6, -4); ctx.lineTo(6 - st, 0); ctx.stroke(); }
  if (sk === 0) {   // 콩벌레
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, by, e.w / 2, e.h / 2, 0, 0, TAU); ctx.fill(); ctx.stroke();
    const ey = by - 3;
    eye(dir * 3 - 4, ey, 3.6, dir); eye(dir * 3 + 4, ey, 3.6, dir);
    ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(dir * 3 - 8, ey - 6); ctx.lineTo(dir * 3 - 1, ey - 3.5); ctx.moveTo(dir * 3 + 8, ey - 6); ctx.lineTo(dir * 3 + 1, ey - 3.5); ctx.stroke();
  } else if (sk === 1) {   // 무당벌레
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(dir * 10, by + 2, 6.5, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.moveTo(dir * 11, by - 3); ctx.quadraticCurveTo(dir * 14, by - 12, dir * 18, by - 11); ctx.moveTo(dir * 8, by - 3); ctx.quadraticCurveTo(dir * 8, by - 12, dir * 12, by - 14); ctx.lineWidth = 1.8; ctx.stroke();
    ctx.lineWidth = 2.5; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(-dir * 1, by, 12, 10.5, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-dir * 1, by - 10); ctx.lineTo(-dir * 1, by + 10); ctx.stroke();
    ctx.fillStyle = COL.ink;
    for (const [sx, sy, r] of [[-6, -4, 2.6], [4, -5, 2.2], [-5, 4, 2.2], [5, 3, 2.6]]) { ctx.beginPath(); ctx.arc(-dir * 1 + sx, by + sy, r, 0, TAU); ctx.fill(); }
    eye(dir * 12, by + 1, 2.3, dir, 0.45);
  } else if (sk === 2) {   // 고슴도치
    const cx = -dir * 1, cy = by + 3;
    ctx.fillStyle = '#6b4a2a'; ctx.beginPath(); ctx.moveTo(cx, cy);
    for (let k = 0; k <= 12; k++) { const t = Math.PI * (k * 0.06 - 0.05), r = k % 2 ? 10 : 15.5; ctx.lineTo(cx - dir * Math.sin(t) * r, cy - Math.cos(t) * r); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8c9a0'; ctx.beginPath(); ctx.ellipse(dir * 6, by + 4, 8.5, 7.5, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(dir * 14.5, by + 5, 2.4, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(dir * 8, by + 1.5, 1.9, 0, TAU); ctx.fill();
    ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(dir * 5, by - 2.5); ctx.lineTo(dir * 10, by - 2); ctx.stroke();
  } else if (sk === 3) {   // 뿔 달팽이 (스르륵 미끄러진다)
    const sq = Math.sin(e.t * 6) * 1.5;
    ctx.fillStyle = '#b8d86b'; ctx.beginPath(); ctx.ellipse(dir * 2, -5, 15 + sq, 5, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(dir * 11, -8); ctx.lineTo(dir * 14, -19); ctx.moveTo(dir * 15, -8); ctx.lineTo(dir * 20, -17); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(dir * 14, -19, 2.2, 0, TAU); ctx.arc(dir * 20, -17, 2.2, 0, TAU); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.arc(-dir * 3, -15, 10, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.lineWidth = 2; ctx.beginPath();
    for (let k = 0; k < 28; k++) { const an = k * 0.42, r = 8 - k * 0.27; const x = -dir * 3 + Math.cos(an) * r * dir, y = -15 + Math.sin(an) * r; if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.stroke();
    // 등딱지 위 작은 뿔 두 개
    ctx.fillStyle = '#fffdf7'; ctx.lineWidth = 2;
    for (const sx of [-6, 2]) { ctx.beginPath(); ctx.moveTo(-dir * 3 + sx * dir - 2, -23); ctx.lineTo(-dir * 3 + sx * dir, -30); ctx.lineTo(-dir * 3 + sx * dir + 2.5, -23.5); ctx.closePath(); ctx.fill(); ctx.stroke(); }
  } else {   // 잉크 도깨비
    ctx.fillStyle = '#fffdf7';
    for (const sx of [-1, 1]) { ctx.beginPath(); ctx.moveTo(sx * 6, by - 8); ctx.lineTo(sx * 11, by - 19); ctx.lineTo(sx * 11.5, by - 7); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(-14, by + 6); ctx.quadraticCurveTo(-15, by - 12, 0, by - 12); ctx.quadraticCurveTo(15, by - 12, 14, by + 6);
    for (let k = 0; k < 4; k++) { const x0 = 14 - k * 7, d = 3 + ((k + Math.floor(e.t * 3)) % 2) * 2; ctx.quadraticCurveTo(x0 - 3.5, by + 9 + d, x0 - 7, by + 6); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    eye(dir * 2 - 5, by - 3, 4.2, dir); eye(dir * 2 + 5, by - 3, 4.2, dir);
    ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(dir * 2 - 10, by - 10); ctx.lineTo(dir * 2 - 2, by - 6.5); ctx.moveTo(dir * 2 + 10, by - 10); ctx.lineTo(dir * 2 + 2, by - 6.5); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(dir * 2 - 5, by + 3); ctx.lineTo(dir * 2 - 3, by + 6); ctx.lineTo(dir * 2 - 1, by + 3); ctx.moveTo(dir * 2 + 1, by + 3); ctx.lineTo(dir * 2 + 3, by + 6); ctx.lineTo(dir * 2 + 5, by + 3); ctx.fill();
  }
  ctx.restore();
}
function drawFlyer(e) {
  const dir = e.vx >= 0 ? 1 : -1, flap = Math.sin(e.t * 18), sk = (e.skin || 0) % 5, col = enemyCol(e);
  ctx.save(); ctx.translate(e.x, e.y - e.h / 2);
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  if (sk === 0) {
    ctx.fillStyle = '#c9b6e8';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(s * 4, -2); ctx.lineTo(s * 18, -8 - flap * 8); ctx.lineTo(s * 13, 3); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, 9, 10, 0, 0, TAU); ctx.fill(); ctx.stroke();
    eye(dir * 3, -2, 3.4, dir);
  } else if (sk === 1) {   // 꿀벌
    ctx.fillStyle = 'rgba(214,236,255,0.9)';
    for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * 5 - dir * 2, -10 - flap * 2, 5, 8, s * (0.5 + flap * 0.3), 0, TAU); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 0, 12, 9, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = COL.ink; for (const sx of [-5, 1]) ctx.fillRect(-dir * sx - 2, -10, 3.5, 20); ctx.restore();
    ctx.beginPath(); ctx.ellipse(0, 0, 12, 9, 0, 0, TAU); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.moveTo(-dir * 11, -2); ctx.lineTo(-dir * 17, 0); ctx.lineTo(-dir * 11, 2); ctx.fill();
    eye(dir * 6, -2, 3, dir);
  } else if (sk === 2) {   // 박쥐
    ctx.fillStyle = '#6a6a80';
    for (const s of [-1, 1]) {
      const w = -6 - flap * 9;
      ctx.beginPath(); ctx.moveTo(s * 5, -3); ctx.lineTo(s * 21, w); ctx.lineTo(s * 18, w + 9); ctx.lineTo(s * 14, w + 6); ctx.lineTo(s * 11, w + 11); ctx.lineTo(s * 6, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.moveTo(-7, -5); ctx.lineTo(-6, -14); ctx.lineTo(-2, -8); ctx.lineTo(2, -8); ctx.lineTo(6, -14); ctx.lineTo(7, -5);
    ctx.ellipse(0, 0, 8, 9, 0, -0.3, Math.PI + 0.3); ctx.closePath(); ctx.fill(); ctx.stroke();
    eye(dir * 2 - 3, -2, 2.6, dir, 0.55); eye(dir * 2 + 3, -2, 2.6, dir, 0.55);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(dir * 2 - 2.5, 4); ctx.lineTo(dir * 2 - 1.5, 7); ctx.lineTo(dir * 2 - 0.5, 4); ctx.moveTo(dir * 2 + 0.5, 4); ctx.lineTo(dir * 2 + 1.5, 7); ctx.lineTo(dir * 2 + 2.5, 4); ctx.fill();
  } else if (sk === 3) {   // 까마귀
    ctx.fillStyle = '#3d3d52';
    ctx.beginPath(); ctx.moveTo(-dir * 3, -3); ctx.lineTo(-dir * 6, -16 - flap * 6); ctx.lineTo(dir * 6, -3); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(0, 1, 12, 8, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-dir * 10, -1); ctx.lineTo(-dir * 18, -4); ctx.lineTo(-dir * 17, 4); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f2a33a'; ctx.beginPath(); ctx.moveTo(dir * 10, -3); ctx.lineTo(dir * 18, 0); ctx.lineTo(dir * 10, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(dir * 6, -3, 3, 0, TAU); ctx.fill();
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(dir * 6.8, -3, 1.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3d3d52'; ctx.beginPath(); ctx.moveTo(dir * 2, -2); ctx.lineTo(dir * 6, 10 + flap * 5); ctx.lineTo(-dir * 4, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {   // 유령 (날개 없이 둥실둥실)
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(-11, 9); ctx.lineTo(-11, -2); ctx.arc(0, -2, 11, Math.PI, 0); ctx.lineTo(11, 9);
    for (let k = 0; k < 3; k++) { const x0 = 11 - k * 7.33, w = Math.sin(e.t * 8 + k) * 2; ctx.quadraticCurveTo(x0 - 3.6, 14 + w, x0 - 7.33, 9); }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.ellipse(dir * 2 - 4, -3, 2.2, 3.2, 0, 0, TAU); ctx.ellipse(dir * 2 + 4, -3, 2.2, 3.2, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(dir * 2, 4, 2.2, 2.8, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(240,120,150,0.45)'; ctx.beginPath(); ctx.arc(dir * 2 - 8, 2, 2.4, 0, TAU); ctx.arc(dir * 2 + 8, 2, 2.4, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function drawEnemies() {
  // 누군가의 펜 선이 금색으로 감싼 적은 부르르 떤다
  const cands = [];
  for (const pl of players) {
    if (!pl.stroke || !pl.stroke.gold || pl.deadT > 0) continue;
    use(pl); const c = candidatePoly(); if (c) cands.push(c);
  }
  if (players.length) use(players[0]);
  for (const e of enemies) {
    if (!e.alive) continue;
    if (cands.some((c) => enclosed(c, e))) { ctx.save(); ctx.translate((Math.random() - 0.5) * 3, 0); (e.type === 'walker' ? drawWalker : drawFlyer)(e); ctx.restore(); continue; }
    (e.type === 'walker' ? drawWalker : drawFlyer)(e);
  }
}
function drawPlayers() {
  for (const pl of players) {
    if (pl.deadT > 0 || pl.arrived || !pl.p) continue;
    if (demoMode && pl !== players[0]) continue;
    use(pl); drawPlayer(pl);
  }
  if (players.length) use(players[0]);
}
function drawPlayer(pl) {
  if (!demoMode && p.inv > 0 && Math.floor(p.inv * 20) % 2 === 0) return;
  const col = pl ? pl.col : COL.blue;
  // 같이 하기: 머리 위 이름표
  if (pl && players.length > 1) {
    ctx.font = `800 12px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const t = `${pl.n + 1}P`, w = ctx.measureText(t).width + 12;
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - PH - 34, w, 17, 8); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.fillText(t, p.x, p.y - PH - 25);
    ctx.textBaseline = 'alphabetic';
  }
  ctx.save(); ctx.translate(p.x, p.y); ctx.scale(p.sx, p.sy);
  if (stroke && !stroke.pending) { // 펜촉
    ctx.fillStyle = col; ctx.strokeStyle = COL.ink; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(-4, -2); ctx.lineTo(4, -2); ctx.lineTo(0, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
  }
  const lk = (pl && pl.look) || DEF_LOOK, a = pl && pl.acc;
  const blink = (time + (pl ? pl.n * 1.7 : 0)) % 3.6 < 0.12;
  drawChar(0, -PR, PR, col, { f: p.face, item: lk.item, eyes: lk.eyes, ly: clamp(p.vy / 600, -1, 1) * 1.5, blink, off: a ? { x: a.x, y: a.y, rot: a.rot } : null });
  if (lk.eyes === 'sleepy') {
    ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.font = `800 8px ${UI}`; ctx.textAlign = 'center';
    for (let k = 0; k < 2; k++) { const t = (time * 0.8 + k * 0.5) % 1; ctx.globalAlpha = 1 - t; ctx.fillText('z', 9 + t * 6, -PR * 2 - 2 - t * 12); }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}
function drawParts() {
  for (const q of parts) {
    ctx.globalAlpha = clamp(q.life / q.max, 0, 1);
    if (q.txt) {
      ctx.font = `800 ${q.size}px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.lineWidth = 4; ctx.strokeStyle = '#fffdf7'; ctx.strokeText(q.txt, q.x, q.y); ctx.fillStyle = q.color; ctx.fillText(q.txt, q.x, q.y);
      continue;
    }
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
  const amt = full === true ? 1 : +full || 0;   // 1 = 가득, 0.5 = 반 칸
  if (amt >= 1) { ctx.fillStyle = COL.red; ctx.fill(); }
  else if (amt > 0) { ctx.save(); ctx.clip(); ctx.fillStyle = COL.red; ctx.fillRect(x - s * 0.6, y - 2, s * 0.6, s + 4); ctx.restore(); }
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5; ctx.stroke();
}
function fmtTime(t) { const m = Math.floor(t / 60), s = Math.floor(t % 60); return `${m}:${String(s).padStart(2, '0')}`; }
function stageName() {
  if (mode === 'battle' && battle) return `올가미 배틀 · ${battle.arena.name}`;
  const L = LEVELS[curStage];
  return L ? `${L.name} · ${L.sub}` : '';
}
function inkBar(x, y, w, h, v, max = ST.inkMax) {
  const pb = PEN_BASE * inkMulNow();
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = v < pb ? COL.red : (cur ? cur.col : COL.blue); ctx.fillRect(x + 2, y + 2, (w - 4) * clamp(v / max, 0, 1), h - 4);
  ctx.fillStyle = 'rgba(27,27,47,0.5)'; ctx.fillRect(x + 2 + (w - 4) * (pb / max), y, 1.5, h);
}
function dotIcon(x, y, r = 5) { ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(x - r * 0.33, y - r * 0.33, r * 0.3, 0, TAU); ctx.fill(); }
function pill(t, x, y, opt = {}) {
  ctx.font = `700 13px ${UI}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const w = ctx.measureText(t).width + 20;
  ctx.fillStyle = opt.bg || 'rgba(244,239,228,0.9)'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(x, y, w, 24, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = opt.fg || COL.ink; ctx.fillText(t, x + 10, y + 12);
  return w;
}
function drawToast() {
  if (!toast) return;
  ctx.globalAlpha = clamp(toast.t * 3, 0, 1);
  ctx.font = `800 24px ${UI}`; ctx.textAlign = 'center';
  const ty = tut && tut.active && state === 'play' ? 156 : players.length > 1 ? 128 : 110;
  const tw = ctx.measureText(toast.text).width + 40;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(VW / 2 - tw / 2, ty - 22, tw, 42, 21); ctx.fill(); ctx.stroke();
  ctx.fillStyle = COL.ink; ctx.textBaseline = 'middle'; ctx.fillText(toast.text, VW / 2, ty);
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = 1;
}
function drawHUD() {
  if (players.length > 1) { drawHUDMulti(); drawToast(); return; }
  const me = players[0];
  // 하트 수와 잉크통 크기는 업그레이드에 따라 늘어난다
  const hm = ST.hpMax, hs = hm <= 3 ? 22 : hm <= 5 ? 18 : 15, hg = hs + (hm <= 3 ? 8 : 5);
  const lx = 26 + hm * hg + 10, bw = 120 + (ST.inkMax - INK_MAX) * 0.6, bx = lx + 36, boxW = Math.max(372, bx + bw + 16 - 14);
  ctx.fillStyle = 'rgba(244,239,228,0.9)'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(14, 14, boxW, 58, 10); ctx.fill(); ctx.stroke();
  for (let i = 0; i < hm; i++) heart(26 + hs / 2 + i * hg, 28 + (22 - hs) / 2, hs, clamp(hp - i, 0, 1));
  ctx.fillStyle = COL.ink; ctx.font = `700 14px ${UI}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText('잉크', lx, 34);
  inkBar(bx, 27, bw, 14, ink);
  ctx.fillStyle = COL.ink; ctx.font = `600 13px ${UI}`; ctx.textAlign = 'left';
  ctx.fillText(`● ${stats.dots}/${stats.total}   포획 ${stats.caps}/${stats.enemies}`, Math.min(lx, 140), 58);
  ctx.textAlign = 'right'; ctx.fillText(fmtTime(stats.time), 14 + boxW - 12, 58);
  const w = pill(`${me.name} · ${stageName()}`, 14, 78);
  const w2 = pill(`알갱이 ${rec(me.prof).bank}`, 14 + w + 6, 78);
  if (dirty) pill('저장 안 됨', 14 + w + 6 + w2 + 6, 78, { fg: 'rgba(27,27,47,0.55)' });
  if (!isTouch) {
    ctx.textAlign = 'right'; ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.65)';
    ctx.fillText('←→ 이동 · Space 톡 = 점프, 꾹 = 선 긋기 · ↓ 선에서 내려가기 · R 다시 · Esc 메뉴', VW - 16, 26);
  }
  drawToast();
}
function drawHUDMulti() {
  const n = players.length, w = Math.min(196, (VW - 28 - (n - 1) * 8) / n);
  players.forEach((pl, i) => {
    use(pl);
    const x = 14 + i * (w + 8), y = 12;
    ctx.fillStyle = 'rgba(244,239,228,0.92)'; ctx.strokeStyle = pl.col; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x, y, w, 52, 10); ctx.fill(); ctx.stroke();
    avatar(x + 22, y + 34, 11, pl.col, 1, pl.look || DEF_LOOK);
    ctx.fillStyle = COL.ink; ctx.font = `800 14px ${UI}`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(`${pl.n + 1}P ${pl.name}`, x + 40, y + 15);
    if (mode === 'battle') {
      ctx.font = `800 22px ${UI}`; ctx.textAlign = 'right'; ctx.fillStyle = pl.col;
      ctx.fillText(`${pl.score}점`, x + w - 10, y + 17);
      inkBar(x + 40, y + 31, w - 52, 11, ink);
    } else if (pl.arrived) {
      ctx.font = `800 14px ${UI}`; ctx.fillStyle = COL.gold; ctx.fillText('도착!', x + 40, y + 37);
    } else if (pl.deadT > 0) {
      ctx.font = `700 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.fillText('다시 오는 중…', x + 40, y + 37);
    } else {
      if (ST.hpMax <= 3) for (let k = 0; k < 3; k++) heart(x + 48 + k * 17, y + 29, 13, clamp(hp - k, 0, 1));
      else { heart(x + 48, y + 29, 13, hp > 0); ctx.font = `800 13px ${UI}`; ctx.fillStyle = COL.ink; ctx.fillText(`×${hp}`, x + 58, y + 37); }
      inkBar(x + 98, y + 31, w - 110, 11, ink);
    }
  });
  use(players[0]);
  const ty = 72;
  if (mode === 'battle' && battle) {
    const t = Math.max(0, Math.ceil(battle.t));
    ctx.font = `800 26px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = t <= 10 ? COL.red : COL.ink;
    ctx.fillText(fmtTime(t), VW / 2, ty + 14);
    if (battle.count > 0) {
      ctx.fillStyle = 'rgba(27,27,47,0.35)'; ctx.fillRect(0, 0, VW, VH);
      ctx.font = `800 110px ${UI}`; ctx.fillStyle = '#fff'; ctx.fillText(String(Math.ceil(battle.count)), VW / 2, VH / 2);
      ctx.font = `800 24px ${UI}`;
      ctx.fillText('선으로 친구를 감싸 가두면 +1점!', VW / 2, VH / 2 + 80);
      ctx.font = `600 18px ${UI}`; ctx.fillText(battle.arena.sub, VW / 2, VH / 2 + 112);
    }
  } else {
    const w2 = pill(`${stageName()} · ● ${stats.dots}/${stats.total} · 포획 ${stats.caps}/${stats.enemies} · ${fmtTime(stats.time)}`, 14, ty);
    if (dirty) pill('저장 안 됨', 14 + w2 + 6, ty, { fg: 'rgba(27,27,47,0.55)' });
  }
  if (!isTouch) {
    ctx.textAlign = 'center'; ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(net ? '←→ 이동 · Space 톡 = 점프, 꾹 = 선 긋기 · ↓ 선에서 내려가기 · Esc 메뉴' : players.map((pl) => `${pl.n + 1}P ${SLOT_NAMES[pl.slot]}`).join('  ·  ') + '  ·  Esc 메뉴', VW / 2, VH - 12);
  }
}
// ---------- 꾸미기: 몸 색 + 눈 모양 + 아이템 하나 ----------
// 모든 그림은 머리 반지름 11을 기준으로 그리고, 크기는 ctx.scale로 맞춘다
function shade(hex, k) { const [r, g, b] = hexRgb(hex); return rgbHex(r * k, g * k, b * k); }

// 눈 (머리 가운데 기준, f = 바라보는 쪽, ly = 위아래로 보는 정도)
function drawEyes(kind, f, ly, blink, dark) {
  const lx = f * 3.2, W = '#fff', K = COL.ink;
  const pair = (fn) => { fn(lx - 3.6, -1 + ly, -1); fn(lx + 3.6, -1 + ly, 1); };
  const oval = (x, y, rx, ry, c) => { ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, TAU); ctx.fill(); };
  const arc = (x, y, up) => { ctx.beginPath(); ctx.arc(x, y + (up ? 1.2 : -1.2), 2.6, up ? Math.PI * 1.1 : Math.PI * 0.1, up ? Math.PI * 1.9 : Math.PI * 0.9); ctx.stroke(); };
  ctx.strokeStyle = dark ? '#fff' : K; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
  if (blink && ['normal', 'sparkle', 'wow', 'angry', 'teary', 'lashes', 'meh'].includes(kind)) { pair((x, y) => { ctx.beginPath(); ctx.moveTo(x - 2.4, y); ctx.lineTo(x + 2.4, y); ctx.stroke(); }); return; }
  switch (kind) {
    case 'sparkle':
      pair((x, y) => { oval(x, y, 3.1, 3.9, W); oval(x + f * 0.4, y + 0.4, 2.2, 2.8, K); oval(x + f * 0.4 - 0.9, y - 0.8, 0.95, 0.95, W); oval(x + f * 0.4 + 0.8, y + 1.2, 0.5, 0.5, W); });
      break;
    case 'angry':
      pair((x, y, s) => {   // s: -1 왼눈, 1 오른눈. 가운데(안쪽)는 x - s 쪽
        ctx.save(); ctx.beginPath();
        ctx.moveTo(x + s * 4, y - 2.4); ctx.lineTo(x - s * 4, y + 0.2); ctx.lineTo(x - s * 4, y + 5); ctx.lineTo(x + s * 4, y + 5); ctx.closePath(); ctx.clip();
        oval(x, y + 0.8, 2.7, 3, W); oval(x + f * 0.8, y + 1.5, 1.35, 1.45, K); ctx.restore();
        ctx.strokeStyle = dark ? '#fff' : K; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + s * 3.6, y - 4.4); ctx.lineTo(x - s * 2.6, y - 1.6); ctx.stroke();
      });
      break;
    case 'sly':
      pair((x, y) => {
        ctx.save(); ctx.beginPath(); ctx.rect(x - 4, y - 0.2, 8, 6); ctx.clip();
        oval(x, y, 2.8, 3.2, W); oval(x + f * 1.4, y + 0.8, 1.3, 1.3, K); ctx.restore();
        ctx.strokeStyle = K; ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(x - 3.2, y - 0.4); ctx.lineTo(x + 3.2, y - 0.4); ctx.stroke();
      });
      break;
    case 'sleepy': pair((x, y) => arc(x, y + 0.5, false)); break;
    case 'happy': pair((x, y) => arc(x, y + 0.5, true)); break;
    case 'dot': pair((x, y) => oval(x + f * 0.3, y + 0.5, 1.5, 1.8, dark ? W : K)); break;
    case 'wink':
      oval(lx - 3.6, -1 + ly, 2.6, 3.4, W); oval(lx - 3.6 + f, -0.5 + ly, 1.4, 1.4, K);
      arc(lx + 3.6, -0.5 + ly, true);
      break;
    case 'wow': pair((x, y) => { oval(x, y, 3.3, 3.6, W); oval(x + f * 0.3, y, 0.9, 0.9, K); }); break;
    case 'heart': {   // 두근두근: 하트가 콩닥 뛴다
      const sz = 3.1 * (1 + Math.max(0, Math.sin(time * 9)) * 0.14);
      pair((x, y) => {
        ctx.beginPath(); ctx.moveTo(x, y + sz);
        ctx.bezierCurveTo(x - sz * 1.9, y - sz * 0.3, x - sz * 0.8, y - sz * 1.55, x, y - sz * 0.5);
        ctx.bezierCurveTo(x + sz * 0.8, y - sz * 1.55, x + sz * 1.9, y - sz * 0.3, x, y + sz);
        ctx.fillStyle = '#ff3d6e'; ctx.fill(); ctx.lineWidth = 1.1; ctx.strokeStyle = dark ? '#fff' : K; ctx.stroke();
        oval(x - sz * 0.6, y - sz * 0.45, 0.7, 0.55, 'rgba(255,255,255,0.85)');
      });
      break;
    }
    case 'star':
      pair((x, y, s) => {
        ctx.save(); ctx.translate(x, y + 0.3); ctx.rotate(s * 0.12 + Math.sin(time * 3) * 0.08);
        ctx.beginPath();
        for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? 1.6 : 4; ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); }
        ctx.closePath(); ctx.fillStyle = '#ffd34d'; ctx.fill(); ctx.lineWidth = 1.1; ctx.strokeStyle = dark ? '#fff' : K; ctx.stroke();
        ctx.restore();
      });
      break;
    case 'teary':   // 울먹: 큰 눈망울 + 팔자 눈썹 + 눈물 글썽
      pair((x, y, s) => {
        oval(x, y + 0.4, 3, 3.6, W); oval(x + f * 0.5, y + 0.2, 2, 2.4, K);
        oval(x + f * 0.5 - 0.8, y - 0.8, 0.85, 0.85, W); oval(x + f * 0.5 + 0.7, y + 1.1, 0.45, 0.45, W);
        ctx.strokeStyle = dark ? '#fff' : K; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x + s * 3.4, y - 3.8); ctx.lineTo(x - s * 2.2, y - 5.6); ctx.stroke();
        const dy = ((time * 0.7 + (s > 0 ? 0.5 : 0)) % 1) * 3;
        ctx.fillStyle = '#6ec3ff'; ctx.beginPath(); ctx.moveTo(x + s * 2.6, y + 2.6 + dy); ctx.quadraticCurveTo(x + s * 4.2, y + 5 + dy, x + s * 2.6, y + 5.6 + dy); ctx.quadraticCurveTo(x + s * 1.1, y + 5 + dy, x + s * 2.6, y + 2.6 + dy); ctx.fill();
      });
      break;
    case 'lashes':
      pair((x, y, s) => {
        oval(x, y, 2.8, 3.5, W); oval(x + f, y + 0.5, 1.5, 1.5, K); oval(x + f - 0.5, y - 0.1, 0.5, 0.5, W);
        ctx.strokeStyle = dark ? '#fff' : K; ctx.lineWidth = 1.2;
        for (let k = 0; k < 3; k++) { const a = -Math.PI / 2 + s * (0.3 + k * 0.42); ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 2.6, y + Math.sin(a) * 3.3); ctx.lineTo(x + Math.cos(a) * 4.6, y + Math.sin(a) * 5.2); ctx.stroke(); }
      });
      break;
    case 'squint':   // > <
      pair((x, y, s) => { ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x + s * 2.2, y - 2.3); ctx.lineTo(x - s * 1.9, y + 0.2); ctx.lineTo(x + s * 2.2, y + 2.6); ctx.stroke(); });
      break;
    case 'dizzy':   // 빙글빙글 소용돌이
      pair((x, y, s) => {
        ctx.save(); ctx.translate(x, y + 0.4); ctx.rotate(time * 5 * s); ctx.lineWidth = 1.2; ctx.beginPath();
        for (let t = 0; t <= Math.PI * 4; t += 0.25) ctx.lineTo(Math.cos(t) * t * 0.27, Math.sin(t) * t * 0.27);
        ctx.stroke(); ctx.restore();
      });
      break;
    case 'ko':   // X X
      pair((x, y) => { ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(x - 2.2, y - 1.8); ctx.lineTo(x + 2.2, y + 2.6); ctx.moveTo(x + 2.2, y - 1.8); ctx.lineTo(x - 2.2, y + 2.6); ctx.stroke(); });
      break;
    case 'meh':   // 반쯤 감은 눈, 눈동자는 아래로
      pair((x, y) => {
        ctx.save(); ctx.beginPath(); ctx.rect(x - 4, y + 0.9, 8, 6); ctx.clip();
        oval(x, y + 0.6, 2.8, 3.2, W); oval(x + f * 0.4, y + 2.4, 1.4, 1.3, K); ctx.restore();
        ctx.strokeStyle = dark ? '#fff' : K; ctx.lineWidth = 1.9; ctx.beginPath(); ctx.moveTo(x - 3.1, y + 0.9); ctx.lineTo(x + 3.1, y + 0.9); ctx.stroke();
      });
      break;
    default: pair((x, y) => { oval(x, y, 2.6, 3.4, W); oval(x + f, y + 0.5, 1.4, 1.4, K); });
  }
}
// 아이템 (머리 가운데 기준, col = 몸 색)
function drawItem(id, f, col, wob, back) {
  const K = COL.ink, lw = 1.6;
  const dark = hexRgb(HEX_RE.test(col) ? col : '#2b59c3').reduce((a, v) => a + v, 0) < 150;
  // 안경 다리: 얼굴이 f쪽을 보니 가까운 쪽(-f) 다리가 귀까지 보이고, 먼 쪽은 머리 뒤로 숨는다
  const arm = (x0, y0) => {
    ctx.save(); ctx.lineCap = 'round';
    ctx.strokeStyle = dark ? '#c9cbd6' : '#26263a'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(-f * 8.6, y0 - 0.4, -f * 10.2, y0 + 1.2); ctx.stroke();
    ctx.restore();
  };
  if (back) {   // 몸보다 먼저 (머리 뒤로 가려지는 부분)
    if (id === 'phones') {
      ctx.fillStyle = '#2f7fc0'; ctx.strokeStyle = K; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.roundRect(f * 10.4 - 2.2, -6.4, 5, 8.6, 2.4); ctx.fill(); ctx.stroke();
    }
    return;
  }
  const shape = (pts, fill) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.stroke(); };
  const circ = (x, y, r, fill, stroke = true) => { ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fillStyle = fill; ctx.fill(); if (stroke) ctx.stroke(); };
  const lx = f * 3.2;
  ctx.strokeStyle = K; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  switch (id) {
    case 'cap':
      ctx.save(); ctx.translate(-2 * f, -10); ctx.rotate(-0.35 * f);
      shape([[-5, 2], [5, 2], [0, -9]], '#2d2d44');
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(-2.6, -3, 1.4, 4);
      ctx.restore(); break;
    case 'crown':
      shape([[-7, -8], [-8.5, -17], [-4, -12.5], [0, -19.5], [4, -12.5], [8.5, -17], [7, -8]], '#f2c230');
      circ(0, -11, 1.5, '#e0508f', false); circ(-8.5, -17, 1.1, '#fff4c2', false); circ(8.5, -17, 1.1, '#fff4c2', false); circ(0, -19.5, 1.1, '#fff4c2', false);
      break;
    case 'party': {
      ctx.save(); ctx.translate(1.5 * f, -9); ctx.rotate(0.18 * f);
      ctx.beginPath(); ctx.moveTo(-6, 1); ctx.lineTo(6, 1); ctx.lineTo(0, -15); ctx.closePath();
      ctx.fillStyle = '#ffd34d'; ctx.fill();
      ctx.save(); ctx.clip(); ctx.fillStyle = '#e0508f'; for (let k = -3; k < 3; k++) ctx.fillRect(-8, -15 + k * 6 + 6, 16, 2.6); ctx.restore();
      ctx.stroke(); circ(0, -15.5, 2.4, '#3a9be0'); ctx.restore(); break;
    }
    case 'bow':
      ctx.save(); ctx.translate(5.5 * f, -9.5); ctx.rotate(0.25 * f);
      shape([[0, 0], [-7, -4.5], [-7, 4.5]], '#ff5fa2'); shape([[0, 0], [7, -4.5], [7, 4.5]], '#ff5fa2');
      circ(0, 0, 2.2, '#ff8cc0'); ctx.restore(); break;
    case 'beanie':
      ctx.save(); ctx.translate(-f * 0.8, -6.5); ctx.rotate(-0.16 * f);
      ctx.beginPath(); ctx.ellipse(0, -1.5, 10.6, 9.2, 0, Math.PI, TAU); ctx.closePath(); ctx.fillStyle = '#e2574c'; ctx.fill(); ctx.stroke();
      ctx.strokeStyle = 'rgba(27,27,47,0.35)'; for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.moveTo(k * 3.8, -3); ctx.lineTo(k * 2.8, -8.5); ctx.stroke(); }
      ctx.strokeStyle = K; ctx.fillStyle = '#f39a8f'; ctx.beginPath(); ctx.roundRect(-11.4, -3.2, 22.8, 4.6, 2.3); ctx.fill(); ctx.stroke();
      circ(0, -12, 3.2, '#fff8ea'); ctx.restore(); break;
    case 'tophat':
      ctx.save(); ctx.translate(0, -8.5); ctx.rotate(-0.08 * f);
      ctx.fillStyle = '#26263a'; ctx.beginPath(); ctx.ellipse(0, 0, 11, 2.6, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.roundRect(-6.5, -15, 13, 15, 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e0508f'; ctx.fillRect(-6.5, -5, 13, 3); ctx.restore(); break;
    case 'flower':
      ctx.save(); ctx.translate(-5 * f, -9.5);
      for (let k = 0; k < 5; k++) { const a = (k / 5) * TAU - 0.3; circ(Math.cos(a) * 3.4, Math.sin(a) * 3.4, 2.6, '#ffb3d1'); }
      circ(0, 0, 2.3, '#ffd34d'); ctx.restore(); break;
    case 'sprout': {
      // 쉴 때는 잎이 V자로 위로 솟아 있고, 점프에 맞춰 위아래로 움직인다
      // w.y > 0: 뛰어오르거나 착지하는 순간(잎이 아래로 눌림), w.y < 0: 떨어지는 중(잎이 위로 번쩍)
      const w = wob || { x: 0, y: 0, rot: 0 };
      const sway = clamp(w.rot * 1.4 - w.x * 0.06, -0.3, 0.3), tx = Math.sin(sway) * 4;
      const fold = w.y > 0 ? Math.min(w.y * 0.42, 1.2) : Math.max(w.y * 0.07, -0.5);
      ctx.strokeStyle = '#2f8a4b'; ctx.lineWidth = 1.9; ctx.beginPath(); ctx.moveTo(0, -10.6); ctx.quadraticCurveTo(tx * 0.3 + f * 0.8, -14.5, tx, -17.2); ctx.stroke();
      ctx.strokeStyle = K; ctx.lineWidth = lw;
      for (const sd of [-1, 1]) {
        ctx.save(); ctx.translate(tx, -17); ctx.rotate(sd * (-0.72 + fold) + sway);
        ctx.fillStyle = '#5cc46e'; ctx.beginPath(); ctx.ellipse(sd * 4, 0, 4.4, 2.2, 0, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = 'rgba(27,27,47,0.3)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.moveTo(sd * 1, 0); ctx.lineTo(sd * 6.6, 0); ctx.stroke(); ctx.restore();
      }
      break;
    }
    case 'cat':
      for (const s of [-1, 1]) {
        shape([[s * 3, -9.5], [s * 9.5, -6], [s * 8.5, -17]], col);
        shape([[s * 4.8, -9.6], [s * 8.2, -8], [s * 7.8, -13.5]], '#ffb3d1');
      }
      break;
    case 'halo':
      ctx.strokeStyle = '#f2c230'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.ellipse(0, -17 + Math.sin(time * 3) * 0.8, 7.5, 2.4, 0, 0, TAU); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,244,194,0.9)'; ctx.lineWidth = 1; ctx.stroke(); break;
    case 'ballcap':
      ctx.beginPath(); ctx.arc(0, -3, 11.3, Math.PI * 1.02, Math.PI * 1.98); ctx.closePath(); ctx.fillStyle = '#d8443a'; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(f * 4, -4.5); ctx.quadraticCurveTo(f * 13, -5.5, f * 16, -3); ctx.lineTo(f * 4, -2.5); ctx.closePath(); ctx.fillStyle = '#b8352d'; ctx.fill(); ctx.stroke();
      circ(0, -14.2, 1.4, '#fff', false); break;
    case 'shades': {
      arm(lx - f * 7.2, -2.2);
      const rim = dark ? '#c9cbd6' : '#1b1b2f';
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.roundRect(lx + s * 3.8 - 3.6, -3.7, 7.2, 5.6, 2.4);
        const g = ctx.createLinearGradient(0, -3.7, 0, 1.9); g.addColorStop(0, '#4a5677'); g.addColorStop(1, '#1b1b2f');
        ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = rim; ctx.lineWidth = 1.5; ctx.stroke();
      }
      ctx.strokeStyle = rim; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(lx - 0.3, -2.4); ctx.quadraticCurveTo(lx, -3.2, lx + 0.3, -2.4); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 0.9; ctx.beginPath(); ctx.moveTo(lx - 5.8, -2.5); ctx.lineTo(lx - 4.5, -0.9); ctx.moveTo(lx + 1.8, -2.5); ctx.lineTo(lx + 3.1, -0.9); ctx.stroke();
      break;
    }
    case 'stars':
      arm(lx - f * 7.6, -1.6);
      for (const [s, c] of [[-1, '#ffd34d'], [1, '#ff5fa2']]) {
        ctx.beginPath();
        for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + (k * Math.PI) / 5, rr = k % 2 ? 2.2 : 4.8; ctx.lineTo(lx + s * 3.8 + Math.cos(a) * rr, -1 + Math.sin(a) * rr); }
        ctx.closePath(); ctx.fillStyle = c; ctx.fill(); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(lx - 1.2, -1.5); ctx.lineTo(lx + 1.2, -1.5); ctx.stroke();
      break;
    case 'hearts':
      arm(lx - f * 7.4, -1.6);
      for (const s of [-1, 1]) {
        const x = lx + s * 3.8, y = -1.6;
        ctx.beginPath(); ctx.moveTo(x, y + 3.6); ctx.bezierCurveTo(x - 5.2, y, x - 3, y - 4, x, y - 1.6); ctx.bezierCurveTo(x + 3, y - 4, x + 5.2, y, x, y + 3.6);
        ctx.fillStyle = '#ff5fa2'; ctx.fill(); ctx.stroke();
      }
      break;
    case 'round': {
      arm(lx - f * 7.4, -1.4);
      const rim = dark ? '#e6c25a' : '#7a4a2a';   // 뿔테 (어두운 몸에는 금테)
      ctx.lineWidth = 1.6; ctx.strokeStyle = rim;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(lx + s * 3.8, -1, 3.6, 0, TAU); ctx.fillStyle = 'rgba(223,232,251,0.35)'; ctx.fill(); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(lx - 0.4, -1.8); ctx.quadraticCurveTo(lx, -2.6, lx + 0.4, -1.8); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 0.8;
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(lx + s * 3.8, -1, 2.4, Math.PI * 1.1, Math.PI * 1.45); ctx.stroke(); }
      break;
    }
    case '3d':
      arm(lx - f * 8.2, -1.4);
      ctx.fillStyle = '#fffdf7'; ctx.beginPath(); ctx.roundRect(lx - 8.2, -4.4, 16.4, 7, 1.8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e8484a'; ctx.fillRect(lx - 7, -3.2, 6, 4.6); ctx.fillStyle = '#3a9be0'; ctx.fillRect(lx + 1, -3.2, 6, 4.6);
      break;
    case 'stache':
      ctx.fillStyle = '#3b2a20';
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.moveTo(lx, 3.2); ctx.quadraticCurveTo(lx + s * 3, 1.4, lx + s * 6.4, 3.6); ctx.quadraticCurveTo(lx + s * 5.2, 5.6, lx, 4.6); ctx.fill(); }
      break;
    case 'bowtie':
      shape([[0, 10.5], [-6, 7], [-6, 14]], '#d8443a'); shape([[0, 10.5], [6, 7], [6, 14]], '#d8443a'); circ(0, 10.5, 1.8, '#f2665c');
      break;
    case 'phones': {
      const nx = -f * 9.4;   // 앞쪽 귀
      ctx.strokeStyle = '#26263a'; ctx.lineWidth = 2.6; ctx.beginPath();
      ctx.moveTo(nx, -5.2); ctx.bezierCurveTo(nx - f * 1.5, -15.5, f * 8.5, -16.5, f * 10.6, -6.2); ctx.stroke();
      ctx.strokeStyle = K; ctx.lineWidth = lw; ctx.fillStyle = '#3a9be0';
      ctx.beginPath(); ctx.roundRect(nx - 3.4, -6, 6.4, 9.6, 2.8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.beginPath(); ctx.roundRect(nx - 1.8 - f * 0.4, -4.2, 2, 5.6, 1); ctx.fill();
      break;
    }
    default: break;
  }
}
// 캐릭터 한 명 (x, y = 머리 가운데, r = 반지름)
// o: { item, eyes, f(바라보는 쪽), ly(눈 위아래), blink, off: { x, y, rot }(아이템 흔들림) }
function drawChar(x, y, r, col, o = {}) {
  const f = o.f || 1, item = o.item || 'none', eyes = o.eyes || 'normal', s = r / 11;
  const dark = hexRgb(HEX_RE.test(col) ? col : '#2b59c3').reduce((a, v) => a + v, 0) < 150;
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const glued = item === 'sprout';   // 머리에서 자라는 건 떨어지지 않고 팔랑이기만
  const itemAt = (back) => { ctx.save(); if (o.off && !glued) { ctx.translate(o.off.x, o.off.y); ctx.rotate(o.off.rot || 0); } drawItem(item, f, col, o.off, back); ctx.restore(); };
  if (item !== 'none') itemAt(true);
  // 몸
  ctx.fillStyle = col; ctx.strokeStyle = dark ? 'rgba(255,255,255,0.35)' : COL.ink; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.arc(0, 0, 11, 0, TAU); ctx.fill(); ctx.stroke();
  drawEyes(eyes, f, o.ly || 0, !!o.blink, dark);
  if (item !== 'none') itemAt();
  ctx.restore();
}
function avatar(x, y, r, col, face = 1, lk = DEF_LOOK) {
  drawChar(x, y, r, col, { f: face, item: lk.item, eyes: lk.eyes, blink: lk.blink });
}
// 아이템 흔들림: 떨어질 때 살짝 떠올랐다가, 착지하면 제자리로 '촥'
function updateLook(pl, dt) {
  const P = pl.p;
  if (!P) return;
  const a = pl.acc || (pl.acc = { x: 0, y: 0, vx: 0, vy: 0, rot: 0, ground: true, lift: 0 });
  const fall = P.onGround ? 0 : P.vy;
  const ty = fall > 0 ? -Math.min(fall / 850, 1) * 10 : Math.min(-fall / 650, 1) * 2.2;
  const tx = -clamp(P.vx / RUN, -1, 1) * 1.6;
  if (P.onGround && !a.ground) a.vy += 70;   // 착지: 아래로 '촥'
  a.ground = P.onGround;
  a.vy += ((ty - a.y) * 420 - a.vy * 17) * dt; a.y += a.vy * dt;
  a.vx += ((tx - a.x) * 300 - a.vx * 18) * dt; a.x += a.vx * dt;
  a.rot = clamp(a.y * 0.025 * (P.face || 1), -0.3, 0.3);
  if (a.y < -5) a.lift = 1;
  else if (a.lift && a.y > -0.6 && P.onGround && parts && pl.prof) {   // 다시 붙는 순간 반짝
    a.lift = 0;
    for (let k = 0; k < 4; k++) { const an = -Math.PI / 2 + (k - 1.5) * 0.6; parts.push({ x: P.x + Math.cos(an) * 14, y: P.y - PR * 2 + Math.sin(an) * 10, vx: Math.cos(an) * 70, vy: Math.sin(an) * 70, life: 0.25, max: 0.25, color: '#fffdf7', size: 2.5, g: 0 }); }
  }
}
// ---------- 재롱 무대: 기다리는 동안 내 캐릭터로 재롱 (친구 화면에도 보인다) ----------
const TRICKS = [
  { id: 'spin', label: '깡충 돌기', dur: 0.9 },
  { id: 'dance', label: '씰룩 춤', dur: 1.4 },
  { id: 'love', label: '하트 뿅', dur: 1.3 },
  { id: 'bow', label: '꾸벅 인사', dur: 1.0 },
];
function doTrick(k) {
  if (!net) return;
  const cur = net.fun && net.fun[net.me];
  if (cur && time - cur.t0 < TRICKS[cur.k].dur * 0.6) return;   // 너무 빨리 연타하지 않게
  net.joN = (net.joN || 0) + 1; net.jo = [k, net.joN];
  startTrick(net.me, k);
  publishMeta(true);
}
function startTrick(peer, k) {
  if (!net) return;
  net.fun = net.fun || {};
  net.fun[peer] = { k, t0: time };
  if (k === 0) SFX.jump(); else if (k === 2) SFX.dot(); else if (k === 3) SFX.perch(); else SFX.pen();
}
// 친구의 재롱 받기
function funTick() {
  if (!net) return;
  net.joSeen = net.joSeen || {};
  for (const m of roster()) {
    if (m.me || !m.jo) continue;
    const [k, n] = m.jo;
    if (!(m.peer in net.joSeen)) { net.joSeen[m.peer] = n; continue; }   // 처음 본 건 지난 재롱
    if (n !== net.joSeen[m.peer] && k >= 0 && k < TRICKS.length) { net.joSeen[m.peer] = n; startTrick(m.peer, k | 0); }
  }
}
function drawFunStage() {
  const ros = roster(), x0 = 60, y0 = 330, W = VW - 120, H = 200;
  ctx.fillStyle = 'rgba(255,253,247,0.94)'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x0, y0, W, H, 14); ctx.fill(); ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink; ctx.font = `800 16px ${UI}`;
  ctx.fillText('기다리는 동안 재롱 부리기!  내 캐릭터를 눌러도 돼요', VW / 2, y0 + 26);
  const floor = y0 + 122;
  ctx.strokeStyle = 'rgba(27,27,47,0.25)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x0 + 30, floor); ctx.lineTo(x0 + W - 30, floor); ctx.stroke();
  const n = ros.length, sp = Math.min(150, (W - 80) / Math.max(1, n));
  ros.forEach((m, i) => {
    const cx = VW / 2 + (i - (n - 1) / 2) * sp, r = 24;
    const f = net.fun && net.fun[m.peer], tr = f && time - f.t0 < TRICKS[f.k].dur ? f : null;
    const a = tr ? (time - tr.t0) / TRICKS[tr.k].dur : 0;
    let dy = Math.abs(Math.sin(time * 3 + i)) * -2.5, rot = 0, sx = 1, sy = 1, dx = 0, face = cx < VW / 2 ? 1 : -1, eyes = m.lk.eyes;
    if (tr) {
      if (tr.k === 0) { dy = -Math.sin(a * Math.PI) * 60; rot = a * TAU * face; eyes = 'happy'; }
      else if (tr.k === 1) { dx = Math.sin(a * Math.PI * 6) * 9; rot = Math.sin(a * Math.PI * 6) * 0.35; sy = 1 + Math.abs(Math.sin(a * Math.PI * 6)) * 0.12; sx = 2 - sy; face = Math.sin(a * Math.PI * 3) > 0 ? 1 : -1; eyes = 'happy'; }
      else if (tr.k === 2) { dy = -Math.abs(Math.sin(a * Math.PI * 3)) * 16; eyes = 'sparkle'; }
      else { rot = Math.sin(Math.min(1, a * 1.4) * Math.PI) * 0.7 * face; dy = Math.sin(Math.min(1, a * 1.4) * Math.PI) * 4; eyes = a > 0.2 && a < 0.6 ? 'sleepy' : eyes; }
    }
    // 그림자
    ctx.fillStyle = 'rgba(27,27,47,0.15)'; ctx.beginPath(); ctx.ellipse(cx + dx, floor - 1, r * (1 + dy / 120), 5, 0, 0, TAU); ctx.fill();
    ctx.save(); ctx.translate(cx + dx, floor - r + dy); ctx.rotate(rot); ctx.scale(sx, sy);
    drawChar(0, 0, r, m.col, { f: face, item: m.lk.item, eyes, blink: !tr && Math.sin(time * 1.3 + i * 2) > 0.985, off: tr ? { x: 0, y: -Math.sin(a * Math.PI) * 5, rot: rot * 0.2 } : null });
    ctx.restore();
    if (tr && tr.k === 2) {   // 하트
      for (let k2 = 0; k2 < 3; k2++) {
        const t2 = clamp(a * 1.6 - k2 * 0.18, 0, 1); if (t2 <= 0 || t2 >= 1) continue;
        const hx = cx + (k2 - 1) * 16 + Math.sin(t2 * 8 + k2) * 4, hy = floor - r * 2 - 6 - t2 * 46;
        ctx.globalAlpha = 1 - t2; ctx.fillStyle = '#ff5fa2'; ctx.beginPath();
        ctx.moveTo(hx, hy + 5); ctx.bezierCurveTo(hx - 8, hy - 1, hx - 4, hy - 7, hx, hy - 3); ctx.bezierCurveTo(hx + 4, hy - 7, hx + 8, hy - 1, hx, hy + 5); ctx.fill(); ctx.globalAlpha = 1;
      }
    }
    if (tr && tr.k === 1) { ctx.fillStyle = COL.ink; ctx.font = `800 16px ${UI}`; ctx.globalAlpha = 0.7; ctx.fillText('♪', cx - 30 + Math.sin(a * 9) * 4, floor - r * 2 - a * 20); ctx.fillText('♫', cx + 30, floor - r * 2 - 10 - a * 14); ctx.globalAlpha = 1; }
    if (tr && tr.k === 3 && a > 0.15 && a < 0.8) { ctx.fillStyle = COL.ink; ctx.font = `800 13px ${UI}`; ctx.fillText('꾸벅!', cx, floor - r * 2 - 14); }
    ctx.fillStyle = m.me ? COL.blue : COL.ink; ctx.font = `800 13px ${UI}`; ctx.fillText(m.name + (m.me ? ' (나)' : ''), cx, floor + 18);
    if (m.me) btn('fun-me', cx - r - 6, floor - r * 2 - 8, r * 2 + 12, r * 2 + 10, () => doTrick(Math.floor(Math.random() * TRICKS.length)), false);
  });
  const bw = 150, gap = 12, by = y0 + H - 54;
  let bx = VW / 2 - (TRICKS.length * bw + (TRICKS.length - 1) * gap) / 2;
  TRICKS.forEach((t, k) => { const on = btn('fun-' + t.id, bx, by, bw, 40, () => doTrick(k)); uiButton(bx, by, bw, 40, t.label, on, false); bx += bw + gap; });
}
function drawPanel(title, rows, buttons = [], foot = '', top = null) {
  ctx.fillStyle = 'rgba(27,27,47,0.45)'; ctx.fillRect(0, 0, VW, VH);
  const w = 480, h = 104 + rows.length * 32 + (buttons.length ? 66 : 0) + (foot ? 20 : 0), x = (VW - w) / 2, y = top == null ? (VH - h) / 2 : top;
  ctx.fillStyle = COL.note; ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = COL.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 32px ${UI}`; ctx.fillText(title, VW / 2, y + 42);
  rows.forEach((r, i) => {
    const o = typeof r === 'string' ? { t: r } : r;
    ctx.font = `${o.bold ? 800 : 600} 18px ${UI}`; ctx.fillStyle = o.col || COL.ink;
    ctx.fillText(o.t, VW / 2, y + 88 + i * 32);
  });
  if (buttons.length) {
    const bw = Math.min(200, (w - 40 - (buttons.length - 1) * 10) / buttons.length), by = y + 88 + rows.length * 32 + 4;
    let bx = VW / 2 - (buttons.length * bw + (buttons.length - 1) * 10) / 2;
    buttons.forEach((b, i) => {
      const id = b.id || 'pb' + i, on = btn(id, bx, by, bw, 46, b.fn);
      uiButton(bx, by, bw, 46, b.label, on, i === 0);
      bx += bw + 10;
    });
  }
  if (foot) { ctx.font = `600 13px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)'; ctx.fillText(foot, VW / 2, y + h - 16); }
  ctx.textBaseline = 'alphabetic';
}
function uiButton(x, y, w, h, label, on, primary = false) {
  ctx.fillStyle = 'rgba(27,27,47,0.18)'; ctx.beginPath(); ctx.roundRect(x + 3, y + 4, w, h, 12); ctx.fill();
  ctx.fillStyle = on ? (primary ? COL.blue : '#e3ebfc') : '#fffdf7';
  ctx.strokeStyle = on ? COL.blue : COL.ink; ctx.lineWidth = on ? 3.5 : 2.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = on && primary ? '#fff' : COL.ink; ctx.font = `800 17px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}
function drawDialog() {
  const d = dialog, bw = 280, bh = 46, gap = 10;
  const h = 96 + d.body.length * 26 + d.buttons.length * (bh + gap) + 10, w = 460, x = (VW - w) / 2, y = (VH - h) / 2;
  ctx.fillStyle = 'rgba(27,27,47,0.5)'; ctx.fillRect(0, 0, VW, VH);
  ctx.fillStyle = 'rgba(27,27,47,0.2)'; ctx.fillRect(x + 6, y + 8, w, h);
  ctx.fillStyle = COL.note; ctx.strokeStyle = COL.ink; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
  ctx.fillStyle = 'rgba(224,165,38,0.45)'; ctx.fillRect(VW / 2 - 30, y - 8, 60, 16);
  ctx.fillStyle = COL.ink; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `800 26px ${UI}`; ctx.fillText(d.title, VW / 2, y + 38);
  ctx.font = `600 16px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.8)';
  d.body.forEach((l, i) => ctx.fillText(l, VW / 2, y + 76 + i * 26));
  let by = y + 86 + d.body.length * 26;
  d.buttons.forEach((b, i) => {
    const on = btn('dlg' + i, VW / 2 - bw / 2, by, bw, bh, b.fn);
    uiButton(VW / 2 - bw / 2, by, bw, bh, b.label, on, i === 0);
    by += bh + gap;
  });
  ctx.textBaseline = 'alphabetic';
}
function drawDeviceIcon(id, x, y, k = 1) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5; ctx.fillStyle = '#fff';
  if (id === 'pc') {
    ctx.beginPath(); ctx.roundRect(-48, -22, 96, 44, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 8 - r; c++) ctx.fillRect(-40 + r * 5 + c * 10.5, -15 + r * 10, 7, 6);
    ctx.fillRect(-22, 13, 44, 4);
  } else {
    ctx.beginPath(); ctx.roundRect(-20, -32, 40, 64, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#dfe8fb'; ctx.fillRect(-14, -24, 28, 42);
    ctx.fillStyle = COL.ink; ctx.beginPath(); ctx.arc(0, 25, 2.6, 0, TAU); ctx.fill();
    ctx.fillStyle = COL.blue; ctx.beginPath(); ctx.arc(-6, 10, 3.5, 0, TAU); ctx.arc(7, 10, 3.5, 0, TAU); ctx.fill();
  }
  ctx.restore();
}
function sticker(x, y, w, h, on, locked = false) {
  const lift = on ? -5 : 0;
  ctx.fillStyle = 'rgba(27,27,47,0.15)'; ctx.beginPath(); ctx.roundRect(x + 5, y + 7, w, h, 14); ctx.fill();
  ctx.fillStyle = locked ? '#e7e1d3' : on ? '#e3ebfc' : '#fffdf7';
  ctx.strokeStyle = on ? COL.blue : COL.ink; ctx.lineWidth = on ? 4 : 2.5;
  ctx.beginPath(); ctx.roundRect(x, y + lift, w, h, 14); ctx.fill(); ctx.stroke();
  return lift;
}
function backButton(fn) {
  const on = btn('back', BACK_BTN.x, BACK_BTN.y, BACK_BTN.w, BACK_BTN.h, fn, false);
  ctx.fillStyle = on ? '#e3ebfc' : '#fff'; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(BACK_BTN.x, BACK_BTN.y, BACK_BTN.w, BACK_BTN.h, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = COL.ink; ctx.font = `700 15px ${UI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('← 뒤로', BACK_BTN.x + BACK_BTN.w / 2, BACK_BTN.y + BACK_BTN.h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}
function saveStatus(y) {
  ctx.textAlign = 'center'; ctx.font = `600 14px ${UI}`; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = dirty ? COL.red : 'rgba(27,27,47,0.6)';
  ctx.fillText(dirty ? '저장하지 않은 기록이 있어요' : (cloudRef ? '기록은 계정에 저장돼요 ✓' : '기록은 이 기기에 저장돼요 ✓'), VW / 2, y);
}
function drawTitle() {
  drawGrid(time * 20, 0);
  // 제목 뒤로 점이 선을 그리며 날아다닌다
  const P = [];
  for (let s = time - 2.2; s <= time; s += 0.02) P.push({ x: VW / 2 + Math.sin(s * 0.9) * 400, y: 300 + Math.sin(s * 1.8) * 120 });
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  path(P, 0, 0); ctx.strokeStyle = COL.blueSoft; ctx.lineWidth = 6; ctx.stroke();
  const h = P[P.length - 1];
  avatar(h.x, h.y - 10, 14, COL.blue, Math.cos(time * 0.9) >= 0 ? 1 : -1);

  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 84px ${UI}`; ctx.fillText('T_dot', VW / 2, 112);
  ctx.font = `600 20px ${UI}`; ctx.fillText('움직임이 곧 선이 되는 플랫포머', VW / 2, 148);
  // 내 이름 (눌러서 바꾸기)
  {
    const t = save.name ? `${save.name} ✎` : '이름 정하기 ✎';
    ctx.font = `800 15px ${UI}`; const w = ctx.measureText(t).width + 30, x = VW - w - 20, y = 20;
    const on = btn('name', x, y, w, 38, () => openName(() => { state = 'title'; focusId = 'name'; }), false);
    ctx.fillStyle = on ? '#e3ebfc' : '#fffdf7'; ctx.strokeStyle = on ? COL.blue : COL.ink; ctx.lineWidth = on ? 3 : 2.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, 38, 19); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.textBaseline = 'middle'; ctx.fillText(t, x + w / 2, y + 20); ctx.textBaseline = 'alphabetic';
  }
  // 기기 고르기
  ctx.font = `700 15px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)'; ctx.fillText('플레이 기기', VW / 2, 186);
  [['pc', 'PC (키보드)'], ['mobile', '모바일 (터치)']].forEach(([id, label], i) => {
    const w = 170, x = VW / 2 - w - 6 + i * (w + 12), y = 196, chosen = device === id;
    const on = btn('dev-' + id, x, y, w, 40, () => { setDevice(id); SFX.pen(); }, false);
    ctx.fillStyle = chosen ? COL.blue : '#fffdf7'; ctx.strokeStyle = on ? COL.blue : COL.ink; ctx.lineWidth = on ? 3.5 : 2.5;
    ctx.beginPath(); ctx.roundRect(x, y, w, 40, 20); ctx.fill(); ctx.stroke();
    ctx.fillStyle = chosen ? '#fff' : COL.ink; ctx.font = `800 16px ${UI}`; ctx.textBaseline = 'middle';
    ctx.fillText((chosen ? '✓ ' : '') + label, x + w / 2, y + 21); ctx.textBaseline = 'alphabetic';
    if (id === detected) { ctx.font = `700 11px ${UI}`; ctx.fillStyle = COL.red; ctx.fillText('이 기기 추천', x + w / 2, y + 56); }
  });
  // 혼자 / 같이
  const cards = [
    { id: 'single', name: '혼자 하기', sub: '튜토리얼 → 스테이지 1~5', fn: openProfiles },
    { id: 'multi', name: '같이 하기', sub: '친구랑 각자 폰·PC로 (온라인)', fn: () => openProfiles('online') },
  ];
  cards.forEach((c, i) => {
    const w = 270, hh = 150, x = VW / 2 - w - 15 + i * (w + 30), y = 270;
    const on = btn(c.id, x, y, w, hh, c.fn);
    const lift = sticker(x, y, w, hh, on);
    if (c.id === 'single') avatar(x + w / 2, y + 52 + lift, 22, COL.blue);
    else { avatar(x + w / 2 - 34, y + 54 + lift, 20, COL.blue); avatar(x + w / 2, y + 48 + lift, 20, PROFILES[3].col, -1); avatar(x + w / 2 + 34, y + 54 + lift, 20, PROFILES[1].col, -1); }
    ctx.textAlign = 'center'; ctx.fillStyle = COL.ink; ctx.font = `800 26px ${UI}`; ctx.fillText(c.name, x + w / 2, y + 113 + lift);
    ctx.font = `600 14px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.7)'; ctx.fillText(c.sub, x + w / 2, y + 136 + lift);
  });
  if (inviteCode) {   // 초대 링크로 들어왔어요
    const w = 470, x = VW / 2 - w / 2, y = 432;
    const on = btn('invite', x, y, w, 48, () => openProfiles('online'));
    uiButton(x, y, w, 48, `초대받은 방 ${inviteCode.toUpperCase()}에 들어가기 ▶`, on, true);
    if (toast) { ctx.font = `800 16px ${UI}`; ctx.fillStyle = COL.red; ctx.textAlign = 'center'; ctx.fillText(toast.text, VW / 2, 520); }
    return;
  }
  saveStatus(458);
  if (toast) { ctx.font = `800 16px ${UI}`; ctx.fillStyle = COL.blue; ctx.textAlign = 'center'; ctx.fillText(toast.text, VW / 2, 528); }
  if (Math.floor(time * 2) % 2 === 0) {
    ctx.font = `800 18px ${UI}`; ctx.fillStyle = COL.red; ctx.textAlign = 'center';
    ctx.fillText(isTouch ? '원하는 카드를 눌러 시작' : '←→로 고르고 Enter  ·  클릭해도 돼요', VW / 2, 500);
  }
}
function recLines(r) {
  const out = [];
  out.push(r.cleared < 0 ? '튜토리얼 아직' : r.cleared === 0 ? '튜토리얼 완료' : `스테이지 ${r.cleared}까지 깼어요`);
  out.push(`포획 ${r.caps} · 점 ${r.dots}`);
  out.push(`배틀 ${r.bWins}승 / ${r.bGames}판`);
  out.push(`플레이 ${Math.floor(r.time / 60)}분`);
  return out;
}
function drawProfiles() {
  drawGrid(time * 20, 0);
  ctx.textAlign = 'center'; ctx.fillStyle = COL.ink; ctx.textBaseline = 'alphabetic';
  ctx.font = `800 40px ${UI}`; ctx.fillText(profFor === 'online' ? '온라인 같이 하기' : '내 캐릭터', VW / 2, 92);
  ctx.font = `600 16px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
  ctx.fillText('카드를 눌러 시작해요. 꾸미기에서 색·눈·아이템을 바꿀 수 있어요!', VW / 2, 126);
  const id = save.last, w = 320, hh = 290, x = VW / 2 - w / 2, y = 146, r = rec(id), col = profCol(id);
  const on = btn('prof-me', x, y, w, hh, () => pickProfile(id));
  const lift = sticker(x, y, w, hh, on);
  ctx.fillStyle = col; ctx.fillRect(x + 16, y + 16 + lift, w - 32, 9);
  avatar(x + w / 2, y + 80 + lift, 40, col, Math.sin(time * 2) > 0 ? 1 : -1, lookOf(id));
  ctx.textAlign = 'center'; ctx.fillStyle = COL.ink; ctx.font = `800 26px ${UI}`; ctx.fillText(myName(), x + w / 2, y + 160 + lift);
  ctx.font = `600 14px ${UI}`;
  recLines(r).forEach((l, k) => { ctx.fillStyle = k === 0 && r.cleared < 0 ? COL.red : 'rgba(27,27,47,0.75)'; ctx.fillText(l, x + w / 2, y + 190 + k * 21 + lift); });
  ctx.font = `800 17px ${UI}`; ctx.fillStyle = COL.blue; ctx.fillText('시작 ▶', x + w / 2, y + hh - 10 + lift);
  // 꾸미기 (색·눈·아이템)
  const cb = { x: VW / 2 - 90, y: y + hh + 10, w: 180, h: 38 };
  const con = btn('cus-me', cb.x, cb.y, cb.w, cb.h, () => openCustom(id, () => openProfiles(profFor)));
  ctx.fillStyle = con ? '#e3ebfc' : '#fffdf7'; ctx.strokeStyle = con ? COL.blue : COL.ink; ctx.lineWidth = con ? 3 : 2;
  ctx.beginPath(); ctx.roundRect(cb.x, cb.y, cb.w, cb.h, 19); ctx.fill(); ctx.stroke();
  for (let k = 0; k < 6; k++) {
    ctx.fillStyle = rgbHex(...hsvRgb(k * 60, 0.75, 0.9));
    ctx.beginPath(); ctx.moveTo(cb.x + 24, cb.y + 19); ctx.arc(cb.x + 24, cb.y + 19, 11, k * TAU / 6, (k + 1) * TAU / 6); ctx.fill();
  }
  ctx.fillStyle = COL.ink; ctx.font = `800 15px ${UI}`; ctx.textBaseline = 'middle'; ctx.fillText('꾸미기', cb.x + cb.w / 2 + 12, cb.y + 20); ctx.textBaseline = 'alphabetic';
  backButton(() => (profFor === 'online' ? openMultiPick() : goTitle()));
  saveStatus(510);
  ctx.textAlign = 'center'; ctx.font = `700 15px ${UI}`; ctx.fillStyle = COL.ink;
  ctx.fillText(isTouch ? '카드를 눌러 시작' : 'Enter로 시작', VW / 2, 532);
}
function drawStages() {
  drawGrid(time * 20, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 44px ${UI}`; ctx.fillText(mode === 'coop' ? '같이 깨기' : '스테이지 선택', VW / 2, 92);
  ctx.font = `600 17px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
  ctx.fillText(mode === 'coop' ? `${players.map((pl) => pl.name).join(', ')} · 모두 도착해야 클리어! 친구가 그은 선도 밟을 수 있어요.`
    : `${players[0] ? players[0].name : ''}의 기록 · 하나를 깨면 다음 스테이지가 열려요.`, VW / 2, 128);
  for (const c of stageCards()) {
    const L = LEVELS[c.i], open = unlocked(c.i), done = teamCleared() >= c.i;
    const on = btn('stage-' + c.i, c.x, c.y, c.w, c.h, () => pickStage(c.i));
    const lift = sticker(c.x, c.y, c.w, c.h, on, !open), cx = c.x + c.w / 2;
    ctx.save(); ctx.translate(0, lift);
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
      const bs = players.map((pl) => rec(pl.prof).best[c.i]).filter(Boolean);
      ctx.fillText(bs.length ? `클리어 · 최고 ${fmtTime(Math.min(...bs))}` : '클리어', cx, c.y + 214);
    } else if (open) {
      ctx.fillStyle = c.i === 0 ? COL.blue : COL.red; ctx.fillText(c.i === 0 ? '하고 싶을 때 연습' : c.i === 1 ? '여기서 시작!' : '새로 열림!', cx, c.y + 214);
    } else {
      ctx.fillStyle = 'rgba(27,27,47,0.45)'; ctx.fillText('잠김', cx, c.y + 214);
    }
    ctx.restore();
  }
  backButton(() => (net ? netToRoom() : mode === 'coop' ? openModes() : openProfiles()));
  if (mode === 'single' && !net && players[0]) {   // 업그레이드 작업실 가는 길
    const me = players[0], bx = VW - 220, by = 20, bw = 200, bh = 44;
    const on = btn('shop', bx, by, bw, bh, () => openShop(me.prof, () => openStages(stageSel)));
    uiButton(bx, by, bw, bh, '', on);
    dotIcon(bx + 24, by + bh / 2, 7);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.font = `800 16px ${UI}`; ctx.fillStyle = COL.ink;
    ctx.fillText(`${rec(me.prof).bank}  업그레이드`, bx + 38, by + bh / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }
  saveStatus(446);
  ctx.textAlign = 'center'; ctx.font = `700 17px ${UI}`; ctx.fillStyle = COL.ink;
  ctx.fillText(isTouch ? '카드를 눌러 시작' : '←→로 고르고 Enter  ·  카드를 클릭해도 돼요  ·  Esc 뒤로', VW / 2, 476);
  if (toast) {
    ctx.font = `800 22px ${UI}`; ctx.fillStyle = COL.red; ctx.globalAlpha = clamp(toast.t * 3, 0, 1);
    ctx.fillText(toast.text, VW / 2, 510); ctx.globalAlpha = 1;
  }
}
// 아직 아무도 없는 자리: 점선 칸에 +
function emptySlot(x, y, w, hh, l1, l2) {
  ctx.save();
  ctx.setLineDash([8, 7]); ctx.strokeStyle = 'rgba(27,27,47,0.45)'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.roundRect(x, y, w, hh, 14); ctx.stroke(); ctx.setLineDash([]);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = 'rgba(27,27,47,0.45)';
  const big = hh > 180, cy = y + hh / 2;
  ctx.font = `800 ${big ? 40 : 32}px ${UI}`; ctx.fillText('+', x + w / 2, cy + (big ? -10 : -12));
  ctx.font = `700 ${big ? 15 : 14}px ${UI}`; ctx.fillText(l1, x + w / 2, cy + (big ? 28 : 18));
  ctx.font = `600 ${big ? 13 : 12}px ${UI}`; ctx.fillText(l2, x + w / 2, cy + (big ? 52 : 38));
  ctx.restore();
}
// 칸이 채워질 때 '뿅' (0 → 조금 크게 → 1)
function popScale(t0) {
  if (t0 == null) return 1;
  const a = clamp((time - t0) / 0.35, 0, 1);
  if (a >= 1) return 1;
  const c1 = 1.9, c3 = c1 + 1, u = a - 1;
  return Math.max(0.01, 1 + c3 * u * u * u + c1 * u * u);
}
function drawLobby() {
  drawGrid(time * 20, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 40px ${UI}`; ctx.fillText('같이 하기', VW / 2, 80);
  ctx.font = `600 16px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.8)';
  ctx.fillText(isTouch ? '왼쪽 사람은 왼쪽 ▲, 오른쪽 사람은 오른쪽 ▲를 눌러 들어와요'
    : '내 점프키를 눌러 들어와요:  1P  W 또는 Space   ·   2P  ↑   ·   게임패드  A', VW / 2, 112);
  ctx.font = `600 14px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.6)';
  ctx.fillText('들어온 뒤: 이동키로 색 바꾸기 → 점프키로 준비!', VW / 2, 136);
  const n = Math.max(1, maxSeats()), w = n <= 2 ? 250 : 200, hh = 236, gap = 18, x0 = (VW - (n * w + (n - 1) * gap)) / 2, y = 156;
  for (let i = 0; i < n; i++) {
    const st = seats[i], x = x0 + i * (w + gap);
    if (!st) { emptySlot(x, y, w, hh, `${i + 1}P 들어올 사람?`, '점프키를 눌러 참가'); continue; }
    const pop = popScale(st.t);
    ctx.save(); ctx.translate(x + w / 2, y + hh / 2); ctx.scale(pop, pop); ctx.translate(-(x + w / 2), -(y + hh / 2));
    const q = { col: profCol(st.prof), name: profName(st.prof) }, r = rec(st.prof);
    sticker(x, y, w, hh, st.ready);
    ctx.fillStyle = q.col; ctx.fillRect(x + 14, y + 14, w - 28, 8);
    ctx.fillStyle = COL.ink; ctx.font = `800 15px ${UI}`; ctx.fillText(`${i + 1}P · ${SLOT_NAMES[st.slot]}`, x + w / 2, y + 44, w - 22);
    avatar(x + w / 2, y + 92, 26, q.col, Math.sin(time * 2 + i) > 0 ? 1 : -1, lookOf(st.prof));
    if (!st.ready) {
      ctx.font = `800 22px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.5)';
      ctx.fillText('◀', x + 26, y + 100); ctx.fillText('▶', x + w - 26, y + 100);
    }
    ctx.fillStyle = COL.ink; ctx.font = `800 21px ${UI}`; ctx.fillText(q.name, x + w / 2, y + 150);
    ctx.font = `700 13px ${UI}`;
    ctx.fillStyle = r.cleared < 0 ? COL.red : COL.blue;
    ctx.fillText(r.cleared < 0 ? '튜토리얼을 아직 안 했어요' : `튜토리얼 ✓ · 배틀 ${r.bWins}승`, x + w / 2, y + 174);
    ctx.font = `800 17px ${UI}`;
    ctx.fillStyle = st.ready ? COL.blue : 'rgba(27,27,47,0.55)';
    ctx.fillText(st.ready ? '준비 완료!' : '점프키 = 준비', x + w / 2, y + 210);
    ctx.restore();
  }
  backButton(openMultiPick);
  const ok = canStart(), bw = 240, bx = VW / 2 - bw / 2, by = 414;
  const on = btn('go', bx, by, bw, 50, startMulti, false);
  ctx.globalAlpha = ok ? 1 : 0.5;
  uiButton(bx, by, bw, 50, '시작!', ok || on, true);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'center'; ctx.font = `600 14px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.7)';
  ctx.fillText(ok ? (isTouch ? '시작 버튼을 눌러요' : 'Enter 또는 시작 버튼') : '두 명 이상 들어와서 모두 준비하면 시작할 수 있어요', VW / 2, 488);
  if (toast) {
    ctx.font = `800 20px ${UI}`; ctx.fillStyle = COL.red; ctx.globalAlpha = clamp(toast.t * 3, 0, 1);
    ctx.fillText(toast.text, VW / 2, 400); ctx.globalAlpha = 1;
  }
}
function drawModes() {
  drawGrid(time * 20, 0);
  ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = COL.ink;
  ctx.font = `800 40px ${UI}`; ctx.fillText('어떻게 놀까요?', VW / 2, 84);
  ctx.font = `600 16px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.75)';
  ctx.fillText(players.map((pl) => `${pl.n + 1}P ${pl.name}`).join('   ·   '), VW / 2, 116);
  players.forEach((pl, i) => avatar(VW / 2 - (players.length - 1) * 22 + i * 44, 146, 13, pl.col, 1, pl.look || DEF_LOOK));
  const nb = newbies(), locked = nb.length > 0;
  const cards = [
    { id: 'coop', tag: '클래식', name: '같이 깨기', lines: ['스테이지 1~4를 함께 건너요.', '친구가 그은 선도 밟을 수 있어요.', '모두 도착해야 클리어!'], fn: () => { mode = 'coop'; openStages(); } },
    { id: 'battle', tag: '색다른 모드', name: '올가미 배틀', lines: ['90초 동안 서로를 선으로 가둬요.', '가두면 +1점, 갇히면 잠깐 아웃!', '선은 모두의 발판이 돼요. 조심!'], fn: () => { battleRound = Math.floor(Math.random() * 2); startBattle(); } },
  ];
  cards.forEach((c, i) => {
    const w = 330, hh = 210, x = VW / 2 - w - 15 + i * (w + 30), y = 180;
    const on = !locked && btn(c.id, x, y, w, hh, c.fn);
    const lift = sticker(x, y, w, hh, on, locked);
    ctx.save(); ctx.translate(0, lift); ctx.globalAlpha = locked ? 0.4 : 1;
    ctx.font = `800 13px ${UI}`; const tw = ctx.measureText(c.tag).width + 20;
    ctx.fillStyle = i ? COL.red : COL.blue; ctx.beginPath(); ctx.roundRect(x + w / 2 - tw / 2, y + 16, tw, 24, 12); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.textBaseline = 'middle'; ctx.fillText(c.tag, x + w / 2, y + 28); ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = COL.ink; ctx.font = `800 28px ${UI}`; ctx.fillText(c.name, x + w / 2, y + 80);
    ctx.font = `600 15px ${UI}`; ctx.fillStyle = 'rgba(27,27,47,0.8)';
    c.lines.forEach((l, k) => ctx.fillText(l, x + w / 2, y + 120 + k * 26));
    ctx.restore();
  });
  if (locked) {
    ctx.fillStyle = COL.note; ctx.strokeStyle = COL.ink; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(VW / 2 - 300, 236, 600, 98, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COL.ink; ctx.font = `800 19px ${UI}`; ctx.textAlign = 'center';
    ctx.fillText(`${nb.map((pl) => pl.name).join(', ')}: 튜토리얼을 아직 안 했어요`, VW / 2, 270);
    ctx.font = `600 15px ${UI}`; ctx.fillText('다 같이 튜토리얼을 할까요, 아니면 건너뛰고 바로 놀까요?', VW / 2, 300);
    const bw = 250, by = 410;
    const on = btn('tut', VW / 2 - bw - 8, by, bw, 50, startCoopTutorial);
    uiButton(VW / 2 - bw - 8, by, bw, 50, '튜토리얼 하기', on, true);
    const on2 = btn('tut-skip', VW / 2 + 8, by, bw, 50, skipCoopTutorial);
    uiButton(VW / 2 + 8, by, bw, 50, '건너뛰고 바로 놀기', on2);
  }
  backButton(openLobby);
  saveStatus(492);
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
  uiNext = [];
  if (state !== 'name' && nameIn.style.display !== 'none') { nameIn.style.display = 'none'; nameIn.blur(); }
  const screens = { name: drawName, title: drawTitle, profiles: drawProfiles, stages: drawStages, lobby: drawLobby, modes: drawModes, online: drawOnline, room: drawRoom, color: drawColor, custom: drawCustom, shop: drawShop };
  if (screens[state]) screens[state]();
  else drawGame();
  if (dialog) { uiNext = []; drawDialog(); }
  ui = uiNext;
}
function drawGame() {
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
  if (state !== 'dead') drawPlayers();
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
  const saveBtn = { id: 'save', label: dirty ? '기록 저장' : '저장됨 ✓', fn: () => { if (dirty) saveNow(); } };
  if (state === 'clear') {
    const tutDone = curStage === 0, last = curStage + 1 >= LEVELS.length;
    const rows = [
      `시간  ${fmtTime(stats.time)}${bestNow ? '  (최고 기록!)' : ''}`,
      `점  ${stats.dots} / ${stats.total}    포획  ${stats.caps} / ${stats.enemies}    넘어짐  ${stats.deaths}회`,
      players.length > 1 ? `알갱이  ${players.filter((pl) => !pl.remote).map((pl) => `${pl.name} +${pl.earned || 0}`).join('  ')}`
        : `알갱이  +${players[0].earned || 0}   (모은 알갱이 ${rec(players[0].prof).bank}개)`,
    ];
    if (tutDone && mode === 'coop') rows.push({ t: '멀티 기능 열림! 이제 같이 하기 모드를 고를 수 있어요', bold: true, col: COL.blue });
    else if (tutDone && firstClear) {
      rows.push({ t: '이제 본격적인 스테이지가 열렸어요!', bold: true, col: COL.blue });
      rows.push({ t: '같이 하기(멀티)도 할 수 있어요!', bold: true, col: COL.red });
    }
    if (last && !tutDone) rows.push({ t: '모든 스테이지를 깼어요! 대단해요', bold: true });
    const next = tutDone && mode === 'coop' ? '모드 고르기' : tutDone || last ? '스테이지 목록' : '다음 스테이지';
    let btns = [{ id: 'next', label: next + ' ▶', fn: clearNext }, saveBtn];
    if (mode === 'single') btns.splice(1, 0, { id: 'shop', label: '업그레이드', fn: () => openShop(players[0].prof, () => openStages(Math.min(curStage + 1, LEVELS.length - 1))) });
    if (net) {
      if (net.host) btns = [{ id: 'next', label: (last ? '스테이지 고르기' : '다음 스테이지') + ' ▶', fn: clearNext }, { id: 'toroom', label: '방으로', fn: netToRoom }, saveBtn];
      else { rows.push({ t: '방장이 다음을 고르는 중…', col: 'rgba(27,27,47,0.6)' }); btns = [saveBtn]; }
    }
    drawPanel(tutDone ? '튜토리얼 완료!' : `${LEVELS[curStage].name} 클리어!`, rows, stateT > 1 ? btns : [], '', net ? 14 : null);
    if (net) drawFunStage();
  }
  if (state === 'battleEnd') {
    const ranked = [...players].sort((a, b) => b.score - a.score);
    const win = ranked.filter((pl) => pl.won);
    const rows = ranked.map((pl, i) => ({ t: `${i + 1}등  ${pl.n + 1}P ${pl.name}  ${pl.score}점${pl.falls ? `  (떨어짐 ${pl.falls})` : ''}`, bold: pl.won, col: pl.col }));
    let btns = [{ id: 'again', label: '한 판 더 ▶', fn: startBattle }, { id: 'modes', label: '모드 고르기', fn: openModes }, saveBtn];
    if (net) {
      if (net.host) btns = [{ id: 'again', label: '한 판 더 ▶', fn: () => netStart({ m: 'battle', a: ((battle && battle.ai) || 0) + 1 }) }, { id: 'toroom', label: '방으로', fn: netToRoom }, saveBtn];
      else { rows.push({ t: '방장이 다음을 고르는 중…', col: 'rgba(27,27,47,0.6)' }); btns = [saveBtn]; }
    }
    drawPanel(win.length === 1 ? `${win[0].name} 승리!` : win.length ? '공동 우승!' : '무승부!', rows, stateT > 1 ? btns : [], '', net ? 14 : null);
    if (net) drawFunStage();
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
window.TDOT = { get state() { return state; }, get p() { return p; }, get ink() { return ink; }, set ink(v) { ink = v; }, get lines() { return lines; }, get stats() { return stats; }, get hp() { return hp; }, get enemies() { return enemies; }, get stroke() { return stroke; }, get device() { return device; },
  keys: realKeys, pressed: realPressed, set manual(v) { manual = v; }, set tutorials(v) { tutorialsOn = v; },
  get tut() { return tut; }, get stage() { return curStage; }, get gates() { return gates; }, get progress() { return players[0] ? rec(players[0].prof) : null; }, get stageSel() { return stageSel; },
  get players() { return players; }, get mode() { return mode; }, get seats() { return seats; }, get dialog() { return dialog; }, get dirty() { return dirty; }, get save() { return save; }, get battle() { return battle; }, get ui() { return ui; }, get focus() { return focusId; },
  slot: (id) => slot(id), slotKey, setDevice,
  // 테스트용 바로 시작: 혼자, 파랑이로 튜토리얼(또는 i번 스테이지)
  quick(i = 0, prof = 'blue') { mode = 'single'; players = [makePlayer(0, 'all', prof)]; startStage(i); },
  startStage(i) { startStage(i); }, openStages(i) { openStages(i); }, openModes, openLobby, startBattle, saveNow,
  get net() { return net; }, get roomState() { return roomState; }, openOnline, openMultiPick, openProfiles, openColor, createRoom, enterRoom, openRooms, netStart, netToRoom, netOpenStages, roster, toggleReady, doTrick,
  get pick() { return pick; }, profCol, profName, colorName, pickProfile,
  get inviteCode() { return inviteCode; }, openName, inviteUrl,
  get cust() { return cust; }, openCustom, drawChar, get saws() { return saws; }, get crumbles() { return crumbles; }, get shop() { return shop; }, openShop, upgrades: UPGRADES, get drops() { return drops; }, get st() { return ST; }, statsOf, lookOf, items: ITEMS, eyes: EYES, levels: LEVELS, arenas: ARENAS, zones: ZONES,
  get demoCaption() { return demo ? demoCaption() : null; }, step(n = 1) { for (let i = 0; i < n; i++) update(DT); render(); }, cand: () => candidatePoly() };
})();
