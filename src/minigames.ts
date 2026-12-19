// Minigames do fim da rodada (reunião 19/12: Marcos + diretor criativo Victor).
// Cada jogador recebe uma partida sorteada só para ele (pedido do Victor, 19/12) e manda a pontuação.
import { MINIGAMES, MinigameId } from "./rules";
import { sfx } from "./sfx";
import { ART, artColor } from "./art";

function loadImg(src: string): HTMLImageElement {
  const im = new Image();
  im.src = src;
  return im;
}

export interface MgOpts {
  /** Semente sorteada pelo anfitrião para esta rodada (igual para todos). */
  seed: number;
  /** Posição do jogador na mesa (0 a 3): cada posição recebe um desafio diferente. */
  slot: number;
  color: string;
  symbol: string;
  /** Chamado uma vez, com a pontuação final. */
  onDone: (score: number) => void;
}

interface Ctx {
  rand: () => number;
  /** Escolhe um item da lista sem repetir entre os jogadores desta rodada. */
  unique<T>(list: T[]): T;
  /** Sorteio da rodada, igual para todos (usado para montar listas que depois são divididas). */
  shared: () => number;
  color: string;
  symbol: string;
  area: HTMLElement;
  setScore(n: number): void;
  end(): void;
  secondsLeft(): number;
  elapsed(): number;
  onKey(fn: (e: KeyboardEvent) => void): void;
  frame(fn: (dt: number) => void): void;
  later(fn: () => void, ms: number): void;
}
/** answer: o que o jogador tentava adivinhar, mostrado no fim (pedido do Victor, 19/12). */
type Game = (c: Ctx) => { final: () => number; answer?: () => string };

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function h<K extends keyof HTMLElementTagNameMap>(tag: K, cls = "", html = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.innerHTML = html;
  return e;
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Monta o minigame em `root`. Devolve uma função para desmontar. */
export function mountMinigame(game: MinigameId, root: HTMLElement, o: MgOpts): () => void {
  const info = MINIGAMES[game];
  const box = h("div", `mg-play mg-${game}`);
  box.style.setProperty("--pc", o.color);
  const head = h("div", "mg-head", `<b class="mg-tag">${info.name}</b><div class="mg-sw"><div class="face"><em>${info.seconds}</em></div></div><span class="mg-score">0 pts</span>`);
  box.innerHTML = `<i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i>`;
  const area = h("div", "mg-area");
  box.append(head, area);
  root.append(box);
  const t0 = performance.now();
  let score = 0;
  let done = false;
  const timers: number[] = [];
  const keys: ((e: KeyboardEvent) => void)[] = [];
  let rafId = 0;
  const frames: ((dt: number) => void)[] = [];
  const secondsLeft = () => Math.max(0, Math.ceil(info.seconds - (performance.now() - t0) / 1000));
  const keyHandler = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement)?.tagName === "INPUT") return;
    keys.forEach((k) => k(e));
  };
  window.addEventListener("keydown", keyHandler);
  let last = performance.now();
  const loop = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    frames.forEach((f) => f(dt));
    if (!done) rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);
  const ctx: Ctx = {
    // Cada jogador tem sua própria sequência (obstáculos, fios, luzes...).
    rand: seeded(Math.imul(o.seed ^ 0x9e3779b9, o.slot + 1) ^ ((o.slot + 1) * 0x85ebca6b)),
    // Senha, palavra e peças: a lista é embaralhada com a semente da rodada e cada posição pega um item
    // diferente. Assim o jogador 2 nunca recebe o mesmo desafio do jogador 1, nem o 3 e o 4.
    shared: seeded(o.seed ^ 0x5bd1e995),
    unique: <T>(list: T[]) => shuffle(list, seeded(o.seed))[o.slot % list.length],
    color: o.color,
    symbol: o.symbol,
    area,
    setScore(n) {
      score = Math.max(0, Math.round(n));
      head.querySelector(".mg-score")!.textContent = `${score} pts`;
    },
    end: () => finish(),
    secondsLeft,
    elapsed: () => (performance.now() - t0) / 1000,
    onKey: (fn) => keys.push(fn),
    frame: (fn) => frames.push(fn),
    later: (fn, ms) => timers.push(window.setTimeout(() => !done && fn(), ms)),
  };
  const g = GAMES[game](ctx);
  const clock = window.setInterval(() => {
    const left = secondsLeft();
    head.querySelector("em")!.textContent = String(left);
    head.classList.toggle("low", left <= 5);
    if (left <= 0) finish();
  }, 200);
  function finish() {
    if (done) return;
    done = true;
    const final = Math.max(0, Math.round(g.final()));
    ctx.setScore(final);
    box.classList.add("over");
    const ans = g.answer?.() ?? "";
    box.append(h("div", "mg-over", `<b>FIM!</b><span>${final} pontos</span>${ans ? `<div class="mg-answer"><small>A RESPOSTA ERA</small>${ans}</div>` : ""}`));
    cleanup(false);
    o.onDone(final);
  }
  function cleanup(remove: boolean) {
    done = true;
    clearInterval(clock);
    cancelAnimationFrame(rafId);
    timers.forEach(clearTimeout);
    window.removeEventListener("keydown", keyHandler);
    if (remove) box.remove();
  }
  return () => cleanup(true);
}

// ---------- 1. Fuga do Robô ----------
const fuga: Game = (c) => {
  const W = 420;
  const H = 520;
  const cv = h("canvas", "mg-canvas");
  cv.width = W * 2;
  cv.height = H * 2;
  const pad = h("div", "mg-pad");
  const left = h("button", "btn big", "◀");
  const right = h("button", "btn big", "▶");
  pad.append(left, h("span", "mg-keys", "← → ou A D"), right);
  c.area.append(cv, pad);
  const g = cv.getContext("2d")!;
  g.scale(2, 2);
  const hero = loadImg(ART["hero-" + artColor(c.symbol)]);
  const coinImg = loadImg(ART.coin);
  const laneX = (i: number) => 70 + i * 140;
  let lane = 1;
  let shown = 1;
  let lives = 3;
  let chips = 0;
  let alive = 0;
  let inv = 0;
  let speed = 230;
  let spawnIn = 0.8;
  let scroll = 0;
  let over = false;
  let tilt = 0;
  const things: { lane: number; y: number; kind: "block" | "chip" }[] = [];
  const move = (d: number) => {
    if (over) return;
    const before = lane;
    lane = Math.max(0, Math.min(2, lane + d));
    if (lane !== before) tilt = d;
    sfx.select();
  };
  left.onclick = () => move(-1);
  right.onclick = () => move(1);
  cv.addEventListener("pointerdown", (e) => {
    const r = cv.getBoundingClientRect();
    move(e.clientX - r.left < r.width / 2 ? -1 : 1);
  });
  c.onKey((e) => {
    const k = e.key.toLowerCase();
    if (k === "arrowleft" || k === "a") { move(-1); e.preventDefault(); }
    if (k === "arrowright" || k === "d") { move(1); e.preventDefault(); }
  });
  const score = () => Math.floor(alive) * 10 + chips * 25;
  const rr = (x: number, y: number, w: number, hh: number, r: number) => {
    g.beginPath();
    g.roundRect(x, y, w, hh, r);
  };
  const heart = (x: number, y: number, full: boolean) => {
    g.save();
    g.translate(x, y);
    g.beginPath();
    g.moveTo(0, 6);
    g.bezierCurveTo(-12, -4, -6, -14, 0, -7);
    g.bezierCurveTo(6, -14, 12, -4, 0, 6);
    g.lineWidth = 3;
    g.strokeStyle = "#fff";
    g.fillStyle = full ? "#ff3d6e" : "#3a2a40";
    g.fill();
    g.stroke();
    g.restore();
  };
  c.frame((dt) => {
    if (over) return;
    alive += dt;
    speed = Math.min(560, 230 + alive * 8);
    scroll = (scroll + speed * dt) % 80;
    shown += (lane - shown) * Math.min(1, dt * 16);
    tilt *= Math.max(0, 1 - dt * 8);
    inv = Math.max(0, inv - dt);
    spawnIn -= dt;
    if (spawnIn <= 0) {
      spawnIn = Math.max(0.38, 0.9 - alive * 0.012) * (0.7 + c.rand() * 0.6);
      const block = Math.floor(c.rand() * 3);
      things.push({ lane: block, y: -40, kind: "block" });
      if (c.rand() < 0.3) {
        const other = (block + 1 + Math.floor(c.rand() * 2)) % 3;
        things.push({ lane: other, y: -40, kind: "block" });
      } else if (c.rand() < 0.5) {
        const free = (block + 1 + Math.floor(c.rand() * 2)) % 3;
        things.push({ lane: free, y: -120, kind: "chip" });
      }
    }
    for (const t of things) t.y += speed * dt;
    for (let i = things.length - 1; i >= 0; i--) {
      const t = things[i];
      const hit = t.lane === lane && t.y > 420 && t.y < 490;
      if (hit && t.kind === "chip") {
        chips++;
        sfx.coin();
        things.splice(i, 1);
      } else if (hit && t.kind === "block" && inv <= 0) {
        lives--;
        inv = 1.1;
        sfx.lose();
        things.splice(i, 1);
        if (lives <= 0) {
          over = true;
          c.later(() => c.end(), 600);
        }
      } else if (t.y > H + 60) things.splice(i, 1);
    }
    c.setScore(score());
    // Pista: placas de metal escuro com o friso neon do mapa.
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#141b2c");
    bg.addColorStop(1, "#1f2738");
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    for (let y = -80 + scroll; y < H; y += 80) {
      for (let i = 0; i < 3; i++) {
        const x = laneX(i);
        g.fillStyle = "#262f43";
        rr(x - 60, y + 6, 120, 68, 12);
        g.fill();
        g.strokeStyle = "rgba(255,255,255,.06)";
        g.lineWidth = 2;
        g.stroke();
        g.fillStyle = "rgba(0,0,0,.25)";
        g.fillRect(x - 54, y + 66, 108, 4);
      }
    }
    for (const x of [6, 140, 280, 414]) {
      g.shadowColor = "#3fd8ff";
      g.shadowBlur = 14;
      g.fillStyle = "#3fd8ff";
      g.fillRect(x - 2, 0, 4, H);
    }
    g.shadowBlur = 0;
    for (const t of things) {
      const x = laneX(t.lane);
      if (t.kind === "block") {
        // Barreira holográfica com faixa de perigo.
        g.save();
        g.shadowColor = "#ff3d6e";
        g.shadowBlur = 22;
        g.fillStyle = "#ff3d6e";
        rr(x - 56, t.y - 22, 112, 44, 12);
        g.fill();
        g.restore();
        g.save();
        rr(x - 50, t.y - 16, 100, 32, 8);
        g.clip();
        g.fillStyle = "#ffc93c";
        g.fillRect(x - 50, t.y - 16, 100, 32);
        g.fillStyle = "#1a1d26";
        for (let k = -60; k < 60; k += 20) {
          g.beginPath();
          g.moveTo(x + k, t.y + 16);
          g.lineTo(x + k + 10, t.y + 16);
          g.lineTo(x + k + 26, t.y - 16);
          g.lineTo(x + k + 16, t.y - 16);
          g.closePath();
          g.fill();
        }
        g.restore();
        g.lineWidth = 3;
        g.strokeStyle = "#fff";
        rr(x - 56, t.y - 22, 112, 44, 12);
        g.stroke();
      } else {
        g.save();
        g.shadowColor = "#ffcb2e";
        g.shadowBlur = 20;
        const bob = Math.sin(alive * 6 + t.y / 40) * 3;
        if (coinImg.complete && coinImg.naturalWidth) g.drawImage(coinImg, x - 22, t.y - 22 + bob, 44, 44);
        else {
          g.fillStyle = "#ffcb2e";
          g.beginPath();
          g.arc(x, t.y, 18, 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      }
    }
    // Robô (arte do personagem) com sombra e brilho na cor do jogador.
    const rx = 70 + shown * 140;
    const ry = 452;
    g.fillStyle = "rgba(0,0,0,.45)";
    g.beginPath();
    g.ellipse(rx, ry + 40, 34, 9, 0, 0, Math.PI * 2);
    g.fill();
    if (!(inv > 0 && Math.floor(inv * 10) % 2)) {
      g.save();
      g.translate(rx, ry);
      g.rotate(tilt * 0.18);
      g.shadowColor = c.color;
      g.shadowBlur = 18;
      if (hero.complete && hero.naturalWidth) {
        const hh = 96;
        const ww = (hero.naturalWidth / hero.naturalHeight) * hh;
        g.drawImage(hero, -ww / 2, -hh / 2 - 6, ww, hh);
      } else {
        g.fillStyle = c.color;
        rr(-26, -30, 52, 60, 16);
        g.fill();
      }
      g.restore();
    }
    // Placar no topo: vidas e chips.
    g.fillStyle = "rgba(8,14,28,.8)";
    rr(10, 10, 112, 34, 17);
    g.fill();
    for (let k = 0; k < 3; k++) heart(32 + k * 34, 28, k < lives);
    g.fillStyle = "rgba(8,14,28,.8)";
    rr(W - 112, 10, 102, 34, 17);
    g.fill();
    if (coinImg.complete && coinImg.naturalWidth) g.drawImage(coinImg, W - 106, 13, 28, 28);
    g.font = "800 22px 'Baloo 2', sans-serif";
    g.lineWidth = 5;
    g.strokeStyle = "#0b1020";
    g.fillStyle = "#ffd84a";
    g.strokeText(`x ${chips}`, W - 72, 35);
    g.fillText(`x ${chips}`, W - 72, 35);
  });
  return { final: score };
};

// ---------- 2. Código Secreto ----------
const COLORS = ["#ff4d5e", "#3d8bff", "#ffc93c", "#3dd68c", "#a66bff", "#ff8a1f"];
const COLOR_NAMES = ["vermelho", "azul", "amarelo", "verde", "roxo", "laranja"];
const codeHtml = (code: number[]) => `<span class="mg-code">${code.map((v) => `<i style="--pc:${COLORS[v]}" title="${COLOR_NAMES[v]}"></i>`).join("")}</span>`;
function allCodes(): number[][] {
  const codes: number[][] = [];
  for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) for (let d = 0; d < 6; d++) for (let e = 0; e < 6; e++) {
    if (new Set([a, b, d, e]).size === 4) codes.push([a, b, d, e]);
  }
  return codes;
}
const codigo: Game = (c) => {
  const secret = c.unique(allCodes());
  const board = h("div", "cs-board");
  const cur: number[] = [];
  let tries = 0;
  let solved = false;
  let best = 0;
  const rows: HTMLElement[] = [];
  for (let i = 0; i < 8; i++) {
    const r = h("div", "cs-row", `<span class="n">${i + 1}</span><span class="pegs">${"<i></i>".repeat(4)}</span><span class="fb">${"<i></i>".repeat(4)}</span>`);
    rows.push(r);
    board.append(r);
  }
  const palette = h("div", "cs-pal");
  COLORS.forEach((col, i) => {
    const b = h("button", "cs-color", `<span>${i + 1}</span>`);
    b.style.setProperty("--pc", col);
    b.title = COLOR_NAMES[i];
    b.onclick = () => add(i);
    palette.append(b);
  });
  const ctl = h("div", "mg-ctl");
  const del = h("button", "btn dark", "Apagar");
  const go = h("button", "btn green", "Testar senha");
  ctl.append(del, go);
  c.area.append(h("p", "mg-help", `<i class="dot ok"></i> cor e lugar certos · <i class="dot near"></i> cor certa, lugar errado`), board, palette, ctl);
  const paint = () => {
    const r = rows[tries];
    if (!r) return;
    r.classList.add("cur");
    r.querySelectorAll<HTMLElement>(".pegs i").forEach((p, k) => {
      p.classList.toggle("on", cur[k] != null);
      p.style.setProperty("--pc", cur[k] != null ? COLORS[cur[k]] : "transparent");
    });
    go.toggleAttribute("disabled", cur.length < 4);
  };
  const add = (i: number) => {
    if (solved || tries >= 8 || cur.length >= 4) return;
    cur.push(i);
    sfx.select();
    paint();
  };
  del.onclick = () => { cur.pop(); paint(); };
  const test = () => {
    if (cur.length < 4 || solved || tries >= 8) return;
    let black = 0;
    let white = 0;
    cur.forEach((v, k) => { if (secret[k] === v) black++; });
    for (let col = 0; col < 6; col++) white += Math.min(cur.filter((v) => v === col).length, secret.filter((v) => v === col).length);
    white -= black;
    const r = rows[tries];
    r.classList.remove("cur");
    r.querySelector(".fb")!.innerHTML = Array.from({ length: 4 }, (_, k) => `<i class="${k < black ? "ok" : k < black + white ? "near" : ""}"></i>`).join("");
    best = Math.max(best, black * 8 + white * 2);
    tries++;
    cur.length = 0;
    if (black === 4) {
      solved = true;
      sfx.win();
      c.setScore(final());
      c.later(() => c.end(), 700);
      return;
    }
    sfx.click();
    c.setScore(best);
    if (tries >= 8) {
      c.later(() => c.end(), 500);
      return;
    }
    paint();
  };
  go.onclick = test;
  c.onKey((e) => {
    if (e.key >= "1" && e.key <= "6") add(Number(e.key) - 1);
    else if (e.key === "Backspace") { cur.pop(); paint(); }
    else if (e.key === "Enter") test();
  });
  let solvedLeft = 0;
  const final = () => {
    if (solved) {
      if (!solvedLeft) solvedLeft = c.secondsLeft();
      return 100 - 10 * (tries - 1) + solvedLeft;
    }
    return best;
  };
  paint();
  return { final, answer: () => codeHtml(secret) };
};

// ---------- 3. Hack de Palavra ----------
const WORDS = (
  "TERRA PEDRA NOITE PRAIA CARRO LIVRO MUNDO PORTA FESTA PRATO BOLSA CAMPO CHUVA FERRO FOLHA FORTE FRUTA GENTE JOGAR LINHA " +
  "MOEDA NAVIO NUVEM PAPEL PEIXE PLANO PONTO QUEDA SABOR SINAL SONHO TEMPO TIGRE TORRE VENTO VERDE VIDRO ZEBRA CHAVE CLIMA " +
  "CORDA DENTE DISCO DRAMA GRUPO HOTEL IDEIA LETRA MAGIA METAL MOTOR MUSEU NINJA PIANO PIZZA POLVO REINO SALTO SELVA SORTE " +
  "TECLA TRONO TURMA ZUMBI BANCO BARCO BICHO BRISA CAIXA CANTO CARTA CINCO CIRCO COBRA COFRE COROA CURVA FAROL FILME GARFO " +
  "GOLPE HUMOR JOVEM LAGOA LOUCO MANGA MARCA MASSA MILHO MONTE NORTE OLHAR PALCO PASTA PERNA POEMA PRIMO RAIVA RISCO ROUPA " +
  "SAMBA SUSTO TINTA TOQUE TREVO VAPOR VELHO VIOLA LASER ROBOT"
).split(" ").filter((w) => w.length === 5);
const palavra: Game = (c) => {
  const word = c.unique(WORDS);
  const grid = h("div", "wd-grid");
  const rows: HTMLElement[] = [];
  for (let i = 0; i < 6; i++) {
    const r = h("div", "wd-row", "<i></i>".repeat(5));
    rows.push(r);
    grid.append(r);
  }
  const kb = h("div", "wd-kb");
  const keyEls = new Map<string, HTMLElement>();
  for (const line of ["QWERTYUIOP", "ASDFGHJKL", "+ZXCVBNM-"]) {
    const row = h("div", "wd-kbrow");
    for (const ch of line) {
      const label = ch === "+" ? "OK" : ch === "-" ? "⌫" : ch;
      const b = h("button", `wd-key ${ch === "+" || ch === "-" ? "wide" : ""}`, label);
      b.onclick = () => press(ch === "+" ? "ENTER" : ch === "-" ? "BACK" : ch);
      if (/[A-Z]/.test(ch)) keyEls.set(ch, b);
      row.append(b);
    }
    kb.append(row);
  }
  c.area.append(grid, kb);
  let cur = "";
  let tries = 0;
  let solved = false;
  let best = 0;
  let solvedLeft = 0;
  const paint = () => {
    const r = rows[tries];
    if (!r) return;
    r.querySelectorAll("i").forEach((cell, k) => (cell.textContent = cur[k] ?? ""));
  };
  const press = (k: string) => {
    if (solved || tries >= 6) return;
    if (k === "BACK") cur = cur.slice(0, -1);
    else if (k === "ENTER") return submit();
    else if (cur.length < 5) cur += k;
    sfx.select();
    paint();
  };
  const submit = () => {
    if (cur.length < 5) {
      rows[tries].classList.add("shake");
      setTimeout(() => rows[tries]?.classList.remove("shake"), 400);
      return;
    }
    const res: ("g" | "y" | "x")[] = Array(5).fill("x");
    const left: Record<string, number> = {};
    for (let k = 0; k < 5; k++) {
      if (cur[k] === word[k]) res[k] = "g";
      else left[word[k]] = (left[word[k]] ?? 0) + 1;
    }
    for (let k = 0; k < 5; k++) {
      if (res[k] === "g") continue;
      if (left[cur[k]] > 0) {
        res[k] = "y";
        left[cur[k]]--;
      }
    }
    rows[tries].querySelectorAll("i").forEach((cell, k) => cell.classList.add(res[k]));
    for (let k = 0; k < 5; k++) {
      const key = keyEls.get(cur[k]);
      if (!key) continue;
      const rank = { x: 1, y: 2, g: 3 }[res[k]];
      const had = Number(key.dataset.r ?? 0);
      if (rank > had) {
        key.dataset.r = String(rank);
        key.className = `wd-key ${res[k]}`;
      }
    }
    const greens = res.filter((r) => r === "g").length;
    const yellows = res.filter((r) => r === "y").length;
    best = Math.max(best, greens * 8 + yellows * 3);
    tries++;
    if (greens === 5) {
      solved = true;
      solvedLeft = c.secondsLeft();
      sfx.win();
      c.setScore(final());
      c.later(() => c.end(), 800);
      return;
    }
    sfx.click();
    c.setScore(best);
    cur = "";
    if (tries >= 6) {
      c.later(() => c.end(), 500);
    }
  };
  c.onKey((e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter") press("ENTER");
    else if (e.key === "Backspace") press("BACK");
    else if (/^[a-zA-Z]$/.test(e.key)) press(e.key.toUpperCase());
    else return;
    e.preventDefault();
  });
  const final = () => (solved ? 120 - 15 * (tries - 1) + solvedLeft : best);
  return { final, answer: () => `<b class="mg-word">${word}</b>` };
};

// ---------- 4. Holo-Quebra-Cabeça ----------
function puzzleArt(color: string, symbol: string, rand: () => number): string {
  let bars = "";
  for (let i = 0; i < 14; i++) {
    const w = 18 + rand() * 24;
    const x = i * 22 - 6;
    const hh = 60 + rand() * 120;
    bars += `<rect x="${x.toFixed(0)}" y="${(300 - hh).toFixed(0)}" width="${w.toFixed(0)}" height="${hh.toFixed(0)}" fill="#141d36" stroke="#3fd8ff" stroke-opacity=".5"/>`;
    for (let k = 0; k < 4; k++) bars += `<rect x="${(x + 5).toFixed(0)}" y="${(300 - hh + 10 + k * 22).toFixed(0)}" width="6" height="8" fill="${k % 2 ? "#ffcb2e" : "#ff4fa3"}" opacity=".8"/>`;
  }
  const sym = { "▲": `<polygon points="150,70 215,185 85,185"/>`, "●": `<circle cx="150" cy="135" r="62"/>`, "■": `<rect x="92" y="78" width="116" height="116" rx="10"/>`, "★": `<polygon points="150,62 168,115 224,115 179,148 196,202 150,170 104,202 121,148 76,115 132,115"/>` }[symbol] ?? `<circle cx="150" cy="135" r="62"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b1460"/><stop offset=".6" stop-color="#b6247e"/><stop offset="1" stop-color="#ff9a3c"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="230" cy="60" r="34" fill="#ffe27a"/>${bars}<g fill="${color}" stroke="#fff" stroke-width="6">${sym}</g><path d="M0 270 H300" stroke="#3fd8ff" stroke-width="4"/></svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}
const puzzle: Game = (c) => {
  const art = puzzleArt(c.color, c.symbol, c.rand);
  // Embaralhamento diferente para cada posição da mesa.
  const starts: number[][] = [];
  const r0 = c.shared;
  while (starts.length < 8) {
    const o = shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8], r0);
    const key = o.join("");
    if (o.filter((v, i) => v === i).length <= 1 && !starts.some((x) => x.join("") === key)) starts.push(o);
  }
  let order = c.unique(starts);
  const grid = h("div", "pz-grid");
  const peek = h("div", "pz-peek");
  peek.style.backgroundImage = art;
  let sel: number | null = null;
  let solved = false;
  let solvedLeft = 0;
  let swaps = 0;
  const correct = () => order.filter((v, i) => v === i).length;
  const paint = () => {
    grid.innerHTML = "";
    order.forEach((piece, pos) => {
      const b = h("button", `pz-cell ${sel === pos ? "sel" : ""} ${piece === pos ? "ok" : ""}`, `<small>${piece + 1}</small>`);
      b.style.backgroundImage = art;
      b.style.backgroundPosition = `${(piece % 3) * 50}% ${Math.floor(piece / 3) * 50}%`;
      b.onclick = () => click(pos);
      grid.append(b);
    });
  };
  const click = (pos: number) => {
    if (solved) return;
    if (sel === null) {
      sel = pos;
      sfx.select();
    } else if (sel === pos) sel = null;
    else {
      [order[sel], order[pos]] = [order[pos], order[sel]];
      sel = null;
      swaps++;
      sfx.click();
      if (correct() === 9) {
        solved = true;
        solvedLeft = c.secondsLeft();
        sfx.win();
        c.setScore(final());
        paint();
        c.later(() => c.end(), 800);
        return;
      }
      c.setScore(correct() * 6);
    }
    paint();
  };
  const wrap = h("div", "pz-wrap");
  wrap.append(grid, h("div", "pz-side", `<i class="tape"></i><span class="pz-cap">MODELO</span>`));
  wrap.lastElementChild!.append(peek);
  c.area.append(wrap);
  const final = () => (solved ? 50 + 2 * solvedLeft : correct() * 6);
  paint();
  c.setScore(correct() * 6);
  void swaps;
  return { final };
};

// ---------- 5. Desarme a Bomba ----------
const WIRE = [
  { name: "VERMELHO", color: "#ff4d5e" },
  { name: "AZUL", color: "#3d8bff" },
  { name: "AMARELO", color: "#ffc93c" },
  { name: "VERDE", color: "#3dd68c" },
];
const orderHtml = (o: number[]) => o.map((w) => `<span class="wtag" style="--wc:${WIRE[w].color}">${WIRE[w].name}</span>`).join(" → ");
type Clue = { text: string; ok: (p: number[]) => boolean };
function perms(n: number): number[][] {
  if (n === 1) return [[0]];
  const out: number[][] = [];
  for (const p of perms(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}
const ALL = perms(4);
function makeBomb(rand: () => number): { order: number[]; clues: string[] } {
  const order = ALL[Math.floor(rand() * ALL.length)];
  const pos = (p: number[], w: number) => p.indexOf(w);
  const cands: Clue[] = [];
  for (let a = 0; a < 4; a++) {
    if (pos(order, a) === 0) cands.push({ text: `Corte o ${WIRE[a].name} primeiro.`, ok: (p) => pos(p, a) === 0 });
    if (pos(order, a) === 3) cands.push({ text: `O ${WIRE[a].name} é o último.`, ok: (p) => pos(p, a) === 3 });
    if (pos(order, a) !== 0) cands.push({ text: `O ${WIRE[a].name} NÃO é o primeiro.`, ok: (p) => pos(p, a) !== 0 });
    for (let b = 0; b < 4; b++) {
      if (a === b) continue;
      if (pos(order, a) < pos(order, b)) cands.push({ text: `Corte o ${WIRE[a].name} antes do ${WIRE[b].name}.`, ok: (p) => pos(p, a) < pos(p, b) });
      if (pos(order, a) === pos(order, b) + 1) cands.push({ text: `O ${WIRE[a].name} vem logo depois do ${WIRE[b].name}.`, ok: (p) => pos(p, a) === pos(p, b) + 1 });
    }
  }
  const picked: Clue[] = [];
  let left = ALL;
  for (const c of shuffle(cands, rand)) {
    if (left.length === 1) break;
    const next = left.filter(c.ok);
    if (next.length < left.length) {
      picked.push(c);
      left = next;
    }
  }
  return { order, clues: picked.map((c) => c.text) };
}
const bomba: Game = (c) => {
  let n = 0;
  let defused = 0;
  let allLeft = 0;
  const results: boolean[] = [];
  const orders: number[][] = [];
  const status = h("div", "bb-status");
  const panel = h("div", "bb-device");
  c.area.append(status, panel);
  const paintStatus = () => {
    status.innerHTML = [0, 1, 2].map((i) => `<span class="${i < n ? (results[i] ? "ok" : "boom") : i === n ? "cur" : ""}">${i < n ? (results[i] ? "✓" : "✗") : i + 1}</span>`).join("");
  };
  // Nome do fio vira uma etiqueta na cor dele.
  const tag = (t: string) => WIRE.reduce((acc, w) => acc.replace(new RegExp(`\\b${w.name}\\b`, "g"), `<span class="wtag" style="--wc:${w.color}">${w.name}</span>`), t);
  const next = () => {
    if (n >= 3) {
      allLeft = c.secondsLeft();
      c.setScore(final());
      c.later(() => c.end(), 600);
      return;
    }
    const bomb = makeBomb(c.rand);
    orders[n] = bomb.order;
    const shown = shuffle([0, 1, 2, 3], c.rand);
    let step = 0;
    panel.innerHTML = `<i class="rivet a"></i><i class="rivet b"></i><i class="rivet c"></i><i class="rivet d"></i>`;
    panel.append(h("div", "bb-top", `<span class="bb-led">BOMBA ${n + 1}/3</span><span class="bb-blink"></span>`));
    panel.append(h("div", "bb-screen", `<b>PISTAS</b><ul>${bomb.clues.map((t) => `<li>${tag(t)}</li>`).join("")}</ul>`));
    const wires = h("div", "bb-wires");
    for (const w of shown) {
      const b = h("button", "bb-wire", `<span class="term"></span><span class="ln" style="--wc:${WIRE[w].color}"></span><span class="term"></span><span class="wtag" style="--wc:${WIRE[w].color}">${WIRE[w].name}</span><span class="cut">✂</span>`);
      b.onclick = () => {
        if (b.classList.contains("done") || panel.classList.contains("locked")) return;
        if (bomb.order[step] === w) {
          b.classList.add("done");
          step++;
          sfx.click();
          if (step === 4) {
            defused++;
            results[n] = true;
            n++;
            sfx.win();
            c.setScore(defused * 40);
            panel.classList.add("locked");
            panel.append(h("div", "bb-msg ok", "DESARMADA!"));
            paintStatus();
            c.later(() => { panel.classList.remove("locked"); next(); }, 900);
          }
        } else {
          results[n] = false;
          n++;
          sfx.lose();
          panel.classList.add("locked", "boom");
          panel.append(h("div", "bb-msg", `BOOM!<small>Ordem certa: ${orderHtml(bomb.order)}</small>`));
          paintStatus();
          c.later(() => { panel.classList.remove("locked", "boom"); next(); }, 2600);
        }
      };
      wires.append(b);
    }
    panel.append(wires);
    paintStatus();
  };
  const final = () => defused * 40 + (n >= 3 && defused > 0 ? allLeft : 0);
  next();
  return {
    final,
    answer: () => `<span class="mg-orders">${orders.map((o, k) => `<span><em>${k + 1}${results[k] === true ? " ✓" : results[k] === false ? " ✗" : ""}</em>${orderHtml(o)}</span>`).join("")}</span>`,
  };
};

// ---------- 6. Memória Neon ----------
const PADS = ["#ff4d5e", "#3d8bff", "#ffc93c", "#3dd68c"];
const memoria: Game = (c) => {
  const seq: number[] = [];
  for (let i = 0; i < 40; i++) seq.push(Math.floor(c.rand() * 4));
  let len = 3;
  let input = 0;
  let listening = false;
  let score = 0;
  let failedLen = 0;
  const msg = h("div", "mm-msg", "Preste atenção...");
  const grid = h("div", "mm-grid");
  const pads = PADS.map((col, i) => {
    const b = h("button", "mm-pad", `<b>${"▲●■★"[i]}</b><span>${i + 1}</span>`);
    b.style.setProperty("--mc", col);
    b.onclick = () => press(i);
    grid.append(b);
    return b;
  });
  c.area.append(msg, grid);
  const flash = (i: number, ms: number) => {
    pads[i].classList.add("on");
    sfxPad(i);
    c.later(() => pads[i].classList.remove("on"), ms);
  };
  const sfxPad = (i: number) => (i % 2 ? sfx.select() : sfx.click());
  const show = () => {
    listening = false;
    input = 0;
    msg.textContent = `Sequência de ${len}: preste atenção...`;
    const on = Math.max(260, 520 - len * 25);
    for (let k = 0; k < len; k++) c.later(() => flash(seq[k], on), 700 + k * (on + 160));
    c.later(() => {
      listening = true;
      msg.textContent = "Sua vez!";
    }, 700 + len * (on + 160));
  };
  const press = (i: number) => {
    if (!listening) return;
    flash(i, 200);
    if (seq[input] !== i) {
      listening = false;
      sfx.lose();
      msg.innerHTML = `Errou! A luz certa era <b class="mm-sym" style="--mc:${PADS[seq[input]]}">${"▲●■★"[seq[input]]} ${seq[input] + 1}</b>`;
      failedLen = len;
      grid.classList.add("fail");
      c.later(() => c.end(), 1600);
      return;
    }
    input++;
    if (input === len) {
      listening = false;
      score += 10 * len;
      c.setScore(score);
      sfx.coin();
      msg.textContent = "Boa! Mais uma...";
      len++;
      c.later(show, 600);
    }
  };
  c.onKey((e) => {
    if (e.key >= "1" && e.key <= "4") press(Number(e.key) - 1);
  });
  show();
  return {
    final: () => score,
    answer: () => {
      const n = failedLen || len;
      return `<span class="mg-seq">${seq.slice(0, n).map((v) => `<b class="mm-sym" style="--mc:${PADS[v]}">${"▲●■★"[v]}</b>`).join("")}</span>`;
    },
  };
};

const GAMES: Record<MinigameId, Game> = { fuga, codigo, palavra, puzzle, bomba, memoria };

