import { AsyncLocalStorage } from 'node:async_hooks'

/**
 * O cliente de serviço diz ao banco QUEM grava (CF3b, a auditoria).
 *
 * O servidor grava pela chave de serviço em nome de quem fez a requisição; sem
 * isto, a auditoria só saberia que "o servidor" gravou. Toda ESCRITA do
 * cliente de serviço numa requisição com sessão leva o cabeçalho
 * `x-bellaris-ator` com o login (auth id) da pessoa; o gatilho
 * `private.auditar` (migration `20261116000001`) só lê o cabeçalho com a chave
 * de serviço — pela sessão, quem grava é sempre o dono do token. Sem sessão
 * (cron, webhook, script), não há cabeçalho, e a auditoria diz "O sistema".
 *
 * O que o SISTEMA faz dentro de uma requisição também vai sem cabeçalho
 * (`comoOSistema`): a automação roda no `after()` de quem causou o fato, e a
 * Auditoria punha na conta dessa pessoa o card que a automação moveu (D3 da
 * 63ª; AD-05: "O que ninguém fez (rotina automática, webhook) aparece como
 * 'O sistema'"). Por contexto assíncrono, como a via do Copilot: as ações
 * abrem o próprio cliente de serviço, e todas ficam dentro.
 *
 * A LEITURA não pergunta por ninguém: é o caminho quente de toda tela.
 */
export const CABECALHO_DO_ATOR = 'x-bellaris-ator'

const SO_LE = new Set(['GET', 'HEAD', 'OPTIONS'])

const doSistema = new AsyncLocalStorage<true>()

/** Roda `fazer` com as escritas do cliente de serviço sem o login da requisição: o banco grava "O sistema". */
export function comoOSistema<T>(fazer: () => T): T {
  return doSistema.run(true, fazer)
}

/** Se a escrita em curso é do sistema (dentro de `comoOSistema`). */
export function escritaDoSistema(): boolean {
  return doSistema.getStore() === true
}

const doAtor = new AsyncLocalStorage<string>()

/**
 * Roda `fazer` com as escritas do cliente de serviço em nome de `login` (auth id),
 * fora de uma requisição com sessão: a escolha do plano menor que o cron
 * aplica fica na Auditoria com quem escolheu (R120, o Heitor, 17/12).
 */
export function comoOAtor<T>(login: string, fazer: () => T): T {
  return doAtor.run(login, fazer)
}

export function comAtor(
  base: typeof fetch,
  loginDaRequisicao: () => Promise<string | null>,
): typeof fetch {
  return async (input, init) => {
    const metodo = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
    if (SO_LE.has(metodo) || escritaDoSistema()) return base(input, init)
    let login: string | null = null
    try { login = doAtor.getStore() ?? await loginDaRequisicao() } catch { login = null }
    if (!login) return base(input, init)
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined))
    headers.set(CABECALHO_DO_ATOR, login)
    return base(input, { ...init, headers })
  }
}

/** O login desta requisição, ou nulo fora dela (cron, script, teste). */
export async function atorDaEscrita(): Promise<string | null> {
  const { loginDaRequisicaoAtual } = await import('../suporte/requisicao')
  return loginDaRequisicaoAtual()
}
