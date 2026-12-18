// Ícones em linha neon, símbolos dos jogadores e as peças desenhadas pela IA.

import { ART, artColor } from "./art";

/** Símbolo do jogador (triângulo, círculo, quadrado, estrela), centrado em cx,cy. */
export function symbolPath(symbol: string, cx: number, cy: number, s: number): string {
  const f = (n: number) => n.toFixed(1);
  switch (symbol) {
    case "▲":
      return `M${f(cx)},${f(cy - s)} L${f(cx + s * 1.05)},${f(cy + s * 0.75)} L${f(cx - s * 1.05)},${f(cy + s * 0.75)}Z`;
    case "■":
      return `M${f(cx - s * 0.8)},${f(cy - s * 0.8)} h${f(s * 1.6)} v${f(s * 1.6)} h${f(-s * 1.6)}Z`;
    case "★": {
      let d = "";
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 === 0 ? s * 1.1 : s * 0.48;
        d += `${i ? "L" : "M"}${f(cx + Math.cos(a) * rr)},${f(cy + Math.sin(a) * rr)}`;
      }
      return d + "Z";
    }
    default:
      return `M${f(cx - s * 0.9)},${f(cy)} a${f(s * 0.9)},${f(s * 0.9)} 0 1,0 ${f(s * 1.8)},0 a${f(s * 0.9)},${f(s * 0.9)} 0 1,0 ${f(-s * 1.8)},0Z`;
  }
}

export function symbolSvg(symbol: string, color: string, size = 20): string {
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" style="color:${color}"><path d="${symbolPath(symbol, 12, 12.5, 8)}" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/></svg>`;
}

const ICONS: Record<string, string> = {
  chat: `<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1.1-4.6A8 8 0 1 1 21 12z"/>`,
  trophy: `<path d="M7 4h10v4a5 5 0 0 1-10 0zM7 5H4c0 3 1.5 4.5 3.5 4.8M17 5h3c0 3-1.5 4.5-3.5 4.8M12 13v3M8.5 20c0-2.2 1.5-3.5 3.5-3.5s3.5 1.3 3.5 3.5z"/>`,
  coin: `<circle cx="12" cy="12" r="8"/><path d="M12 7.5v9M9.5 10l2.5-2.5 2.5 2.5M9.5 14l2.5 2.5 2.5-2.5"/>`,
  tile: `<path d="M12 3 19.8 7.5v9L12 21l-7.8-4.5v-9z"/><path d="M12 8v5l4 2.3"/>`,
  cards: `<path d="M5 6.5 13 4l3.5 13-8 2.5zM14.5 4.6l5 1.4-2.8 11"/>`,
  shield: `<path d="M12 3.5 19 6v5.5c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6zM8.8 12l2.2 2.3 4.4-4.6"/>`,
  wall: `<path d="M3.5 7h17v12h-17zM3.5 11h17M3.5 15h17M9 7v4M15 7v4M6.5 11v4M12 11v4M17.5 11v4M9 15v4M15 15v4"/>`,
  hourglass: `<path d="M6.5 3.5h11M6.5 20.5h11M8 3.5c0 5 8 5 8 8.5s-8 3.5-8 8.5M16 3.5c0 5-8 5-8 8.5s8 3.5 8 8.5"/>`,
  crown: `<path d="m3.5 17.5-1-10 5 4 4.5-7 4.5 7 5-4-1 10zM4.5 20.5h15"/>`,
  swords: `<path d="m4 4 10.5 10.5M20 4 9.5 14.5M12.5 16.5l4 4 1.5-1.5-4-4M11.5 16.5l-4 4L6 19l4-4"/>`,
  flag: `<path d="M6 21V4M6 4.5c4-2 6 2 12 0v8c-6 2-8-2-12 0"/>`,
  copy: `<path d="M8.5 8.5h10v11h-10zM15.5 8.5V4.5h-10v11h3"/>`,
  bolt: `<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>`,
  signal: `<path d="M4 20v-3M9 20v-7M14 20v-11M19 20V4"/>`,
};

export function icon(name: string, size = 20): string {
  return `<svg class="ico" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] ?? ""}</svg>`;
}



/** Rosto do androide encapuzado (arte da IA) para os cartões dos jogadores. */
export function avatarSvg(symbol: string, _color?: string): string {
  return `<img class="avatar" src="${ART["face-" + artColor(symbol)]}" alt="" draggable="false">`;
}

/** Peão no mapa: o mesmo androide de corpo inteiro, com os pés em (x, y). */
export function pawnSvg(symbol: string, color: string, x: number, y: number, h = 70): string {
  const w = h * 0.66;
  return `<g class="pawn"><ellipse cx="${x}" cy="${y}" rx="${w * 0.45}" ry="${w * 0.17}" fill="${color}" opacity=".55" filter="url(#glow)"/>
    <image href="${ART["hero-" + artColor(symbol)]}" x="${(x - w / 2).toFixed(1)}" y="${(y - h).toFixed(1)}" width="${w.toFixed(1)}" height="${h}"/></g>`;
}

export function trophySvg(size = 22): string {
  return `<img class="ico trophy-ico" src="${ART.trophy}" width="${size}" height="${size}" alt="" draggable="false">`;
}

export function coin(): string {
  return `<img class="coin" src="${ART.coin}" alt="" draggable="false">`;
}

/** Personagem de corpo inteiro (arte da IA). mood muda só a postura via CSS. */
export function heroSvg(symbol: string, _color: string, mood: "brava" | "feliz" | "triste" = "feliz", flip = false, tint = ""): string {
  return `<img class="hero mood-${mood}${flip ? " flip" : ""}" src="${ART["hero-" + artColor(symbol)]}" alt="" draggable="false"${tint ? ` style="filter:${tint}"` : ""}>`;
}
