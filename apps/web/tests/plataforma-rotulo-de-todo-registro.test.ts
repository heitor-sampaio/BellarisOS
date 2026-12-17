import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Todo tipo de registro que o código grava em `platform_audit_log` tem rótulo
 * em português (o Heitor, 17/12: "pode ... corrigir os rótulos da
 * assinatura"). Sem rótulo, a auditoria do sistema, a ficha da rede e
 * Configurações → Suporte mostravam o nome técnico cru
 * ("assinatura.pela_rede").
 *
 * Percorre o código que grava (fora os testes e o apoio do E2E) e colhe os
 * tipos escritos nas chamadas de `registrarNaPlataforma`/`registrarAutomatico`
 * e nas linhas que montam ou leem o `kind`.
 */
const RAIZ = join(__dirname, '..', '..', '..')
const ONDE = ['apps/sistema', 'apps/suporte', 'apps/web', 'packages/nucleo/src']
const FORA = /(^|[\\/])(node_modules|\.next|e2e|e2e-site|e2e-capturas|tests|\.vitest|\.sim)([\\/]|$)/
const TIPO = /'((?:rede|assinatura|plano|equipe|chamado|sessao|teste|webhook|acesso|membro|mfa|plataforma)\.[a-z_]+)'/g

function arquivos(dir: string): string[] {
  const saida: string[] = []
  for (const nome of readdirSync(dir)) {
    const caminho = join(dir, nome)
    if (FORA.test(relative(RAIZ, caminho))) continue
    const st = statSync(caminho)
    if (st.isDirectory()) saida.push(...arquivos(caminho))
    else if (/\.(ts|tsx)$/.test(nome)) saida.push(caminho)
  }
  return saida
}

function tiposGravados(): Map<string, string> {
  const achados = new Map<string, string>()
  for (const base of ONDE) {
    for (const arq of arquivos(join(RAIZ, base))) {
      const texto = readFileSync(arq, 'utf8')
      if (!/registrarNaPlataforma|registrarAutomatico|platform_audit_log/.test(texto)) continue
      texto.split('\n').forEach((linha, i) => {
        if (!/registrarNaPlataforma\(|registrarAutomatico\(|\bkind\b/.test(linha)) return
        for (const m of linha.matchAll(TIPO)) {
          const tipo = m[1]!
          if (!achados.has(tipo)) achados.set(tipo, `${relative(RAIZ, arq)}:${i + 1}`)
        }
      })
    }
  }
  return achados
}

describe('todo registro da plataforma tem rótulo em português', () => {
  it('acha os tipos que o código grava (a varredura não está vazia)', () => {
    const tipos = tiposGravados()
    expect(tipos.has('assinatura.pela_rede')).toBe(true)
    expect(tipos.has('rede.criada')).toBe(true)
  })

  it('nenhum tipo gravado aparece na tela com o nome técnico', async () => {
    const { rotuloDoRegistro } = await import('@estetica-os/nucleo/lib/plataforma/auditoria')
    const semRotulo = [...tiposGravados()]
      .filter(([tipo]) => rotuloDoRegistro(tipo, {}) === tipo)
      .map(([tipo, onde]) => `${tipo} (${onde})`)
    expect(semRotulo).toEqual([])
  })

  it('os da assinatura que estavam crus dizem o fato', async () => {
    const { rotuloDoRegistro } = await import('@estetica-os/nucleo/lib/plataforma/auditoria')
    for (const tipo of [
      'assinatura.pela_rede', 'assinatura.agendado_aplicado', 'assinatura.agendado_com_erro',
      'assinatura.cobranca_religada', 'assinatura.cobranca_encerrada_pelo_cron',
      'assinatura.proporcional_orfao_removido',
    ]) {
      const rotulo = rotuloDoRegistro(tipo, {})
      expect(rotulo, tipo).not.toBe(tipo)
      expect(rotulo, tipo).not.toMatch(/[a-z]+\.[a-z_]+/)
    }
  })

  it('o pedido da rede diz o que ela pediu', async () => {
    const { rotuloDoRegistro } = await import('@estetica-os/nucleo/lib/plataforma/auditoria')
    expect(rotuloDoRegistro('assinatura.pela_rede', { tipo: 'desce', origem: 'clinica' })).toBe('Pediu para descer de plano')
    expect(rotuloDoRegistro('assinatura.pela_rede', { tipo: 'cancela', origem: 'clinica' })).toBe('Pediu o cancelamento da assinatura')
    expect(rotuloDoRegistro('assinatura.pela_rede', { tipo: 'outro' })).toBe('Mudou a assinatura pela Assinatura da rede')
  })
})
