/** Os atalhos mostrados nas configurações. Os comandos em si ficam no App, no editor e no canvas. */
export const SHORTCUTS: { title: string; items: [label: string, keys: string][] }[] = [
  {
    title: 'No app',
    items: [
      ['Nova nota', 'Ctrl+N'],
      ['Abrir nota', 'Ctrl+O'],
      ['Paleta de comandos', 'Ctrl+P'],
      ['Buscar no cofre', 'Ctrl+Shift+F'],
      ['Buscar no cofre, fora de um texto', '/'],
      ['Configurações', 'Ctrl+,'],
      ['Nova aba', 'Ctrl+T'],
      ['Fechar aba', 'Ctrl+W'],
      ['Reabrir aba fechada', 'Ctrl+Shift+T'],
      ['Próxima aba', 'Ctrl+Tab'],
      ['Aba anterior', 'Ctrl+Shift+Tab'],
      ['Voltar', 'Alt+←'],
      ['Avançar', 'Alt+→'],
      ['Renomear', 'F2'],
      ['Desfazer', 'Ctrl+Z'],
      ['Refazer', 'Ctrl+Y'],
      ['Aumentar o zoom do app', 'Ctrl+Alt++'],
      ['Diminuir o zoom do app', 'Ctrl+Alt+-'],
      ['Voltar o app a 100%', 'Ctrl+Alt+0']
    ]
  },
  {
    title: 'Numa página',
    items: [
      ['Negrito', 'Ctrl+B'],
      ['Itálico', 'Ctrl+I'],
      ['Riscado', 'Ctrl+Shift+S'],
      ['Código', 'Ctrl+E'],
      ['Link', 'Ctrl+K'],
      ['Adicionar propriedade', 'Ctrl+;'],
      ['Aumentar o zoom da página', 'Ctrl++'],
      ['Diminuir o zoom da página', 'Ctrl+-'],
      ['Voltar a página a 100%', 'Ctrl+0']
    ]
  },
  {
    title: 'No canvas',
    items: [
      ['Agrupar', 'Ctrl+G'],
      ['Duplicar', 'Ctrl+D'],
      ['Ver tudo', 'Shift+1'],
      ['Ver só os escolhidos', 'Shift+2'],
      ['Remover do canvas', 'Delete']
    ]
  }
]
