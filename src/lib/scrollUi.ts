/** Regras pequenas de rolagem e gesto, separadas da tela para poderem ser testadas. */

/** A barra de baixo do celular some ao rolar para baixo e volta ao rolar para cima (perto do topo, sempre visível). */
export function barHidden(prevY: number, y: number, wasHidden: boolean): boolean {
  if (y < 80) return false
  if (y - prevY > 6) return true
  if (prevY - y > 6) return false
  return wasHidden
}

/** Qual slide do painel está na tela, pela rolagem horizontal. */
export function activeSlide(scrollLeft: number, slideWidth: number, count: number): number {
  if (slideWidth <= 0 || count <= 0) return 0
  return Math.min(count - 1, Math.max(0, Math.round(scrollLeft / slideWidth)))
}

/** Deslizar um lançamento: abre as ações com um arrasto de 60 px para a esquerda; fecha com 40 px para a direita. */
export function swipeOpen(dx: number, wasOpen: boolean): boolean {
  if (wasOpen) return dx <= 40
  return dx < -60
}
