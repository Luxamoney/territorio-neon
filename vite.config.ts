import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// Gera um único index.html que abre direto no navegador ou sobe em qualquer hospedagem estática.
export default defineConfig({ base: "./", plugins: [viteSingleFile()] });
