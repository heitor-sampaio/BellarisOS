/**
 * O ambiente da HOMOLOGAÇÃO LOCAL (scripts/homologacao.mjs). Função pura, para o
 * teste (`tests/homologacao-ambiente.test.ts`) travar o que importa: a
 * homologação nunca fala com o banco da nuvem nem com provedor de verdade que
 * cobra ou manda mensagem para gente de verdade.
 *
 *  - o Supabase é o do `.env.banco-local`, e ele tem de ser da máquina;
 *  - o Asaas fica no sandbox: a chave de produção (`$aact_prod_`) não passa;
 *  - a uazapi sai (a conta real cria instância paga e manda WhatsApp);
 *  - cada app no seu host (cookie não separa porta, só host), em http.
 */
import { randomBytes } from 'node:crypto'

export const ENDERECOS = {
  web:     { host: '127.0.0.1', porta: '3200' },
  sistema: { host: '127.0.0.2', porta: '3201' },
  suporte: { host: '127.0.0.3', porta: '3202' },
}
const url = a => `http://${ENDERECOS[a].host}:${ENDERECOS[a].porta}`

const SO_DA_NUVEM = ['DIRECT_URL', 'UAZAPI_BASE_URL', 'UAZAPI_ADMIN_TOKEN', 'ASAAS_BASE_URL_TESTE']

export function ambienteDaHomologacao({ local, bancoLocal }) {
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(bancoLocal?.NEXT_PUBLIC_SUPABASE_URL ?? '')) {
    throw new Error('O .env.banco-local não aponta para um Supabase local: a homologação não sobe.')
  }
  const env = { ...local, ...bancoLocal }
  for (const k of SO_DA_NUVEM) delete env[k]
  if (env.ASAAS_API_KEY?.startsWith('$aact_prod_')) delete env.ASAAS_API_KEY
  env.ASAAS_AMBIENTE = 'sandbox'
  env.CLINICA_URL = url('web')
  env.NEXT_PUBLIC_APP_URL = url('web')
  env.SISTEMA_URL = url('sistema')
  env.SUPORTE_URL = url('suporte')
  env.COOKIE_DE_SESSAO_SEM_SECURE = '1'
  if ((env.INTERNO_SECRET ?? '').length < 32) env.INTERNO_SECRET = randomBytes(24).toString('base64url')
  return env
}
