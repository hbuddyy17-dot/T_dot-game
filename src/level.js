// T_dot 스테이지 데이터
// 타일 좌표로 지형/오브젝트를 배치하고, 픽셀 좌표로 변환해 반환한다.
// grid 값: 0 = 빈칸, 1 = 지형, 2 = 바닥 가시(위를 향함), 3 = 천장 가시(아래를 향함), 4 = 잉크 자물쇠 문
const TILE = 32;

// 스테이지 하나를 만드는 도구 모음
function makeBuilder(W, H) {
  const T = TILE;
  const g = [];
  for (let y = 0; y < H; y++) g.push(new Array(W).fill(0));
  const set = (x, y, v) => { if (x >= 0 && x < W && y >= 0 && y < H) g[y][x] = v; };
  const B = {
    W, H, g,
    enemies: [], dots: [], signs: [], checkpoints: [], gates: [], spawns: [],
    px: (tx) => tx * T + T / 2,          // 타일 가운데 x
    py: (row) => row * T,                // 그 행의 윗면 = 서 있는 발 위치
    solid(x0, x1, top) { for (let x = x0; x <= x1; x++) for (let y = top; y < H; y++) set(x, y, 1); },
    block(x0, x1, y0, y1) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) set(x, y, 1); },
    clear(x0, x1, y0, y1) { for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) set(x, y, 0); },
    spikes(x0, x1, row) { for (let x = x0; x <= x1; x++) set(x, row, 2); },
    ceilSpikes(x0, x1, row) { for (let x = x0; x <= x1; x++) set(x, row, 3); },
    gate(x, y0, y1, need) { for (let y = y0; y <= y1; y++) set(x, y, 4); B.gates.push({ x, y0, y1, need, open: false }); },
    walker(tx, row, dir = -1) { B.enemies.push({ type: 'walker', x: B.px(tx), y: B.py(row), w: 26, h: 22, vx: 55 * dir }); },
    flyer(tx, rows, range = 70) { B.enemies.push({ type: 'flyer', x: B.px(tx), y: rows * T, x0: B.px(tx), y0: rows * T, w: 26, h: 20, range }); },
    dot(tx, ty) { B.dots.push({ x: B.px(tx), y: ty * T + T / 2 }); },
    dotRow(x0, x1, ty, step = 1) { for (let x = x0; x <= x1; x += step) B.dot(x, ty); },
    sign(tx, row, text, lift = 70) { B.signs.push({ x: B.px(tx), y: B.py(row), lift, lines: text.split('\n') }); },
    check(tx, row) { B.checkpoints.push({ x: B.px(tx), y: B.py(row) }); },
    spawn(tx, row) { B.spawns.push({ x: B.px(tx), y: B.py(row) }); },
    done(start, goal) {
      return { W, H, grid: g, start: { x: B.px(start[0]), y: B.py(start[1]) }, goal: goal ? { x: B.px(goal[0]), y: B.py(goal[1]) } : null,
               enemies: B.enemies, dots: B.dots, signs: B.signs, checkpoints: B.checkpoints, gates: B.gates, spawns: B.spawns.length ? B.spawns : null };
    },
  };
  return B;
}

// ---------- 0. 튜토리얼: 연습장 ----------
function levelTutorial() {
  const B = makeBuilder(152, 20);
  B.solid(0, 1, 0); B.solid(150, 151, 0);

  // 이동과 점프
  B.solid(2, 24, 16);
  B.sign(6, 16, '{MOVE} 이동    {JUMP} 점프');
  B.dotRow(8, 12, 14);
  B.solid(15, 17, 14);
  B.dotRow(15, 17, 12);
  B.sign(20, 16, '{PEN를} 꾹 누르고 있으면 선을 그으며 뛰어요.\n떼는 순간, 지나온 궤적이 굳어 발판이 돼요.\n꼭대기에서 떼면 공중에 설 수 있어요!', 175);

  // 높은 벽(5칸)
  B.solid(25, 40, 11);
  B.check(28, 11);
  B.dotRow(30, 34, 9);
  B.sign(37, 11, '구덩이: 꾹 → 떨어지다가 떼기 → 또 꾹!\n공중에서 한 번 더 톡 눌러도 발판이 생겨요.');

  // 구덩이 (41..49)
  B.dot(43, 8); B.dot(45, 7); B.dot(47, 8);

  // 적: 밟기 대신 가두기
  B.solid(50, 70, 11);
  B.check(53, 11);
  B.sign(58, 11, '밟기는 통하지 않아요!\n적 앞에서 {PEN를} 꾹 눌러 뛰어넘고 착지 →\n선이 금색이면 떼서 가두기!');
  B.walker(67, 11);

  // 가시밭 + 공중의 적
  B.solid(71, 84, 12);
  B.spikes(71, 84, 11);
  B.flyer(78, 7.2, 60);
  B.dot(73, 8); B.dot(76, 7); B.dot(80, 7); B.dot(83, 8);

  // 적 두 마리
  B.solid(85, 103, 11);
  B.check(87, 11);
  B.sign(91, 11, '적은 잉크 선을 지나가지 못해요.\n제자리에서 꾹 눌러 뛰면 세로 벽! 그 위에 설 수도 있어요.');
  B.walker(94, 11); B.walker(101, 11);

  // 아주 높은 벽(7칸)
  B.solid(104, 128, 4);
  B.check(107, 4);
  B.sign(110, 4, '점프하고 공중에서 또 톡 = 발판!\n높은 벽도 한 칸씩.');
  B.flyer(115, 2.4, 70); B.flyer(122, 2.6, 60);
  B.dotRow(113, 125, 2, 3);
  B.sign(126, 4, '마지막! 떨어지면서 그어 멀리 건너요.');

  // 마지막 틈 (129..138) → 도착
  B.solid(139, 149, 9);
  B.dot(131, 5); B.dot(134, 6); B.dot(137, 7);

  return B.done([4, 16], [145, 9]);
}

// ---------- 1. 언덕길: 오르락내리락 가로 코스 ----------
function levelHills() {
  const B = makeBuilder(150, 22);
  B.solid(0, 1, 0); B.solid(148, 149, 0);

  B.solid(2, 20, 18);
  B.dotRow(8, 16, 16, 2);
  B.solid(21, 30, 15);                 // 3칸 계단: 그냥 점프
  B.walker(27, 15);
  B.solid(31, 45, 11);                 // 4칸 벽: 발판 한 번
  B.check(34, 11);
  B.dotRow(37, 43, 9, 2);
  // 구덩이 46..53
  B.flyer(50, 7.5, 50);
  B.dot(48, 8); B.dot(51, 8);
  B.solid(54, 66, 11);
  B.walker(58, 11); B.walker(65, 11);
  // 낮은 가시밭으로 뛰어내리기
  B.solid(67, 80, 16);
  B.spikes(69, 77, 15);
  B.dot(70, 10); B.dot(73, 11); B.dot(76, 12);
  B.check(79, 16);
  B.solid(81, 95, 16);
  B.dotRow(84, 92, 14, 2);
  // 섬 건너기
  B.solid(102, 104, 14);
  B.dot(99, 11); B.dot(103, 11); B.dot(107, 9);
  B.flyer(107, 10.5, 40);
  B.solid(111, 125, 12);
  B.check(113, 12);
  B.walker(121, 12);
  // 마지막 높은 벽(8칸)
  B.solid(126, 147, 4);
  B.dotRow(130, 140, 2, 2);
  return B.done([5, 18], [143, 4]);
}

// ---------- 2. 탑: 위로 올라가는 세로 코스 ----------
function levelTower() {
  const B = makeBuilder(44, 64);
  B.solid(0, 1, 0); B.solid(42, 43, 0);
  B.solid(2, 41, 60);                  // 바닥
  // 층 사이는 6칸. 층마다 한쪽 끝(또는 가운데)에 구멍이 있고,
  // 구멍 아래에서 공중에 선 다음 한 번 더 뛰어 위층으로 올라간다.
  const floor = (row, x0, x1) => B.block(x0, x1, row, row);
  floor(54, 6, 41);                    // A (구멍: 왼쪽)
  floor(48, 2, 37);                    // B (구멍: 오른쪽)
  floor(42, 6, 41);                    // C
  floor(36, 2, 37);                    // D
  floor(30, 2, 17); floor(30, 24, 41); // E (가운데가 뚫림)
  floor(24, 2, 37);                    // F
  floor(18, 6, 41);                    // G
  floor(12, 2, 37);                    // H
  floor(6, 6, 41);                     // 꼭대기
  B.sign(30, 60, '층마다 구멍이 하나! 구멍 밑에서 꾹 → 떼서 공중에 서고,\n한 번 더 뛰어 위층으로 올라가요.', 40);

  // A층: 적과 가시
  B.walker(20, 54); B.spikes(28, 30, 53);
  B.check(36, 54);
  B.dotRow(10, 18, 52, 4);
  // B층: 나는 적
  B.flyer(20, 45.6, 80);
  B.dotRow(8, 30, 46, 4);
  // C층: 넓은 가시 (그냥 점프로는 모자라요. 선을 그으며 건너기)
  B.spikes(14, 19, 41);
  B.check(32, 42);
  B.dot(16, 38);
  // D층: 적 둘
  B.walker(12, 36); B.walker(28, 36, 1);
  // E층: 가운데 구멍(빠지면 D층으로)
  B.check(34, 30);
  B.dot(20, 28); B.dot(21, 27);
  // F층: 나는 적
  B.flyer(12, 21.6, 60); B.flyer(28, 21.8, 60);
  // G층: 가시와 적
  B.spikes(14, 16, 17); B.spikes(28, 30, 17); B.walker(22, 18);
  B.check(36, 18);
  // H층: 천장 가시 (여기서 공중에 서면 머리를 찔려요)
  B.ceilSpikes(12, 24, 7);
  B.dotRow(6, 30, 10, 6);
  return B.done([34, 60], [36, 6]);
}

// ---------- 3. 가시 계곡: 바닥이 온통 가시 ----------
function levelSpikes() {
  const B = makeBuilder(170, 22);
  B.solid(0, 1, 0); B.solid(168, 169, 0);

  B.solid(2, 12, 17);
  // 가시 골짜기 13..30 + 쉼터 기둥
  B.solid(13, 30, 18); B.spikes(13, 30, 17);
  B.solid(21, 22, 14);
  B.dot(16, 12); B.dot(19, 11); B.dot(25, 12); B.dot(28, 13);
  B.solid(31, 40, 17);
  B.check(33, 17);
  // 천장 가시 복도: 높이 뛰면 다쳐요
  B.solid(41, 62, 17);
  B.block(41, 62, 0, 10); B.ceilSpikes(41, 62, 11);
  B.spikes(45, 47, 16); B.spikes(52, 55, 16); B.spikes(59, 61, 16);
  B.flyer(54, 14.6, 40);
  B.sign(36, 17, '천장에 가시! 여기선 발판을 쌓지 말고\n톡 점프로 건너요.');
  B.solid(63, 70, 17);
  B.check(65, 17);
  // 큰 구덩이 71..86: 잉크가 빠듯해요. 점과 나는 적(가두면 잉크 +30)이 도움이 돼요
  B.flyer(76, 12.5, 40); B.flyer(83, 11.5, 40);
  B.dot(73, 14); B.dot(77, 15); B.dot(81, 14); B.dot(85, 13);
  B.solid(79, 79, 16);                // 가운데 좁은 기둥: 여기 서면 잉크가 다시 차요
  B.sign(67, 17, '큰 구덩이! 가운데 기둥에서 잉크를 채우고,\n나는 적을 가둬도 잉크가 차요.', 110);
  B.solid(87, 110, 14);
  B.check(91, 14);
  B.spikes(95, 98, 13); B.spikes(103, 106, 13);
  B.flyer(100, 10.6, 50);
  // 가시 위 기둥 건너기
  B.solid(111, 124, 18); B.spikes(111, 124, 17);
  B.solid(114, 115, 12); B.solid(118, 119, 11); B.solid(122, 123, 10);
  B.dot(116, 9); B.dot(120, 8);
  B.solid(125, 166, 9);
  B.check(128, 9);
  // 마지막 가시 터널
  B.block(147, 160, 0, 3); B.ceilSpikes(147, 160, 4);
  B.spikes(149, 151, 8); B.spikes(155, 158, 8);
  return B.done([5, 17], [163, 9]);
}

// ---------- 4. 적의 둥지: 가둬야 열리는 문 ----------
function levelNest() {
  const B = makeBuilder(160, 22);
  B.solid(0, 1, 0); B.solid(158, 159, 0);

  B.solid(2, 30, 17);
  B.walker(12, 17); B.walker(19, 17, 1); B.walker(25, 17);
  B.flyer(16, 13.6, 60);
  B.sign(27, 17, '잉크 자물쇠: 적을 3마리 가둬야 열려요.', 90);
  B.gate(31, 0, 16, 3); B.solid(31, 31, 17);
  B.solid(32, 50, 17);
  B.dotRow(34, 48, 15, 3);
  // 구덩이 51..58
  B.solid(59, 75, 14);
  B.check(63, 14);
  B.walker(66, 14); B.walker(73, 14);
  B.flyer(70, 12, 50);
  // 벽(5칸) 위 둥지
  B.solid(76, 100, 9);
  B.check(78, 9);
  B.flyer(84, 7, 40); B.flyer(91, 7.2, 30); B.flyer(96, 6.9, 30);
  B.walker(88, 9); B.walker(98, 9);
  B.sign(80, 9, '두 번째 자물쇠: 지금까지 모두 8마리!', 90);
  B.gate(101, 0, 8, 8); B.solid(101, 101, 9);
  // 내리막 계단
  B.solid(102, 112, 9); B.solid(113, 118, 11); B.solid(119, 124, 13); B.solid(125, 155, 15);
  B.check(127, 15);
  B.walker(135, 15); B.walker(142, 15); B.walker(148, 15);
  B.flyer(140, 11.6, 60);
  return B.done([4, 17], [152, 15]);
}

const LEVELS = [
  { name: '튜토리얼', sub: '연습장', build: levelTutorial },
  { name: '스테이지 1', sub: '언덕길', build: levelHills },
  { name: '스테이지 2', sub: '탑', build: levelTower },
  { name: '스테이지 3', sub: '가시 계곡', build: levelSpikes },
  { name: '스테이지 4', sub: '적의 둥지', build: levelNest },
];
function buildLevel(i = 0) { return LEVELS[i].build(); }

// ---------- 같이 하기: 올가미 배틀 경기장 (한 화면 크기 30×17) ----------
function arenaPlayground() {
  const B = makeBuilder(30, 17);
  B.solid(0, 0, 0); B.solid(29, 29, 0); B.block(0, 29, 0, 0);   // 벽과 천장
  B.solid(1, 11, 15); B.solid(18, 28, 15);
  B.solid(12, 17, 16); B.spikes(12, 17, 15);          // 가운데 가시 웅덩이
  B.block(4, 8, 11, 11); B.block(21, 25, 11, 11);
  B.block(12, 17, 8, 8);                              // 가시 위 높은 다리
  B.block(1, 3, 5, 5); B.block(26, 28, 5, 5);
  B.dotRow(5, 7, 9, 2); B.dotRow(22, 24, 9, 2); B.dotRow(13, 16, 6, 3);
  B.dot(2, 3); B.dot(27, 3); B.dot(9, 13); B.dot(20, 13);
  B.spawn(3, 15); B.spawn(26, 15); B.spawn(6, 11); B.spawn(23, 11);
  return B.done([3, 15], null);
}
function arenaClouds() {
  const B = makeBuilder(30, 17);
  B.solid(0, 0, 0); B.solid(29, 29, 0); B.block(0, 29, 0, 0);   // 벽과 천장
  // 바닥이 없다: 떨어지면 1점 깎여요
  B.block(2, 8, 14, 14); B.block(21, 27, 14, 14);
  B.block(11, 18, 11, 11);
  B.block(3, 7, 7, 7); B.block(22, 26, 7, 7);
  B.block(13, 16, 4, 4);
  B.dotRow(3, 7, 12, 2); B.dotRow(22, 26, 12, 2); B.dotRow(12, 17, 9, 5);
  B.dot(14, 2); B.dot(15, 2); B.dot(10, 6); B.dot(19, 6);
  B.spawn(4, 14); B.spawn(25, 14); B.spawn(5, 7); B.spawn(24, 7);
  return B.done([4, 14], null);
}
const ARENAS = [
  { name: '놀이터', sub: '가운데 가시 웅덩이 조심', build: arenaPlayground },
  { name: '구름 다리', sub: '바닥이 없어요! 떨어지면 1점 깎여요', build: arenaClouds },
];
