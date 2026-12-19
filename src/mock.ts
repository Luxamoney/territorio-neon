// Partida de exemplo só para gerar a imagem de prévia do visual (abre com #mock).
import { GameState, Question, apply, newGame } from "./rules";

export function mockState(bank: Question[], variant = ""): GameState {
  const env = { now: 0, bank, random: () => 0.3 };
  let s = newGame();
  ["Victor", "Neo", "Pixel", "Zica"].forEach((n, i) => (s = apply(s, `p${i}`, { type: "join", id: `p${i}`, name: n }, env)));
  s = apply(s, "p0", { type: "start" }, env);
  const own: Record<string, number[]> = { p0: [0, 1, 6, 7, 13], p1: [4, 5, 10, 11], p2: [18, 19, 12], p3: [23, 22, 17, 16, 21] };
  for (const t of s.tiles) t.owner = null;
  for (const [p, ids] of Object.entries(own)) for (const id of ids) s.tiles[id].owner = p;
  s.tiles[17].wall = true;
  s.tiles[10].shield = true;
  s.tiles[10].defesas = 1;
  s.tiles[5].defesas = 2;
  s.tiles[22].defesas = 3;
  s.round = 6;
  s.order = ["p0", "p1", "p2", "p3"];
  s.turnIndex = 0;
  s.phase = { kind: "turn" };
  const coins = [14, 9, 6, 11];
  s.players.forEach((p, i) => (p.coins = coins[i]));
  s.players[0].hand = ["escudo", "maoLeve", "bomba"];
  s.players[1].hand = ["cartografo"];
  s.players[3].hand = ["escudo", "bomba"];
  s.players[1].boughtTrophies = 1;
  s.log = [
    "Rodada 6 começou. Renda paga: 1 moeda por terreno.",
    "Zica fortificou um terreno em Porto Laser.",
    "Pixel perdeu o duelo de Games para Zica.",
    "Neo dominou Torre Holo e ganhou 2 troféus!",
    "Victor acertou e ocupou um terreno em Mercado Pixel.",
  ];
  s.players[0].hand = ["escudo", "ladrao", "chantagem"];
  s.players[0].offer = ["maoLeve", "trofeu", "ladrao"];
  if (variant === "loja") s.players[0].hand = ["escudo"];
  const q = bank.find((x) => x.opcoes && x.opcoes.length === 4)!;
  const later = Date.now() + 11_000;
  if (variant === "pergunta") {
    s.phase = { kind: "occupyQuestion", player: "p0", tile: 8, question: q, deadline: later, answers: { p2: { option: q.opcoes![0], at: 0 } } };
  } else if (variant === "duelo") {
    s.phase = { kind: "duel", attacker: "p0", defender: "p1", tile: 10, question: q, deadline: later, answers: {}, bestOf: 3, wins: { p0: 1, p1: 0 } };
  } else if (variant === "assistir") {
    s.phase = { kind: "duel", attacker: "p0", defender: "p1", tile: 10, question: q, deadline: later, answers: { p0: { option: q.opcoes![2], at: 0 } }, bestOf: 1, wins: {} };
  } else if (variant === "vs") {
    s.phase = { kind: "pickCategory", attacker: "p0", defender: "p1", tile: 10 };
  } else if (variant === "fim") {
    s.phase = {
      kind: "gameOver",
      ranking: [
        { player: "p0", trophies: 7, tiles: 8, coins: 12, minigameWins: 2, lobbyPoints: 10 },
        { player: "p3", trophies: 5, tiles: 7, coins: 9, minigameWins: 2, lobbyPoints: 6 },
        { player: "p1", trophies: 4, tiles: 5, coins: 3, minigameWins: 2, lobbyPoints: 3 },
        { player: "p2", trophies: 1, tiles: 4, coins: 2, minigameWins: 2, lobbyPoints: 1, title: "Banco do Rei" },
      ],
    };
  }
  return s;
}
