import { describe, expect, it } from "vitest";
import bankJson from "../src/data/perguntas_lote3.json";
import { Action, Env, GameState, POWER, Question, apply, attackCost, canReach, currentPlayer, hiddenOption, itemPrice, neighbors, newGame, trophiesOf } from "../src/rules";

const bank = (bankJson as { perguntas: Question[] }).perguntas;
let clock = 0;
const env = (): Env => ({ now: clock, bank, random: Math.random });

function setup(n = 2): GameState {
  let s = newGame();
  for (let i = 0; i < n; i++) s = apply(s, `p${i}`, { type: "join", id: `p${i}`, name: `J${i}` }, env());
  return apply(s, "p0", { type: "start" }, env());
}

function skipResult(s: GameState): GameState {
  clock += 3000;
  return apply(s, "p0", { type: "tick" }, env());
}

describe("regras", () => {
  it("começa com renda e cada jogador num canto", () => {
    const s = setup(4);
    expect(s.round).toBe(1);
    expect(s.tiles.filter((t) => t.owner).length).toBe(4);
    expect(s.players.every((p) => p.coins === 6)).toBe(true);
  });

  // Abre a disputa por um terreno livre vizinho de quem está na vez.
  function openOccupy(n: number) {
    let s = setup(n);
    const me = currentPlayer(s)!;
    const base = s.tiles.find((t) => t.owner === me)!;
    const target = s.tiles.find((t) => !t.owner && Math.abs(t.row - base.row) + Math.abs(t.col - base.col) === 1)!;
    const coins = s.players.find((p) => p.id === me)!.coins;
    s = apply(s, me, { type: "occupy", tile: target.id }, env());
    const q = (s.phase as { question: Question }).question;
    const right = String(q.resposta);
    const wrong = q.opcoes!.find((o) => o !== right)!;
    const others = s.order.filter((id) => id !== me);
    return { s, me, target, coins, right, wrong, others };
  }

  const coinsOf = (s: GameState, id: string) => s.players.find((p) => p.id === id)!.coins;

  it("terreno livre não custa moedas e todos respondem", () => {
    let { s, me, coins, right } = openOccupy(3);
    expect(s.phase.kind).toBe("occupyQuestion");
    expect(coinsOf(s, me)).toBe(coins);
    s = apply(s, me, { type: "answer", option: right }, env());
    expect(s.phase.kind).toBe("occupyQuestion");
  });

  it("quem escolheu acerta: leva o terreno; moedas vão pela velocidade (2, 1, 0)", () => {
    let { s, me, target, right, others } = openOccupy(3);
    const c0 = s.order.map((id) => coinsOf(s, id));
    s = apply(s, others[0], { type: "answer", option: right }, env());
    clock += 500;
    s = apply(s, me, { type: "answer", option: right }, env());
    clock += 500;
    s = apply(s, others[1], { type: "answer", option: right }, env());
    expect(s.tiles[target.id].owner).toBe(me);
    const gain = (id: string) => coinsOf(s, id) - c0[s.order.indexOf(id)];
    expect(gain(others[0])).toBe(2);
    expect(gain(me)).toBe(1);
    expect(gain(others[1])).toBe(0);
    const marks = (s.phase as { marks?: { ok: boolean }[] }).marks!;
    expect(marks.length).toBe(3);
    expect(marks.every((m) => m.ok)).toBe(true);
  });

  it("quem escolheu erra: terreno continua livre, mesmo que outros acertem (e eles ganham moedas)", () => {
    let { s, me, target, right, wrong, others } = openOccupy(3);
    const before = coinsOf(s, others[1]);
    s = apply(s, me, { type: "answer", option: wrong }, env());
    s = apply(s, others[1], { type: "answer", option: right }, env());
    s = apply(s, others[0], { type: "answer", option: wrong }, env());
    expect(s.tiles[target.id].owner).toBeNull();
    expect(coinsOf(s, others[1])).toBe(before + 2);
    expect(s.phase.kind).toBe("result");
  });

  it("tempo esgotado: resolve com quem respondeu", () => {
    let { s, target, others } = openOccupy(2);
    clock += 60_000;
    s = apply(s, others[0], { type: "tick" }, env());
    expect(s.tiles[target.id].owner).toBeNull();
    expect(s.phase.kind).toBe("result");
  });

  it("não ocupa terreno longe sem o Cartógrafo", () => {
    const s = setup(2);
    const me = currentPlayer(s)!;
    const far = s.tiles.find((t) => !t.owner && t.row === 2 && t.col === 2)!;
    expect(apply(s, me, { type: "occupy", tile: far.id }, env())).toBe(s);
  });

  it("loja: 3 ofertas por rodada; Carta Troféu dá +1 troféu e o preço sobe", () => {
    let s = setup(2);
    const me = currentPlayer(s)!;
    const meP = () => s.players.find((p) => p.id === me)!;
    expect(meP().offer.length).toBe(3);
    expect(new Set(meP().offer).size).toBe(3);
    meP().coins = 100;
    meP().offer = ["trofeu", "escudo", "ladrao"];
    s = apply(s, me, { type: "buyCard", slot: 0 }, env());
    expect(meP().coins).toBe(85);
    expect(trophiesOf(s, me)).toBe(1);
    expect(meP().offer[0]).toBeNull();
    expect(apply(s, me, { type: "buyCard", slot: 0 }, env())).toBe(s);
    s = apply(s, me, { type: "buyCard", slot: 2 }, env());
    expect(meP().hand).toEqual(["ladrao"]);
    expect(meP().coins).toBe(78);
  });

  it("Carta Troféu é rara nas ofertas", () => {
    let rare = 0;
    for (let i = 0; i < 400; i++) {
      const s = setup(2);
      if (s.players[0].offer.includes("trofeu")) rare++;
    }
    expect(rare).toBeGreaterThan(20);
    expect(rare).toBeLessThan(140);
  });

  function duelSetup() {
    let s = setup(2);
    s.round = 4;
    const [a, d] = s.order;
    return { s, a, d };
  }

  it("Ladrão de Troféu: vence o duelo e rouba 1 troféu; empate é da defesa", () => {
    let { s, a, d } = duelSetup();
    s.players.find((p) => p.id === d)!.boughtTrophies = 2;
    s.players.find((p) => p.id === a)!.hand = ["ladrao", "ladrao"];
    let t = apply(s, a, { type: "playCard", index: 0, player: d }, env());
    expect(t.phase.kind).toBe("pickCategory");
    t = apply(t, d, { type: "pickCategory", category: "Games" }, env());
    const q = (t.phase as { question: Question }).question;
    const wrong = q.opcoes!.find((o) => o !== String(q.resposta))!;
    const tie = apply(apply(t, a, { type: "answer", option: String(q.resposta) }, env()), d, { type: "answer", option: String(q.resposta) }, env());
    expect(trophiesOf(tie, a)).toBe(0);
    t = apply(apply(t, a, { type: "answer", option: String(q.resposta) }, env()), d, { type: "answer", option: wrong }, env());
    expect(trophiesOf(t, a)).toBe(1);
    expect(trophiesOf(t, d)).toBe(1);
  });

  it("Ladrão de Troféu não pode mirar quem não tem troféu", () => {
    const { s, a, d } = duelSetup();
    s.players.find((p) => p.id === a)!.hand = ["ladrao"];
    expect(apply(s, a, { type: "playCard", index: 0, player: d }, env())).toBe(s);
  });

  it("Chantagem: 5 moedas, ou 1 troféu comprado se o alvo não tiver 5", () => {
    let { s, a, d } = duelSetup();
    const P = (st: GameState, id: string) => st.players.find((p) => p.id === id)!;
    P(s, a).hand = ["chantagem"];
    P(s, d).coins = 10;
    let t = apply(s, a, { type: "playCard", index: 0, player: d }, env());
    expect(P(t, d).coins).toBe(5);
    P(s, d).coins = 3;
    P(s, d).boughtTrophies = 1;
    t = apply(s, a, { type: "playCard", index: 0, player: d }, env());
    expect(trophiesOf(t, d)).toBe(0);
    expect(trophiesOf(t, a)).toBe(1);
    expect(P(t, d).coins).toBe(3);
  });

  // Dá ao jogador os 4 terrenos de um distrito.
  function dominate(s: GameState, id: string, region: number) {
    for (const t of s.tiles) if (t.region === region) t.owner = id;
  }

  it("poderes dos distritos", () => {
    let { s, a, d } = duelSetup();
    const A = s.players.find((p) => p.id === a)!;
    // Mercado Pixel: desconto de 2
    expect(itemPrice(s, A, "escudo")).toBe(4);
    dominate(s, a, POWER.mercado);
    expect(itemPrice(s, A, "escudo")).toBe(2);
    // Torre Holo: atacar o dono custa +3
    dominate(s, d, POWER.holo);
    const holoTile = s.tiles.find((t) => t.region === POWER.holo)!;
    expect(attackCost(s, holoTile)).toBe(s.settings.attackCost + 3);
    // Distrito Chip: some uma errada
    const q = { id: "x", categoria: "c", formato: "m", pergunta: "?", opcoes: ["a", "b", "c", "d"], resposta: "c" };
    expect(hiddenOption(s, a, q)).toBeNull();
    dominate(s, a, POWER.chip);
    const hid = hiddenOption(s, a, q);
    expect(["a", "b", "d"]).toContain(hid);
    expect(hiddenOption(s, a, q)).toBe(hid);
    // Porto Laser: alcança terreno inimigo a 2 casas
    for (const t of s.tiles) t.owner = null;
    dominate(s, a, POWER.laser);
    const far = s.tiles.find((t) => t.region !== POWER.laser && s.tiles.some((n) => n.owner === a && Math.abs(n.row - t.row) + Math.abs(n.col - t.col) === 2))!;
    far.owner = d;
    expect(canReach(s, A, far)).toBe(true);
  });

  it("Vila Circuito: 2 cartas por turno", () => {
    let { s, a } = duelSetup();
    const P = (st: GameState) => st.players.find((p) => p.id === a)!;
    P(s).hand = ["bomba", "bomba"];
    let t = apply(s, a, { type: "playCard", index: 0 }, env());
    expect(apply(t, a, { type: "playCard", index: 0 }, env())).toBe(t);
    dominate(s, a, POWER.circuito);
    t = apply(apply(s, a, { type: "playCard", index: 0 }, env()), a, { type: "playCard", index: 0 }, env());
    expect(P(t).hand.length).toBe(0);
  });

  it("preço do troféu sobe a cada compra (via loja)", () => {
    let s = setup(2);
    const me = currentPlayer(s)!;
    s.players.find((p) => p.id === me)!.coins = 100;
    s.players.find((p) => p.id === me)!.offer = ["trofeu", null, null];
    s = apply(s, me, { type: "buyCard", slot: 0 }, env());
    expect(s.players.find((p) => p.id === me)!.coins).toBe(85);
    expect(trophiesOf(s, me)).toBe(1);
  });

  it("duelo: os dois acertam, empate é da defesa", () => {
    let s = setup(2);
    s.round = 4;
    const [a, d] = s.order;
    const target = s.tiles.find((t) => t.owner === d)!;
    neighbors(target, s.tiles)[0].owner = a;
    s = apply(s, a, { type: "attack", tile: target.id }, env());
    s = apply(s, d, { type: "pickCategory", category: "Mundo" }, env());
    const q = (s.phase as { question: Question }).question;
    s = apply(s, d, { type: "answer", option: String(q.resposta) }, env());
    clock += 3000;
    s = apply(s, a, { type: "answer", option: String(q.resposta) }, env());
    expect(s.tiles[target.id].owner).toBe(d);
  });

  it("duelo: ninguém acerta, defensor vence; atacante vence se acerta", () => {
    let s = setup(2);
    s.round = 4;
    const [a, d] = s.order;
    s.tiles[1].owner = a;
    s.tiles[2].owner = d;
    s.players.forEach((p) => (p.coins = 20));
    s = apply(s, a, { type: "attack", tile: 2 }, env());
    expect(s.phase.kind).toBe("pickCategory");
    s = apply(s, d, { type: "pickCategory", category: "Games" }, env());
    expect(s.phase.kind).toBe("duel");
    const q = (s.phase as { question: Question }).question;
    const wrong = q.opcoes!.find((o) => o !== String(q.resposta))!;
    s = apply(s, a, { type: "answer", option: String(q.resposta) }, env());
    s = apply(s, d, { type: "answer", option: wrong }, env());
    expect(s.tiles[2].owner).toBe(a);
  });

  it("troféu de coroa de distrito não pode ser roubado (sem dívida de troféu)", () => {
    const { s, a, d } = duelSetup();
    dominate(s, d, POWER.chip);
    expect(trophiesOf(s, d)).toBe(2);
    s.players.find((p) => p.id === a)!.hand = ["ladrao", "chantagem"];
    expect(apply(s, a, { type: "playCard", index: 0, player: d }, env())).toBe(s);
    s.players.find((p) => p.id === d)!.coins = 0;
    const t = apply(s, a, { type: "playCard", index: 1, player: d }, env());
    expect(trophiesOf(t, d)).toBe(2);
    expect(t.players.find((p) => p.id === d)!.stolenTrophies).toBe(0);
  });

  it("defensor que demora tem o tema sorteado", () => {
    let s = setup(2);
    s.round = 4;
    const [a, d] = s.order;
    const target = s.tiles.find((t) => t.owner === d)!;
    neighbors(target, s.tiles)[0].owner = a;
    s = apply(s, a, { type: "attack", tile: target.id }, env());
    expect(s.phase.kind).toBe("pickCategory");
    clock += 13_000;
    s = apply(s, a, { type: "tick" }, env());
    expect(s.phase.kind).toBe("duel");
  });

  it("canto inicial é sorteado", () => {
    const corners = new Set<number>();
    for (let i = 0; i < 40; i++) corners.add(setup(2).tiles.find((t) => t.owner === "p0")!.id);
    expect(corners.size).toBeGreaterThan(1);
  });

  it("banco grande: 300+ perguntas jogáveis e sem repetir na partida", () => {
    const clickable = bank.filter((q) => q.opcoes && q.opcoes.length > 1 && q.opcoes.includes(String(q.resposta)));
    expect(clickable.length).toBeGreaterThanOrEqual(300);
    let s = setup(2);
    const seen = new Set<string>();
    for (let i = 0; i < 120; i++) {
      const me = currentPlayer(s)!;
      const base = s.tiles.find((t) => t.owner === me)!;
      const free = neighbors(base, s.tiles).find((t) => !t.owner) ?? s.tiles.find((t) => !t.owner)!;
      s.players.find((p) => p.id === me)!.cartographer = true;
      const t = apply(s, me, { type: "occupy", tile: free.id }, env());
      const q = (t.phase as { question: Question }).question;
      expect(seen.has(q.id)).toBe(false);
      seen.add(q.id);
      s = { ...s, usedQuestions: t.usedQuestions };
    }
  });

  it("partida aleatória chega ao fim com ranking 10/6/3/1", () => {
    let s = setup(4);
    const acts = (id: string, st: GameState): Action[] => [
      ...st.tiles.map((t) => ({ type: "occupy", tile: t.id }) as Action),
      ...st.tiles.map((t) => ({ type: "attack", tile: t.id }) as Action),
      { type: "buyCard", slot: 0 }, { type: "buyCard", slot: 1 }, { type: "buyCard", slot: 2 },
      { type: "playCard", index: 0, player: st.players.find((p) => p.id !== id)!.id },
      { type: "pass" },
    ];
    for (let i = 0; i < 5000 && s.phase.kind !== "gameOver"; i++) {
      const ph = s.phase;
      if (ph.kind === "turn") {
        const id = currentPlayer(s)!;
        const opts = acts(id, s);
        const next = apply(s, id, opts[Math.floor(Math.random() * opts.length)], env());
        s = next === s ? apply(s, id, { type: "pass" }, env()) : next;
      } else if (ph.kind === "pickCategory") s = apply(s, ph.defender, { type: "pickCategory", category: "Mundo" }, env());
      else if (ph.kind === "duel") {
        s = apply(s, ph.attacker, { type: "answer", option: ph.question.opcoes![0] }, env());
        if (s.phase.kind === "duel") s = apply(s, ph.defender, { type: "answer", option: ph.question.opcoes![1] }, env());
      } else if (ph.kind === "occupyQuestion") {
        for (const id of s.order) if (s.phase.kind === "occupyQuestion") s = apply(s, id, { type: "answer", option: ph.question.opcoes![Math.floor(Math.random() * 4)] }, env());
      }
      else s = skipResult(s);
    }
    expect(s.phase.kind).toBe("gameOver");
    const r = (s.phase as { ranking: { lobbyPoints: number; title?: string }[] }).ranking;
    expect(r.map((x) => x.lobbyPoints)).toEqual([10, 6, 3, 1]);
    expect(r[3].title).toBe("Banco do Rei");
  });
});

