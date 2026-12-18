# Território Neon

Jogo de tabuleiro de festa para 2 a 4 amigos, direto no navegador. Conquiste os distritos de uma cidade cyberpunk respondendo trivia, duele com os rivais, use cartas da loja e junte troféus para ficar em 1º lugar.

**Jogar:** https://luxamoney.github.io/territorio-neon/

## Como jogar com os amigos
1. Abra o link, digite seu nome e clique em **Criar sala**.
2. Copie o link da sala e mande para os amigos (cada um joga do próprio PC).
3. Com pelo menos 2 jogadores na sala, clique em **Começar partida**.

Também dá para testar num PC só, revezando (botões "2/3/4 jogadores").

## O que tem
- Mapa de 24 hexágonos em 6 distritos, cada um com um poder especial.
- 389 perguntas em 15 temas, com dificuldade que sobe ao longo das 10 rodadas.
- Loja com lojista, cartas de ataque (incluindo roubo de troféu) e a rara Carta Troféu.
- Duelos 1x1 com animação de VS, chat na sala e sons.

## Desenvolvimento
```
npm install
npm test        # regras do jogo (vitest)
npm run build   # gera dist/index.html (arquivo único)
```
O site publicado fica em `docs/index.html` (cópia do build). A conexão entre os PCs usa PeerJS (P2P): o navegador de quem cria a sala é o anfitrião.
