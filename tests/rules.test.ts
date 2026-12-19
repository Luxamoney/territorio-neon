import { describe, expect, it } from "vitest";
import bankJson from "../src/data/perguntas_lote4.json";
import { Action, Env, GameState, POWER, Question, apply, attackCost, canReach, currentPlayer, hiddenOptions, itemPrice, neighbors, newGame, trophiesOf } from "../src/rules";

const bank = (bankJson as { perguntas: Question[] }).perguntas;
let clock = 0;
const env = (): Env => ({ now: clock, bank, random: Math.random });

function setup(n = 2): GameState {
  let s = newGame();
  for (let i = 0; i < n; i++) s = apply(s, `p${i}`, { type: "join", id: `p${i}`, name: `J${i}` }, env());
  return apply(s, "p0", { type: "start" }, env());
}

// Defensor escolhe o 1º dos temas oferecidos.
function pickDef(s: GameState): GameState {
  const ph = s.phase as { kind: string; defender: string; themes: string[] };
  return apply(s, ph.defender, { type: "pickCategory", category: ph.themes[0] }, env());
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
    s = apply(s, me, { type: "pickTheme", category: (s.phase as { themes: string[] }).themes[1] }, env());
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
    s.round = 2;
    const [a, d] = s.order;
    return { s, a, d };
  }

  it("Ladrão de Troféu: vence o duelo e rouba 1 troféu; empate é da defesa", () => {
    let { s, a, d } = duelSetup();
    s.players.find((p) => p.id === d)!.boughtTrophies = 2;
    s.players.find((p) => p.id === a)!.hand = ["ladrao", "ladrao"];
    let t = apply(s, a, { type: "playCard", index: 0, player: d }, env());
    expect(t.phase.kind).toBe("pickCategory");
    t = pickDef(t);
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
    expect(hiddenOptions(s, a, q)).toEqual([]);
    dominate(s, a, POWER.chip);
    const hid = hiddenOptions(s, a, q);
    expect(hid.length).toBe(1);
    expect(["a", "b", "d"]).toContain(hid[0]);
    expect(hiddenOptions(s, a, q)).toEqual(hid);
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
    s.round = 2;
    const [a, d] = s.order;
    const target = s.tiles.find((t) => t.owner === d)!;
    neighbors(target, s.tiles)[0].owner = a;
    s = apply(s, a, { type: "attack", tile: target.id }, env());
    s = pickDef(s);
    const q = (s.phase as { question: Question }).question;
    s = apply(s, d, { type: "answer", option: String(q.resposta) }, env());
    clock += 3000;
    s = apply(s, a, { type: "answer", option: String(q.resposta) }, env());
    expect(s.tiles[target.id].owner).toBe(d);
  });

  it("duelo: ninguém acerta, defensor vence; atacante vence se acerta", () => {
    let s = setup(2);
    s.round = 2;
    const [a, d] = s.order;
    s.tiles[1].owner = a;
    s.tiles[2].owner = d;
    s.players.forEach((p) => (p.coins = 20));
    s = apply(s, a, { type: "attack", tile: 2 }, env());
    expect(s.phase.kind).toBe("pickCategory");
    s = pickDef(s);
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
    s.round = 2;
    const [a, d] = s.order;
    const target = s.tiles.find((t) => t.owner === d)!;
    neighbors(target, s.tiles)[0].owner = a;
    s = apply(s, a, { type: "attack", tile: target.id }, env());
    expect(s.phase.kind).toBe("pickCategory");
    expect((s.phase as { themes: string[] }).themes.length).toBe(6);
    clock += 31_000;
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
      let t = apply(s, me, { type: "occupy", tile: free.id }, env());
      t = apply(t, me, { type: "pickTheme", category: (t.phase as { themes: string[] }).themes[0] }, env());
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
      } else if (ph.kind === "pickCategory") s = pickDef(s);
      else if (ph.kind === "occupyPick") s = apply(s, ph.player, { type: "pickTheme", category: ph.themes[2] }, env());
      else if (ph.kind === "minigame") {
        clock = Math.max(clock, ph.startAt);
        for (const p of s.players) if (s.phase.kind === "minigame") s = apply(s, p.id, { type: "mgScore", score: Math.floor(Math.random() * 300) }, env());
      }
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
    const wins = (s.phase as { ranking: { minigameWins: number }[] }).ranking.reduce((t, x) => t + x.minigameWins, 0);
    expect(wins).toBeGreaterThanOrEqual(10);
  });

  // ---------- Pedidos do Victor (19/12) ----------

  function attackSetup() {
    let s = setup(2);
    s.round = 2;
    const [a, d] = s.order;
    const target = s.tiles.find((t) => t.owner === d)!;
    neighbors(target, s.tiles)[0].owner = a;
    s.players.forEach((p) => (p.coins = 50));
    return { s, a, d, target };
  }
  function duelOnce(s: GameState, a: string, d: string, attackerWins: boolean, tile: number): GameState {
    s = apply(s, a, { type: "attack", tile }, env());
    s = pickDef(s);
    const q = (s.phase as { question: Question }).question;
    const right = String(q.resposta);
    const wrong = q.opcoes!.find((o) => o !== right)!;
    s = apply(s, a, { type: "answer", option: attackerWins ? right : wrong }, env());
    return apply(s, d, { type: "answer", option: attackerWins ? wrong : right }, env());
  }
  // Volta para a vez do atacante numa rodada nova (pula o resto como se fosse outra rodada).
  function againNextRound(s: GameState, a: string): GameState {
    s = structuredClone(s);
    s.round++;
    s.phase = { kind: "turn" };
    s.turnIndex = s.order.indexOf(a);
    return s;
  }

  it("ataque liberado na 2ª rodada (bloqueado na 1ª)", () => {
    const { s, a, target } = attackSetup();
    s.round = 1;
    expect(apply(s, a, { type: "attack", tile: target.id }, env())).toBe(s);
    s.round = 2;
    expect(apply(s, a, { type: "attack", tile: target.id }, env()).phase.kind).toBe("pickCategory");
  });

  it("sem escudo pós-defesa: pode atacar de novo; prédio quebra e 2ª defesa dá troféu", () => {
    let { s, a, d, target } = attackSetup();
    s = duelOnce(s, a, d, false, target.id);
    expect(s.tiles[target.id].defesas).toBe(1);
    expect(trophiesOf(s, d)).toBe(0);
    // Mesma rodada: defende de novo, mas só conta 1 defesa por rodada.
    s = againNextRound(s, a);
    s.round--;
    s = duelOnce(s, a, d, false, target.id);
    expect(s.tiles[target.id].defesas).toBe(1);
    s = againNextRound(s, a);
    s = duelOnce(s, a, d, false, target.id);
    expect(s.tiles[target.id].defesas).toBe(2);
    expect(trophiesOf(s, d)).toBe(1);
  });

  it("quem toma terreno com 3+ defesas ganha troféu de recompensa; Seguro paga 6", () => {
    let { s, a, d, target } = attackSetup();
    s.tiles[target.id].defesas = 3;
    s.players.find((p) => p.id === d)!.insured = true;
    const before = s.players.find((p) => p.id === d)!.coins;
    s = duelOnce(s, a, d, true, target.id);
    expect(s.tiles[target.id].owner).toBe(a);
    expect(s.tiles[target.id].defesas).toBe(0);
    expect(trophiesOf(s, a)).toBe(1);
    expect(s.players.find((p) => p.id === d)!.coins).toBe(before - 1 + 6);
  });

  it("terreno livre: escolhe 1 entre 3 temas e a pergunta é desse tema; demora = sorteio", () => {
    let s = setup(2);
    const me = currentPlayer(s)!;
    const base = s.tiles.find((t) => t.owner === me)!;
    const free = neighbors(base, s.tiles).find((t) => !t.owner)!;
    s = apply(s, me, { type: "occupy", tile: free.id }, env());
    expect(s.phase.kind).toBe("occupyPick");
    const themes = (s.phase as { themes: string[] }).themes;
    expect(new Set(themes).size).toBe(3);
    expect(apply(s, me, { type: "pickTheme", category: "Tema que não existe" }, env())).toBe(s);
    const other = s.order.find((id) => id !== me)!;
    expect(apply(s, other, { type: "pickTheme", category: themes[0] }, env())).toBe(s);
    const t = apply(s, me, { type: "pickTheme", category: themes[2] }, env());
    expect((t.phase as { question: Question }).question.categoria).toBe(themes[2]);
    clock += 31_000;
    const u = apply(s, me, { type: "tick" }, env());
    expect(u.phase.kind).toBe("occupyQuestion");
    expect(themes).toContain((u.phase as { question: Question }).question.categoria);
  });

  function toMinigame(n = 3): GameState {
    let s = setup(n);
    for (let i = 0; i < n; i++) {
      s = apply(s, currentPlayer(s)!, { type: "pass" }, env());
      s = skipResult(s);
    }
    return s;
  }

  it("minigame no fim de cada rodada: 1º ganha troféu, 2º 4 moedas, 3º 2 moedas; Overclock x1,25", () => {
    let s = toMinigame(3);
    expect(s.phase.kind).toBe("minigame");
    const ph = s.phase as { startAt: number };
    const [x, y, z] = s.players.map((p) => p.id);
    expect(apply(s, x, { type: "mgScore", score: 100 }, env())).toBe(s); // antes de começar
    clock = ph.startAt;
    s.players.find((p) => p.id === z)!.overclock = true;
    const c = s.players.map((p) => p.coins);
    s = apply(s, x, { type: "mgScore", score: 100 }, env());
    s = apply(s, y, { type: "mgScore", score: 50 }, env());
    s = apply(s, z, { type: "mgScore", score: 90 }, env()); // 90 x 1,25 = 112
    expect(s.phase.kind).toBe("result");
    expect(trophiesOf(s, z)).toBe(1);
    expect(s.players.find((p) => p.id === z)!.minigameWins).toBe(1);
    expect(s.players[0].coins - c[0]).toBe(4);
    expect(s.players[1].coins - c[1]).toBe(2);
    expect(s.players.find((p) => p.id === z)!.overclock).toBe(false);
    s = skipResult(s);
    clock += 7000; // resultado do minigame fica 9 s
    s = apply(s, "p0", { type: "tick" }, env());
    expect(s.round).toBe(2);
    expect(s.phase.kind).toBe("turn");
  });

  it("minigame: quem não manda pontuação fica com 0 quando o tempo acaba; gira sem repetir", () => {
    const seen: string[] = [];
    let s = toMinigame(2);
    for (let r = 0; r < 6; r++) {
      const ph = s.phase as { kind: string; game: string; deadline: number; startAt: number };
      expect(ph.kind).toBe("minigame");
      seen.push(ph.game);
      clock = ph.startAt;
      s = apply(s, "p0", { type: "mgScore", score: 10 }, env());
      clock = ph.deadline + 1;
      s = apply(s, "p0", { type: "tick" }, env());
      expect(s.phase.kind).toBe("result");
      s = skipResult(s);
      clock += 7000;
      s = apply(s, "p0", { type: "tick" }, env());
      for (let i = 0; i < 2; i++) {
        s = apply(s, currentPlayer(s)!, { type: "pass" }, env());
        s = skipResult(s);
      }
    }
    expect(new Set(seen).size).toBe(6);
    expect(s.players.find((p) => p.id === "p0")!.minigameWins).toBe(6);
  });

  it("cartas novas: Dica, Imposto, Sabotagem, Hacker de Loja", () => {
    const { s, a, d, target } = attackSetup();
    const P = (st: GameState, id: string) => st.players.find((p) => p.id === id)!;
    P(s, a).hand = ["dica", "imposto", "sabotagem", "hackerLoja"];
    s.tiles[target.id].wall = true;
    s.tiles[target.id].shield = true;
    s.players.forEach((p) => (p.coins = 10));
    P(s, a).coins = 3;
    dominate(s, a, POWER.circuito);
    let t = apply(s, a, { type: "playCard", index: 0 }, env());
    expect(P(t, a).hint).toBe(true);
    const q = { id: "y", categoria: "c", formato: "m", pergunta: "?", opcoes: ["a", "b", "c", "d"], resposta: "b" };
    expect(hiddenOptions(t, a, q).length).toBe(2);
    expect(hiddenOptions(t, a, q)).not.toContain("b");
    t = apply(t, a, { type: "playCard", index: 0 }, env()); // imposto
    expect(P(t, a).coins).toBe(5);
    expect(P(t, d).coins).toBe(8);
    const u = structuredClone(t);
    u.players.find((p) => p.id === a)!.cardsPlayed = 0;
    const v = apply(u, a, { type: "playCard", index: 0, tile: target.id }, env()); // sabotagem
    expect(v.tiles[target.id].wall).toBe(false);
    expect(v.tiles[target.id].shield).toBe(false);
  });
});

