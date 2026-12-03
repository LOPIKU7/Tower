# GuardTower

Tower defense de segurança no navegador: instale câmeras, cercas de choque, sensores e drones ao longo da rua e impeça a quadrilha de chegar ao cliente em 20 ondas.

Feito em HTML, CSS e JavaScript puro — sem dependências e sem etapa de build.

## Jogar localmente

Abra o `index.html` no navegador.

## Publicar no Render

O repositório já tem um `render.yaml` configurado como **site estático**:

1. No Render, clique em **New → Blueprint** e escolha este repositório; ou
2. **New → Static Site**, escolha este repositório e use:
   - **Build Command:** `echo "Sem etapa de build"`
   - **Publish Directory:** `.`

## Estrutura

| Arquivo | Conteúdo |
|---|---|
| `gameData.js` | Balanceamento: produtos, invasores, ondas, mapas e dificuldades |
| `engine.js` | Regras, loop do jogo, som e entrada |
| `render.js` | Desenho do cenário, produtos e efeitos |
| `personagens.js` | Personagens vetoriais animados |
| `ui.js` | HUD, loja, painéis e telas |
| `style.css` | Estilo da interface |
