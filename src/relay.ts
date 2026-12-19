import mqtt from "mqtt";

// Conexão reserva: quando a rede bloqueia a conexão direta entre os PCs (WebRTC),
// as mensagens passam por brokers MQTT públicos e gratuitos, via WebSocket seguro.
const BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt", "wss://test.mosquitto.org:8081/mqtt"];

export function relayUrls(): string[] {
  const q = new URLSearchParams(location.search);
  const custom = q.get("relay");
  if (custom === "off") return [];
  return custom ? custom.split(",") : BROKERS;
}

export function topics(code: string) {
  const base = `territorio-neon/v1/${code}`;
  return { down: `${base}/down`, up: `${base}/up` };
}

export interface Relay {
  publish(topic: string, obj: unknown): boolean;
  connected(): number;
  close(): void;
}

export function openRelay(subscribe: string[], onMsg: (topic: string, obj: any) => void, onConnect?: () => void): Relay {
  const clients = relayUrls().map((url) => {
    const c = mqtt.connect(url, {
      clientId: "tn-" + Math.random().toString(36).slice(2, 12),
      connectTimeout: 8000,
      reconnectPeriod: 4000,
      clean: true,
      keepalive: 30,
    });
    c.on("connect", () => {
      c.subscribe(subscribe, { qos: 0 });
      onConnect?.();
    });
    c.on("message", (topic, payload) => {
      try {
        onMsg(topic, JSON.parse(payload.toString()));
      } catch {
        /* mensagem estranha: ignora */
      }
    });
    c.on("error", () => {});
    return c;
  });
  return {
    publish(topic, obj) {
      const text = JSON.stringify(obj);
      let sent = false;
      for (const c of clients) if (c.connected) { c.publish(topic, text, { qos: 0 }); sent = true; }
      return sent;
    },
    connected: () => clients.filter((c) => c.connected).length,
    close: () => clients.forEach((c) => c.end(true)),
  };
}
