import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D1 da 48ª, no Início do app (AT-21: o app diz "Usada em … (atendimento
 * interrompido)"): o cartão do plano fechado dizia "A agendar" para a sessão
 * gasta pela desistência no meio — e a punha no "quem marca". A página do
 * plano no app (`situacaoDaSessaoNoApp`) já dizia certo; o Início repete a
 * mesma regra: ligada a um agendamento CANCELADO, só a desistência (o cancelado
 * antes de iniciar se solta, `pre_pago_libera`).
 */
describe('o Início do app e a sessão interrompida do plano', () => {
  it('diz "Usada em … (atendimento interrompido)", não "A agendar"', () => {
    const f = readFileSync(join(__dirname, '..', 'app/[slug]/cliente/home/page.tsx'), 'utf8')
    const ini = f.indexOf('function PlanoFechado(')
    const corpo = f.slice(ini, ini + 3000)
    expect(corpo).toMatch(/if \(a\?\.status === 'CANCELLED'\) return \{ texto: `Usada em \$\{dia\(a\.scheduled_at, fusoDe\(a\)\)\} \(atendimento interrompido\)`/)
  })
})
