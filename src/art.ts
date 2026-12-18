// Peças desenhadas pela IA (design/ia-v4/pecas), recortadas e embutidas no HTML.

import btn_cyan from "./assets/btn-cyan.webp";
import btn_gold from "./assets/btn-gold.webp";
import btn_pink from "./assets/btn-pink.webp";
import card_bomba from "./assets/card-bomba.webp";
import card_cartografo from "./assets/card-cartografo.webp";
import card_chantagem from "./assets/card-chantagem.webp";
import card_escudo from "./assets/card-escudo.webp";
import card_ladrao from "./assets/card-ladrao.webp";
import card_maoLeve from "./assets/card-maoLeve.webp";
import card_trofeu from "./assets/card-trofeu.webp";
import coin from "./assets/coin.webp";
import crown from "./assets/crown.webp";
import dice from "./assets/dice.webp";
import face_blue from "./assets/face-blue.webp";
import face_green from "./assets/face-green.webp";
import face_red from "./assets/face-red.webp";
import face_yellow from "./assets/face-yellow.webp";
import hero_blue from "./assets/hero-blue.webp";
import hero_green from "./assets/hero-green.webp";
import hero_red from "./assets/hero-red.webp";
import hero_yellow from "./assets/hero-yellow.webp";
import keeper from "./assets/keeper.webp";
import note from "./assets/note.webp";
import panel from "./assets/panel.webp";
import plate_blue from "./assets/plate-blue.webp";
import plate_green from "./assets/plate-green.webp";
import plate_red from "./assets/plate-red.webp";
import plate_yellow from "./assets/plate-yellow.webp";
import ribbon from "./assets/ribbon.webp";
import tile_blue_house from "./assets/tile-blue-house.webp";
import tile_blue_tower from "./assets/tile-blue-tower.webp";
import tile_green_house from "./assets/tile-green-house.webp";
import tile_green_tower from "./assets/tile-green-tower.webp";
import tile_neutral from "./assets/tile-neutral.webp";
import tile_neutral2 from "./assets/tile-neutral2.webp";
import tile_red_house from "./assets/tile-red-house.webp";
import tile_red_tower from "./assets/tile-red-tower.webp";
import tile_yellow_house from "./assets/tile-yellow-house.webp";
import tile_yellow_tower from "./assets/tile-yellow-tower.webp";
import trophy from "./assets/trophy.webp";

export const ART: Record<string, string> = {
  "btn-cyan": btn_cyan,
  "btn-gold": btn_gold,
  "btn-pink": btn_pink,
  "card-bomba": card_bomba,
  "card-cartografo": card_cartografo,
  "card-chantagem": card_chantagem,
  "card-escudo": card_escudo,
  "card-ladrao": card_ladrao,
  "card-maoLeve": card_maoLeve,
  "card-trofeu": card_trofeu,
  "coin": coin,
  "crown": crown,
  "dice": dice,
  "face-blue": face_blue,
  "face-green": face_green,
  "face-red": face_red,
  "face-yellow": face_yellow,
  "hero-blue": hero_blue,
  "hero-green": hero_green,
  "hero-red": hero_red,
  "hero-yellow": hero_yellow,
  "keeper": keeper,
  "note": note,
  "panel": panel,
  "plate-blue": plate_blue,
  "plate-green": plate_green,
  "plate-red": plate_red,
  "plate-yellow": plate_yellow,
  "ribbon": ribbon,
  "tile-blue-house": tile_blue_house,
  "tile-blue-tower": tile_blue_tower,
  "tile-green-house": tile_green_house,
  "tile-green-tower": tile_green_tower,
  "tile-neutral": tile_neutral,
  "tile-neutral2": tile_neutral2,
  "tile-red-house": tile_red_house,
  "tile-red-tower": tile_red_tower,
  "tile-yellow-house": tile_yellow_house,
  "tile-yellow-tower": tile_yellow_tower,
  "trophy": trophy,
};

const BY_SYMBOL: Record<string, string> = { "▲": "red", "●": "blue", "■": "yellow", "★": "green" };
/** Nome da cor da arte (red/blue/yellow/green) a partir do símbolo do jogador. */
export function artColor(symbol: string): string {
  return BY_SYMBOL[symbol] ?? "blue";
}
