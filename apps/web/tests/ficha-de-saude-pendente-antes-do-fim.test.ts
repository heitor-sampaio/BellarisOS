import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A pendência da ficha de saúde ANTES do "Finalizar" (A5 e A7 da 45ª;
 * princípio 7 — o Heitor, 26/11: "Ser intuitivo é justamente o contrario, ser
 * facil de usar mesmo sem muitas explicações").
 *
 * A trava é regra (AT-03, FI-07: a obrigatória em branco barra o "Finalizar",
 * a qualquer um). O atrito era a HORA: quem atende sem o Prontuário só lia
 * "Faltam N respostas obrigatórias" no fim. Agora um selo curto — "Ficha de
 * saúde pendente" — aparece onde a pessoa olha antes: no cartão (a janela do
 * agendamento) e junto do "Iniciar" da tela do atendimento.
 *
 * A7: a tela dizia a ficha de saúde três vezes (a faixa do topo, a do bloco do
 * plano e o cartão). Uma faixa só, com o "Responder aqui"; e o "Iniciar"
 * desligado diz o motivo à vista, não só no `title`.
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')
const SESSAO = 'components/branch/appointment-session.tsx'
const PAGINA = 'app/_shared/sessao-de-atendimento.tsx'
const CARTAO = 'components/branch/pre-atendimento-do-agendamento.tsx'
const ACAO = 'actions/pre-atendimento.ts'

describe('A5: o cartão diz que a ficha de saúde está pendente', () => {
  it('a situação do agendamento diz se a ficha da cliente tem obrigatória em branco (só o sim ou não)', () => {
    const a = fonte(ACAO)
    expect(a).toContain('fichaDeSaudePendente')
    expect(a).toContain('obrigatoriasDaFichaDeSaudeQueFaltam(')
  })
  it('a conta é a mesma do "Finalizar" (a ficha ATUAL da rede contra a gravada)', () => {
    const l = fonte('lib/atendimento/obrigatorias-no-servidor.ts')
    expect(l).toMatch(/export async function obrigatoriasDaFichaDeSaudeQueFaltam\(/)
    const oQueFalta = l.slice(l.indexOf('export async function oQueFaltaSemOClinico'))
    expect(oQueFalta).toContain('obrigatoriasDaFichaDeSaudeQueFaltam(')
  })
  it('quem não manda a ficha vê o selo, sem o bloco do envio', () => {
    const c = fonte(CARTAO)
    expect(c).toContain('data-ficha-de-saude-pendente-no-cartao')
    const antes = c.slice(0, c.indexOf('if (naoEnviada && !podeMandar)') + 200)
    expect(antes).toContain('fichaDeSaudePendente')
  })
  it('quem manda a ficha lê "Ficha de saúde pendente" no lugar do chip neutro', () => {
    const c = fonte(CARTAO)
    expect(c).toMatch(/naoEnviada && !link && !enviado && !situacao\.fichaDeSaudePendente \? \(/)
  })
})

describe('A5: a tela do atendimento diz antes do "Iniciar"', () => {
  it('o que falta sem ver o clínico vem também no agendado e no confirmado', () => {
    const p = fonte(PAGINA)
    expect(p).toMatch(/faltaSemVerOClinico=\{!canViewRecords && canManage && \['SCHEDULED', 'CONFIRMED', 'ARRIVED', 'IN_PROGRESS'\]\.includes/)
  })
  it('o selo "Ficha de saúde pendente" fica junto do Iniciar, antes do Finalizar', () => {
    const s = fonte(SESSAO)
    const selo = s.indexOf('data-ficha-de-saude-pendente-no-inicio')
    expect(selo).toBeGreaterThan(-1)
    expect(s.slice(selo, selo + 600)).toContain('Ficha de saúde pendente')
    expect(selo).toBeLessThan(s.indexOf('<CheckCircle2 size={14} /> Finalizar atendimento'))
    expect(s).toMatch(/const fichaPendenteSemVer\s*=\s*!canViewRecords && \(faltaSemVerOClinico\?\.saude\.length \?\? 0\) > 0/)
  })
})

describe('A7: uma faixa só para a ficha de saúde, e o motivo do Iniciar à vista', () => {
  it('o bloco do plano não repete a ficha quando a faixa do topo já está na tela', () => {
    const s = fonte(SESSAO)
    expect(s).toMatch(/\{avisoDoPlanoPelaFicha && !avisoDaFichaNao && !genError && \(/)
  })
  it('o Iniciar desligado diz "Falta assinar: …" ao lado, não só no title', () => {
    const s = fonte(SESSAO)
    const motivo = s.indexOf('data-motivo-do-iniciar')
    expect(motivo).toBeGreaterThan(-1)
    expect(s.slice(motivo, motivo + 400)).toContain('faltaAssinarNoBotao')
    expect(s).toMatch(/const faltaAssinarNoBotao\s*=\s*documentosQueBloqueiam\.length \? `Falta assinar: \$\{documentosQueBloqueiam\.map\(d => d\.titulo\)\.join\(', '\)\}` : null/)
  })
})
