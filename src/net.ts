import Peer, { DataConnection } from "peerjs";
import { Action, Env, GameState, Question, apply, newGame, PlayerId } from "./rules";

// O anfitrião guarda o estado oficial e aplica as ações; os convidados só enviam ações.
export interface Session {
  myId: PlayerId;
  send(action: Action): void;
  onState(cb: (s: GameState) => void): void;
  onStatus(cb: (msg: string) => void): void;
  /** Encerra a sala/conexão (botão Voltar ao início). */
  close?(): void;
}

type Msg = { kind: "action"; from: PlayerId; action: Action } | { kind: "state"; state: GameState };

const PREFIX = "tdc-sala-";

export function makeEnv(bank: Question[]): Env {
  return { now: Date.now(), bank, random: Math.random };
}

function makeHostCore(bank: Question[], myId: PlayerId) {
  let state = newGame();
  const listeners: ((s: GameState) => void)[] = [];
  const set = (s: GameState) => {
    if (s === state) return;
    state = s;
    listeners.forEach((l) => l(state));
  };
  const handle = (from: PlayerId, action: Action) => {
    set(apply(state, from, action, { ...makeEnv(bank) }));
  };
  const timer = setInterval(() => handle(myId, { type: "tick" }), 250);
  return { handle, listeners, get: () => state, stop: () => { clearInterval(timer); listeners.length = 0; } };
}

export function hostOnline(bank: Question[], myId: PlayerId, name: string, code: string): Session {
  const core = makeHostCore(bank, myId);
  const statusCbs: ((m: string) => void)[] = [];
  const status = (m: string) => statusCbs.forEach((c) => c(m));
  const conns = new Map<DataConnection, PlayerId>();
  const peer = new Peer(PREFIX + code);
  const broadcast = (s: GameState) => {
    for (const c of conns.keys()) if (c.open) c.send({ kind: "state", state: s } satisfies Msg);
  };
  core.listeners.push(broadcast);
  peer.on("open", () => {
    status("Sala aberta. Mande o link para os amigos.");
    core.handle(myId, { type: "join", id: myId, name });
  });
  peer.on("error", (e) => status(`Erro de conexão: ${e.type}`));
  peer.on("connection", (conn) => {
    conn.on("data", (raw) => {
      const msg = raw as Msg;
      if (msg.kind !== "action") return;
      // O convidado só pode agir em nome do id que usou ao entrar.
      if (msg.action.type === "join") conns.set(conn, msg.action.id);
      const from = conns.get(conn);
      if (!from) return;
      if (msg.action.type === "tick" || msg.action.type === "start") return;
      core.handle(from, msg.action);
    });
    conn.on("open", () => conn.send({ kind: "state", state: core.get() } satisfies Msg));
    conn.on("close", () => {
      const id = conns.get(conn);
      conns.delete(conn);
      if (id) core.handle(id, { type: "leave", id });
    });
  });
  return {
    myId,
    send: (a) => core.handle(myId, a),
    onState: (cb) => {
      core.listeners.push(cb);
      cb(core.get());
    },
    onStatus: (cb) => statusCbs.push(cb),
    close: () => { core.stop(); statusCbs.length = 0; peer.destroy(); },
  };
}

export function joinOnline(myId: PlayerId, name: string, code: string): Session {
  const stateCbs: ((s: GameState) => void)[] = [];
  const statusCbs: ((m: string) => void)[] = [];
  const status = (m: string) => statusCbs.forEach((c) => c(m));
  const peer = new Peer();
  let conn: DataConnection | null = null;
  peer.on("open", () => {
    conn = peer.connect(PREFIX + code, { reliable: true });
    conn.on("open", () => {
      status("Conectado à sala.");
      conn!.send({ kind: "action", from: myId, action: { type: "join", id: myId, name } } satisfies Msg);
    });
    conn.on("data", (raw) => {
      const msg = raw as Msg;
      if (msg.kind === "state") stateCbs.forEach((c) => c(msg.state));
    });
    conn.on("close", () => status("A conexão com o anfitrião caiu."));
  });
  peer.on("error", (e) => status(e.type === "peer-unavailable" ? "Sala não encontrada. Confira o link." : `Erro de conexão: ${e.type}`));
  return {
    myId,
    send: (a) => conn?.open && conn.send({ kind: "action", from: myId, action: a } satisfies Msg),
    onState: (cb) => stateCbs.push(cb),
    onStatus: (cb) => statusCbs.push(cb),
    close: () => { stateCbs.length = 0; statusCbs.length = 0; peer.destroy(); },
  };
}

// Modo de teste num PC só: vários jogadores revezando no mesmo navegador.
export function hostLocal(bank: Question[], names: string[]): Session & { setActor(id: PlayerId): void } {
  const ids = names.map((_, i) => `local-${i}`);
  const core = makeHostCore(bank, ids[0]);
  names.forEach((n, i) => core.handle(ids[i], { type: "join", id: ids[i], name: n }));
  let actor = ids[0];
  return {
    get myId() {
      return actor;
    },
    setActor: (id) => (actor = id),
    send: (a) => core.handle(actor, a),
    onState: (cb) => {
      core.listeners.push(cb);
      cb(core.get());
    },
    onStatus: () => {},
    close: () => core.stop(),
  };
}
