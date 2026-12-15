// T_dot — 1-1 "연습장" 스테이지
// 타일 좌표로 지형/오브젝트를 배치하고, 픽셀 좌표로 변환해 반환한다.
// grid 값: 0 = 빈칸, 1 = 지형, 2 = 가시
const TILE = 32;

function buildLevel() {
  const W = 152, H = 20, T = TILE;
  const g = [];
  for (let y = 0; y < H; y++) g.push(new Array(W).fill(0));

  const solid = (x0, x1, top) => {
    for (let x = x0; x <= x1; x++) for (let y = top; y < H; y++) g[y][x] = 1;
  };
  const spikes = (x0, x1, row) => { for (let x = x0; x <= x1; x++) g[row][x] = 2; };

  const px = (tx) => tx * T + T / 2; // 타일 가운데 x
  const py = (row) => row * T;       // 그 행의 윗면 = 서 있는 발 위치

  const enemies = [], dots = [], signs = [], checkpoints = [];
  const walker = (tx, row, dir = -1) =>
    enemies.push({ type: 'walker', x: px(tx), y: py(row), w: 26, h: 22, vx: 55 * dir });
  const flyer = (tx, rows, range = 70) =>
    enemies.push({ type: 'flyer', x: px(tx), y: rows * T, x0: px(tx), y0: rows * T, w: 26, h: 20, range });
  const dot = (tx, ty) => dots.push({ x: px(tx), y: ty * T + T / 2 });
  const dotRow = (x0, x1, ty, step = 1) => { for (let x = x0; x <= x1; x += step) dot(x, ty); };
  const sign = (tx, row, text, lift = 70) => signs.push({ x: px(tx), y: py(row), lift, lines: text.split('\n') });
  const check = (tx, row) => checkpoints.push({ x: px(tx), y: py(row) });

  // 좌우 경계
  solid(0, 1, 0);
  solid(W - 2, W - 1, 0);

  // 1) 시작 — 이동과 점프
  solid(2, 24, 16);
  sign(6, 16, '{MOVE} 이동    {JUMP} 점프');
  dotRow(8, 12, 14);
  solid(15, 17, 14);
  dotRow(15, 17, 12);
  sign(20, 16, '{PEN를} 꾹 누르고 있으면 선을 그으며 뛰어요.\n떼는 순간, 지나온 궤적이 굳어 발판이 돼요.\n꼭대기에서 떼면 공중에 설 수 있어요!', 175);

  // 2) 높은 벽(5칸) — 공중 발판 1번 필요
  solid(25, 40, 11);
  check(28, 11);
  dotRow(30, 34, 9);
  sign(37, 11, '구덩이: 꾹 → 떨어지다가 떼기 → 또 꾹!\n공중에서 한 번 더 톡 눌러도 발판이 생겨요.');

  // 3) 구덩이 (41..49)
  dot(43, 8); dot(45, 7); dot(47, 8);

  // 4) 적 — 밟기 대신 '가두기'
  solid(50, 70, 11);
  check(53, 11);
  sign(58, 11, '밟기는 통하지 않아요!\n적 앞에서 {PEN를} 꾹 눌러 뛰어넘고 착지 →\n선이 금색이면 떼서 가두기!');
  walker(67, 11);

  // 5) 가시밭 + 공중의 적
  solid(71, 84, 12);
  spikes(71, 84, 11);
  flyer(78, 7.2, 60);
  dot(73, 8); dot(76, 7); dot(80, 7); dot(83, 8);

  // 6) 적 두 마리 — 막거나 한꺼번에 가두기
  solid(85, 103, 11);
  check(87, 11);
  sign(91, 11, '적은 잉크 선을 지나가지 못해요.\n제자리에서 꾹 눌러 뛰면 세로 벽이 생겨요.');
  walker(94, 11); walker(101, 11);

  // 7) 아주 높은 벽(7칸) — 공중 발판 연속
  solid(104, 128, 4);
  check(107, 4);
  sign(110, 4, '점프하고 공중에서 또 톡 = 발판!\n높은 벽도 한 칸씩.');
  flyer(115, 2.4, 70); flyer(122, 2.6, 60);
  dotRow(113, 125, 2, 3);
  sign(126, 4, '마지막! 떨어지면서 그어 멀리 건너요.');

  // 8) 마지막 틈 (129..138) → 골
  solid(139, W - 3, 9);
  dot(131, 5); dot(134, 6); dot(137, 7);

  return {
    W, H, grid: g,
    start: { x: px(4), y: py(16) },
    goal: { x: px(145), y: py(9) },
    enemies, dots, signs, checkpoints,
  };
}
