/** Peças para dentro do texto, onde o CodeMirror trabalha sem o React. */

/** size: o lado do desenho, na medida em que ele foi feito. O traço e o tamanho na tela vêm do tema. */
export const svg = (size: number, drawing: string) =>
  `<svg class="glyph" viewBox="0 0 ${size} ${size}" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${drawing}</svg>`

interface ButtonOptions {
  label: string
  title?: string
  className?: string
  /** O que aparece no lugar do nome. */
  html?: string
  run?(event: MouseEvent): void
}

/** Um botão que não tira o foco nem a seleção do texto. */
export function domButton({ label, title, className = '', html, run }: ButtonOptions) {
  const dom = document.createElement('button')
  Object.assign(dom, { type: 'button', className, onmousedown: (event: MouseEvent) => event.preventDefault() })
  if (html) {
    dom.innerHTML = html
    dom.title = title ?? label
    dom.setAttribute('aria-label', label)
  } else dom.textContent = label
  if (run) dom.onclick = run
  return dom
}
