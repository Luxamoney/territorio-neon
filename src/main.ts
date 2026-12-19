import "./style.css";
import bankJson from "./data/perguntas_lote4.json";
import {
  Action,
  CARDS,
  MINIGAMES,
  COLS,
  GameState,
  Player,
  PlayerId,
  Question,
  REGION_NAMES,
  REGION_POWERS,
  ROWS,
  ShopItem,
  attackCost,
  canReach,
  cardLimit,
  hiddenOptions,
  itemPrice,
  categories,
  coinsWord,
  currentPlayer,
  stealableTrophies,
  trophiesWord,
  regionOwner,
  trophiesOf,
  trophyPrice,
} from "./rules";
import { avatarSvg, coin, heroSvg, icon, pawnSvg, symbolSvg, trophySvg } from "./hud";
import { ART, artColor } from "./art";
import { sfx } from "./sfx";
import { Session, hostLocal, hostOnline, joinOnline } from "./net";
import { mockState } from "./mock";
import { mountMinigame } from "./minigames";

const bank = (bankJson as { perguntas: Question[] }).perguntas;
const app = document.getElementById("app")!;

let session: (Session & { setActor?: (id: PlayerId) => void }) | null = null;
let isLocal = false;
let isHost = false;
let roomCode = "";
let state: GameState | null = null;
let selectedTile: number | null = null;
let statusMsg = "";
let shopOpen = false;
let localNames: string[] = [];

function myStableId(): string {
  let id = localStorage.getItem("tdc-id");
  if (!id) {
    id = "p-" + Math.random().toString(36).slice(2, 10);
    localStorage.setItem("tdc-id", id);
  }
  return id;
}

function esc(text: string): string {
  const d = document.createElement("div");
  d.textContent = text;
  return d.innerHTML;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, html = ""): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.innerHTML = html;
  return e;
}

function button(label: string, onClick: () => void, opts: { disabled?: boolean; kind?: string; title?: string } = {}) {
  const b = el("button", { class: `btn ${opts.kind ?? ""}` }, label);
  if (opts.disabled) b.setAttribute("disabled", "");
  if (opts.title) b.title = opts.title;
  b.addEventListener("click", onClick);
  return b;
}

// ---------- Tela inicial ----------

const LOGO = `<span class="l1">TERRITÓRIO</span><span class="l2">NEON</span>`;

function avatarBox(p: Player, size = 64): string {
  return `<span class="avatar-box" style="--pc:${p.color};width:${size}px;height:${size}px">${avatarSvg(p.symbol, p.color)}</span>`;
}

// Volta para a tela inicial sem recarregar a página (funciona também dentro do app do Claude).
let leftRoom = false;
function goHome() {
  try { session?.close?.(); } catch { /* conexão já caiu */ }
  session = null;
  state = null;
  isLocal = false;
  isHost = false;
  roomCode = "";
  statusMsg = "";
  selectedTile = null;
  shopOpen = false;
  chatOpen = false;
  chatDraft = "";
  stageKey = "";
  leaveArmed = 0;
  pending = null;
  clearMinigame();
  leftRoom = true;
  document.querySelectorAll(".toast, .duel-intro").forEach((x) => x.remove());
  try { if (location.search) history.replaceState(null, "", location.pathname); } catch { /* página sem histórico */ }
  render();
}

function renderHome() {
  const params = new URLSearchParams(location.search);
  const joinCode = leftRoom ? null : params.get("sala");
  app.innerHTML = "";
  const wrap = el("div", { class: "home-wrap" });
  wrap.append(el("h1", { class: "logo" }, LOGO));
  wrap.append(el("div", { class: "home-heroes" }, ["▲", "●", "■", "★"].map((sym, i) => heroSvg(sym, "", "feliz", i > 1)).join("")));
  wrap.append(el("p", { class: "tag" }, "Conquiste a cidade, responda rápido e zoe os amigos."));
  const box = el("div", { class: "home panel" });
  const name = el("input", { placeholder: "Seu nome", maxlength: "16", class: "input" }) as HTMLInputElement;
  name.value = localStorage.getItem("tdc-name") ?? "";
  box.append(name);
  const getName = () => {
    const n = name.value.trim() || "Jogador";
    localStorage.setItem("tdc-name", n);
    return n;
  };
  if (joinCode) {
    box.append(button(`Entrar na sala ${esc(joinCode)}`, () => {
      roomCode = joinCode;
      start(joinOnline(myStableId(), getName(), joinCode));
    }, { kind: "primary big" }));
  } else {
    box.append(button("Criar sala", () => {
      roomCode = Math.random().toString(36).slice(2, 7).toUpperCase();
      isHost = true;
      start(hostOnline(bank, myStableId(), getName(), roomCode));
    }, { kind: "primary big" }));
    box.append(el("div", { class: "divider" }, "ou entre com um código"));
    const codeRow = el("div", { class: "linkrow" });
    const code = el("input", { placeholder: "ABCDE", maxlength: "5", class: "input" }) as HTMLInputElement;
    codeRow.append(code);
    codeRow.append(button("Entrar", () => {
      const c = code.value.trim().toUpperCase();
      if (!c) return;
      roomCode = c;
      start(joinOnline(myStableId(), getName(), c));
    }, { kind: "gold" }));
    box.append(codeRow);
  }
  box.append(el("div", { class: "divider" }, "testar num PC só, revezando"));
  const local = el("div", { class: "local" });
  for (const n of [2, 3, 4]) {
    local.append(button(`${n} jogadores`, () => {
      isLocal = true;
      isHost = true;
      localNames = ["Victor", "Neo", "Pixel", "Zica"].slice(0, n);
      start(hostLocal(bank, localNames));
    }, { kind: "dark" }));
  }
  box.append(local);
  wrap.append(box);
  app.append(wrap);
}

function start(s: Session) {
  session = s;
  s.onStatus((m) => {
    if (session !== s) return;
    statusMsg = m;
    render();
  });
  s.onState((st) => {
    if (session !== s) return;
    playSounds(state, st);
    if (st.toast && st.toast.n !== state?.toast?.n && state) showToast(st);
    state = st;
    if (isLocal && session?.setActor) autoActor(st);
    render();
  });
  render();
}

// Sons a partir da mudança de estado (vale para todos os PCs, inclusive quem só assiste).
function playSounds(prev: GameState | null, st: GameState) {
  if (!prev) return;
  const k = st.phase.kind;
  if (k !== prev.phase.kind) {
    if (k === "occupyQuestion") sfx.question();
    else if (k === "occupyPick") sfx.select();
    else if (k === "minigame") sfx.round();
    else if (k === "pickCategory") sfx.duel();
    else if (k === "duel" && prev.phase.kind === "pickCategory") sfx.question();
    else if (k === "gameOver") sfx.fanfare();
    else if (k === "result") {
      const m = st.phase.kind === "result" ? st.phase.message : "";
      if (/conquistou|tomou|defendeu/.test(m)) sfx.win();
      else if (/errou|perdeu/.test(m)) sfx.lose();
    }
  }
  if (st.round > prev.round && k !== "gameOver") setTimeout(sfx.round, 500);
  const me = session?.myId;
  const coinUp = st.players.some((p) => (isLocal || p.id === me) && p.coins > (prev.players.find((x) => x.id === p.id)?.coins ?? 0));
  if (coinUp) setTimeout(sfx.coin, 450);
  const trophyUp = st.players.some((p) => trophiesOf(st, p.id) > trophiesOf(prev, p.id));
  if (trophyUp) setTimeout(sfx.trophy, 700);
}

// Tique-taque nos últimos 5 segundos de cada pergunta.
let lastTick = -1;
setInterval(() => {
  const ph = state?.phase;
  if (!ph || (ph.kind !== "occupyQuestion" && ph.kind !== "duel")) return;
  const left = Math.ceil((ph.deadline - Date.now()) / 1000);
  if (left <= 5 && left > 0 && left !== lastTick) sfx.tick();
  lastTick = left;
}, 200);

document.addEventListener("click", (e) => {
  const t = e.target as HTMLElement;
  if (t.closest(".btn:not([disabled])")) sfx.click();
}, true);

const muteBtn = document.createElement("button");
muteBtn.className = "mute";
const paintMute = () => (muteBtn.textContent = sfx.isMuted() ? "🔇" : "🔊");
paintMute();
muteBtn.title = "Ligar/desligar sons";
muteBtn.addEventListener("click", () => { sfx.toggle(); paintMute(); });
document.body.append(muteBtn);

// No modo local, quem age é quem a fase pede.
function autoActor(st: GameState) {
  const ph = st.phase;
  if (ph.kind === "turn") session!.setActor!(currentPlayer(st)!);
  else if (ph.kind === "pickCategory") session!.setActor!(ph.defender);
  else if (ph.kind === "occupyPick") session!.setActor!(ph.player);
}

// ---------- Renderização principal ----------

function render() {
  if (!session) {
    clearMinigame();
    return renderHome();
  }
  keepChatFocus(() => {
    if (!state || state.phase.kind === "lobby") renderLobby();
    else renderGame(state);
  });
  if (state) syncMinigame(state);
}

// ---------- Chat da sala ----------
let chatDraft = "";
let chatOpen = false;
let chatSeen = 0;
const QUICK = ["GG!", "kkkkk", "Bora!", "Vou te pegar 😈", "Sorte...", "Pera aí!"];

function sendChat(text: string) {
  const t = text.trim();
  if (!t || !session) return;
  session.send({ type: "chat", text: t });
}

function chatPanel(st: GameState, cls: string): HTMLElement {
  const box = el("div", { class: `chat panel ${cls}` });
  box.append(el("h4", {}, `${icon("chat", 18)} Chat da sala`));
  const list = el("div", { class: "chat-list" });
  const lines = st.chat ?? [];
  if (!lines.length) list.append(el("p", { class: "chat-empty" }, "Ninguém falou nada ainda. Manda um oi!"));
  for (const c of lines.slice(-40)) {
    const p = playerById(st, c.from);
    const mine = c.from === session?.myId && !isLocal;
    list.append(el("div", { class: `msg ${mine ? "mine" : ""}`, style: `--pc:${p?.color ?? "#8899bb"}` }, `${p ? avatarBox(p, 30) : ""}<div><b>${esc(p?.name ?? "?")}</b><span>${esc(c.text)}</span></div>`));
  }
  box.append(list);
  const quick = el("div", { class: "chat-quick" });
  for (const q of QUICK) quick.append(button(esc(q), () => sendChat(q), { kind: "small" }));
  box.append(quick);
  const form = el("form", { class: "chat-form" });
  const input = el("input", { class: "input chat-input", placeholder: "Mensagem…", title: isLocal ? "No modo local, a mensagem sai como quem está na vez" : "", maxlength: "140", autocomplete: "off" }) as HTMLInputElement;
  input.value = chatDraft;
  input.addEventListener("input", () => (chatDraft = input.value));
  input.addEventListener("keydown", (e) => e.stopPropagation());
  form.append(input);
  form.append(button("Enviar", () => {}, { kind: "green small" }));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    sendChat(input.value);
    chatDraft = "";
    input.value = "";
    input.focus();
  });
  box.append(form);
  requestAnimationFrame(() => (list.scrollTop = list.scrollHeight));
  return box;
}

// Pede confirmação na própria página (sem caixa do navegador): segundo clique confirma.
let leaveArmed = 0;
function confirmLeave(): boolean {
  if (Date.now() - leaveArmed < 4000) return true;
  leaveArmed = Date.now();
  statusMsg = isHost ? "Clique de novo em Voltar para fechar a sala (os amigos saem também)." : "Clique de novo em Voltar para sair da sala.";
  render();
  return false;
}

// Mantém o que a pessoa está digitando quando a tela é redesenhada.
function keepChatFocus(fn: () => void) {
  const a = document.activeElement as HTMLInputElement | null;
  const focused = !!a?.classList?.contains("chat-input");
  const pos = focused ? a!.selectionStart : null;
  fn();
  if (focused) {
    const i = document.querySelector<HTMLInputElement>(".chat-input");
    if (i) {
      i.focus();
      if (pos != null) i.setSelectionRange(pos, pos);
    }
  }
}

function renderLobby() {
  app.innerHTML = "";
  const st = state;
  const wrap = el("div", { class: "lobby-wrap" });
  wrap.append(el("h1", { class: "logo small" }, LOGO));
  const room = el("div", { class: "lobby panel" });
  room.append(el("div", { class: "ribbon", style: "--rc:#8b55f0" }, "Sala de espera"));
  if (statusMsg) room.append(el("p", { class: "muted" }, esc(statusMsg)));
  if (isHost && !isLocal) {
    const link = `${location.origin}${location.pathname}?sala=${roomCode}`;
    room.append(el("p", { class: "code" }, `Código da sala <b>${roomCode}</b>`));
    const row = el("div", { class: "linkrow" });
    row.append(el("code", {}, esc(link)));
    row.append(button(`${icon("copy", 18)} Copiar link`, () => navigator.clipboard.writeText(link), { kind: "gold" }));
    room.append(row);
  }
  const seats = el("div", { class: "seats" });
  const players = st?.players ?? [];
  for (let i = 0; i < 4; i++) {
    const p = players[i];
    if (p) {
      const me = p.id === session?.myId && !isLocal;
      seats.append(el("div", { class: `seat-card filled ${me ? "me" : ""}`, style: `--pc:${p.color}` }, `<div class="ring"></div>${heroSvg(p.symbol, p.color, "feliz")}<b>${esc(p.name)}</b><small>${me ? "você" : i === 0 && !isLocal ? "anfitrião" : "pronto!"}</small>`));
    } else {
      seats.append(el("div", { class: "seat-card empty" }, `<div class="ring"></div><span class="q">?</span><b>Vaga livre</b><small>esperando amigo...</small>`));
    }
  }
  room.append(seats);
  if (isHost) {
    const n = players.length;
    room.append(button(n < 2 ? "Esperando pelo menos 2 jogadores..." : "Começar partida!", () => session!.send({ type: "start" }), { kind: "green big", disabled: n < 2 }));
  } else {
    room.append(el("p", { class: "waiting" }, "Esperando o anfitrião começar..."));
  }
  room.append(button(`← Voltar ao início`, () => {
    if (!isLocal && (state?.players.length ?? 0) > 1 && !confirmLeave()) return;
    goHome();
  }, { kind: "dark", title: isHost && !isLocal ? "Fecha a sala para todos" : "Sai da sala" }));
  const cols = el("div", { class: "lobby-cols" });
  cols.append(room);
  if (st) cols.append(chatPanel(st, "lobby-chat"));
  wrap.append(cols);
  app.append(wrap);
}

function playerById(st: GameState, id: PlayerId | null | undefined): Player | undefined {
  return st.players.find((p) => p.id === id);
}

function tilesOf(st: GameState, id: PlayerId): number {
  return st.tiles.filter((t) => t.owner === id).length;
}

/** Colocação atual: mais troféus, depois mais terrenos. */
function places(st: GameState): Map<PlayerId, number> {
  const score = (id: PlayerId) => trophiesOf(st, id) * 100 + tilesOf(st, id);
  const sorted = [...st.players].sort((a, b) => score(b.id) - score(a.id));
  // Empatados dividem a mesma colocação (no começo, todos ficam em 1º).
  const out = new Map<PlayerId, number>();
  sorted.forEach((p, i) => out.set(p.id, i > 0 && score(p.id) === score(sorted[i - 1].id) ? out.get(sorted[i - 1].id)! : i + 1));
  return out;
}

// Aviso rápido quando alguém usa uma carta (com o nome da vítima em destaque).
function showToast(st: GameState) {
  const t = st.toast!;
  const victimHit = t.victims?.some((v) => isLocal || v === session?.myId);
  const from = playerById(st, t.from);
  const box = el("div", { class: `toast ${victimHit ? "hit" : ""}`, style: from ? `--pc:${from.color}` : "" });
  box.innerHTML = `${from ? avatarBox(from, 46) : ""}<span>${esc(t.text)}</span>`;
  document.querySelectorAll(".toast").forEach((x) => x.remove());
  document.body.append(box);
  if (victimHit && !t.victims?.includes(t.from ?? "")) setTimeout(sfx.lose, 150);
  setTimeout(() => box.classList.add("bye"), 3600);
  setTimeout(() => box.remove(), 4100);
}

const crownImg = (w = 40) => `<img class="crown" src="${ART.crown}" width="${w}" alt="" draggable="false">`;
const CROWN_STICKER = crownImg(40);

function renderGame(st: GameState) {
  app.innerHTML = "";
  const me = session!.myId;
  const turnOf = currentPlayer(st);
  const layout = el("div", { class: "game" });

  const top = el("div", { class: `top p${st.players.length}` });
  const place = places(st);
  const cards = st.players.map((p) => {
    const active = p.id === turnOf && st.phase.kind === "turn";
    const c = el("div", { class: `pcard c-${artColor(p.symbol)} ${active ? "active" : ""} ${p.connected ? "" : "offline"}`, style: `--pc:${p.color}` });
    const pos = place.get(p.id)!;
    if (pos === 1 && trophiesOf(st, p.id) > 0) c.append(el("span", { class: "sticker", style: "top:-18px;left:26px;transform:rotate(-12deg)" }, CROWN_STICKER));
    c.innerHTML += `${avatarBox(p, 62)}<div class="info"><div class="row1"><span class="pname">${esc(p.name)}</span><span class="place">${pos}º</span></div>
      <div class="stats"><span title="Troféus">${trophySvg(20)}${trophiesOf(st, p.id)}</span><span title="Moedas">${coin()}${p.coins}</span><span title="Terrenos">${symbolSvg(p.symbol, "#fff", 16)}${tilesOf(st, p.id)}</span></div></div>`;
    if (p.id === me && !isLocal) c.append(el("span", { class: "you" }, "VOCÊ"));
    if (active) c.append(el("span", { class: "turn" }, "na vez!"));
    return c;
  });
  const round = el("div", { class: "round" });
  round.innerHTML = `<span class="lbl">RODADA</span><b>${st.round} / ${st.settings.rounds}</b>${st.round >= st.settings.rounds - 2 ? `<span class="final-tag">RETA FINAL!</span>` : ""}`;
  const half = Math.ceil(cards.length / 2);
  top.append(...cards.slice(0, half), round, ...cards.slice(half));
  layout.append(top);

  const boardwrap = el("div", { class: "boardwrap" });
  boardwrap.append(renderMap(st, me, turnOf));
  boardwrap.append(renderHand(st, me));
  layout.append(boardwrap);
  layout.append(renderSide(st, me, turnOf));
  app.append(layout);

  // Chat flutuante durante a partida.
  const lines = st.chat ?? [];
  const lastN = lines[lines.length - 1]?.n ?? 0;
  if (chatOpen) chatSeen = lastN;
  const unread = lines.filter((c) => c.n > chatSeen && c.from !== me).length;
  const hideFab = st.phase.kind === "gameOver" || (shopOpen && st.phase.kind === "turn");
  const fab = button(`${icon("chat", 26)}${unread ? `<span class="badge">${unread}</span>` : ""}`, () => { chatOpen = !chatOpen; render(); }, { kind: "chat-fab", title: "Chat da sala" });
  if (!hideFab) app.append(fab);
  if (chatOpen && !hideFab) app.append(chatPanel(st, "game-chat"));

  const overlay = renderOverlay(st, me);
  if (overlay) {
    // Só anima a entrada quando a fase muda; responder não faz a tela piscar.
    const ph = st.phase as { kind: string; question?: Question };
    const key = `${ph.kind}-${st.round}-${st.turnIndex}-${ph.question?.id ?? ""}-${shopOpen}`;
    if (overlay.classList.contains("stage") && key === stageKey) overlay.classList.add("still");
    if (overlay.classList.contains("overlay") && key === stageKey) overlay.classList.add("still");
    stageKey = key;
    if (isLocal) overlay.classList.add("local");
    app.append(overlay);
  } else stageKey = "";
  if (pending && st.phase.kind === "turn") app.append(pendingBox());
}
let stageKey = "";

// Cor de cada distrito (anel fininho nos hexágonos livres e legenda).
const REGION_COLORS = ["#3fd8ff", "#a66bff", "#3ee07f", "#ff4fa3", "#ffb020", "#6f8cff"];
const START_TILES = [0, COLS - 1, COLS * (ROWS - 1), COLS * ROWS - 1];

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Rachaduras, escombros e fumaça por cima do prédio do terreno. */
function damageSvg(cx: number, cy: number, lvl: number, seed: number): string {
  const r = seeded(seed * 97 + lvl);
  const by = cy - 18;
  let out = `<g class="dmg l${Math.min(3, lvl)}" pointer-events="none">`;
  const cracks = lvl >= 2 ? 3 : 2;
  for (let i = 0; i < cracks; i++) {
    let x = cx - 16 + r() * 32;
    let y = by - 22 + r() * 10;
    let d = `M${x.toFixed(1)},${y.toFixed(1)}`;
    for (let k = 0; k < 4; k++) {
      x += -8 + r() * 16;
      y += 7 + r() * 6;
      d += ` L${x.toFixed(1)},${y.toFixed(1)}`;
    }
    out += `<path d="${d}" fill="none" stroke="#05070c" stroke-width="4.5" stroke-linejoin="round" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#ffb347" stroke-width="1.8" stroke-linejoin="round" filter="url(#glow)"/>`;
  }
  if (lvl >= 2) {
    // Telhado arrancado e escombros no chão.
    out += `<polygon points="${cx - 20},${by - 26} ${cx - 6},${by - 36} ${cx + 2},${by - 24} ${cx + 12},${by - 34} ${cx + 22},${by - 22} ${cx + 18},${by - 14} ${cx - 16},${by - 12}" fill="#1a1d26" stroke="#ff8a1f" stroke-width="1.5" opacity=".92"/>`;
    for (let i = 0; i < 6; i++) {
      const x = cx - 30 + r() * 60;
      const y = cy - 4 + r() * 14;
      out += `<polygon points="${x.toFixed(1)},${y.toFixed(1)} ${(x + 6 + r() * 5).toFixed(1)},${(y + 1).toFixed(1)} ${(x + 3).toFixed(1)},${(y - 6 - r() * 4).toFixed(1)}" fill="#3a3f4c" stroke="#05070c" stroke-width="1.2"/>`;
    }
    out += `<circle cx="${cx - 8}" cy="${by - 4}" r="5" fill="#ff3355" class="spark" filter="url(#glow)"/>`;
  }
  if (lvl >= 3) {
    for (let i = 0; i < 3; i++) out += `<circle class="smoke s${i}" cx="${cx - 8 + i * 8}" cy="${by - 34}" r="${11 + i * 3}" fill="#8a909c"/>`;
  }
  return out + `</g>`;
}

/** Prédio em perspectiva com janelas acesas e letreiro. */

function renderMap(st: GameState, me: PlayerId, turnOf: PlayerId | undefined): HTMLElement {
  // Geometria tirada das peças da IA (tile-*.webp, 280x300): centro do tampo em (147,194),
  // tampo externo com raio ~122 px e achatamento 0,565; friso neon com raio ~102 px e achatamento 0,59.
  const R = 62;
  // TILT estica as peças na vertical: câmera mais de cima (tampo menos achatado).
  const TILT = 1.3;
  const SQ = 0.565 * TILT;
  const S = R / 125;
  const W = Math.sqrt(3) * R;
  const ox = W / 2 + 30;
  const oy = 194 * S * TILT + 50;
  const totalW = COLS * W + W / 2 + 60;
  const totalH = oy + (ROWS - 1) * 1.5 * R * SQ + 106 * S * TILT + 20;
  const wrap = el("div", { class: "board" });
  const myTurn = st.phase.kind === "turn" && turnOf === me;
  const meP = playerById(st, me);

  const RIM = 102 * S;
  const hexPts = (cx: number, cy: number, r: number, sq = 0.59 * TILT) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 180) * (60 * i - 90);
      return [cx + r * Math.cos(a), cy + r * Math.sin(a) * sq];
    });
  const poly = (pts: number[][]) => pts.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");

  // Peão de cada jogador fica na base dele (ou no primeiro terreno que ainda tiver).
  const pawnAt = new Map<number, Player>();
  st.players.forEach((p) => {
    const base = START_TILES.find((c) => st.tiles[c]?.owner === p.id);
    const t = base != null ? st.tiles[base] : st.tiles.find((x) => x.owner === p.id);
    if (t) pawnAt.set(t.id, p);
  });

  let svg = `<svg class="map" viewBox="0 0 ${totalW.toFixed(0)} ${totalH.toFixed(0)}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="bigglow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
    <linearGradient id="plate" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4252"/><stop offset="1" stop-color="#262c38"/></linearGradient>
    <pattern id="carbon" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="4" height="8" fill="#ffffff" opacity=".025"/></pattern>
  </defs>
  <ellipse cx="${totalW / 2}" cy="${totalH / 2 + 30}" rx="${totalW * 0.5}" ry="${totalH * 0.4}" fill="#2a6bc0" opacity=".28" filter="url(#soft)"/>`;

  const order = [...st.tiles].sort((a, b) => a.row - b.row || a.col - b.col);
  let markerSvg = "";
  for (const t of order) {
    const cx = ox + t.col * W + (t.row % 2 ? W / 2 : 0);
    const cy = oy + t.row * 1.5 * R * SQ;
    const owner = playerById(st, t.owner);
    const sel = selectedTile === t.id;
    const reachable = !!(myTurn && meP && canReach(st, meP, t) && t.owner !== me);
    const regionC = REGION_COLORS[t.region];
    const pawn = pawnAt.get(t.id);
    const art = owner ? `tile-${artColor(owner.symbol)}-${t.wall ? "tower" : "house"}` : t.id % 3 ? "tile-neutral" : "tile-neutral2";

    let g = `<g class="tile ${sel ? "selected" : ""}" data-id="${t.id}"><g class="lift">`;
    g += `<image href="${ART[art]}" x="${(cx - 147 * S).toFixed(1)}" y="${(cy - 194 * S * TILT).toFixed(1)}" width="${(280 * S).toFixed(1)}" height="${(300 * S * TILT).toFixed(1)}" preserveAspectRatio="none"/>`;
    g += `<polygon class="hit" points="${poly(hexPts(cx, cy, R * 0.98, SQ))}" fill="transparent"/>`;
    if (!owner) g += `<polygon points="${poly(hexPts(cx, cy, RIM * 0.72))}" fill="${regionC}" fill-opacity=".10" stroke="${regionC}" stroke-opacity=".55" stroke-width="1.6"/>`;
    if (reachable) g += `<polygon class="reach" points="${poly(hexPts(cx, cy, RIM * 0.86))}" fill="rgba(63,216,255,.14)" stroke="#bff3ff" stroke-width="2.5" stroke-dasharray="7 5"/>`;
    if (sel) g += `<polygon points="${poly(hexPts(cx, cy, RIM * 1.12))}" fill="none" stroke="#fff" stroke-width="3.5" filter="url(#glow)"/>`;
    if (pawn) g += pawnSvg(pawn.symbol, pawn.color, owner ? cx + 18 : cx, cy + 12, 64);

    const firstOfRegion = st.tiles.find((x2) => x2.region === t.region)!.id === t.id;
    if (firstOfRegion && regionOwner(st, t.region)) {
      g += `<g class="holo"><path d="M${cx - 18},${cy - 30} L${cx - 8},${cy - 70} L${cx + 8},${cy - 70} L${cx + 18},${cy - 30}Z" fill="#ffcb2e" opacity=".14"/><image href="${ART.trophy}" x="${cx - 24}" y="${cy - 118}" width="48" height="48" filter="url(#bigglow)"/></g>`;
    }
    // Prédio avariado (pedido do Victor, 19/12): 1 defesa rachado, 2 quebrado, 3+ pegando fumaça.
    const dmg = owner ? Math.max(t.defesas ?? 0, (t.hitRound ?? 0) >= st.round - 1 && t.hitRound ? 1 : 0) : 0;
    if (dmg) g += damageSvg(cx, cy, dmg, t.id);
    const badges = [t.wall ? "wall" : "", t.shield ? "shield" : ""].filter(Boolean);
    badges.forEach((b, i) => {
      const bx = cx - 30 + i * 24;
      const by = cy - 4;
      g += `<circle cx="${bx}" cy="${by}" r="12" fill="#14223b" stroke="#3fd8ff" stroke-width="2"/><g transform="translate(${bx - 8},${by - 8})" style="color:#bff3ff">${icon(b, 16)}</g>`;
    });
    if (owner && t.defesas) {
      const bx = cx + 30;
      const by = cy - 4;
      g += `<g class="defs"><title>${t.defesas} ${t.defesas === 1 ? "defesa" : "defesas"} (2ª, 4ª e 6ª dão troféu ao dono; tomar com 3+ dá troféu a quem tomar)</title><circle cx="${bx}" cy="${by}" r="12" fill="#3a1420" stroke="#ff8a1f" stroke-width="2"/><text x="${bx}" y="${by + 5}" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="15" fill="#ffd27a">${t.defesas}</text></g>`;
    }
    if (sel) markerSvg = `<g class="marker" pointer-events="none"><path d="M${cx - 15},${cy - 92} h30 l-15,22z" fill="#ffcb2e" stroke="#8a5a00" stroke-width="2.5" stroke-linejoin="round" filter="url(#glow)"/></g>`;
    g += `</g></g>`;
    svg += g;
  }
  // Seta do terreno escolhido por cima de tudo, para não parecer que aponta o vizinho de trás.
  svg += markerSvg;
  svg += `</svg>`;
  wrap.innerHTML = svg;
  wrap.querySelectorAll<SVGGElement>(".tile").forEach((g) => {
    g.addEventListener("click", () => {
      const id = Number(g.dataset.id);
      selectedTile = selectedTile === id ? null : id;
      sfx.select();
      render();
    });
  });
  const legend = el("div", { class: "legend" });
  REGION_NAMES.forEach((n, i) => {
    const o = playerById(st, regionOwner(st, i));
    const pw = REGION_POWERS[i];
    legend.append(el("span", { class: o ? "owned" : "", style: o ? `border-color:${o.color}` : "", title: `${pw.name}: ${pw.text}` }, `<i style="background:${REGION_COLORS[i]}"></i>${esc(n)} <em class="pw">${icon("bolt", 12)}${esc(pw.name)}</em>${o ? ` ${trophySvg(16)}${symbolSvg(o.symbol, o.color, 14)}` : ""}`));
  });
  wrap.append(legend);
  return wrap;
}

const CARD_LOOK: Record<string, { color: string; art: string }> = {
  escudo: { color: "#2fc8ff", art: "shield" },
  maoLeve: { color: "#a66bff", art: "coin" },
  cartografo: { color: "#3ee07f", art: "flag" },
  bomba: { color: "#ff8a1f", art: "bolt" },
  ladrao: { color: "#e2364a", art: "trophy" },
  chantagem: { color: "#2fd6c8", art: "coin" },
  dica: { color: "#3fd8ff", art: "💡" },
  seguro: { color: "#3ee07f", art: "🛟" },
  overclock: { color: "#ff4fa3", art: "⚡" },
  sabotagem: { color: "#ff8a1f", art: "🧨" },
  imposto: { color: "#ffcb2e", art: "🧾" },
  hackerLoja: { color: "#a66bff", art: "🛒" },
};
// Cartas sem arte da IA ganham uma arte provisória: degradê na cor da carta + ícone.
const fallbackArt = new Map<string, string>();
function cardImg(id: string): string {
  const real = ART["card-" + id];
  if (real) return real;
  if (!fallbackArt.has(id)) {
    const look = CARD_LOOK[id] ?? { color: "#19b8c9", art: "🃏" };
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 420"><defs><radialGradient id="g" cx=".5" cy=".38" r=".75"><stop offset="0" stop-color="${look.color}"/><stop offset=".55" stop-color="#1b2440"/><stop offset="1" stop-color="#0b1020"/></radialGradient></defs><rect x="6" y="6" width="288" height="408" rx="28" fill="url(#g)" stroke="${look.color}" stroke-width="8"/><rect x="26" y="26" width="248" height="368" rx="18" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="3" stroke-dasharray="10 8"/><text x="150" y="215" text-anchor="middle" font-size="130">${look.art}</text></svg>`;
    fallbackArt.set(id, `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`);
  }
  return fallbackArt.get(id)!;
}

function priceTag(n: number): string {
  return `<span class="price">${coin()}${n}</span>`;
}

function renderHand(st: GameState, me: PlayerId): HTMLElement {
  const fan = el("div", { class: "hand-fan" });
  const meP = playerById(st, me);
  if (!meP) return fan;
  const set = st.settings;
  const myTurn = st.phase.kind === "turn" && currentPlayer(st) === me;
  const tile = selectedTile != null ? st.tiles[selectedTile] : null;
  const n = meP.hand.length + 1;
  const items: HTMLElement[] = [];
  meP.hand.forEach((cid, i) => {
    const card = CARDS[cid];
    const look = CARD_LOOK[cid] ?? { color: "#19b8c9", art: "cards" };
    const c = el("div", { class: "card", style: `--cc:${look.color};--art:url("${cardImg(cid)}")` });
    c.append(el("b", {}, esc(card.name)));
    c.title = `${card.name}: ${card.text}`;
    c.append(el("span", { class: "ctext" }, esc(card.text)));
    const r = el("div", { class: "row" });
    const off = !myTurn || meP.cardsPlayed >= cardLimit(st, meP);
    if (card.target === "ownTile") {
      const ok = tile && tile.owner === me && !tile.shield;
      r.append(button("Usar", () => act({ type: "playCard", index: i, tile: tile!.id }), { kind: "small green", disabled: off || !ok, title: "Selecione um terreno seu" }));
    } else if (card.target === "enemyTile") {
      const ok = tile && tile.owner && tile.owner !== me && (tile.wall || tile.shield);
      r.append(button("Usar", () => act({ type: "playCard", index: i, tile: tile!.id }), { kind: "small green", disabled: off || !ok, title: "Selecione no mapa um terreno inimigo com muralha ou escudo" }));
    } else if (card.target === "player") {
      for (const p of st.players.filter((x) => x.id !== me)) {
        const noTrophy = cid === "ladrao" && stealableTrophies(p) < 1;
        r.append(button(esc(p.name), () => act({ type: "playCard", index: i, player: p.id }), { kind: "small", disabled: off || noTrophy, title: noTrophy ? "Sem troféu comprado ou roubado (troféu de distrito não pode ser roubado)" : off ? "Só na sua vez (limite de cartas por turno)" : "" }));
      }
    } else {
      const already = (cid === "dica" && meP.hint) || (cid === "seguro" && meP.insured) || (cid === "overclock" && meP.overclock);
      r.append(button("Usar", () => act({ type: "playCard", index: i }), { kind: "small green", disabled: off || already, title: already ? "Já está ativo" : "" }));
    }
    r.append(button(`+${set.cardSellPrice}`, () => act({ type: "sellCard", index: i }), { kind: "small gold", disabled: !myTurn, title: "Vender carta" }));
    c.append(r);
    items.push(c);
  });
  const buy = el("div", { class: "card buy" });
  buy.append(el("div", {}, `${icon("cards", 30)}`));
  buy.append(el("span", {}, `Cartas ${meP.hand.length}/${set.handLimit}`));
  buy.append(button("Ir à loja", () => { shopOpen = true; render(); }, { kind: "purple small", disabled: !myTurn }));
  items.push(buy);
  items.forEach((c, i) => {
    const mid = (n - 1) / 2;
    const rot = (i - mid) * 7;
    const drop = Math.abs(i - mid) * Math.abs(i - mid) * 6;
    c.style.transform = `rotate(${rot}deg) translateY(${drop}px)`;
    c.style.zIndex = String(i + 1);
    fan.append(c);
  });
  return fan;
}

function renderSide(st: GameState, me: PlayerId, turnOf: PlayerId | undefined): HTMLElement {
  const side = el("div", { class: "side" });
  const meP = playerById(st, me);
  const myTurn = st.phase.kind === "turn" && turnOf === me;
  const tp = playerById(st, turnOf);
  const actions = el("div", { class: "actions panel", style: tp && st.phase.kind === "turn" ? `--pc:${tp.color}` : "" });
  const head = el("div", { class: "head" });
  if (st.phase.kind !== "turn") head.innerHTML = `<h3>Desafio rolando!</h3><p>Todo mundo de olho na pergunta.</p>`;
  else if (myTurn) head.innerHTML = `<h3>Sua vez, ${esc(tp?.name ?? "")}!</h3><p>Escolha 1 ação. Cartas não gastam a ação (exceto Ladrão de Troféu).</p>`;
  else head.innerHTML = `<h3>Vez de ${esc(tp?.name ?? "")}</h3><p>Se ele conquistar um terreno livre, todos respondem e os mais rápidos ganham moedas!</p>`;
  actions.append(head);
  const body = el("div", { class: "body" });
  actions.append(body);
  if (myTurn && meP) {
    const set = st.settings;
    const tile = selectedTile != null ? st.tiles[selectedTile] : null;
    if (!tile) body.append(el("p", { class: "hint" }, "Clique num hexágono do mapa. Os tracejados são os que você alcança."));
    if (tile) {
      const owner = playerById(st, tile.owner);
      const c = owner ? owner.color : REGION_COLORS[tile.region];
      const info = el("div", { class: "tileinfo" });
      info.innerHTML = `<span class="sw" style="background:${c}">${owner ? symbolSvg(owner.symbol, "#fff", 20) : ""}</span><span><b>${esc(REGION_NAMES[tile.region])}</b><small>${owner ? (owner.id === me ? "Terreno seu" : `Terreno de ${esc(owner.name)}`) : "Terreno livre"}</small></span>`;
      body.append(info);
      const pw = REGION_POWERS[tile.region];
      const lord = playerById(st, regionOwner(st, tile.region));
      body.append(el("div", { class: "power" }, `<b>${icon("bolt", 16)} Poder do distrito: ${esc(pw.name)}</b><small>${esc(pw.text)}</small><small class="who">${lord ? `Ativo para ${esc(lord.name)}` : "Domine os 4 terrenos do distrito para ativar"}</small>`));
      const reach = canReach(st, meP, tile);
      if (!tile.owner) {
        body.append(button(`${icon("flag", 22)}<span>Conquistar<span class="sub">grátis: escolha 1 de 3 temas; só você leva</span></span>`, () => confirmAct({ type: "occupy", tile: tile.id }, `Conquistar o terreno livre em ${REGION_NAMES[tile.region]}`), { kind: "green wide", disabled: !reach }));
      } else if (tile.owner !== me) {
        const locked = st.round < set.attackFromRound;
        const cost = attackCost(st, tile);
        const why = locked ? `ataques a partir da rodada ${set.attackFromRound}` : !reach ? "longe demais" : meP.coins < cost ? `faltam ${coinsWord(cost - meP.coins)}` : tile.shield ? "tem escudo: o ataque será anulado" : tile.defesas >= 3 ? `fortaleza com ${tile.defesas} defesas: tomar vale +1 troféu!` : "duelo 1x1, empate é da defesa";
        body.append(button(`${icon("swords", 22)}<span>Atacar<span class="sub">${why}</span></span>${priceTag(cost)}`, () => confirmAct({ type: "attack", tile: tile.id }, `Atacar o terreno de ${owner!.name} em ${REGION_NAMES[tile.region]} (${coinsWord(cost)})`), { kind: "danger wide", disabled: locked || !reach || meP.coins < cost }));
      } else {
        const why = tile.wall ? "já tem muralha" : meP.coins < set.wallCost ? `faltam ${coinsWord(set.wallCost - meP.coins)}` : "o próximo ataque vira melhor de 3; a muralha cai depois";
        body.append(button(`${icon("wall", 22)}<span>Fortificar<span class="sub">${why}</span></span>${priceTag(set.wallCost)}`, () => act({ type: "fortify", tile: tile.id }), { kind: "primary wide", disabled: tile.wall || meP.coins < set.wallCost }));
      }
      if (!reach && tile.owner !== me) body.append(el("p", { class: "hint" }, "Longe demais: precisa encostar num terreno seu."));
    }
    const row = el("div", { class: "btnrow" });
    row.append(button(`${icon("cards", 20)} Loja`, () => { shopOpen = true; render(); }, { kind: "purple" }));
    row.append(button("Passar a vez", () => act({ type: "pass" }), { kind: "dark" }));
    body.append(row);
  } else if (st.phase.kind === "turn") {
    body.append(el("p", { class: "hint" }, "Enquanto isso, planeje: suas cartas estão aí embaixo."));
  }
  side.append(actions);

  const log = el("div", { class: "log panel" });
  log.append(el("h4", {}, "Últimas jogadas"));
  for (const line of [...st.log].reverse().slice(0, 6)) log.append(el("div", {}, esc(line)));
  side.append(log);
  return side;
}

function act(a: Parameters<Session["send"]>[0]) {
  if (a.type !== "buyCard" && a.type !== "sellCard" && a.type !== "playCard") selectedTile = null;
  session!.send(a);
}

// Pedido do Victor (19/12): depois de clicar em atacar/conquistar, 10 s para cancelar; se ninguém mexer, confirma sozinho.
const CONFIRM_SECONDS = 10;
let pending: { action: Action; label: string; until: number; key: string } | null = null;
function confirmAct(a: Action, label: string) {
  if (!state) return;
  pending = { action: a, label, until: Date.now() + CONFIRM_SECONDS * 1000, key: `${state.round}-${state.turnIndex}` };
  render();
}
function firePending() {
  const p = pending;
  pending = null;
  if (p) act(p.action);
  render();
}
function pendingBox(): HTMLElement {
  const p = pending!;
  const overlay = el("div", { class: "overlay pending-wrap" });
  const box = el("div", { class: "modal panel pending" });
  const left = secondsLeft(p.until);
  box.append(el("div", { class: "ribbon", style: "--rc:#ff8a1f" }, "Confirmar ação?"));
  box.append(el("p", { class: "big" }, esc(p.label)));
  box.append(el("div", { class: "pend-ring" }, `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" class="bg"/><circle cx="50" cy="50" r="44" class="fg" style="animation-duration:${CONFIRM_SECONDS}s"/></svg><b class="pend-num">${left}</b>`));
  box.append(el("p", { class: "muted" }, "Confirma sozinho quando o tempo acabar."));
  const row = el("div", { class: "btnrow" });
  row.append(button("Cancelar", () => { pending = null; render(); }, { kind: "dark big" }));
  row.append(button("Confirmar já", firePending, { kind: "green big" }));
  box.append(row);
  overlay.append(box);
  return overlay;
}
setInterval(() => {
  if (!pending) return;
  if (!state || state.phase.kind !== "turn" || `${state.round}-${state.turnIndex}` !== pending.key) {
    pending = null;
    render();
    return;
  }
  document.querySelectorAll(".pend-num").forEach((t) => (t.textContent = String(secondsLeft(pending!.until))));
  if (Date.now() >= pending.until) firePending();
}, 200);

function answerButtons(q: Question, onPick: (o: string) => void, disabled = false, hide: string[] = [], picked?: string, keys?: string): HTMLElement {
  const grid = el("div", { class: "answers" });
  (q.opcoes ?? []).forEach((o, i) => {
    const letter = keys ? keys[i].toUpperCase() : "ABCD"[i] ?? String(i + 1);
    const hidden = hide.includes(o);
    const b = button(`<span class="letter">${esc(letter)}</span><span>${esc(o)}</span>`, () => onPick(o), { disabled: disabled || hidden });
    if (picked === o) b.classList.add("picked");
    if (hidden) {
      b.classList.add("chipped");
      b.title = "Dica: esta não é a resposta";
    }
    grid.append(b);
  });
  return grid;
}

function secondsLeft(deadline: number): number {
  return Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
}


function bannerHtml(text: string, cls = ""): string {
  return `<div class="banner ${cls}"><span class="rib">${esc(text)}<i class="tape l"></i><i class="tape r"></i></span></div>`;
}

function cornerCard(st: GameState, id: PlayerId, side: "left" | "right"): string {
  const p = playerById(st, id)!;
  const pos = places(st).get(p.id)!;
  return `<div class="corner-card ${side}"><div class="pcard c-${artColor(p.symbol)}" style="--pc:${p.color}">${avatarBox(p, 62)}<div class="info"><div class="row1"><span class="pname">${esc(p.name)}</span><span class="place">${pos}º</span></div><div class="stats"><span>${trophySvg(20)}${trophiesOf(st, p.id)}</span><span>${coin()}${p.coins}</span><span>${symbolSvg(p.symbol, "#fff", 16)}${tilesOf(st, p.id)}</span></div></div></div></div>`;
}

const VS_BURST = `<svg class="vsburst" viewBox="-100 -80 200 160"><polygon points="${Array.from({ length: 24 }, (_, i) => {
  const a = (i * Math.PI) / 12;
  const r = i % 2 ? 50 : 88;
  return `${(Math.cos(a) * r * 1.15).toFixed(1)},${(Math.sin(a) * r * 0.85).toFixed(1)}`;
}).join(" ")}" fill="#ff8a00" stroke="#7a3500" stroke-width="5"/><text x="0" y="22" text-anchor="middle" font-family="Baloo 2" font-weight="800" font-size="76" fill="#ffd84a" stroke="#7a3500" stroke-width="5" paint-order="stroke">VS</text></svg>`;

function confetti(n = 40): string {
  const colors = ["#ff4fa3", "#3fd8ff", "#ffcb2e", "#3ee07f", "#a66bff"];
  let out = `<div class="confetti">`;
  for (let i = 0; i < n; i++) {
    out += `<i style="left:${(i * 37) % 100}%;top:${-((i * 53) % 40)}px;background:${colors[i % 5]};animation-duration:${4 + ((i * 7) % 5)}s;animation-delay:-${(i * 13) % 6}s"></i>`;
  }
  return out + `</div>`;
}

function stopwatch(deadline: number): HTMLElement {
  const sec = secondsLeft(deadline);
  return el("div", { class: `stopwatch ${sec <= 5 ? "low" : ""}` }, `<div class="face tnum">${sec}</div>`);
}

const LEVELS = ["", "Fácil", "Médio", "Difícil"];
/** Temas que o outro está escolhendo, mostrados como etiquetas (só olhar). */
function themeChips(themes: string[]): HTMLElement {
  return el("div", { class: "theme-chips" }, themes.map((t) => `<span>${esc(t)}</span>`).join(""));
}
function qpanel(category: string, question: string, wide = false, level = 0): HTMLElement {
  const panel = el("div", { class: `qpanel ${wide ? "wide" : ""}` });
  const lv = level ? `<span class="lvl l${level}">${"★".repeat(level)}<i class="off">${"★".repeat(3 - level)}</i> ${LEVELS[level]}</span>` : "";
  panel.innerHTML = `<i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i><span class="cat-tab">${esc(category)}</span>${lv}<h2>${esc(question)}</h2>`;
  return panel;
}

// Animação de entrada do duelo (referência do Victor): os dois androides se encaram
// em pedestais neon, um raio estoura no meio e o "VS" em holograma cai do céu.
let introPlayed = "";
function duelIntro(st: GameState, a: PlayerId, d: PlayerId, trophy: boolean): HTMLElement {
  const pa = playerById(st, a)!;
  const pd = playerById(st, d)!;
  const side = (p: Player, cls: string) =>
    `<div class="di-fighter ${cls}" style="--pc:${p.color}"><div class="di-ped"></div>${heroSvg(p.symbol, p.color, "brava", cls === "r")}<div class="di-name">${esc(p.name)}</div></div>`;
  const box = el("div", { class: "duel-intro" });
  box.innerHTML = `<div class="di-bg"></div>${side(pa, "l")}${side(pd, "r")}
    <svg class="di-bolt" viewBox="0 0 200 400"><path d="M110 0 L80 150 L120 160 L70 300 L130 180 L95 170 L140 0Z"/></svg>
    <div class="di-spark"></div><div class="di-flash"></div><div class="di-vs">VS</div><div class="di-sub">${trophy ? "DUELO PELO TROFÉU!" : "DUELO PELO TERRENO!"}</div>`;
  setTimeout(() => box.remove(), 3200);
  setTimeout(() => sfx.duel(), 900);
  return box;
}

function heroSlot(st: GameState, id: PlayerId, side: "left" | "right", mood: "brava" | "feliz" | "triste"): HTMLElement {
  const p = playerById(st, id)!;
  return el("div", { class: `hero-slot ${side}`, style: `--pc:${p.color}` }, heroSvg(p.symbol, p.color, mood, side === "right"));
}

// Modo local: cada jogador responde com as próprias teclas, sem brigar pelo mouse.
const KEYS = ["1234", "7890", "zxcv", "nm,."];
function keysOf(st: GameState, id: PlayerId): string {
  return KEYS[st.players.findIndex((p) => p.id === id)] ?? "1234";
}

document.addEventListener("keydown", (e) => {
  if (!isLocal || !state || !session?.setActor) return;
  const ph = state.phase;
  if (ph.kind !== "occupyQuestion" && ph.kind !== "duel") return;
  const k = e.key.toLowerCase();
  for (const p of state.players) {
    const i = keysOf(state, p.id).indexOf(k);
    if (i < 0) continue;
    if (ph.kind === "duel" && p.id !== ph.attacker && p.id !== ph.defender) return;
    if (ph.answers[p.id]) return;
    const o = ph.question.opcoes?.[i];
    if (!o || hiddenOptions(state, p.id, ph.question).includes(o)) return;
    session.setActor(p.id);
    session.send({ type: "answer", option: o });
    e.preventDefault();
    return;
  }
});

function answerColumns(st: GameState, ids: PlayerId[], q: Question, answered: Record<PlayerId, { option: string }>, label: (id: PlayerId) => string, readOnly = false): HTMLElement {
  const cols = el("div", { class: `duelcols ${readOnly ? "watch" : ""}`, style: `grid-template-columns:repeat(${ids.length},1fr)` });
  for (const id of ids) {
    const p = playerById(st, id)!;
    const col = el("div", { class: `duelcol ${answered[id] ? "answered" : ""}`, style: `--pc:${p.color}` });
    col.append(el("h4", {}, readOnly ? `${label(id)} <small class="keys">${answered[id] ? "respondeu!" : "pensando..."}</small>` : `${label(id)} <small class="keys kb">teclas ${esc(keysOf(st, id).toUpperCase().split("").join(" "))}</small>`));
    col.append(answerButtons(q, (o) => {
      if (readOnly) return;
      session!.setActor!(id);
      session!.send({ type: "answer", option: o });
    }, readOnly || !!answered[id], hiddenOptions(st, id, q), answered[id]?.option, readOnly ? undefined : keysOf(st, id)));
    cols.append(col);
  }
  return cols;
}

// Loja: o lojista entra acenando e "dá" 3 cartas sorteadas para você nesta rodada.
// A Carta Troféu é rara e só aparece de vez em quando.
let shopAnimKey = "";
function renderShop(st: GameState, me: PlayerId): HTMLElement {
  const meP = playerById(st, me)!;
  const set = st.settings;
  const key = `${st.round}-${me}`;
  const animate = shopAnimKey !== key;
  shopAnimKey = key;
  const stage = el("div", { class: `stage shop ${animate ? "anim" : ""}` });
  const close = () => { shopOpen = false; render(); };
  stage.innerHTML = `<div class="awning"></div><div class="counter"></div>${bannerHtml("LOJA")}<div class="wallet">${avatarBox(meP, 52)}${coin()} ${meP.coins} moedas</div>`;
  const offer = meP.offer ?? [];
  const hasRare = offer.includes("trofeu");
  const left = offer.filter(Boolean).length;
  const line = hasRare ? "Psiu... hoje chegou uma RARA!" : left === 0 ? "Esgotou tudo! Volte na próxima rodada." : `Ofertas fresquinhas, ${meP.name}!`;
  stage.append(el("div", { class: "keeper" }, `<img src="${ART.keeper}" alt="Lojista" draggable="false"><div class="bubble">${esc(line)}</div>`));
  const items = el("div", { class: "items" });
  const full = meP.hand.length >= set.handLimit;
  const myTurn = st.phase.kind === "turn" && currentPlayer(st) === me;
  offer.forEach((it, slot) => {
    const box = el("div", { class: `item ${it === "trofeu" ? "is-rare" : ""} ${it ? "" : "sold"}`, style: `--d:${0.35 + slot * 0.18}s` });
    const shown: ShopItem = it ?? "escudo";
    const name = it === "trofeu" ? "Carta Troféu" : it ? CARDS[it].name : "Vendida";
    const text = it === "trofeu" ? "+1 troféu na hora. O preço sobe a cada compra." : it ? CARDS[it].text : "";
    const price = it ? itemPrice(st, meP, it) : 0;
    box.innerHTML = `<div class="ocard"><img src="${it ? cardImg(shown) : ART["card-escudo"]}" alt="">${it === "trofeu" ? `<span class="rare-tag">RARA!</span>` : ""}${it ? "" : `<span class="stamp">VENDIDA</span>`}<span class="nm">${esc(name)}</span></div>${it ? `<span class="pricechip">${coin()} ${price} moedas</span><p class="note">${esc(text)}</p>` : ""}`;
    if (it) {
      const blocked = !myTurn || meP.coins < price || (it !== "trofeu" && full);
      const label = !myTurn ? "COMPRAR" : meP.coins < price ? `FALTAM ${price - meP.coins}` : it !== "trofeu" && full ? "MÃO CHEIA" : "COMPRAR";
      box.append(button(label, () => act({ type: "buyCard", slot }), { kind: `${it === "trofeu" ? "gold" : "green"} big`, disabled: blocked, title: full && it !== "trofeu" ? "Mão cheia" : meP.coins < price ? `Faltam ${coinsWord(price - meP.coins)}` : "" }));
    }
    items.append(box);
  });
  stage.append(items);
  stage.append(el("p", { class: "shop-foot" }, `Sua mão: ${meP.hand.length}/${set.handLimit} cartas. As ofertas mudam a cada rodada.`));
  const exit = el("div", { class: "exit" });
  exit.append(button("SAIR ➜", close, { kind: "danger big" }));
  stage.append(exit);
  return stage;
}

function renderOverlay(st: GameState, me: PlayerId): HTMLElement | null {
  const ph = st.phase;
  const name = (id: PlayerId) => esc(playerById(st, id)?.name ?? "?");

  if (ph.kind === "result") {
    const box = el("div", { class: "modal panel result" });
    const overlay = el("div", { class: "overlay" });
    overlay.append(box);
    box.append(el("div", { class: "ribbon", style: "--rc:#8b55f0" }, ph.minigame ? `Minigame: ${esc(MINIGAMES[ph.minigame.game].name)}` : "Resultado"));
    box.append(el("p", { class: "big" }, esc(ph.message)));
    if (ph.minigame) {
      const tbl = el("div", { class: "mg-table" });
      for (const r of ph.minigame.rows) {
        const p = playerById(st, r.player);
        if (!p) continue;
        tbl.append(el("div", { class: `mg-row ${r.place === 1 && r.score > 0 ? "win" : ""}`, style: `--pc:${p.color}` }, `<span class="pl">${r.place}º</span>${avatarBox(p, 40)}<b>${esc(p.name)}</b><span class="sc">${r.score} pts</span><span class="pz">${esc(r.prize)}</span>`));
      }
      box.append(tbl);
      box.append(el("p", { class: "muted" }, st.round >= st.settings.rounds ? "Última rodada: o minigame valeu 2 troféus!" : "1º: +1 troféu · 2º: moedas · 3º: moedas"));
    }
    if (ph.marks?.length) {
      const row = el("div", { class: "marks" });
      for (const m of ph.marks) {
        const p = playerById(st, m.player);
        if (!p) continue;
        row.append(el("div", { class: `mark ${m.ok ? "ok" : "no"}`, style: `--pc:${p.color}` }, `${avatarBox(p, 44)}<b>${esc(p.name)}</b><span class="ans">${m.option ? esc(m.option) : "não respondeu"}</span><span class="tick">${m.ok ? "✓" : "✗"}</span>`));
      }
      box.append(row);
    }
    return overlay;
  }
  if (ph.kind === "turn" && shopOpen && currentPlayer(st) === me) return renderShop(st, me);
  if (ph.kind !== "turn") shopOpen = false;

  if (ph.kind === "occupyPick") {
    const stage = el("div", { class: "stage" });
    stage.innerHTML = `${bannerHtml("TERRENO LIVRE!")}${cornerCard(st, ph.player, "left")}`;
    stage.append(stopwatch(ph.deadline));
    stage.append(heroSlot(st, ph.player, "left", "feliz"));
    const mine = ph.player === me;
    const panel = qpanel("Tema", mine ? `${isLocal ? `${name(ph.player)}, escolha` : "Escolha"} o tema da pergunta! Todos vão responder. (se demorar, sorteia)` : `${name(ph.player)} está escolhendo o tema...`, false);
    if (!mine) panel.append(themeChips(ph.themes));
    if (mine) {
      const grid = el("div", { class: "answers cats three" });
      for (const c of ph.themes) grid.append(button(esc(c), () => session!.send({ type: "pickTheme", category: c }), { kind: "primary" }));
      panel.append(grid);
    }
    stage.append(panel);
    stage.append(el("div", { class: "stake" }, `Prêmio: 1 terreno em ${esc(REGION_NAMES[st.tiles[ph.tile].region])}`));
    return stage;
  }
  if (ph.kind === "minigame") return null;
  if (ph.kind === "occupyQuestion") {
    const stage = el("div", { class: "stage" });
    stage.innerHTML = `${bannerHtml("TERRENO LIVRE!")}${cornerCard(st, ph.player, "left")}`;
    stage.append(stopwatch(ph.deadline));
    stage.append(heroSlot(st, ph.player, "left", "brava"));
    const rivals = st.players.filter((p) => p.id !== ph.player);
    const c = st.settings.quizCoins;
    stage.append(el("div", { class: "rivals" }, `<span class="lbl">Valendo moedas!</span><div class="row">${rivals.map((p) => `<span class="r ${ph.answers[p.id] ? "done" : ""}">${avatarBox(p, 70)}${esc(p.name)}</span>`).join("")}</div>`));
    const panel = qpanel(ph.question.categoria, ph.question.pergunta, isLocal, ph.question.dificuldade ?? 1);
    const prize = c.length === 1 ? `ganha ${coinsWord(c[0])}` : `ganham ${c.slice(0, -1).join(", ")} e ${coinsWord(c[c.length - 1])}`;
    panel.append(el("p", { class: "rule-note" }, `Todos respondem! ${c.length === 1 ? "O mais rápido que acertar" : `Os ${c.length} mais rápidos que acertarem`} ${prize}. O terreno só fica com ${name(ph.player)}, e só se acertar.`));
    if (isLocal) panel.append(answerColumns(st, st.players.map((p) => p.id), ph.question, ph.answers, (id) => `${name(id)}${id === ph.player ? " (escolheu)" : ""}`));
    else {
      panel.append(answerButtons(ph.question, (o) => session!.send({ type: "answer", option: o }), !!ph.answers[me], hiddenOptions(st, me, ph.question), ph.answers[me]?.option));
      if (ph.answers[me]) panel.append(el("p", { class: "waiting" }, "Resposta enviada! Esperando os outros..."));
    }
    stage.append(panel);
    stage.append(el("div", { class: "stake" }, `Prêmio: 1 terreno em ${esc(REGION_NAMES[st.tiles[ph.tile].region])}`));
    return stage;
  }
  if (ph.kind === "pickCategory" || ph.kind === "duel") {
    const stage = el("div", { class: "stage" });
    stage.innerHTML = `${bannerHtml(ph.kind === "duel" ? "DUELO!" : "ATAQUE!")}${cornerCard(st, ph.attacker, "left")}${cornerCard(st, ph.defender, "right")}${confetti(24)}`;
    stage.append(heroSlot(st, ph.attacker, "left", "brava"));
    stage.append(heroSlot(st, ph.defender, "right", "brava"));
    if (ph.kind === "pickCategory") {
      const key = `${st.round}-${st.turnIndex}-${ph.attacker}-${ph.tile}`;
      if (introPlayed !== key) {
        introPlayed = key;
        document.body.append(duelIntro(st, ph.attacker, ph.defender, ph.stake === "trophy"));
      }
      stage.insertAdjacentHTML("beforeend", VS_BURST);
      if (ph.deadline) stage.append(stopwatch(ph.deadline));
      const iDefend = ph.defender === me;
      const themes = ph.themes?.length ? ph.themes : categories(bank);
      const panel = qpanel("Tema", iDefend ? `${isLocal ? `${name(ph.defender)}, você` : "Você"} defende: escolha o tema do duelo! (se demorar, o tema é sorteado)` : `${name(ph.defender)} está escolhendo o tema...`);
      if (ph.defender !== me) panel.append(themeChips(themes));
      if (ph.defender === me) {
        const grid = el("div", { class: "answers cats" });
        for (const c of themes) grid.append(button(esc(c), () => session!.send({ type: "pickCategory", category: c }), { kind: "primary" }));
        panel.append(grid);
      }
      stage.append(panel);
      return stage;
    }
    stage.append(stopwatch(ph.deadline));
    const needed = Math.ceil(ph.bestOf / 2);
    const panel = qpanel(ph.question.categoria, ph.question.pergunta, false, ph.question.dificuldade ?? 1);
    panel.append(el("p", { class: "rule-note" }, `${name(ph.attacker)} só ${ph.stake === "trophy" ? "rouba o troféu" : "toma o terreno"} se acertar e ${name(ph.defender)} errar. Empate é da defesa.${ph.bestOf > 1 ? ` Muralha: melhor de ${ph.bestOf} (${ph.wins[ph.attacker] ?? 0} x ${ph.wins[ph.defender] ?? 0}), precisa de ${needed}.` : ""}`));
    const duelists = [ph.attacker, ph.defender];
    if (isLocal) panel.append(answerColumns(st, duelists, ph.question, ph.answers, (id) => name(id)));
    else if (duelists.includes(me)) {
      panel.append(answerButtons(ph.question, (o) => session!.send({ type: "answer", option: o }), !!ph.answers[me], hiddenOptions(st, me, ph.question), ph.answers[me]?.option));
      if (ph.answers[me]) panel.append(el("p", { class: "waiting" }, "Resposta enviada! Esperando o rival..."));
    } else {
      // Pedido do Victor (19/12): quem assiste vê ao vivo o que cada um marcou (só olhar, sem mexer).
      panel.append(el("p", { class: "waiting" }, "Você está assistindo: veja ao vivo o que cada um marca."));
      panel.append(answerColumns(st, duelists, ph.question, ph.answers, (id) => name(id), true));
    }
    stage.append(panel);
    stage.append(el("div", { class: "stake" }, ph.stake === "trophy" ? `Em jogo: 1 ${trophySvg(24)} troféu de ${name(ph.defender)}` : `Em jogo: terreno em ${esc(REGION_NAMES[st.tiles[ph.tile].region])} + 1 ${coin()}`));
    return stage;
  }
  if (ph.kind === "gameOver") {
    const stage = el("div", { class: "stage final" });
    let html = bannerHtml("FIM DE JOGO!", "gold") + confetti(50);
    [["8%", "8%", "#a66bff"], ["72%", "6%", "#ffcb2e"], ["84%", "30%", "#3ee07f"], ["14%", "34%", "#3fd8ff"]].forEach(([l, t, c], i) => {
      html += `<span class="firework" style="left:${l};top:${t};--fc:${c};animation-delay:-${i * 0.6}s"></span>`;
    });
    const r = ph.ranking;
    html += `<div class="podium3">`;
    for (const i of [1, 0, 2]) {
      if (!r[i]) continue;
      const p = playerById(st, r[i].player)!;
      const crown = i === 0 ? `<div style="position:relative;height:0;z-index:4"><span style="position:absolute;left:-34px;top:-12px;transform:rotate(-8deg)">${crownImg(72)}</span></div>` : "";
      html += `<div class="spot s${i + 1}" style="--pc:${p.color}">${crown}${heroSvg(p.symbol, p.color, "feliz")}<div class="ped">${i + 1}</div></div>`;
    }
    html += `</div><div class="table">`;
    r.forEach((x, i) => {
      const p = playerById(st, x.player)!;
      html += `<div class="trow" style="--pc:${p.color}"><span>${i + 1}º</span>${avatarBox(p, 34)}<span>${esc(p.name)}</span><span class="tr">${trophySvg(22)} ${trophiesWord(x.trophies)}</span><span class="mgw">${x.minigameWins ?? 0} ${x.minigameWins === 1 ? "minigame" : "minigames"}</span><span class="pts">+${x.lobbyPoints}</span></div>`;
    });
    html += `</div>`;
    if (r[3]) {
      const p = playerById(st, r[3].player)!;
      html += `<div class="bench">${heroSvg(p.symbol, p.color, "triste")}<div class="seat"></div><div class="sign">${esc(r[3].title ?? "BANCO DO REI")}</div></div>`;
    }
    stage.innerHTML = html;
    const btns = el("div", { class: "btns" });
    if (isLocal && localNames.length) {
      btns.append(button("JOGAR DE NOVO", () => { state = null; stageKey = ""; start(hostLocal(bank, localNames)); }, { kind: "green big", title: "Nova partida com os mesmos jogadores" }));
    }
    btns.append(button(isLocal ? "SAIR" : "VOLTAR AO INÍCIO", () => goHome(), { kind: "danger big" }));
    stage.append(btns);
    return stage;
  }
  return null;
}

// ---------- Minigame do fim da rodada ----------
// Fica fora do #app para o jogo não ser apagado quando a tela é redesenhada (chat, pontuação dos outros...).
let mgKey = "";
let mgHost: HTMLElement | null = null;
let mgUnmount: (() => void) | null = null;
let mgMode = "";
let mgPlaying: PlayerId | null = null;
const mgDone = new Set<PlayerId>();

// Depois do FIM, a resposta fica na tela alguns segundos mesmo que a rodada já tenha acabado.
let mgHoldUntil = 0;
let mgHoldTimer = 0;
function clearMinigame() {
  mgHoldUntil = 0;
  clearTimeout(mgHoldTimer);
  mgUnmount?.();
  mgUnmount = null;
  mgHost?.remove();
  mgHost = null;
  mgKey = "";
  mgMode = "";
  mgPlaying = null;
  mgDone.clear();
}

function syncMinigame(st: GameState) {
  const ph = st.phase;
  if (ph.kind !== "minigame") {
    if (mgHost && Date.now() < mgHoldUntil) {
      clearTimeout(mgHoldTimer);
      mgHoldTimer = window.setTimeout(() => {
        if (state && state.phase.kind !== "minigame") clearMinigame();
      }, mgHoldUntil - Date.now());
      return;
    }
    if (mgHost) clearMinigame();
    return;
  }
  const key = `${st.round}-${ph.seed}`;
  if (key !== mgKey) {
    clearMinigame();
    mgKey = key;
    mgHost = el("div", { class: "mg-host" });
    mgHost.innerHTML = `<div class="mg-shell"><div class="mg-info"></div><div class="mg-stage"></div></div>`;
    document.body.append(mgHost);
  }
  paintMinigame(st);
}

function paintMinigame(st: GameState) {
  const ph = st.phase;
  if (ph.kind !== "minigame" || !mgHost || !session) return;
  const info = MINIGAMES[ph.game];
  const me = session.myId;
  const now = Date.now();
  const started = now >= ph.startAt;
  // Quem ainda falta jogar (no modo local, um de cada vez na ordem da mesa).
  const sent = (id: PlayerId) => ph.scores[id] != null || mgDone.has(id);
  const nextLocal = st.players.find((p) => p.connected && !sent(p.id));
  let mode: string;
  if (!started) mode = "intro";
  else if (mgPlaying) mode = `play-${mgPlaying}`;
  else if (isLocal) mode = nextLocal ? `turn-${nextLocal.id}` : "wait";
  else mode = sent(me) || !playerById(st, me) ? "wait" : `play-${me}`;

  const infoBox = mgHost.querySelector(".mg-info")!;
  const status = st.players.map((p) => `<span class="mg-st ${sent(p.id) ? "ok" : ""} ${mgPlaying === p.id ? "now" : ""}" style="--pc:${p.color}">${avatarBox(p, 34)}<b>${esc(p.name)}</b><em>${sent(p.id) ? "✓ terminou" : mgPlaying === p.id ? "jogando..." : "falta"}</em></span>`).join("");
  const last = st.round >= st.settings.rounds;
  infoBox.innerHTML = `${bannerHtml("MINIGAME!")}<p class="mg-how">${esc(info.how)}</p><p class="mg-prize">1º lugar: <b>+${last ? "2 troféus" : "1 troféu"}</b> · 2º: moedas · 3º: moedas</p><div class="mg-sts">${status}</div>`;

  if (mode === mgMode) return;
  if (mode.startsWith("play-") && mgMode.startsWith("play-")) return;
  mgMode = mode;
  const stage = mgHost.querySelector(".mg-stage") as HTMLElement;
  if (mode === "intro") {
    stage.innerHTML = `<div class="mg-intro"><span>Cada um recebe um desafio sorteado!</span><b class="mg-count">${Math.max(0, Math.ceil((ph.startAt - now) / 1000))}</b><span>${isLocal ? "No modo local, cada um joga na sua vez." : "Prepare-se..."}</span></div>`;
    return;
  }
  if (mode === "wait") {
    stage.innerHTML = `<div class="mg-intro"><span>Pontuação enviada!</span><b class="mg-wait">⏳</b><span>Esperando os outros terminarem...</span></div>`;
    return;
  }
  if (mode.startsWith("turn-")) {
    const p = nextLocal!;
    stage.innerHTML = "";
    const box = el("div", { class: "mg-intro", style: `--pc:${p.color}` });
    box.innerHTML = `${heroSvg(p.symbol, p.color, "brava")}<span>Vez de <b style="color:${p.color}">${esc(p.name)}</b> jogar</span><small>Os outros, sem espiar a pontuação!</small>`;
    box.append(button(`Começar (${esc(p.name)})`, () => startMg(st, p.id), { kind: "green big" }));
    stage.append(box);
    return;
  }
  if (mode.startsWith("play-") && !isLocal) startMg(st, me);
}

function startMg(st: GameState, id: PlayerId) {
  const ph = st.phase;
  if (ph.kind !== "minigame" || !mgHost) return;
  const p = playerById(st, id);
  if (!p) return;
  mgPlaying = id;
  mgMode = `play-${id}`;
  const stage = mgHost.querySelector(".mg-stage") as HTMLElement;
  stage.innerHTML = "";
  const key = mgKey;
  // Pedido do Victor (19/12): cada jogador recebe um desafio diferente dos outros (senha, palavra,
  // obstáculos, fios...), para quem joga depois não decorar o que o anterior viu.
  mgUnmount = mountMinigame(ph.game, stage, {
    seed: ph.seed,
    slot: Math.max(0, st.players.findIndex((x) => x.id === id)),
    color: p.color,
    symbol: p.symbol,
    onDone: (score) => {
      if (key !== mgKey) return;
      mgDone.add(id);
      mgHoldUntil = Date.now() + 4500;
      const leave = () => {
        if (key !== mgKey) return;
        if (state && state.phase.kind !== "minigame") return clearMinigame();
        mgHoldUntil = 0;
        mgUnmount?.();
        mgUnmount = null;
        mgPlaying = null;
        if (state) paintMinigame(state);
      };
      const over = stage.querySelector(".mg-over");
      if (over) over.append(button("OK", leave, { kind: "green big" }));
      if (isLocal) session?.setActor?.(id);
      session?.send({ type: "mgScore", score });
      setTimeout(leave, 4500);
    },
  });
  paintMinigame(st);
}

setInterval(() => {
  if (!state || state.phase.kind !== "minigame" || !mgHost) return;
  const ph = state.phase;
  const left = Math.max(0, Math.ceil((ph.startAt - Date.now()) / 1000));
  mgHost.querySelectorAll(".mg-count").forEach((t) => (t.textContent = String(left)));
  if (Date.now() >= ph.startAt && mgMode === "intro") paintMinigame(state);
}, 200);

// Redesenha o relógio das perguntas.
setInterval(() => {
  if (state && ["duel", "occupyQuestion", "pickCategory", "occupyPick"].includes(state.phase.kind)) {
    const ph = state.phase as { deadline?: number };
    if (!ph.deadline) return;
    const sec = secondsLeft(ph.deadline);
    document.querySelectorAll(".tnum").forEach((t) => (t.textContent = String(sec)));
    document.querySelectorAll(".stopwatch").forEach((w) => w.classList.toggle("low", sec <= 5));
  }
}, 250);

// Prévia de um minigame sozinho (para revisar a arte): #mg-fuga, #mg-codigo, #mg-palavra, #mg-puzzle, #mg-bomba, #mg-memoria.
if (location.hash.startsWith("#mg-")) {
  const game = location.hash.slice(4) as keyof typeof MINIGAMES;
  if (MINIGAMES[game]) {
    const host = el("div", { class: "mg-host" });
    host.innerHTML = `<div class="mg-shell"><div class="mg-info">${bannerHtml("MINIGAME!")}<p class="mg-how">${esc(MINIGAMES[game].how)}</p><p class="mg-prize">1º lugar: <b>+1 troféu</b> · 2º: moedas · 3º: moedas</p></div><div class="mg-stage"></div></div>`;
    document.body.append(host);
    setTimeout(() => mountMinigame(game, host.querySelector(".mg-stage")!, { seed: 12345, slot: 0, color: "#FF4D5E", symbol: "▲", onDone() {} }), 50);
  }
}

// Prévias para as capturas de tela: #mock, #mock-pergunta, #mock-duelo, #mock-fim.
if (location.hash.startsWith("#mock")) {
  session = { myId: location.hash === "#mock-assistir" ? "p2" : "p0", send() {}, onState() {}, onStatus() {} };
  roomCode = "K7Q2M";
  state = mockState(bank, location.hash.slice(6));
  selectedTile = location.hash === "#mock" ? 8 : null;
  shopOpen = location.hash === "#mock-loja";
}
render();
