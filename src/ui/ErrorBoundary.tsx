import { Component, type ReactNode } from 'react'

type Props = { children: ReactNode; /** Muda quando o conteúdo muda, para a tela voltar depois de um erro. */ scope?: string; onReset?: () => void }

/** Um erro numa tela não pode deixar a janela em branco: mostra o que houve e deixa tentar de novo. */
export class ErrorBoundary extends Component<Props, { error: Error | null; scope?: string }> {
  override state: { error: Error | null; scope?: string } = { error: null, scope: this.props.scope }

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  static getDerivedStateFromProps(props: Props, state: { error: Error | null; scope?: string }) {
    return props.scope === state.scope ? null : { error: null, scope: props.scope }
  }

  override render() {
    const { error } = this.state
    if (!error) return this.props.children
    return (
      <div className="empty crash" role="alert">
        <p>Algo deu errado nesta tela. Seus arquivos não foram alterados.</p>
        <small>{error.message}</small>
        <button
          onClick={() => {
            this.props.onReset?.()
            this.setState({ error: null })
          }}
        >
          Tentar de novo
        </button>
      </div>
    )
  }
}
