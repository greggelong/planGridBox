/**
 * Pre-planned, bilingual, animated grid plan (WEBGL)
 * - Board is XZ-plane, Y is up; boxes sit on y=0
 * - Letters A–H at bottom; numbers 8→1 on the left (chess-style)
 * - Steps animate one-by-one; logs to DOM; saves log + screenshot at the end
 */

let font;

// --- Board config ---
const CELLS = 8;
const GRID_SIZE = 480; // total span across X and Z
const SPACING = GRID_SIZE / CELLS;

// --- Visual config ---
const BG_COLOR = 30;
const SHOW_CONNECTIONS = false; // toggle to draw connection lines
const MOVE_DURATION_FRAMES = 45; // how long one carry animation lasts
const GAP_FRAMES = 20; // pause between steps

// --- Runtime state ---
let boxes = []; // placed boxes: {pos, type, size, color}
let connections = []; // optional: pairs of {from: p5.Vector, to: p5.Vector}
let logDiv; // DOM log panel
let logLines = []; // lines written to file at the end
let stepIndex = 0;
let saved = false;

// moving item state
let active = null; // { step, start, target, t, size, color }
let cooldown = 0;

// column labels
const COLS = ["A", "B", "C", "D", "E", "F", "G", "H"];

// --- Pre-planned script (edit freely) ---
// type: 'place' | 'connect' | 'assemble'
// size: 'small' | 'medium' | 'large'  (for 'place')
// square: 'A1'..'H8'                  (for 'place'/'assemble')
// squares: ['A1','B1']                (for 'connect')
const PLAN = [
  { type: "place", size: "small", square: "A3" },
  { type: "place", size: "medium", square: "B3" },
  { type: "connect", squares: ["A3", "B3"] },
  { type: "place", size: "large", square: "C5" },
  { type: "place", size: "small", square: "C6" },
  { type: "assemble", square: "C5" },
  { type: "place", size: "medium", square: "E4" },
  { type: "place", size: "small", square: "E5" },
  { type: "connect", squares: ["E4", "E5"] },
  { type: "place", size: "large", square: "D7" },
  { type: "place", size: "small", square: "D6" },
  { type: "place", size: "medium", square: "E7" },
  { type: "connect", squares: ["D7", "E7"] },
  { type: "place", size: "small", square: "G2" },
  { type: "place", size: "medium", square: "H2" },
  { type: "assemble", square: "H2" },
  { type: "place", size: "large", square: "F4" },
  { type: "connect", squares: ["F4", "E4"] },
  { type: "place", size: "small", square: "B7" },
  { type: "place", size: "large", square: "H8" },
];

// --- Optional poetic lines per step type (cycled) ---
const LINES = {
  place: [
    ["轻与重相遇，秩序自生。", "Where light meets mass, order emerges."],
    ["每一件体量，都是语法。", "Each volume is a grammar."],
    ["位置是意义的坐标。", "Position is a coordinate of meaning."],
  ],
  connect: [
    [
      "连接是骨骼，结构由此生长。",
      "Connection is a skeleton; structure grows from it.",
    ],
    ["相邻化为合力。", "Adjacency becomes force."],
  ],
  assemble: [
    ["组合显形，秩序成像。", "Assemblage reveals form; order takes shape."],
    ["核心建立，周边响应。", "A core arises; the periphery responds."],
  ],
};
let lineCursor = { place: 0, connect: 0, assemble: 0 };
let aw; // for image
let cnv; // for canvas

// ---------- p5: preload/setup/draw ----------

function preload() {
  // Use your own font path on site
  font = loadFont(
    "https://greggelong.github.io/randomGridBox/assets/Chunk.otf"
  );
  aw = loadImage("aw.jpg");
}

function setup() {
  //createCanvas(800, 800, WEBGL);
  cnv = createCanvas(800, 800, WEBGL);
  let cx = (windowWidth - cnv.width) / 2;
  let cy = (windowHeight - cnv.height) / 2;
  cnv.position(cx, cy);
  textFont(font);
  textSize(20);
  textAlign(CENTER, CENTER);

  // DOM log panel
  logDiv = createDiv("");
  logDiv
    .style("width", "360px")
    .style("height", "640px")
    .style("overflow-y", "auto")
    .style("background", "#111")
    .style("color", "#ddd")
    .style("padding", "12px")
    .style("line-height", "1.4")
    .style("font-family", "monospace");
  logDiv.position(cx, cy + cnv.height);

  // Prologue (optional)
  logBilingual(
    "注意艺术工人们，检查第一区域的雕塑网格！",
    "Attention art workers, inspect the sculpture grid in Zone 1!"
  );
  logBilingual(
    "每一个方格都是结构的基因。",
    "Each square is a gene of structure."
  );
}

function draw() {
  //background(BG_COLOR);
  // art worker
  background(0);
  noStroke();
  orbitControl(1, 1, 1);
  push();
  rotateX(-PI / 6);
  rotateY(PI / 4);
  translate(0, -200, -300);
  texture(aw);
  plane(200, 200);

  pop();
  texture(aw);

  // Lighting that preserves object color while giving shape
  ambientLight(80);
  directionalLight(255, 255, 255, 0.3, -1, -0.2);
  directionalLight(180, 180, 220, -0.5, 0.4, -0.5);

  // Keep board flat in XZ; view tilt only
  rotateX(-PI / 6);
  rotateY(PI / 4);

  drawGrid();
  drawLabels();

  // Draw existing placed boxes
  noStroke();
  for (const b of boxes) {
    drawBoxAt(b.pos, b.size, b.color);
  }

  // Optional: draw connection lines on the board
  if (SHOW_CONNECTIONS) {
    stroke(255, 180, 60);
    strokeWeight(4);
    for (const c of connections) {
      line(c.from.x, 0.5, c.from.z, c.to.x, 0.5, c.to.z);
    }
  }

  // Step runner
  if (active) {
    // move active towards target
    active.t++;
    const u = constrain(active.t / MOVE_DURATION_FRAMES, 0, 1);
    const eased = easeInOutCubic(u);
    const pos = p5.Vector.lerp(active.start, active.target, eased);
    drawBoxAt(pos, active.size, active.color);

    if (u >= 1) {
      // arrived: park the box and log instruction
      boxes.push({
        pos: active.target.copy(),
        size: active.size,
        color: active.color,
      });
      // log (already logged at startPlaceStep). Cooldown before next step.
      active = null;
      cooldown = GAP_FRAMES;
    }
  } else if (cooldown > 0) {
    cooldown--;
  } else if (stepIndex < PLAN.length) {
    // begin next step
    const step = PLAN[stepIndex];
    handleStep(step);
    stepIndex++;
  } else if (!saved) {
    // Finished: save once (after everything has been drawn so boxes show in PNG)
    saveStrings(logLines, "placements.txt");
    saveCanvas("board_snapshot", "png");
    saved = true;
    logBilingual(
      "秩序已建立，结构得以延续。",
      "Order is established; structure is maintained."
    );
  }
}

// ---------- Step handling & logging ----------

function handleStep(step) {
  if (step.type === "place") {
    startPlaceStep(step);
  } else if (step.type === "connect") {
    // Log only; optional draw line if SHOW_CONNECTIONS
    const [sq1, sq2] = step.squares;
    const p1 = squareToPos(sq1);
    const p2 = squareToPos(sq2);
    if (SHOW_CONNECTIONS) connections.push({ from: p1.copy(), to: p2.copy() });

    const zh = `注意艺术工人们，将 ${sq1} 与 ${sq2} 连接！`;
    const en = `Attention art workers, connect ${sq1} to ${sq2}!`;
    const [zh2, en2] = nextPoeticLine("connect");
    logBilingual(zh, en);
    logBilingual(zh2, en2);
    cooldown = GAP_FRAMES;
  } else if (step.type === "assemble") {
    const zh = `注意艺术工人们，在 ${step.square} 开始组装雕塑核心！`;
    const en = `Attention art workers, begin assembling the sculpture core at ${step.square}!`;
    const [zh2, en2] = nextPoeticLine("assemble");
    logBilingual(zh, en);
    logBilingual(zh2, en2);
    cooldown = GAP_FRAMES;
  }
}

function startPlaceStep(step) {
  const target = squareToPos(step.square);
  const start = target.copy();
  // Start from the near edge (positive Z) so it “carries” onto the square
  start.z = GRID_SIZE / 2 + 120;

  const size = sizeToPixels(step.size);
  const color = sizeToColor(step.size);

  active = {
    step,
    start,
    target,
    t: 0,
    size,
    color,
  };

  // Log bilingual instruction for the move
  const zh = `注意艺术工人们，将${sizeZh(step.size)}搬运到 ${step.square}！`;
  const en = `Attention art workers, carry a ${step.size} item to ${step.square}!`;
  const [zh2, en2] = nextPoeticLine("place");
  logBilingual(zh, en);
  logBilingual(zh2, en2);
}

// ---------- Drawing helpers ----------

function drawGrid() {
  stroke(255);
  strokeWeight(2);

  // Lines parallel to X (varying Z)
  for (let i = 0; i <= CELLS; i++) {
    const p = -GRID_SIZE / 2 + i * SPACING;
    line(-GRID_SIZE / 2, 0, p, GRID_SIZE / 2, 0, p);
  }
  // Lines parallel to Z (varying X)
  for (let i = 0; i <= CELLS; i++) {
    const p = -GRID_SIZE / 2 + i * SPACING;
    line(p, 0, -GRID_SIZE / 2, p, 0, GRID_SIZE / 2);
  }
}

function drawLabels() {
  push();
  // p5 text is in XY; rotate into XZ so it lies flat on the board
  rotateX(HALF_PI);
  noStroke();
  fill(255);

  // Letters A–H along the bottom edge (near viewer = max Z)
  for (let i = 0; i < CELLS; i++) {
    const x = -GRID_SIZE / 2 + SPACING / 2 + i * SPACING;
    const z = GRID_SIZE / 2 + 20;
    text(COLS[i], x, z);
  }

  // Numbers 8→1 along the left edge
  for (let j = 0; j < CELLS; j++) {
    const rowLabel = j + 1; // 8 at far, down to 1 near
    const x = -GRID_SIZE / 2 - 20;
    const z = GRID_SIZE / 2 - SPACING / 2 - j * SPACING;
    text(rowLabel, x, z);
  }
  pop();
}

function drawBoxAt(pos, size, color) {
  push();
  // sit on y=0 plane (Y is up in our mental model; after rotations it reads correctly)
  translate(pos.x, -size / 2, pos.z);
  ambientMaterial(color[0], color[1], color[2]);
  box(size);
  pop();
}

// ---------- Geometry & mapping ----------

function squareToPos(sq) {
  // sq like 'C5' -> i: 2, row:5 => j index = CELLS - row (row 8 => j 0)
  const c = sq.toUpperCase().charCodeAt(0) - 65; // A=0
  const row = int(sq.slice(1)); // 1..8
  const j = CELLS - row; // 8->0 (far), 1->7 (near)
  const i = constrain(c, 0, CELLS - 1);

  const x = -GRID_SIZE / 2 + i * SPACING + SPACING / 2;
  const z = -GRID_SIZE / 2 + j * SPACING + SPACING / 2;
  return createVector(x, 0, z);
}

function sizeToPixels(sizeName) {
  if (sizeName === "small") return SPACING * 0.4;
  if (sizeName === "medium") return SPACING * 0.6;
  return SPACING * 0.8; // large
}

function sizeToColor(sizeName) {
  if (sizeName === "small") return [70, 120, 255];
  if (sizeName === "medium") return [80, 220, 140];
  return [220, 80, 80]; // large
}

function sizeZh(sizeName) {
  if (sizeName === "small") return "小件";
  if (sizeName === "medium") return "中件";
  return "大件";
}

// ---------- Easing & logging ----------

function easeInOutCubic(t) {
  return t < 0.5 ? 4 * t * t * t : 1 - pow(-2 * t + 2, 3) / 2;
}

function nextPoeticLine(kind) {
  const arr = LINES[kind] || [
    ["秩序源于正确的排列。", "Order arises from proper arrangement."],
  ];
  const idx = lineCursor[kind] % arr.length;
  lineCursor[kind]++;
  return arr[idx];
}

function logBilingual(zh, en) {
  const line = `${zh}\n${en}`;
  logLines.push(line);
  // DOM render (simple)
  logDiv.html(`${logDiv.html()}${escapeHtml(zh)}<br>${escapeHtml(en)}<br>`);
  logDiv.elt.scrollTop = logDiv.elt.scrollHeight;
}

// Simple HTML escape for the DOM log
function escapeHtml(s) {
  return s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}
