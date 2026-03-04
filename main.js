/* =========================================================
  Non-Attack 4x4 (stable)
  Adjustments:
  - Timer: 45s countdown
  - Puzzle generation: at most ONE Queen
  - Wrong impossible: show center-to-center arrow (SVG line + marker)
  - Correct: green flash on all squares
========================================================= */

const ASSETS = {
    Queen: "Queen.png",
    Rook: "Rook.png",
    Bishop: "Bishop.png",
    Knight: "Knight.png",
};

const GAME_SECONDS = 45;            // ✅ 45秒
const MIX_IMPOSSIBLE_RATE = 0.30;

const boardEl = document.getElementById("board");
const impossibleBtn = document.getElementById("impossibleBtn");
const messageEl = document.getElementById("message");

const qNumEl = document.getElementById("qNum");
const timeEl = document.getElementById("time");
const scoreEl = document.getElementById("score");

const startBtn = document.getElementById("startBtn");
const restartBtn = document.getElementById("restartBtn");
const modePc = document.getElementById("modePc");
const modeMobile = document.getElementById("modeMobile");

const overlayEl = document.getElementById("overlay");
const finalScoreEl = document.getElementById("finalScore");
const againBtn = document.getElementById("againBtn");

const tutorialBtn = document.getElementById("tutorialBtn");
const tutorialOverlay = document.getElementById("tutorialOverlay");
const tutorialCloseBtn = document.getElementById("tutorialCloseBtn");

let state = {
    running: false,
    startAt: 0,
    raf: 0,

    qNum: 1,
    score: 0,
    correct: 0,
    wrong: 0,

    pieces: [], // {type,x,y}
    selected: -1,
    targets: new Set(),
    locked: false,
};

const key = (x, y) => `${x},${y}`;
const inBoard = (x, y) => x >= 0 && x < 4 && y >= 0 && y < 4;

function setMessage(s) { messageEl.textContent = s; }

function occMap(pieces) {
    const m = new Map();
    pieces.forEach((p, i) => m.set(key(p.x, p.y), i));
    return m;
}

// ---------- attacks (with blocking) ----------
function attacksIndexFrom(i, pieces) {
    const p = pieces[i];
    const occ = occMap(pieces);
    const hit = new Set();

    const ray = (dx, dy) => {
        let x = p.x + dx, y = p.y + dy;
        while (inBoard(x, y)) {
            const k = key(x, y);
            if (occ.has(k)) {
                hit.add(occ.get(k));
                break;
            }
            x += dx; y += dy;
        }
    };

    if (p.type === "Knight") {
        const d = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
        for (const [dx, dy] of d) {
            const x = p.x + dx, y = p.y + dy;
            if (!inBoard(x, y)) continue;
            const k = key(x, y);
            if (occ.has(k)) hit.add(occ.get(k));
        }
        return hit;
    }

    if (p.type === "Rook" || p.type === "Queen") {
        ray(1, 0); ray(-1, 0); ray(0, 1); ray(0, -1);
    }
    if (p.type === "Bishop" || p.type === "Queen") {
        ray(1, 1); ray(1, -1); ray(-1, 1); ray(-1, -1);
    }
    return hit;
}

function findAnyAttackingPair(pieces) {
    for (let i = 0; i < pieces.length; i++) {
        const hit = attacksIndexFrom(i, pieces);
        for (const j of hit) return [i, j];
    }
    return null;
}

function isNonAttacking(pieces) {
    return findAnyAttackingPair(pieces) === null;
}

// ---------- legal moves (to empty square only) ----------
function legalMovesFor(i, pieces) {
    const p = pieces[i];
    const occ = occMap(pieces);
    const out = [];

    const pushIfEmpty = (x, y) => {
        if (!inBoard(x, y)) return;
        const k = key(x, y);
        if (!occ.has(k)) out.push({ x, y });
    };

    const slide = (dx, dy) => {
        let x = p.x + dx, y = p.y + dy;
        while (inBoard(x, y)) {
            const k = key(x, y);
            if (occ.has(k)) break;
            out.push({ x, y });
            x += dx; y += dy;
        }
    };

    if (p.type === "Knight") {
        const d = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
        for (const [dx, dy] of d) pushIfEmpty(p.x + dx, p.y + dy);
        return out;
    }

    if (p.type === "Rook" || p.type === "Queen") {
        slide(1, 0); slide(-1, 0); slide(0, 1); slide(0, -1);
    }
    if (p.type === "Bishop" || p.type === "Queen") {
        slide(1, 1); slide(1, -1); slide(-1, 1); slide(-1, -1);
    }
    return out;
}

function findOneMoveSolution(pieces) {
    for (let i = 0; i < pieces.length; i++) {
        const moves = legalMovesFor(i, pieces);
        for (const m of moves) {
            const next = pieces.map((p, idx) => idx === i ? ({ ...p, x: m.x, y: m.y }) : ({ ...p }));
            if (isNonAttacking(next)) {
                return { pieceIndex: i, from: { x: pieces[i].x, y: pieces[i].y }, to: { x: m.x, y: m.y } };
            }
        }
    }
    return null;
}

function hasAnyAttack(pieces) {
    return findAnyAttackingPair(pieces) !== null;
}

// ---------- puzzle generation (Queen <= 1) ----------
function randTypeWithQueenLimit(queenUsed) {
    // Queenを1個に制限：Queenが既に使われていたら候補から外す
    const types = queenUsed ? ["Rook", "Bishop", "Knight"] : ["Queen", "Rook", "Bishop", "Knight"];
    return types[(Math.random() * types.length) | 0];
}

function generatePuzzle() {
    const wantImpossible = Math.random() < MIX_IMPOSSIBLE_RATE;

    for (let attempt = 0; attempt < 4000; attempt++) {
        const count = Math.random() < 0.5 ? 3 : 4;

        const cells = [];
        for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) cells.push({ x, y });
        for (let i = cells.length - 1; i > 0; i--) {
            const j = (Math.random() * (i + 1)) | 0;
            [cells[i], cells[j]] = [cells[j], cells[i]];
        }

        const pieces = [];
        let queenUsed = false;
        for (let i = 0; i < count; i++) {
            const type = randTypeWithQueenLimit(queenUsed);
            if (type === "Queen") queenUsed = true;
            pieces.push({ type, x: cells[i].x, y: cells[i].y });
        }

        if (!hasAnyAttack(pieces)) continue;

        const sol = findOneMoveSolution(pieces);
        const solvable = sol !== null;

        if (wantImpossible && !solvable) return pieces;
        if (!wantImpossible && solvable) return pieces;
    }

    return [
        { type: "Queen", x: 0, y: 0 },
        { type: "Rook", x: 0, y: 3 },
        { type: "Rook", x: 2, y: 1 },
    ];
}

// ---------- UI ----------
function buildBoard() {
    boardEl.innerHTML = "";
    for (let ry = 3; ry >= 0; ry--) {
        for (let x = 0; x < 4; x++) {
            const y = ry;
            const sq = document.createElement("div");
            sq.className = `square ${((x + y) % 2) ? "dark" : "light"}`;
            sq.dataset.x = String(x);
            sq.dataset.y = String(y);
            sq.addEventListener("click", () => onSquareClick(x, y));
            boardEl.appendChild(sq);
        }
    }
}

function getSquareEl(x, y) {
    return boardEl.querySelector(`.square[data-x="${x}"][data-y="${y}"]`);
}

function clearMarks() {
    boardEl.querySelectorAll(".square").forEach(sq => {
        sq.classList.remove("selected", "target", "bad");
    });
    boardEl.querySelectorAll("svg.arrowSvg").forEach(s => s.remove());
}

function flashGreen() {
    const sqs = boardEl.querySelectorAll(".square");
    sqs.forEach(sq => {
        sq.classList.remove("flash-ok");
        void sq.offsetWidth; // restart animation
        sq.classList.add("flash-ok");
    });
}

function render() {
    boardEl.querySelectorAll(".square").forEach(sq => {
        sq.querySelectorAll("img.piece").forEach(img => img.remove());
        sq.classList.remove("selected", "target", "bad");
    });

    for (const p of state.pieces) {
        const sq = getSquareEl(p.x, p.y);
        const img = document.createElement("img");
        img.className = "piece";
        img.alt = p.type;
        img.draggable = false;
        img.src = ASSETS[p.type];
        sq.appendChild(img);
    }

    if (state.selected >= 0) {
        const p = state.pieces[state.selected];
        getSquareEl(p.x, p.y).classList.add("selected");
        for (const k of state.targets) {
            const [x, y] = k.split(",").map(Number);
            getSquareEl(x, y).classList.add("target");
        }
    }
}

function computeTargets() {
    state.targets.clear();
    if (state.selected < 0) return;
    const moves = legalMovesFor(state.selected, state.pieces);
    moves.forEach(m => state.targets.add(key(m.x, m.y)));
}

function squareCenterOnBoard(x, y) {
    const sq = getSquareEl(x, y);
    const b = boardEl.getBoundingClientRect();
    const r = sq.getBoundingClientRect();
    return {
        cx: (r.left - b.left) + r.width / 2,
        cy: (r.top - b.top) + r.height / 2,
    };
}

function showArrowCenterToCenter(from, to) {
    // ✅ 線分が “中心→中心” に伸びる矢印（SVG）
    // 盤上にSVGを1枚載せる。lineの終端にmarker矢印ヘッド。
    const svgNS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(svgNS, "svg");
    svg.classList.add("arrowSvg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("preserveAspectRatio", "none");

    // 実ピクセルで座標を出し、SVGをピクセル指定で描く（viewBoxは後で上書き）
    const b = boardEl.getBoundingClientRect();
    const p1 = squareCenterOnBoard(from.x, from.y);
    const p2 = squareCenterOnBoard(to.x, to.y);

    svg.setAttribute("viewBox", `0 0 ${b.width} ${b.height}`);

    const defs = document.createElementNS(svgNS, "defs");
    const marker = document.createElementNS(svgNS, "marker");
    marker.setAttribute("id", "arrowHead");
    marker.setAttribute("markerWidth", "22");
    marker.setAttribute("markerHeight", "22");
    marker.setAttribute("refX", "18");
    marker.setAttribute("refY", "11");
    marker.setAttribute("markerUnits", "userSpaceOnUse");
    marker.setAttribute("orient", "auto");
    marker.setAttribute("markerUnits", "userSpaceOnUse");

    const path = document.createElementNS(svgNS, "path");
    path.setAttribute("d", "M 0 0 L 22 11 L 0 22 z");
    path.setAttribute("fill", "rgba(255,40,70,1)");
    path.setAttribute("fill", "rgba(255,40,70,.95)");
    marker.appendChild(path);
    defs.appendChild(marker);
    svg.appendChild(defs);

    const line = document.createElementNS(svgNS, "line");
    line.setAttribute("x1", String(p1.cx));
    line.setAttribute("y1", String(p1.cy));
    line.setAttribute("x2", String(p2.cx));
    line.setAttribute("y2", String(p2.cy));
    line.setAttribute("stroke", "rgba(255,40,70,.92)");
    line.setAttribute("stroke-width", "8");
    line.setAttribute("stroke-linecap", "round");
    line.setAttribute("marker-end", "url(#arrowHead)");
    line.setAttribute("opacity", "0.95");

    svg.appendChild(line);
    boardEl.appendChild(svg);
}

function lockFor(ms) {
    state.locked = true;
    setTimeout(() => { state.locked = false; }, ms);
}

// ---------- game flow ----------
function nextQuestion() {
    state.selected = -1;
    state.targets.clear();
    clearMarks();

    state.pieces = generatePuzzle();
    render();

    qNumEl.textContent = String(state.qNum);
    scoreEl.textContent = String(state.score);

    setMessage("駒をクリック → 移動先をクリック（1手）。解けないなら impossible。");
}

function startGame() {
    if (state.running) return;
    state.running = true;
    state.startAt = performance.now();
    state.qNum = 1;
    state.score = 0;
    state.correct = 0;
    state.wrong = 0;

    startBtn.disabled = true;
    restartBtn.disabled = false;
    overlayEl.classList.add("hidden");

    nextQuestion();
    tick();
}

function endGame() {
    state.running = false;
    cancelAnimationFrame(state.raf);
    state.raf = 0;

    finalScoreEl.textContent = String(state.score);
    overlayEl.classList.remove("hidden");

    startBtn.disabled = false;
    restartBtn.disabled = false;
    setMessage("スタートで再開できます。");
}

function restartGame() {
    cancelAnimationFrame(state.raf);
    state.running = false;
    startBtn.disabled = false;
    overlayEl.classList.add("hidden");
    startGame();
}

function remainingSeconds() {
    if (!state.running) return GAME_SECONDS;
    const elapsed = (performance.now() - state.startAt) / 1000;
    return Math.max(0, GAME_SECONDS - elapsed);
}

function tick() {
    if (!state.running) return;
    const rem = remainingSeconds();
    timeEl.textContent = rem.toFixed(1);

    if (rem <= 0) {
        timeEl.textContent = "0.0";
        endGame();
        return;
    }
    state.raf = requestAnimationFrame(tick);
}

// ---------- interactions ----------
function pieceIndexAt(x, y) {
    return state.pieces.findIndex(p => p.x === x && p.y === y);
}

function onSquareClick(x, y) {
    if (!state.running || state.locked) return;

    const idx = pieceIndexAt(x, y);

    if (idx >= 0) {
        state.selected = idx;
        computeTargets();
        render();
        return;
    }

    if (state.selected >= 0 && state.targets.has(key(x, y))) {
        const moved = state.pieces.map((p, i) => i === state.selected ? ({ ...p, x, y }) : ({ ...p }));

        state.pieces = moved;
        state.selected = -1;
        state.targets.clear();
        render();

        const ok = isNonAttacking(state.pieces);
        if (ok) {
            state.correct += 1;
            updateScore();
            setMessage("✅ 正解！");
            flashGreen();
            lockFor(350);
            setTimeout(() => {
                if (!state.running) return;
                state.qNum += 1;
                nextQuestion();
            }, 350);
            return;
        }
        state.wrong += 1;
        updateScore();
        const pair = findAnyAttackingPair(state.pieces);
        if (pair) {
            const [i, j] = pair;
            getSquareEl(state.pieces[i].x, state.pieces[i].y).classList.add("bad");
            getSquareEl(state.pieces[j].x, state.pieces[j].y).classList.add("bad");
        }
        setMessage("❌");
        lockFor(950);
        setTimeout(() => {
            if (!state.running) return;
            state.qNum += 1;
            nextQuestion();
        }, 950);
    }
}

function onImpossible() {
    if (!state.running || state.locked) return;

    const sol = findOneMoveSolution(state.pieces);

    if (!sol) {
        state.correct += 1;
        updateScore();
        setMessage("✅ 正解（impossible）");
        flashGreen();              // ✅ impossible正解時も緑
        lockFor(350);
        setTimeout(() => {
            if (!state.running) return;
            state.qNum += 1;
            nextQuestion();
        }, 350);
        return;
    }
    state.wrong += 1;
    updateScore();
    // solvableなのにimpossible押下：from/to赤 + “中心→中心”矢印
    getSquareEl(sol.from.x, sol.from.y).classList.add("bad");
    getSquareEl(sol.to.x, sol.to.y).classList.add("bad");
    showArrowCenterToCenter(sol.from, sol.to);

    setMessage("❌");
    lockFor(1200);
    setTimeout(() => {
        if (!state.running) return;
        state.qNum += 1;
        nextQuestion();
    }, 1200);
}

function updateScore() {
    state.score = Math.max(0, state.correct * 2 - state.wrong);
    scoreEl.textContent = String(state.score);
}

// ---------- boot ----------
buildBoard();
render();
setMessage("スタートで開始。スコアは「正解数×2 - 不正解数」です。");

impossibleBtn.addEventListener("click", onImpossible);
startBtn.addEventListener("click", startGame);
restartBtn.addEventListener("click", restartGame);
againBtn.addEventListener("click", restartGame);

function openTutorial() {
    tutorialOverlay.classList.remove("hidden");
}
function closeTutorial() {
    tutorialOverlay.classList.add("hidden");
}

tutorialBtn.addEventListener("click", openTutorial);
tutorialCloseBtn.addEventListener("click", closeTutorial);

// overlay背景クリックで閉じる（任意だが便利）
tutorialOverlay.addEventListener("click", (e) => {
    if (e.target === tutorialOverlay) closeTutorial();
});

// Escキーで閉じる（任意）
document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && !tutorialOverlay.classList.contains("hidden")) {
        closeTutorial();
    }
});

function applyLayoutMode(mode) {
    const m = (mode === "mobile") ? "mobile" : "pc";
    document.body.classList.toggle("mode-mobile", m === "mobile");
    document.body.classList.toggle("mode-pc", m === "pc");
    localStorage.setItem("layoutMode", m);

    if (modePc && modeMobile) {
        modePc.checked = (m === "pc");
        modeMobile.checked = (m === "mobile");
    }
}

function initLayoutMode() {
    // 保存があればそれを優先。なければ画面幅で初期値を決める
    const saved = localStorage.getItem("layoutMode");
    if (saved === "pc" || saved === "mobile") {
        applyLayoutMode(saved);
    } else {
        applyLayoutMode(window.matchMedia("(max-width: 520px)").matches ? "mobile" : "pc");
    }
}

modePc?.addEventListener("change", () => { if (modePc.checked) applyLayoutMode("pc"); });
modeMobile?.addEventListener("change", () => { if (modeMobile.checked) applyLayoutMode("mobile"); });

// 初期化
initLayoutMode();