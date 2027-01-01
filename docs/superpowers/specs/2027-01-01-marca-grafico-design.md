# Marca nova: "Gráfico que sobe" (aprovada pelo Eduardo, 01/01/27)

**Por quê:** trocar o leão por um símbolo de finanças moderno, 3D, mantendo as cores e o estilo (fundo escuro dourado).

**Abordagens mostradas** (imagem em `/tmp`, não versionada): A – Moeda FW (letras somem no ícone pequeno);
**B – Gráfico que sobe (escolhida: moderna e legível até 16 px)**; C – Moedas + seta (confusa pequena).

**O que muda**
- Símbolo: 3 barras 3D douradas crescendo (isométricas, face clara/escura/topo) + seta creme subindo em curva.
- Login (`AuthShell`): símbolo no lugar do leão; as barras sobem uma a uma ao abrir, a seta se desenha por cima,
  depois flutua de leve e inclina um pouco seguindo o mouse. "Reduzir movimento" = parado e completo. Sem patas no cartão.
- Topo do app (celular e computador): versão pequena do símbolo no lugar do leão.
- Ícones: favicon, PWA 192/512, maskable e apple-touch, gerados por `scripts/gerar-icones.mjs`.
- Versão pequena (≤ 40 px) sem sombra no chão e com traços mais grossos.

**Fora:** nome do app, cores da interface, textos. **Anti-objetivo:** animação que atrase o login ou distraia depois de entrar.

**A cargo de quem constrói:** desenho fino do SVG, tempos das animações (curtos, < 1,5 s).
