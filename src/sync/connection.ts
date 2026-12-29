/** O endereço de um servidor e o teste de conexão, com mensagens para quem não conhece o CouchDB. */
const TIMEOUT = 15_000

export const isLocal = (hostname: string) => ['127.0.0.1', 'localhost'].includes(hostname)

/** Arruma o que foi digitado. Sem protocolo, usa HTTPS. */
export function serverAddress(typed: string): string {
  const text = typed.trim()
  if (!text) throw new Error('Digite o endereço do servidor.')
  let url: URL
  try {
    url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    throw new Error('Este endereço não é válido. Exemplo: sync.seudominio.com')
  }
  if (url.username || url.password) throw new Error('Tire o usuário e a senha do endereço. Eles têm campos próprios.')
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocal(url.hostname))) {
    throw new Error('O endereço precisa começar com https://, para a senha não passar aberta pela internet.')
  }
  return (url.origin + url.pathname).replace(/\/+$/, '')
}

function reason(error: unknown): string {
  if (error instanceof Error && error.name === 'TimeoutError') return 'O servidor demorou demais para responder.'
  const { code = '' } = ((error as Error).cause ?? {}) as { code?: string }
  if (code === 'ENOTFOUND') return 'Servidor não encontrado. Confira o endereço e a internet.'
  if (code === 'EAI_AGAIN') return 'Sem conexão com a internet.'
  if (code === 'ECONNREFUSED') return 'O endereço existe, mas nada respondeu nele. Confira se o servidor está ligado.'
  if (/CERT|SELF_SIGNED|ERR_TLS|ERR_SSL|EPROTO/.test(code)) return 'O certificado HTTPS do servidor não é válido, então a senha não foi enviada.'
  return `Não deu para conectar ao servidor${code ? ` (${code})` : ''}.`
}

/** Entra no servidor uma vez, sem mudar nada nele. */
export async function testConnection(url: string, user: string, password: string): Promise<{ admin: boolean }> {
  const bytes = new TextEncoder().encode(`${user}:${password}`)
  let response: Response
  let body: { userCtx?: { name?: string; roles?: string[] }; reason?: string } | null
  try {
    response = await fetch(`${url}/_session`, {
      headers: { authorization: `Basic ${btoa(String.fromCharCode(...bytes))}`, accept: 'application/json' },
      // A senha vale só para o endereço digitado.
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT)
    })
    body = await response.text().then((text) => {
      try {
        return JSON.parse(text)
      } catch {
        return null
      }
    })
  } catch (error) {
    throw new Error(reason(error))
  }
  if (response.status >= 300 && response.status < 400) throw new Error('Este endereço leva a outro. Digite o endereço final do servidor.')
  if (response.status === 401) throw new Error('O servidor recusou o usuário ou a senha.')
  if (response.status === 403) throw new Error('O servidor bloqueou o acesso, talvez por muitas tentativas. Espere alguns minutos e tente de novo.')
  if (response.status >= 500) throw new Error(`O servidor está com problema (erro ${response.status}). Tente de novo daqui a pouco.`)
  if (!response.ok || body?.userCtx?.name !== user) throw new Error('Este endereço respondeu, mas não é um servidor de sincronização.')
  return { admin: body.userCtx.roles?.includes('_admin') === true }
}
