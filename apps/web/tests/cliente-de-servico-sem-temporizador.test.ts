import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'

/**
 * O cliente de serviço nasce a cada requisição e não tem sessão para renovar.
 * Com a renovação automática da biblioteca ligada (o padrão dela), cada um
 * deixa um `setInterval` de 30 segundos que ninguém desliga e que segura o
 * cliente inteiro na memória: em 16/12 a homologação local caiu por falta de
 * memória com 90 minutos no ar, e a produção tinha chegado a 2,3 GB.
 */
describe('o cliente de serviço não fica na memória depois da requisição', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321')
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'chave-de-teste')
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it('criar o cliente não deixa temporizador nenhum ligado', async () => {
    const clientes = Array.from({ length: 5 }, () => createAdminClient())
    await Promise.all(clientes.map(c => c.auth.initialize()))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(vi.getTimerCount()).toBe(0)
  })
})
