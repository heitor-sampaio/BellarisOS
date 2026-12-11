import { describe, it, expect } from 'vitest'
import { LEVEL_COPY, quemVendeNoResumo, TEXTO_DA_VENDA_DO_PACOTE } from '@/lib/permissions-copy'
import { rotuloNoMenu, avisoDasVazias } from '@/lib/documentos/variaveis'
import { idadeDoLead } from '@/lib/crm/idade-do-lead'

// Os defeitos fora do dinheiro da 12ª simulação (2026-11-10/11), da F58.

// D1: a Rita, com Procedimentos em Gerenciar, lia "fechar a venda do pacote",
// e a ficha só mostra "Vender" a quem recebe (Recebimentos, ou o Financeiro em
// Gerenciar — podeReceber). Quem vende segue decidido pelo cargo (princípio 1);
// a tela deixa de prometer o que não abre (princípio 3).
describe('D1 da 12ª: a venda é de Recebimentos, e a tela diz', () => {
  it('Procedimentos e pacotes em Gerenciar não promete a venda', () => {
    expect(LEVEL_COPY.procedures.MANAGE).not.toMatch(/fechar a venda/)
    expect(LEVEL_COPY.procedures.MANAGE).toMatch(/de quem tem o PDV/)
  })
  const nada = { procedures: 'NONE', crm: 'NONE', clients: 'NONE', cashier: 'NONE', financial: 'NONE' } as const
  // PV-04 (catálogo de 24/11; o Heitor, 23/11, à proposta "cada passo pertence a
  // UM módulo, e nenhuma ação pede dois … PDV: receber, a comanda": "concordo"):
  // vender é só do PDV — o Financeiro em Gerenciar deixou de vender.
  it('o resumo do cargo diz que o comercial sem Recebimentos não vende', () => {
    expect(quemVendeNoResumo({ ...nada, procedures: 'MANAGE', crm: 'MANAGE', clients: 'MANAGE' }))
      .toBe('Não vende no PDV: vender é de quem tem o PDV.')
  })
  it('com Recebimentos vende; com o Financeiro em Gerenciar, não', () => {
    expect(quemVendeNoResumo({ ...nada, cashier: 'MANAGE' })).toMatch(/^Vende no PDV/)
    expect(quemVendeNoResumo({ ...nada, financial: 'MANAGE' })).toMatch(/^Não vende no PDV/)
  })
  it('quem nem vende nem mexe no comercial não lê nada', () => {
    expect(quemVendeNoResumo({ ...nada })).toBeNull()
  })
  it('a tela de Pacotes diz que a venda é no PDV, de quem tem Recebimentos (PDV7)', () => {
    expect(TEXTO_DA_VENDA_DO_PACOTE).toMatch(/no PDV/)
    expect(TEXTO_DA_VENDA_DO_PACOTE).toMatch(/quem tem o PDV/)
  })
})

// D6: o contrato da Patrícia saiu "Entrada: , em 6 parcelas…, primeiro
// vencimento em ." — a dona juntou `pagamento.forma` (a frase inteira) com as
// opcionais, que saem vazias no cartão em vezes. Nada se bloqueia (princípio 2);
// o menu e o checkout dizem (princípio 3).
describe('D6 da 12ª: as variáveis que saem vazias se dizem', () => {
  it('o menu diz quando a opcional sai vazia', () => {
    expect(rotuloNoMenu('pagamento.entrada')).toMatch(/vazia sem entrada/)
    expect(rotuloNoMenu('pagamento.primeiro_vencimento')).toMatch(/vazia/)
  })
  it('a forma de pagamento diz que já é a frase completa', () => {
    expect(rotuloNoMenu('pagamento.forma')).toMatch(/frase completa/)
    expect(rotuloNoMenu('pagamento.forma')).toMatch(/entrada/)
  })
  it('a obrigatória não ganha o "vazia"', () => {
    expect(rotuloNoMenu('cliente.nome')).toBe('Nome')
  })
  it('o aviso do plano diz quais saem vazias, pelo nome do menu', () => {
    expect(avisoDasVazias(['pagamento.entrada', 'pagamento.primeiro_vencimento']))
      .toBe('Neste plano saem vazias: Valor da entrada e Primeiro vencimento. Confira se o texto do contrato fica certo sem elas (a forma de pagamento já é a frase completa).')
    expect(avisoDasVazias([])).toBeNull()
  })
})

// D7: o aviso da troca de dia saiu com a R104 (o Heitor, 10/12: "Essa troca não
// precisa existir, nem o aviso"); o que vale agora está em agendar-nao-troca-o-dia.test.ts.

// D12: o lead criado às 23:20 de 10/11 dizia "hoje" às 00:05 de 11/11 —
// eram 24 h corridas, não o dia de Brasília.
describe('D12 da 12ª: "hoje" e "ontem" pelo dia de Brasília', () => {
  const as = (iso: string) => new Date(iso).getTime()
  it('23:20 de ontem, às 00:05, é ontem', () => {
    expect(idadeDoLead('2026-11-10T23:20:00-03:00', as('2026-11-11T00:05:00-03:00'))).toBe('ontem')
  })
  it('00:01 de hoje, às 23:59, é hoje', () => {
    expect(idadeDoLead('2026-11-11T00:01:00-03:00', as('2026-11-11T23:59:00-03:00'))).toBe('hoje')
  })
  it('dias de calendário', () => {
    expect(idadeDoLead('2026-11-08T23:50:00-03:00', as('2026-11-11T00:10:00-03:00'))).toBe('há 3 dias')
  })
})
