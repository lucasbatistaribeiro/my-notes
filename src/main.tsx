import { createRoot } from 'react-dom/client'
import '@xyflow/react/dist/style.css'
import './theme.css'
import './ui/ui.css'
import './app/app.css'
import './ui/card.css'
import './editor/editor.css'
import './editor/table.css'
import './editor/page-head.css'
import './canvas/canvas.css'
import './timeline/timeline.css'
import './base/base.css'
import './image/image.css'
import './pdf/pdf.css'
import { App } from './app/App'
import { ErrorBoundary } from './ui/ErrorBoundary'
import { MARKS } from './vault/colors'

// A cor de cada grifo vem da paleta, para o CSS não repetir os valores.
const marks = document.createElement('style')
marks.textContent = MARKS.map(({ value, css }) => `[data-mark='${value}'] { --mark: ${css}; }`).join('\n')
document.head.append(marks)

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
)
