// Regras puras do jogo. O anfitrião é o único que chama `apply`; os outros
// jogadores só enviam ações e recebem o estado.

export type PlayerId = string;

export interface Player {
  id: PlayerId;
  name: string;
  color: string;
  symbol: string;
  coins: number;
  boughtTrophies: number;
  /** Saldo de troféus roubados (+) ou perdidos (-) com cartas de ataque. */
  stolenTrophies: number;
  connected: boolean;
  hand: CardId[];
  cardsPlayed: number;
  cartographer: boolean;
  /** Troféus ganhos em minigame e defesas (podem ser roubados). */
  earnedTrophies: number;
  /** Vitórias em minigames (contam no ranking). */
  minigameWins: number;
  /** Dica Hackeada: a próxima pergunta esconde 2 alternativas erradas. */
  hint: boolean;
  /** Seguro: +6 moedas se perder um terreno antes do próximo turno. */
  insured: boolean;
  /** Overclock: próximo minigame vale x1,25. */
  overclock: boolean;
  /** Ofertas do lojista para este jogador nesta rodada (null = já comprada). */
  offer: (ShopItem | null)[];
}

export type CardId =
  | "escudo" | "maoLeve" | "cartografo" | "bomba" | "ladrao" | "chantagem"
  | "dica" | "seguro" | "overclock" | "sabotagem" | "imposto" | "hackerLoja";
export type ShopItem = CardId | "trofeu";

export const CARDS: Record<CardId, { name: string; text: string; target: "ownTile" | "enemyTile" | "player" | "none"; price: number }> = {
  escudo: { name: "Escudo", text: "Anula o próximo ataque contra o terreno escolhido.", target: "ownTile", price: 4 },
  maoLeve: { name: "Mão Leve", text: "Rouba 4 moedas de um jogador.", target: "player", price: 4 },
  cartografo: { name: "Cartógrafo", text: "Neste turno você pode ocupar ou atacar um terreno que não é vizinho.", target: "none", price: 4 },
  bomba: { name: "Bomba de Moedas", text: "Todos os outros perdem 3 moedas.", target: "none", price: 4 },
  ladrao: { name: "Ladrão de Troféu", text: "Duelo de trivia contra quem tem troféu comprado ou roubado. Ganhou, rouba 1. Usa sua ação.", target: "player", price: 7 },
  chantagem: { name: "Chantagem", text: "O alvo te paga 5 moedas. Sem 5 moedas, perde 1 troféu comprado ou roubado; sem troféu, você leva todas as moedas dele.", target: "player", price: 8 },
  // Reunião 19/12 (Marcos + diretor criativo Victor): cartas novas.
  dica: { name: "Dica Hackeada", text: "Na sua próxima pergunta, 2 alternativas erradas somem.", target: "none", price: 3 },
  seguro: { name: "Seguro", text: "Se você perder um terreno antes do seu próximo turno, recebe 6 moedas.", target: "none", price: 3 },
  overclock: { name: "Overclock", text: "Sua pontuação no próximo minigame vale x1,25.", target: "none", price: 5 },
  sabotagem: { name: "Sabotagem", text: "Derruba a muralha e o escudo de um terreno inimigo (selecione no mapa).", target: "enemyTile", price: 5 },
  imposto: { name: "Imposto", text: "Cada rival com mais moedas que você te paga 2.", target: "none", price: 4 },
  hackerLoja: { name: "Hacker de Loja", text: "Troca as 3 ofertas do lojista para você nesta rodada.", target: "none", price: 3 },
};
const CARD_IDS = Object.keys(CARDS) as CardId[];

/** Habilidade de cada distrito: vale para quem domina os 4 terrenos dele. */
export const REGION_POWERS = [
  { name: "Contrabando", text: "+2 moedas de renda a cada rodada (carga extra nas docas)." },
  { name: "Chip de Dica", text: "Uma alternativa errada some das suas perguntas." },
  { name: "Holograma", text: "Quem atacar seus terrenos paga +3 moedas (a torre projeta defesas falsas)." },
  { name: "Desconto", text: "Tudo na loja custa 2 moedas a menos." },
  { name: "Circuito Duplo", text: "Você pode usar 2 cartas por turno." },
  { name: "Canhão Laser", text: "Ataca terrenos a até 2 casas de distância." },
];
export const POWER = { docas: 0, chip: 1, holo: 2, mercado: 3, circuito: 4, laser: 5 } as const;

export function hasPower(s: GameState, id: PlayerId, region: number): boolean {
  return regionOwner(s, region) === id;
}

export interface Tile {
  id: number;
  row: number;
  col: number;
  region: number;
  owner: PlayerId | null;
  wall: boolean;
  shield: boolean;
  /** Quantas vezes o dono defendeu este terreno (prédios vão quebrando: 1 rachado, 2 quebrado, 3+ fumaça). */
  defesas: number;
  /** Rodada da última defesa contada (no máximo 1 por rodada). */
  lastDefRound: number;
  /** Rodada do último ataque sofrido (prédio fica avariado logo depois). */
  hitRound: number;
}

export type MinigameId = "fuga" | "codigo" | "palavra" | "puzzle" | "bomba" | "memoria";
export const MINIGAMES: Record<MinigameId, { name: string; seconds: number; how: string }> = {
  fuga: { name: "Fuga do Robô", seconds: 45, how: "Desvie dos obstáculos trocando de pista (← → ou A D) e pegue chips. 3 vidas." },
  codigo: { name: "Código Secreto", seconds: 60, how: "Descubra a senha de 4 cores. Verde: cor e lugar certos. Amarelo: cor certa no lugar errado." },
  palavra: { name: "Hack de Palavra", seconds: 60, how: "Adivinhe a palavra de 5 letras em 6 tentativas. Verde: lugar certo. Amarelo: existe na palavra." },
  puzzle: { name: "Holo-Quebra-Cabeça", seconds: 45, how: "Troque as peças de lugar (clique em duas) até montar a imagem." },
  bomba: { name: "Desarme a Bomba", seconds: 60, how: "Leia as pistas e corte os fios na ordem certa. 3 bombas." },
  memoria: { name: "Memória Neon", seconds: 45, how: "Repita a sequência de luzes (clique ou teclas 1 2 3 4). A cada acerto ela cresce 1." },
};
const MINIGAME_IDS = Object.keys(MINIGAMES) as MinigameId[];

/** Uma linha do resultado do minigame. */
export interface MinigameRow {
  player: PlayerId;
  score: number;
  place: number;
  prize: string;
}

export interface Question {
  id: string;
  /** 1 = fácil, 2 = médio, 3 = difícil. */
  dificuldade?: number;
  categoria: string;
  formato: string;
  pergunta: string;
  opcoes?: string[];
  resposta: string | number | string[];
}

export type Phase =
  | { kind: "lobby" }
  | { kind: "turn" }
  | { kind: "pickCategory"; attacker: PlayerId; defender: PlayerId; tile: number; stake?: "tile" | "trophy"; deadline?: number; themes?: string[] }
  // Terreno livre: quem escolheu o terreno escolhe 1 entre 3 temas.
  | { kind: "occupyPick"; player: PlayerId; tile: number; themes: string[]; deadline: number }
  // Minigame no fim da rodada: todos jogam a mesma partida (mesma semente) e mandam a pontuação.
  | { kind: "minigame"; game: MinigameId; seed: number; startAt: number; deadline: number; scores: Record<PlayerId, number> }
  | {
      // Terreno livre: todos respondem (moedas para os mais rápidos). Só quem escolheu pode levar, e só se acertar.
      kind: "occupyQuestion";
      player: PlayerId;
      tile: number;
      question: Question;
      deadline: number;
      answers: Record<PlayerId, { option: string; at: number }>;
    }
  | {
      kind: "duel";
      attacker: PlayerId;
      defender: PlayerId;
      tile: number;
      question: Question;
      deadline: number;
      answers: Record<PlayerId, { option: string; at: number }>;
      bestOf: number;
      wins: Record<PlayerId, number>;
      stake?: "tile" | "trophy";
    }
  | { kind: "result"; message: string; until: number; marks?: Mark[]; minigame?: { game: MinigameId; rows: MinigameRow[] }; next?: "round" }
  | { kind: "gameOver"; ranking: RankingEntry[] };

/** Quem respondeu o quê na última pergunta (para a tela de resultado). */
export interface Mark {
  player: PlayerId;
  ok: boolean;
  option?: string;
}

/** Aviso rápido na tela (efeito de carta), com a vítima. */
export interface Toast {
  n: number;
  text: string;
  from?: PlayerId;
  victims?: PlayerId[];
}

export interface RankingEntry {
  player: PlayerId;
  trophies: number;
  tiles: number;
  coins: number;
  minigameWins: number;
  lobbyPoints: number;
  title?: string;
}

export interface Settings {
  rounds: number;
  attackCost: number;
  wallCost: number;
  trophyBasePrice: number;
  trophyPriceStep: number;
  attackFromRound: number;
  answerSeconds: number;
  regionCrownTrophies: number;
  cardSellPrice: number;
  handLimit: number;
  /** Chance (0 a 1) de a Carta Troféu aparecer entre as 3 ofertas de um jogador na rodada. */
  trophyOfferChance: number;
  /** Moedas para quem acerta a pergunta do terreno livre, do mais rápido ao mais lento. */
  quizCoins: number[];
  /** Modo local (um PC só): o minigame é jogado um de cada vez, então o prazo é maior. */
  hotseat?: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  rounds: 10,
  attackCost: 2,
  wallCost: 4,
  trophyBasePrice: 15,
  trophyPriceStep: 5,
  // Pedido do Victor (19/12): ataque liberado a partir da 2ª rodada.
  attackFromRound: 2,
  answerSeconds: 30,
  regionCrownTrophies: 2,
  cardSellPrice: 2,
  handLimit: 3,
  // Reunião geral (18/12): economia inflava (~100 moedas por partida). 1º mais rápido ainda ganha mais.
  quizCoins: [2, 1],
  trophyOfferChance: 0.2,
};

export interface GameState {
  settings: Settings;
  players: Player[];
  tiles: Tile[];
  round: number;
  turnIndex: number; // índice em `order`
  order: PlayerId[];
  phase: Phase;
  log: string[];
  usedQuestions: string[];
  /** Minigames ainda não jogados neste ciclo (gira sem repetir). */
  mgDeck?: MinigameId[];
  toast?: Toast;
  /** Chat da sala (lobby e partida). */
  chat: ChatLine[];
}

export interface ChatLine {
  n: number;
  from: PlayerId;
  text: string;
}

export const CHAT_MAX = 140;

export type Action =
  | { type: "join"; id: PlayerId; name: string }
  | { type: "leave"; id: PlayerId }
  | { type: "start" }
  | { type: "occupy"; tile: number }
  | { type: "attack"; tile: number }
  | { type: "fortify"; tile: number }
  | { type: "buyCard"; slot: number }
  | { type: "sellCard"; index: number }
  | { type: "playCard"; index: number; tile?: number; player?: PlayerId }
  | { type: "pass" }
  | { type: "pickCategory"; category: string }
  | { type: "answer"; option: string }
  | { type: "pickTheme"; category: string }
  | { type: "mgScore"; score: number }
  | { type: "tick" }
  | { type: "chat"; text: string };

export const COLS = 6;
export const ROWS = 4;
export const PLAYER_LOOKS = [
  { color: "#FF4D5E", symbol: "▲" },
  { color: "#3D8BFF", symbol: "●" },
  { color: "#FFC93C", symbol: "■" },
  { color: "#3DD68C", symbol: "★" },
];
const START_TILES = [0, COLS - 1, COLS * (ROWS - 1), COLS * ROWS - 1];
export const LOBBY_POINTS = [10, 6, 3, 1];
export const REGION_NAMES = ["Neon Docas", "Distrito Chip", "Torre Holo", "Mercado Pixel", "Vila Circuito", "Porto Laser"];

export function makeTiles(): Tile[] {
  const tiles: Tile[] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      // 6 regiões de 2x2.
      const region = Math.floor(row / 2) * 3 + Math.floor(col / 2);
      tiles.push({ id: row * COLS + col, row, col, region, owner: null, wall: false, shield: false, defesas: 0, lastDefRound: 0, hitRound: 0 });
    }
  }
  return tiles;
}

export function neighbors(tile: Tile, tiles: Tile[]): Tile[] {
  return tiles.filter((t) => Math.abs(t.row - tile.row) + Math.abs(t.col - tile.col) === 1);
}

export function newGame(settings: Settings = DEFAULT_SETTINGS): GameState {
  return {
    settings,
    players: [],
    tiles: makeTiles(),
    round: 0,
    turnIndex: 0,
    order: [],
    phase: { kind: "lobby" },
    log: [],
    usedQuestions: [],
    chat: [],
  };
}

export function currentPlayer(s: GameState): PlayerId | undefined {
  return s.order[s.turnIndex];
}

/** Troféus que podem ser roubados: só os comprados ou roubados (coroa de distrito só se perde perdendo o terreno). */
export function stealableTrophies(p: Player): number {
  return Math.max(0, p.boughtTrophies + p.stolenTrophies + (p.earnedTrophies ?? 0));
}

export function trophyPrice(s: GameState, p: Player): number {
  return s.settings.trophyBasePrice + p.boughtTrophies * s.settings.trophyPriceStep;
}

export function regionOwner(s: GameState, region: number): PlayerId | null {
  const ts = s.tiles.filter((t) => t.region === region);
  const owner = ts[0].owner;
  return owner && ts.every((t) => t.owner === owner) ? owner : null;
}

export function trophiesOf(s: GameState, id: PlayerId): number {
  const p = s.players.find((x) => x.id === id);
  if (!p) return 0;
  let crowns = 0;
  for (let r = 0; r < REGION_NAMES.length; r++) if (regionOwner(s, r) === id) crowns++;
  return Math.max(0, p.boughtTrophies + p.stolenTrophies + (p.earnedTrophies ?? 0) + crowns * s.settings.regionCrownTrophies);
}

export function canReach(s: GameState, p: Player, tile: Tile): boolean {
  if (p.cartographer || neighbors(tile, s.tiles).some((n) => n.owner === p.id)) return true;
  // Canhão Laser: ataques a até 2 casas de distância.
  if (tile.owner && tile.owner !== p.id && hasPower(s, p.id, POWER.laser)) {
    return s.tiles.some((n) => n.owner === p.id && Math.abs(n.row - tile.row) + Math.abs(n.col - tile.col) <= 2);
  }
  return false;
}

/** Custo para atacar um terreno (Holograma do dono encarece). */
export function attackCost(s: GameState, tile: Tile): number {
  return s.settings.attackCost + (tile.owner && hasPower(s, tile.owner, POWER.holo) ? 3 : 0);
}

/** Preço de um item da loja para este jogador (Desconto do Mercado Pixel). */
export function itemPrice(s: GameState, p: Player, item: ShopItem): number {
  const base = item === "trofeu" ? trophyPrice(s, p) : CARDS[item].price;
  return Math.max(1, base - (hasPower(s, p.id, POWER.mercado) ? 2 : 0));
}

export function cardLimit(s: GameState, p: Player): number {
  return hasPower(s, p.id, POWER.circuito) ? 2 : 1;
}

/** Alternativas erradas escondidas para este jogador: Chip de Dica (1) e Dica Hackeada (2). Sorteio fixo por pergunta e rodada. */
export function hiddenOptions(s: GameState, id: PlayerId, q: Question): string[] {
  if (!q.opcoes) return [];
  const p = s.players.find((x) => x.id === id);
  const n = Math.max(p?.hint ? 2 : 0, hasPower(s, id, POWER.chip) ? 1 : 0);
  const wrong = q.opcoes.filter((o) => o !== String(q.resposta)).sort();
  // Sempre sobra pelo menos 1 errada, senão a resposta fica entregue.
  const k = Math.min(n, wrong.length - 1);
  if (k <= 0) return [];
  let h = s.round;
  for (const ch of q.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const out: string[] = [];
  for (let i = 0; i < k; i++) out.push(wrong.splice(h % wrong.length, 1)[0]);
  return out;
}

export function coinsWord(n: number): string {
  return `${n} ${n === 1 ? "moeda" : "moedas"}`;
}

export function trophiesWord(n: number): string {
  return `${n} ${n === 1 ? "troféu" : "troféus"}`;
}

function rollOffer(s: GameState, env: Env): (ShopItem | null)[] {
  const pool = [...CARD_IDS];
  const out: ShopItem[] = [];
  for (let i = 0; i < 3; i++) {
    const k = Math.floor(env.random() * pool.length);
    out.push(pool.splice(k, 1)[0]);
  }
  // Carta Troféu é rara: aparece de vez em quando no lugar de uma das cartas.
  if (env.random() < s.settings.trophyOfferChance) out[Math.floor(env.random() * 3)] = "trofeu";
  return out;
}

export function categories(bank: Question[]): string[] {
  return [...new Set(bank.map((q) => q.categoria))];
}

export interface Env {
  now: number;
  bank: Question[];
  random: () => number;
}

function log(s: GameState, msg: string) {
  s.log = [...s.log.slice(-29), msg];
}

function announce(s: GameState, msg: string, from?: PlayerId, victims?: PlayerId[]) {
  log(s, msg);
  s.toast = { n: (s.toast?.n ?? 0) + 1, text: msg, from, victims };
}

function playerName(s: GameState, id: PlayerId) {
  return s.players.find((p) => p.id === id)?.name ?? "?";
}

function drawQuestion(s: GameState, env: Env, category?: string): Question {
  // Duelos usam só múltipla escolha e "ache a falsa": dá para responder com um clique.
  const clickable = env.bank.filter((q) => q.opcoes && q.opcoes.length > 1);
  const fresh = clickable.filter((q) => !s.usedQuestions.includes(q.id));
  let pool = fresh.filter((q) => !category || q.categoria === category);
  // Tema esgotado: recomeça o tema, mas sem repetir as últimas perguntas usadas.
  if (pool.length === 0) {
    const recent = s.usedQuestions.slice(-30);
    pool = clickable.filter((q) => (!category || q.categoria === category) && !recent.includes(q.id));
  }
  if (pool.length === 0) pool = fresh.length ? fresh : clickable;
  // Dificuldade sobe com a partida: começo mais fácil, reta final mais difícil.
  const w = difficultyWeights(s);
  const weight = (q: Question) => w[Math.min(3, Math.max(1, q.dificuldade ?? 1)) - 1];
  const total = pool.reduce((t, q) => t + weight(q), 0);
  let r = env.random() * total;
  let q = pool[pool.length - 1];
  for (const c of pool) {
    r -= weight(c);
    if (r < 0) {
      q = c;
      break;
    }
  }
  s.usedQuestions = [...s.usedQuestions, q.id];
  return q;
}

/** Peso de cada nível (fácil, médio, difícil) conforme a rodada. */
export function difficultyWeights(s: GameState): [number, number, number] {
  const third = s.settings.rounds / 3;
  if (s.round <= third) return [3, 2, 0.4];
  if (s.round <= third * 2) return [2, 3, 1.5];
  return [1, 2.5, 3];
}

function shuffleOptions(q: Question, env: Env): Question {
  // Verdadeiro/Falso fica sempre na mesma ordem.
  if (q.formato === "vf") return { ...q };
  const opts = [...(q.opcoes ?? [])];
  for (let i = opts.length - 1; i > 0; i--) {
    const j = Math.floor(env.random() * (i + 1));
    [opts[i], opts[j]] = [opts[j], opts[i]];
  }
  return { ...q, opcoes: opts };
}

function endTurn(s: GameState, env: Env, message: string, marks?: Mark[]) {
  log(s, message);
  s.phase = { kind: "result", message, until: env.now + (marks ? 3500 : 2500), ...(marks ? { marks } : {}) };
}

function marksOf(answers: Record<PlayerId, { option: string }>, ids: PlayerId[], correct: string): Mark[] {
  return ids.map((id) => ({ player: id, ok: answers[id]?.option === correct, option: answers[id]?.option }));
}

function resetTurnFlags(s: GameState) {
  for (const p of s.players) {
    p.cardsPlayed = 0;
    p.cartographer = false;
  }
}

function beginTurn(s: GameState) {
  s.phase = { kind: "turn" };
  // Seguro vale até o começo do próximo turno de quem comprou.
  const p = s.players.find((x) => x.id === currentPlayer(s));
  if (p) p.insured = false;
}

function advance(s: GameState, env: Env) {
  resetTurnFlags(s);
  s.turnIndex++;
  if (s.turnIndex < s.order.length) {
    beginTurn(s);
    return;
  }
  // Pedido do Victor (19/12): minigame SEMPRE no fim da rodada, depois que todos jogaram.
  startMinigame(s, env);
}

function nextRound(s: GameState, env: Env) {
  if (s.round >= s.settings.rounds) {
    finish(s);
    return;
  }
  startRound(s, env);
}

/** Segundos de apresentação do minigame (regras + contagem) antes de começar. */
export const MG_INTRO_SECONDS = 6;
/** Tolerância para a pontuação chegar pela rede. */
export const MG_GRACE_SECONDS = 10;

function startMinigame(s: GameState, env: Env) {
  if (!s.mgDeck || s.mgDeck.length === 0) {
    const deck = [...MINIGAME_IDS];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = Math.floor(env.random() * (i + 1));
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }
    s.mgDeck = deck;
  }
  const game = s.mgDeck[0];
  s.mgDeck = s.mgDeck.slice(1);
  const secs = MINIGAMES[game].seconds;
  const startAt = env.now + MG_INTRO_SECONDS * 1000;
  const n = s.players.filter((p) => p.connected).length;
  // Num PC só cada um joga na sua vez; online todo mundo joga ao mesmo tempo.
  const span = s.settings.hotseat ? n * (secs + 30) : secs + MG_GRACE_SECONDS;
  s.phase = { kind: "minigame", game, seed: Math.floor(env.random() * 2 ** 31), startAt, deadline: startAt + span * 1000, scores: {} };
  log(s, `Fim da rodada ${s.round}: minigame ${MINIGAMES[game].name}!`);
}

function resolveMinigame(s: GameState, env: Env) {
  const ph = s.phase;
  if (ph.kind !== "minigame") return;
  const finalRound = s.round >= s.settings.rounds;
  const rows: MinigameRow[] = s.players.map((p) => ({ player: p.id, score: Math.max(0, Math.round(ph.scores[p.id] ?? 0)), place: 0, prize: "" }));
  rows.sort((a, b) => b.score - a.score);
  rows.forEach((r, i) => (r.place = i > 0 && r.score === rows[i - 1].score ? rows[i - 1].place : i + 1));
  const second = s.players.length === 2 ? 2 : 4;
  const winners: string[] = [];
  for (const r of rows) {
    const p = s.players.find((x) => x.id === r.player)!;
    p.overclock = false;
    if (r.score <= 0) {
      r.prize = "—";
      continue;
    }
    if (r.place === 1) {
      const t = finalRound ? 2 : 1;
      p.earnedTrophies = (p.earnedTrophies ?? 0) + t;
      p.minigameWins = (p.minigameWins ?? 0) + 1;
      r.prize = `+${trophiesWord(t)}`;
      winners.push(p.name);
    } else if (r.place === 2) {
      p.coins += second;
      r.prize = `+${coinsWord(second)}`;
    } else if (r.place === 3) {
      p.coins += 2;
      r.prize = `+${coinsWord(2)}`;
    } else r.prize = "—";
  }
  const message = winners.length ? `${winners.join(" e ")} ${winners.length > 1 ? "venceram" : "venceu"} o ${MINIGAMES[ph.game].name}!` : `Ninguém pontuou no ${MINIGAMES[ph.game].name}.`;
  log(s, message);
  s.phase = { kind: "result", message, until: env.now + 9000, minigame: { game: ph.game, rows }, next: "round" };
}

function startRound(s: GameState, env: Env) {
  s.round++;
  s.turnIndex = 0;
  for (const p of s.players) {
    const income = s.tiles.filter((t) => t.owner === p.id).length;
    p.coins += income + (hasPower(s, p.id, POWER.docas) ? 2 : 0);
    p.offer = rollOffer(s, env);
    p.insured = false;
  }
  // Quem tem menos troféus joga primeiro (empate: menos terrenos).
  const tilesOf = (id: PlayerId) => s.tiles.filter((t) => t.owner === id).length;
  s.order = [...s.players]
    .sort((a, b) => trophiesOf(s, a.id) - trophiesOf(s, b.id) || tilesOf(a.id) - tilesOf(b.id))
    .map((p) => p.id);
  // Reta final (rodadas 7 a 10): o último colocado sempre encontra a Carta Troféu na loja.
  if (s.round >= s.settings.rounds - 3 && s.players.length > 1) {
    const p = s.players.find((x) => x.id === s.order[0])!;
    if (!p.offer.includes("trofeu")) p.offer[0] = "trofeu";
    if (s.round === s.settings.rounds - 3) {
      p.coins += 5;
      log(s, `Reta final! ${p.name} recebe 5 moedas e a Carta Troféu garantida na loja.`);
    }
  }
  log(s, `Rodada ${s.round} começou. Renda: 1 moeda por terreno (+2 para quem domina ${REGION_NAMES[POWER.docas]}).`);
  beginTurn(s);
}

function finish(s: GameState) {
  const entries = s.players.map((p) => ({
    player: p.id,
    trophies: trophiesOf(s, p.id),
    tiles: s.tiles.filter((t) => t.owner === p.id).length,
    coins: p.coins,
    minigameWins: p.minigameWins ?? 0,
    lobbyPoints: 0,
  }));
  entries.sort((a, b) => b.trophies - a.trophies || b.tiles - a.tiles || b.coins - a.coins);
  const ranking: RankingEntry[] = entries.map((e, i) => ({ ...e, lobbyPoints: LOBBY_POINTS[i] ?? 0 }));
  if (ranking.length === 4) ranking[3].title = "Banco do Rei";
  s.phase = { kind: "gameOver", ranking };
  log(s, `Fim de jogo! ${playerName(s, ranking[0].player)} venceu.`);
}

// Regra do Victor (18/12, 18:08): todo mundo responde a pergunta do terreno livre.
// Quem acerta ganha moedas pela ordem de velocidade (quizCoins: 1º mais rápido ganha mais).
// O terreno só fica com quem escolheu, e só se ele acertar; senão continua livre.
export function occupyWinner(ph: Extract<Phase, { kind: "occupyQuestion" }>): PlayerId | null {
  return ph.answers[ph.player]?.option === String(ph.question.resposta) ? ph.player : null;
}

/** Quem acertou, do mais rápido ao mais lento. */
export function occupyRightOrder(ph: Extract<Phase, { kind: "occupyQuestion" }>): PlayerId[] {
  const correct = String(ph.question.resposta);
  return Object.entries(ph.answers)
    .filter(([, a]) => a.option === correct)
    .sort((a, b) => a[1].at - b[1].at)
    .map(([id]) => id);
}

function resolveOccupy(s: GameState, env: Env) {
  const ph = s.phase;
  if (ph.kind !== "occupyQuestion") return;
  const winner = occupyWinner(ph);
  const where = REGION_NAMES[s.tiles[ph.tile].region];
  const correct = String(ph.question.resposta);
  const prizes: string[] = [];
  occupyRightOrder(ph).forEach((id, i) => {
    const n = s.settings.quizCoins[i] ?? 0;
    const p = s.players.find((x) => x.id === id);
    if (p && n > 0) {
      p.coins += n;
      prizes.push(`${p.name} +${n}`);
    }
  });
  for (const id of Object.keys(ph.answers)) {
    const p = s.players.find((x) => x.id === id);
    if (p) p.hint = false;
  }
  const coinsMsg = prizes.length ? ` Moedas: ${prizes.join(", ")}.` : "";
  const marks = marksOf(ph.answers, s.players.filter((p) => p.connected || ph.answers[p.id]).map((p) => p.id), correct);
  if (winner) {
    s.tiles[ph.tile].owner = winner;
    endTurn(s, env, `${playerName(s, winner)} acertou e conquistou um terreno em ${where}.${coinsMsg}`, marks);
  } else {
    endTurn(s, env, `${playerName(s, ph.player)} errou (era "${correct}"). O terreno em ${where} continua livre.${coinsMsg}`, marks);
  }
}

function resolveDuelRound(s: GameState, env: Env) {
  const ph = s.phase;
  if (ph.kind !== "duel") return;
  const correct = String(ph.question.resposta);
  const right = (id: PlayerId) => ph.answers[id]?.option === correct;
  const a = ph.attacker;
  const d = ph.defender;
  let winner: PlayerId;
  // Regra do Victor (18/12, 14:42): quem perde a pergunta perde o duelo; empate é da DEFESA.
  // O atacante só vence se acertar e o defensor errar (os dois acertam ou os dois erram = defesa).
  if (right(a) && !right(d)) winner = a;
  else winner = d;
  const wins = { ...ph.wins, [winner]: (ph.wins[winner] ?? 0) + 1 };
  const needed = Math.ceil(ph.bestOf / 2);
  for (const id of [a, d]) {
    const p = s.players.find((x) => x.id === id);
    if (p && ph.answers[id]) p.hint = false;
  }
  if ((wins[a] ?? 0) < needed && (wins[d] ?? 0) < needed) {
    s.phase = {
      ...ph,
      wins,
      answers: {},
      question: shuffleOptions(drawQuestion(s, env, ph.question.categoria), env),
      deadline: env.now + s.settings.answerSeconds * 1000,
    };
    return;
  }
  const tile = s.tiles[ph.tile];
  const att = s.players.find((p) => p.id === a)!;
  const def = s.players.find((p) => p.id === d)!;
  const marks = marksOf(ph.answers, [a, d], correct);
  if (ph.stake === "trophy") {
    if ((wins[a] ?? 0) >= needed && stealableTrophies(def) > 0) {
      def.stolenTrophies--;
      att.stolenTrophies++;
      endTurn(s, env, `${att.name} venceu o duelo e ROUBOU 1 troféu de ${def.name}! Resposta: ${correct}.`, marks);
    } else {
      endTurn(s, env, `${def.name} defendeu o troféu contra ${att.name}. Resposta: ${correct}.`, marks);
    }
    return;
  }
  tile.hitRound = s.round;
  if ((wins[a] ?? 0) >= needed) {
    tile.owner = a;
    tile.wall = false;
    tile.shield = false;
    const loot = Math.min(1, def.coins);
    def.coins -= loot;
    att.coins += loot;
    let extra = "";
    // Recompensa: tomar um terreno que resistiu 3+ vezes vale 1 troféu.
    if (tile.defesas >= 3) {
      att.earnedTrophies = (att.earnedTrophies ?? 0) + 1;
      extra += ` Derrubou uma fortaleza com ${tile.defesas} defesas: +1 troféu!`;
    }
    tile.defesas = 0;
    tile.lastDefRound = 0;
    if (def.insured) {
      def.insured = false;
      def.coins += 6;
      extra += ` O Seguro pagou 6 moedas para ${def.name}.`;
    }
    endTurn(s, env, `${att.name} venceu o duelo e tomou um terreno de ${def.name}! Resposta: ${correct}.${extra}`, marks);
  } else {
    tile.wall = false;
    const pay = Math.min(2, att.coins);
    att.coins -= pay;
    def.coins += pay;
    const gain = pay > 0 ? ` e ganhou ${coinsWord(pay)} de ${att.name}` : ` contra ${att.name}`;
    let extra = "";
    // Pedido do Victor (19/12): sem escudo depois da defesa. O prédio vai quebrando e cada
    // defesa conta (no máximo 1 por rodada). Na 2ª, 4ª e 6ª defesa o dono ganha 1 troféu.
    if (tile.lastDefRound !== s.round) {
      tile.defesas++;
      tile.lastDefRound = s.round;
      if (tile.defesas % 2 === 0 && tile.defesas <= 6) {
        def.earnedTrophies = (def.earnedTrophies ?? 0) + 1;
        extra = ` ${tile.defesas}ª defesa deste terreno: +1 troféu de resistência!`;
      }
    }
    endTurn(s, env, `${def.name} defendeu o terreno${gain}. Resposta: ${correct}.${extra}`, marks);
  }
}

/** Segundos para escolher o tema antes de ser sorteado (pedido do Victor, 19/12: 30 s). */
export const PICK_SECONDS = 30;
/** Quantos temas o defensor vê para escolher (sorteados entre todos). */
export const DEFENSE_THEMES = 6;

function pickThemes(env: Env, n: number): string[] {
  const all = categories(env.bank);
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(env.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all.slice(0, n);
}

function startOccupyQuestion(s: GameState, env: Env, player: PlayerId, tile: number, category: string) {
  s.phase = {
    kind: "occupyQuestion",
    player,
    tile,
    question: shuffleOptions(drawQuestion(s, env, category), env),
    deadline: env.now + s.settings.answerSeconds * 1000,
    answers: {},
  };
}

function startDuel(s: GameState, env: Env, ph: Extract<Phase, { kind: "pickCategory" }>, category: string) {
  const tile = s.tiles[ph.tile];
  s.phase = {
    stake: ph.stake ?? "tile",
    kind: "duel",
    attacker: ph.attacker,
    defender: ph.defender,
    tile: ph.tile,
    question: shuffleOptions(drawQuestion(s, env, category), env),
    deadline: env.now + s.settings.answerSeconds * 1000,
    answers: {},
    bestOf: tile?.wall ? 3 : 1,
    wins: {},
  };
}

// Aplica uma ação vinda de `from`. Devolve um novo estado, ou o mesmo se a ação for inválida.
export function apply(prev: GameState, from: PlayerId, action: Action, env: Env): GameState {
  const s: GameState = structuredClone(prev);
  const me = s.players.find((p) => p.id === from);
  const ph = s.phase;

  switch (action.type) {
    case "join": {
      const existing = s.players.find((p) => p.id === action.id);
      if (existing) {
        existing.connected = true;
        return s;
      }
      if (ph.kind !== "lobby" || s.players.length >= 4) return prev;
      const look = PLAYER_LOOKS[s.players.length];
      s.players.push({
        id: action.id,
        name: action.name.slice(0, 16) || `Jogador ${s.players.length + 1}`,
        color: look.color,
        symbol: look.symbol,
        coins: 5,
        boughtTrophies: 0,
        stolenTrophies: 0,
        connected: true,
        hand: [],
        cardsPlayed: 0,
        cartographer: false,
        earnedTrophies: 0,
        minigameWins: 0,
        hint: false,
        insured: false,
        overclock: false,
        offer: [],
      });
      log(s, `${action.name} entrou na sala.`);
      return s;
    }
    case "leave": {
      const p = s.players.find((x) => x.id === action.id);
      if (!p) return prev;
      if (ph.kind === "lobby") s.players = s.players.filter((x) => x.id !== action.id);
      else p.connected = false;
      log(s, `${p.name} saiu.`);
      return s;
    }
    case "start": {
      if (ph.kind !== "lobby" || s.players.length < 2) return prev;
      // Reunião geral (18/12): canto inicial sorteado, para o poder do distrito não depender da ordem de entrada.
      const corners = [...START_TILES];
      for (let i = corners.length - 1; i > 0; i--) {
        const j = Math.floor(env.random() * (i + 1));
        [corners[i], corners[j]] = [corners[j], corners[i]];
      }
      s.players.forEach((p, i) => (s.tiles[corners[i]].owner = p.id));
      log(s, "A partida começou!");
      startRound(s, env);
      return s;
    }
    case "tick": {
      if (ph.kind === "result" && env.now >= ph.until) {
        if (ph.next === "round") nextRound(s, env);
        else advance(s, env);
        return s;
      }
      if (ph.kind === "duel" && env.now >= ph.deadline) {
        resolveDuelRound(s, env);
        return s;
      }
      if (ph.kind === "occupyQuestion" && env.now >= ph.deadline) {
        resolveOccupy(s, env);
        return s;
      }
      if (ph.kind === "pickCategory" && ph.deadline && env.now >= ph.deadline) {
        const cats = ph.themes?.length ? ph.themes : categories(env.bank);
        startDuel(s, env, ph, cats[Math.floor(env.random() * cats.length)]);
        log(s, `${playerName(s, ph.defender)} demorou: o tema foi sorteado.`);
        return s;
      }
      if (ph.kind === "occupyPick" && env.now >= ph.deadline) {
        startOccupyQuestion(s, env, ph.player, ph.tile, ph.themes[Math.floor(env.random() * ph.themes.length)]);
        log(s, `${playerName(s, ph.player)} demorou: o tema foi sorteado.`);
        return s;
      }
      if (ph.kind === "minigame" && env.now >= ph.deadline) {
        resolveMinigame(s, env);
        return s;
      }
      return prev;
    }
  }

  if (!me) return prev;

  // Chat funciona em qualquer fase, para qualquer jogador da sala.
  if (action.type === "chat") {
    const text = String(action.text ?? "").replace(/\s+/g, " ").trim().slice(0, CHAT_MAX);
    if (!text) return prev;
    const chat = s.chat ?? [];
    const n = (chat[chat.length - 1]?.n ?? 0) + 1;
    s.chat = [...chat.slice(-49), { n, from, text }];
    return s;
  }

  if (ph.kind === "turn" && currentPlayer(s) === from) {
    switch (action.type) {
      case "occupy": {
        const tile = s.tiles[action.tile];
        if (!tile || tile.owner) return prev;
        if (!canReach(s, me, tile)) return prev;
        // Terreno livre é de graça, mas todo mundo disputa a mesma pergunta.
        // Pedido do Victor (19/12): antes, quem escolheu o terreno escolhe 1 entre 3 temas.
        s.phase = { kind: "occupyPick", player: from, tile: tile.id, themes: pickThemes(env, 3), deadline: env.now + PICK_SECONDS * 1000 };
        return s;
      }
      case "attack": {
        const tile = s.tiles[action.tile];
        if (!tile || !tile.owner || tile.owner === from) return prev;
        const cost = attackCost(s, tile);
        if (s.round < s.settings.attackFromRound || me.coins < cost) return prev;
        if (!canReach(s, me, tile)) return prev;
        me.coins -= cost;
        if (tile.shield) {
          tile.shield = false;
          announce(s, `O escudo de ${playerName(s, tile.owner)} anulou o ataque de ${me.name}!`, tile.owner, [from]);
          endTurn(s, env, `O escudo de ${playerName(s, tile.owner)} anulou o ataque de ${me.name}!`);
          return s;
        }
        s.phase = { kind: "pickCategory", attacker: from, defender: tile.owner, tile: tile.id, deadline: env.now + PICK_SECONDS * 1000, themes: pickThemes(env, DEFENSE_THEMES) };
        log(s, `${me.name} atacou ${playerName(s, tile.owner)}! O defensor escolhe o tema.`);
        return s;
      }
      case "fortify": {
        const tile = s.tiles[action.tile];
        if (!tile || tile.owner !== from || tile.wall || me.coins < s.settings.wallCost) return prev;
        me.coins -= s.settings.wallCost;
        tile.wall = true;
        endTurn(s, env, `${me.name} ergueu uma muralha: o próximo ataque ali vira melhor de 3.`);
        return s;
      }
      case "pass":
        endTurn(s, env, `${me.name} passou a vez.`);
        return s;
      // Cartas não gastam a ação principal (exceto Ladrão de Troféu): comprar e vender é livre, e dá para jogar 1 carta por turno.
      // Lojista: 3 ofertas por rodada para cada jogador. Carta Troféu dá +1 troféu na hora.
      case "buyCard": {
        const item = me.offer[action.slot];
        if (!item) return prev;
        const price = itemPrice(s, me, item);
        if (me.coins < price) return prev;
        if (item !== "trofeu" && me.hand.length >= s.settings.handLimit) return prev;
        me.coins -= price;
        me.offer[action.slot] = null;
        if (item === "trofeu") {
          me.boughtTrophies++;
          log(s, `${me.name} comprou a Carta Troféu RARA por ${price} moedas!`);
        } else {
          me.hand.push(item);
          log(s, `${me.name} comprou ${CARDS[item].name}.`);
        }
        return s;
      }
      case "sellCard": {
        if (!me.hand[action.index]) return prev;
        me.hand.splice(action.index, 1);
        me.coins += s.settings.cardSellPrice;
        log(s, `${me.name} vendeu uma carta.`);
        return s;
      }
      case "playCard": {
        const card = me.hand[action.index];
        if (!card || me.cardsPlayed >= cardLimit(s, me)) return prev;
        if (card === "escudo") {
          const tile = s.tiles[action.tile ?? -1];
          if (!tile || tile.owner !== from || tile.shield) return prev;
          tile.shield = true;
          announce(s, `${me.name} colocou um escudo num terreno.`, from);
        } else if (card === "maoLeve") {
          const target = s.players.find((p) => p.id === action.player);
          if (!target || target.id === from) return prev;
          const amount = Math.min(4, target.coins);
          target.coins -= amount;
          me.coins += amount;
          announce(s, `${me.name} usou Mão Leve e roubou ${coinsWord(amount)} de ${target.name}!`, from, [target.id]);
        } else if (card === "cartografo") {
          me.cartographer = true;
          announce(s, `${me.name} usou o Cartógrafo: pode agir longe da fronteira neste turno.`, from);
        } else if (card === "bomba") {
          for (const p of s.players) if (p.id !== from) p.coins = Math.max(0, p.coins - 3);
          announce(s, `${me.name} soltou uma Bomba de Moedas! Todos os outros perdem 3.`, from, s.players.filter((p) => p.id !== from).map((p) => p.id));
        } else if (card === "ladrao") {
          const target = s.players.find((p) => p.id === action.player);
          if (!target || target.id === from || stealableTrophies(target) < 1) return prev;
          me.hand.splice(action.index, 1);
          me.cardsPlayed++;
          s.phase = { kind: "pickCategory", attacker: from, defender: target.id, tile: -1, stake: "trophy", deadline: env.now + PICK_SECONDS * 1000, themes: pickThemes(env, DEFENSE_THEMES) };
          announce(s, `${me.name} usou Ladrão de Troféu contra ${target.name}! Duelo valendo 1 troféu.`, from, [target.id]);
          return s;
        } else if (card === "chantagem") {
          const target = s.players.find((p) => p.id === action.player);
          if (!target || target.id === from) return prev;
          if (target.coins >= 5) {
            target.coins -= 5;
            me.coins += 5;
            announce(s, `${me.name} chantageou ${target.name} e levou 5 moedas!`, from, [target.id]);
          } else if (stealableTrophies(target) > 0) {
            target.stolenTrophies--;
            me.stolenTrophies++;
            announce(s, `${target.name} não tinha 5 moedas: ${me.name} roubou 1 TROFÉU na chantagem!`, from, [target.id]);
          } else {
            const all = target.coins;
            target.coins = 0;
            me.coins += all;
            announce(s, `${target.name} estava liso: ${me.name} levou ${all === 0 ? "nada" : `as últimas ${coinsWord(all)}`}.`, from, [target.id]);
          }
        } else if (card === "dica") {
          if (me.hint) return prev;
          me.hint = true;
          announce(s, `${me.name} hackeou a próxima pergunta: 2 alternativas erradas vão sumir para ele.`, from);
        } else if (card === "seguro") {
          if (me.insured) return prev;
          me.insured = true;
          announce(s, `${me.name} fez um Seguro: se perder terreno antes do próximo turno, recebe 6 moedas.`, from);
        } else if (card === "overclock") {
          if (me.overclock) return prev;
          me.overclock = true;
          announce(s, `${me.name} ligou o Overclock: pontos x1,25 no próximo minigame!`, from);
        } else if (card === "sabotagem") {
          const tile = s.tiles[action.tile ?? -1];
          if (!tile || !tile.owner || tile.owner === from || (!tile.wall && !tile.shield)) return prev;
          tile.wall = false;
          tile.shield = false;
          announce(s, `${me.name} sabotou um terreno de ${playerName(s, tile.owner)}: muralha e escudo no chão!`, from, [tile.owner]);
        } else if (card === "imposto") {
          const payers = s.players.filter((p) => p.id !== from && p.coins > me.coins);
          let got = 0;
          for (const p of payers) {
            const n = Math.min(2, p.coins);
            p.coins -= n;
            got += n;
          }
          me.coins += got;
          announce(s, payers.length ? `${me.name} cobrou Imposto: ${payers.map((p) => p.name).join(", ")} pagaram, total ${coinsWord(got)}.` : `${me.name} cobrou Imposto, mas ninguém tinha mais moedas que ele.`, from, payers.map((p) => p.id));
        } else if (card === "hackerLoja") {
          me.offer = rollOffer(s, env);
          announce(s, `${me.name} hackeou a loja e ganhou ofertas novas.`, from);
        }
        me.hand.splice(action.index, 1);
        me.cardsPlayed++;
        return s;
      }
    }
  }

  if (ph.kind === "pickCategory" && action.type === "pickCategory" && from === ph.defender) {
    const allowed = ph.themes?.length ? ph.themes : categories(env.bank);
    if (!allowed.includes(action.category)) return prev;
    startDuel(s, env, ph, action.category);
    return s;
  }

  if (ph.kind === "occupyPick" && action.type === "pickTheme" && from === ph.player) {
    if (!ph.themes.includes(action.category)) return prev;
    startOccupyQuestion(s, env, ph.player, ph.tile, action.category);
    return s;
  }

  if (ph.kind === "minigame" && action.type === "mgScore") {
    if (ph.scores[from] != null || env.now < ph.startAt) return prev;
    const raw = Number(action.score);
    if (!Number.isFinite(raw)) return prev;
    const score = Math.max(0, Math.min(2000, Math.round(raw * (me.overclock ? 1.25 : 1))));
    ph.scores = { ...ph.scores, [from]: score };
    if (s.players.filter((p) => p.connected).every((p) => ph.scores[p.id] != null)) resolveMinigame(s, env);
    return s;
  }

  if (ph.kind === "duel" && action.type === "answer" && (from === ph.attacker || from === ph.defender)) {
    if (ph.answers[from]) return prev;
    ph.answers = { ...ph.answers, [from]: { option: action.option, at: env.now } };
    if (ph.answers[ph.attacker] && ph.answers[ph.defender]) resolveDuelRound(s, env);
    return s;
  }

  if (ph.kind === "occupyQuestion" && action.type === "answer") {
    if (ph.answers[from]) return prev;
    ph.answers = { ...ph.answers, [from]: { option: action.option, at: env.now } };
    const everyone = s.players.filter((p) => p.connected).every((p) => ph.answers[p.id]);
    if (everyone) resolveOccupy(s, env);
    return s;
  }

  return prev;
}
