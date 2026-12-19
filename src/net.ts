import Peer, { DataConnection, PeerOptions } from "peerjs";
import { Relay, openRelay, topics } from "./relay";
import { Action, DEFAULT_SETTINGS, Env, GameState, Question, Settings, apply, newGame, PlayerId } from "./rules";

// O anfitrião guarda o estado oficial e aplica as ações; os convidados só enviam ações.
export interface Session {
  myId: PlayerId;
  send(action: Action): void;
  onState(cb: (s: GameState) => void): void;
  onStatus(cb: (msg: string) => void): void;
  /** Encerra a sala/conexão (botão Voltar ao início). */
  close?(): void;
}


const PREFIX = "tdc-sala-";

// Servidor de sinalização: o público do PeerJS por padrão; ?peerhost=localhost&peerport=9000 para testes.
function peerOptions(): PeerOptions {
  const q = new URLSearchParams(location.search);
  const host = q.get("peerhost");
  const base = { debug: 1 } as Record<string, unknown>;
  if (host) Object.assign(base, { host, port: Number(q.get("peerport") || 9000), path: "/", secure: false });
  return base as PeerOptions;
}

export function makeEnv(bank: Question[]): Env {
  return { now: Date.now(), bank, random: Math.random };
}

function makeHostCore(bank: Question[], myId: PlayerId, settings: Settings = DEFAULT_SETTINGS) {
  let state = newGame(settings);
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

// Toda mensagem leva um número: o anfitrião numera os estados (seq) e o convidado numera
// as ações (aid). Assim nada se repete quando chega pelos dois caminhos (direto e reserva).
type Wire =
  | { kind: "action"; from: PlayerId; aid: string; action: Action }
  | { kind: "state"; seq: number; state: GameState };

export function hostOnline(bank: Question[], myId: PlayerId, name: string, code: string): Session {
  const core = makeHostCore(bank, myId);
  const statusCbs: ((m: string) => void)[] = [];
  let lastStatus = "Abrindo a sala...";
  const status = (m: string) => { lastStatus = m; statusCbs.forEach((c) => c(m)); };
  const conns = new Map<DataConnection, PlayerId>();
  const seen = new Set<string>();
  let seq = 0;
  let closed = false;
  const T = topics(code);
  const wrap = (st: GameState): Wire => ({ kind: "state", seq: ++seq, state: st });

  const onAction = (msg: Wire, viaConn?: DataConnection) => {
    if (msg.kind !== "action") return;
    if (msg.aid) {
      if (seen.has(msg.aid)) return;
      seen.add(msg.aid);
      if (seen.size > 2000) seen.clear();
    }
    if (msg.action.type === "join" && viaConn) conns.set(viaConn, msg.action.id);
    // Pela conexão direta, o convidado só age em nome do id que usou ao entrar.
    const from = viaConn ? conns.get(viaConn) : msg.from;
    if (!from || from === myId) return;
    if (msg.action.type === "tick" || msg.action.type === "start") return;
    if (msg.action.type === "join" && msg.action.id !== from) return;
    core.handle(from, msg.action);
  };

  const relay = openRelay([T.up], (_t, obj) => onAction(obj as Wire), () => relay?.publish(T.down, wrap(core.get())));
  const broadcast = (st: GameState) => {
    const w = wrap(st);
    for (const c of conns.keys()) if (c.open) c.send(w);
    relay.publish(T.down, w);
  };
  core.listeners.push(broadcast);
  // O anfitrião entra na própria sala na hora, mesmo que o servidor de conexão direta demore.
  core.handle(myId, { type: "join", id: myId, name });

  const peer = new Peer(PREFIX + code, peerOptions());
  peer.on("open", () => status("Sala aberta. Mande o link para os amigos."));
  peer.on("disconnected", () => { if (!closed) setTimeout(() => !closed && !peer.destroyed && peer.reconnect(), 1500); });
  peer.on("error", (e) => {
    if (e.type === "unavailable-id") status("Esse código de sala já está em uso. Volte e crie outra sala.");
    else status(relay.connected() ? "Sala aberta (pela conexão reserva). Mande o link para os amigos." : `Problema de conexão (${e.type}). Tentando de novo...`);
  });
  peer.on("connection", (conn) => {
    conn.on("data", (raw) => onAction(raw as Wire, conn));
    conn.on("open", () => conn.send(wrap(core.get())));
    conn.on("close", () => {
      const id = conns.get(conn);
      conns.delete(conn);
      if (id && !closed) core.handle(id, { type: "leave", id });
    });
  });
  setTimeout(() => {
    if (!closed && !peer.open && relay.connected()) status("Sala aberta (pela conexão reserva). Mande o link para os amigos.");
  }, 6000);
  return {
    myId,
    send: (a) => core.handle(myId, a),
    onState: (cb) => {
      core.listeners.push(cb);
      cb(core.get());
    },
    onStatus: (cb) => { statusCbs.push(cb); cb(lastStatus); },
    close: () => { closed = true; core.stop(); statusCbs.length = 0; peer.destroy(); relay.close(); },
  };
}

export function joinOnline(myId: PlayerId, name: string, code: string): Session {
  const stateCbs: ((s: GameState) => void)[] = [];
  const statusCbs: ((m: string) => void)[] = [];
  let lastStatus = "Conectando à sala...";
  const status = (m: string) => { lastStatus = m; statusCbs.forEach((c) => c(m)); };
  const T = topics(code);
  let lastSeq = -1;
  let gotState = false;
  let closed = false;
  let mode: "direct" | "relay" | null = null;
  let aidN = 0;
  const join: Action = { type: "join", id: myId, name };
  const wire = (action: Action): Wire => ({ kind: "action", from: myId, aid: `${myId}-${Date.now().toString(36)}-${aidN++}`, action });

  const onState = (msg: Wire, via: "direct" | "relay") => {
    if (msg.kind !== "state") return;
    // Anfitrião recarregou a página: a numeração recomeça.
    if (msg.seq <= lastSeq && msg.seq > 3) return;
    lastSeq = msg.seq;
    if (!gotState) {
      gotState = true;
      mode = via;
      status(via === "direct" ? "Conectado à sala." : "Conectado à sala (pela conexão reserva).");
    }
    stateCbs.forEach((c) => c(msg.state));
  };

  // 1) Conexão direta (WebRTC).
  let conn: DataConnection | null = null;
  const peer = new Peer(peerOptions());
  peer.on("open", () => {
    conn = peer.connect(PREFIX + code, { reliable: true });
    conn.on("open", () => conn!.send(wire(join)));
    conn.on("data", (raw) => onState(raw as Wire, "direct"));
    conn.on("close", () => {
      if (closed) return;
      if (mode === "direct") {
        mode = relay ? "relay" : null;
        status(relay ? "A conexão direta caiu. Seguindo pela conexão reserva." : "A conexão com o anfitrião caiu.");
        startRelay();
      }
    });
  });
  peer.on("error", () => startRelay());

  // 2) Conexão reserva (MQTT), se a direta não responder rápido.
  let relay: Relay | null = null;
  let joinTimer: ReturnType<typeof setInterval> | null = null;
  function startRelay() {
    if (relay || closed) return;
    if (!gotState) status("A rede bloqueou a conexão direta. Tentando a conexão reserva...");
    relay = openRelay([T.down], (_t, obj) => onState(obj as Wire, "relay"), () => relay?.publish(T.up, wire(join)));
    joinTimer = setInterval(() => {
      if (gotState) {
        clearInterval(joinTimer!);
        return;
      }
      relay?.publish(T.up, wire(join));
    }, 2500);
  }
  setTimeout(() => !gotState && startRelay(), 5000);
  setTimeout(() => {
    if (!gotState && !closed) status(`Não achei a sala ${code}. Confira o código e se quem criou a sala está com a página aberta.`);
  }, 25000);

  return {
    myId,
    send: (a) => {
      const w = wire(a);
      if (mode === "direct" && conn?.open) conn.send(w);
      else if (!relay?.publish(T.up, w) && conn?.open) conn.send(w);
    },
    onState: (cb) => stateCbs.push(cb),
    onStatus: (cb) => { statusCbs.push(cb); cb(lastStatus); },
    close: () => {
      closed = true;
      stateCbs.length = 0;
      statusCbs.length = 0;
      if (joinTimer) clearInterval(joinTimer);
      peer.destroy();
      relay?.close();
    },
  };
}

// Modo de teste num PC só: vários jogadores revezando no mesmo navegador.
export function hostLocal(bank: Question[], names: string[]): Session & { setActor(id: PlayerId): void } {
  const ids = names.map((_, i) => `local-${i}`);
  const core = makeHostCore(bank, ids[0], { ...DEFAULT_SETTINGS, hotseat: true });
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
