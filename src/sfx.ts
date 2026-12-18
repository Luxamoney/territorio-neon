// Efeitos sonoros sintetizados no navegador (Web Audio), sem arquivos de áudio.
// Estilo party game: blips curtos, arpejos alegres no acerto, "buzina" no erro.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = localStorage.getItem("tn-mudo") === "1";

function ac(): AudioContext | null {
  if (muted) return null;
  if (!ctx) {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!C) return null;
    ctx = new C();
    master = ctx.createGain();
    master.gain.value = 0.35;
    master.connect(ctx.destination);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = "square", vol = 0.25, slideTo?: number) {
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + start;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(start: number, dur: number, vol = 0.2, freq = 1200) {
  const c = ac();
  if (!c || !master) return;
  const t = c.currentTime + start;
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = c.createBufferSource();
  src.buffer = buf;
  const f = c.createBiquadFilter();
  f.type = "bandpass";
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master);
  src.start(t);
}

export const sfx = {
  click: () => tone(660, 0, 0.06, "square", 0.12, 880),
  select: () => tone(520, 0, 0.08, "triangle", 0.2, 780),
  tick: () => tone(1200, 0, 0.04, "square", 0.08),
  coin: () => { tone(988, 0, 0.08, "square", 0.15); tone(1319, 0.07, 0.22, "square", 0.15); },
  question: () => { noise(0, 0.35, 0.15, 800); [392, 523, 659].forEach((f, i) => tone(f, 0.05 + i * 0.09, 0.14, "triangle", 0.22)); },
  duel: () => { tone(110, 0, 0.35, "sawtooth", 0.25, 70); noise(0, 0.4, 0.25, 300); tone(220, 0.35, 0.3, "sawtooth", 0.2, 330); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.09, i === 3 ? 0.4 : 0.12, "square", 0.18)),
  lose: () => { tone(392, 0, 0.18, "sawtooth", 0.18, 370); tone(330, 0.2, 0.18, "sawtooth", 0.18, 311); tone(262, 0.4, 0.5, "sawtooth", 0.2, 196); },
  round: () => { [784, 988].forEach((f, i) => tone(f, i * 0.12, 0.25, "triangle", 0.2)); },
  trophy: () => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, i * 0.07, 0.3, "triangle", 0.2)); noise(0.3, 0.5, 0.06, 6000); },
  fanfare: () => {
    const seq = [523, 523, 523, 698, 880, 784, 880, 1047];
    seq.forEach((f, i) => tone(f, i * 0.13, i === seq.length - 1 ? 0.7 : 0.12, "square", 0.18));
  },
  isMuted: () => muted,
  toggle(): boolean {
    muted = !muted;
    localStorage.setItem("tn-mudo", muted ? "1" : "0");
    if (!muted) sfx.click();
    return muted;
  },
};
