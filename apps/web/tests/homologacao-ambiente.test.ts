import { describe, expect, it } from 'vitest'
import { ambienteDaHomologacao } from '../scripts/homologacao-ambiente.mjs'

/**
 * A homologação local (o Heitor, 2026-12-14: "pode ser a 1 local") sobe o build
 * dos três apps na máquina, contra o banco local. O ambiente dela nunca pode
 * levar ao banco da nuvem nem a um provedor de verdade que cobra ou manda
 * mensagem para gente de verdade.
 */
const local = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://tagetlgivjbwhfscofjs.supabase.co',
  SUPABASE_SERVICE_ROLE_KEY: 'chave-da-nuvem',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-da-nuvem',
  DATABASE_URL: 'postgres://nuvem',
  DIRECT_URL: 'postgres://nuvem-direto',
  NEXT_PUBLIC_APP_URL: 'https://app.bellarisos.com',
  CREDENCIAIS_CHAVE: 'chave-do-cofre',
  UAZAPI_BASE_URL: 'https://conta-real.uazapi.com',
  UAZAPI_ADMIN_TOKEN: 'token-real',
  ASAAS_API_KEY: '$aact_prod_chave-de-verdade',
  ASAAS_AMBIENTE: 'producao',
  ASAAS_BASE_URL_TESTE: 'http://127.0.0.1:3198',
}
const bancoLocal = {
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_SERVICE_ROLE_KEY: 'chave-local',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon-local',
  DATABASE_URL: 'postgres://local',
}

describe('o ambiente da homologação local', () => {
  const env = ambienteDaHomologacao({ local, bancoLocal })

  it('fala só com o banco local', () => {
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe('http://127.0.0.1:54321')
    expect(env.SUPABASE_SERVICE_ROLE_KEY).toBe('chave-local')
    expect(env.NEXT_PUBLIC_SUPABASE_ANON_KEY).toBe('anon-local')
    expect(env.DATABASE_URL).toBe('postgres://local')
    expect(env.DIRECT_URL).toBeUndefined()
  })

  it('recusa um "banco local" que não é da máquina', () => {
    expect(() => ambienteDaHomologacao({ local, bancoLocal: { ...bancoLocal, NEXT_PUBLIC_SUPABASE_URL: 'https://tagetlgivjbwhfscofjs.supabase.co' } }))
      .toThrow(/local/)
  })

  it('nunca leva a chave de produção do Asaas e fica no sandbox', () => {
    expect(env.ASAAS_API_KEY).toBeUndefined()
    expect(env.ASAAS_AMBIENTE).toBe('sandbox')
    expect(env.ASAAS_BASE_URL_TESTE).toBeUndefined()
    const sandbox = ambienteDaHomologacao({ local: { ...local, ASAAS_API_KEY: '$aact_hmlg_chave' }, bancoLocal })
    expect(sandbox.ASAAS_API_KEY).toBe('$aact_hmlg_chave')
  })

  it('não fala com a conta de verdade da uazapi', () => {
    expect(env.UAZAPI_BASE_URL).toBeUndefined()
    expect(env.UAZAPI_ADMIN_TOKEN).toBeUndefined()
  })

  it('cada app no seu host, com o cookie sem Secure (é http)', () => {
    expect(env.CLINICA_URL).toBe('http://127.0.0.1:3200')
    expect(env.NEXT_PUBLIC_APP_URL).toBe('http://127.0.0.1:3200')
    expect(env.SISTEMA_URL).toBe('http://127.0.0.2:3201')
    expect(env.SUPORTE_URL).toBe('http://127.0.0.3:3202')
    expect(env.COOKIE_DE_SESSAO_SEM_SECURE).toBe('1')
    expect(env.INTERNO_SECRET?.length).toBeGreaterThanOrEqual(32)
  })

  it('mantém o resto do .env.local (o cofre das credenciais)', () => {
    expect(env.CREDENCIAIS_CHAVE).toBe('chave-do-cofre')
  })
})
