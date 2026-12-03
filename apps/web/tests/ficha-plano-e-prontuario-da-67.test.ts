import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')
const corpoDe = (fonte: string, inicio: string, ate = 4000) => {
  const i = fonte.indexOf(inicio)
  return i < 0 ? '' : fonte.slice(i, i + ate)
}

/**
 * D2 da 67ª (vendas-financeiro DP-07: "o PDV, o Receber o plano, o contrato, o
 * app e o banco mostram o mesmo"; VD-10: "o contrato diz o valor com desconto e
 * o desconto"). O contrato do plano listava cada procedimento pelo preço de
 * TABELA ("Microagulhamento 2 sessões R$ 800,00") com o total já com o
 * desconto (R$ 990,00): as linhas não somavam o total. Cada linha leva o
 * preço vendido: o líquido rateado pela tabela, a mesma conta do desconto do
 * plano (`ratear`, maior resto).
 */
describe('D2 da 67ª: o contrato do plano lista o preço vendido', () => {
  it('as linhas do plano somam o total com o desconto', async () => {
    const m = await import('@/lib/documentos/itens-do-plano') as Record<string, unknown>
    const itens = m.itensDoPlanoNoDocumento as ((linhas: { procedimentoId: string; nome: string; termo: string | null; tabela: number }[], desconto: number) => {
      itens: { nome: string; sessoes: number; valor: number; termo: string | null }[]; subtotal: number; total: number
    }) | undefined
    expect(itens, 'itensDoPlanoNoDocumento em lib/documentos/itens-do-plano').toBeTypeOf('function')
    const r = itens!([
      { procedimentoId: 'p', nome: 'Peeling químico', termo: null, tabela: 300 },
      { procedimentoId: 'm', nome: 'Microagulhamento', termo: 't', tabela: 400 },
      { procedimentoId: 'm', nome: 'Microagulhamento', termo: 't', tabela: 400 },
    ], 110)
    expect(r.subtotal).toBe(1100)
    expect(r.total).toBe(990)
    expect(r.itens).toEqual([
      { nome: 'Microagulhamento', sessoes: 2, valor: 720, termo: 't' },
      { nome: 'Peeling químico', sessoes: 1, valor: 270, termo: null },
    ])
    // Sem desconto, a tabela.
    expect(itens!([{ procedimentoId: 'p', nome: 'Peeling', termo: null, tabela: 300 }], 0).itens[0]!.valor).toBe(300)
  })

  it('o documento do plano usa as linhas vendidas, não a tabela', () => {
    const r = ler('lib/documentos/renderizar.ts')
    expect(r).toContain('itensDoPlanoNoDocumento(')
    expect(r).not.toMatch(/const valor = Number\(sp\.preco_tabela \?\? sp\.price\)/)
  })
})

/**
 * D3 da 67ª (VD-10: o desconto e o motivo embaixo do valor, uma vez por venda).
 * `financeiro-da-ficha.ts` calcula `desconto` de cada lançamento e a aba
 * Financeiro da ficha não o desenhava.
 */
describe('D3 da 67ª: a aba Financeiro da ficha diz o desconto', () => {
  it('a célula do valor desenha o desconto do lançamento', () => {
    const f = ler('components/branch/client-profile.tsx')
    const celula = corpoDe(f, '<td data-label="Valor" data-par', 2500)
    expect(celula, 'a célula Valor da aba Financeiro').not.toBe('')
    expect(celula).toMatch(/t\.desconto && \(/)
    expect(celula).toContain('data-desconto-do-lancamento')
  })
})

/**
 * D4 da 67ª (crm-inbox LG-15: a ficha arquivada "abre só para leitura: o
 * histórico, o financeiro, os documentos e o prontuário"). Ela abria com
 * "Salvar dados", Anotações, "Ajustar pontos" e "Trocar pontos". A tela fecha
 * todo gesto, menos o Reativar (e o Exportar da LGPD, que é leitura); o
 * servidor recusa as gravações que só a ficha faz.
 */
describe('D4 da 67ª: a ficha arquivada abre só para leitura', () => {
  it('a ficha arquivada vai à tela sem nenhum gesto de gravar', async () => {
    const m = await import('@/lib/clientes/ficha-arquivada') as Record<string, unknown>
    const soLer = m.fichaArquivadaSoParaLer as ((p: Record<string, unknown>) => Record<string, unknown>) | undefined
    expect(soLer, 'fichaArquivadaSoParaLer em lib/clientes/ficha-arquivada').toBeTypeOf('function')
    const tudo = {
      client: { id: 'c', isActive: false }, canGrantCredit: true, canManageProcedures: true, podeEditarFichaDeSaude: true,
      podeEditarInjetaveis: true, podeAnexarClinico: true, podeAnexarComum: true, podeReceber: true, podeMontarPlano: true,
      podeAgendar: true, podeEditarCadastro: true, podeIniciarAtendimento: true, podeCancelarPacote: true, podeRemarcar: true,
      podeEstornar: true, podeReceberParcela: true, podeAnotar: true, podeReceberAtendimento: true, podeAbrirLote: true,
      termos: { itens: [], podeDispensar: true }, fidelidade: { saldo: 10, podeAjustar: true },
      veFinanceiro: true, podeVerProntuario: true, podeExportarProntuario: true, podeVerPlanos: true,
    }
    const r = soLer!(tudo)
    for (const k of ['canGrantCredit', 'canManageProcedures', 'podeEditarFichaDeSaude', 'podeEditarInjetaveis', 'podeAnexarClinico',
      'podeAnexarComum', 'podeReceber', 'podeMontarPlano', 'podeIniciarAtendimento', 'podeCancelarPacote',
      'podeRemarcar', 'podeEstornar', 'podeReceberParcela', 'podeAnotar', 'podeReceberAtendimento']) {
      expect(r[k], k).toBe(false)
    }
    expect((r.termos as { podeDispensar: boolean }).podeDispensar).toBe(false)
    expect((r.fidelidade as { podeAjustar: boolean; saldo: number })).toEqual({ saldo: 10, podeAjustar: false })
    // O que é leitura fica, e o Reativar (Clientes em Gerenciar) também. O "+ Agendar"
    // segue à vista e desligado, com o motivo (e2e/clientes-arquivar.spec.ts).
    for (const k of ['podeAgendar', 'veFinanceiro', 'podeVerProntuario', 'podeExportarProntuario', 'podeVerPlanos', 'podeEditarCadastro']) expect(r[k], k).toBe(true)
    // A ficha ativa vai como veio.
    expect(soLer!({ ...tudo, client: { id: 'c', isActive: true } })).toEqual({ ...tudo, client: { id: 'c', isActive: true } })
  })

  it('a ficha passa por ela, e os Dados e as Anotações não salvam na arquivada', () => {
    const f = ler('components/branch/client-profile.tsx')
    expect(f).toMatch(/fichaArquivadaSoParaLer\(props\)/)
    expect(f).toMatch(/<DadosTab[\s\S]{0,400}podeEditar=\{podeEditarCadastro && !arquivada\}/)
    expect(f).toMatch(/<NotasDoCliente[^>]*podeEditar=\{podeEditarCadastro && !arquivada\}/)
  })

  it('o servidor recusa as gravações da ficha arquivada', () => {
    const clientes = ler('actions/clients.ts')
    for (const fn of ['export async function darAcessoAoApp', 'async function concederCredito', 'export async function updateClientContactData']) {
      expect(corpoDe(clientes, fn, 3500), fn).toContain('recusaDaFichaArquivada(')
    }
    expect(corpoDe(ler('actions/fidelidade.ts'), 'async function ajustarPontosUmaVez', 2500)).toContain('recusaDaFichaArquivada(')
    expect(corpoDe(ler('actions/client-documents.ts'), 'export async function uploadClientDocument', 5000)).toContain('recusaDaFichaArquivada(')
  })
})

/**
 * D7 da 67ª (indicadores FU-04: o relógio "vale em toda tela que mostra hora";
 * DC1: "às 11:57 (horário de Cuiabá)"). Quatro horas de Cuiabá saíam sem o
 * relógio.
 */
describe('D7 da 67ª: as horas fora de Brasília dizem o relógio', () => {
  it('a aplicação registrada no atendimento', () => {
    const f = ler('components/branch/mapa-injetavel.tsx')
    const trecho = corpoDe(f, '<span data-aplicacao-registrada', 600)
    expect(trecho).toMatch(/comORelogio\(|NotaDoFuso/)
  })

  it('o retrato do cancelamento do plano', () => {
    const f = ler('components/branch/planejamento-tratamento.tsx')
    const trecho = corpoDe(f, '<div data-retrato-do-cancelamento', 700)
    expect(trecho).toMatch(/<NotaDoFuso fuso=\{aberto\.cancelamento[^}]*\.fuso/)
    expect(ler('lib/plano-de-tratamento/retrato-do-cancelamento.ts')).toMatch(/fuso:\s/)
  })

  it('a anotação do atendimento e a versão substituída', () => {
    const f = ler('components/branch/anotacoes-do-atendimento.tsx')
    // Só as que mostram a HORA ("Editado por X em dd/mm" é o dia, sem a hora: PT-11).
    const usos = f.split(`HH:mm", fuso)}`).length - 1
    expect(usos).toBeGreaterThan(0)
    expect(f.split('<NotaDoFuso').length - 1).toBeGreaterThanOrEqual(usos)
  })

  it('a sessão agendada na página do plano no app', async () => {
    const { situacaoDaSessaoNoApp } = await import('@/lib/plano-de-tratamento/sessao-no-app')
    const a = { status: 'SCHEDULED', scheduled_at: '2026-12-31T23:00:00Z', completed_at: null }
    expect(situacaoDaSessaoNoApp(a, 'America/Cuiaba').texto).toBe('Agendada para 31/12 às 19:00 (horário de Cuiabá)')
    expect(situacaoDaSessaoNoApp(a, 'America/Sao_Paulo').texto).toBe('Agendada para 31/12 às 20:00')
  })
})

/**
 * A5 da 67ª (PL-19: "O título é o nome que a rede deu ao plano"; princípio 3).
 * O plano sem nome dado pela rede se chamava pelos procedimentos no portal
 * ("Peeling químico + Microagulhamento", `nomeDoPlano`) e "Plano de
 * tratamento" no PDV e no app.
 */
describe('A5 da 67ª: o plano tem um nome só', () => {
  it('o app usa a mesma régua do portal', async () => {
    const { nomeDoPlanoNoApp, nomeDoPlano } = await import('@/lib/plano-de-tratamento/nome')
    const procs = ['Peeling químico', 'Microagulhamento']
    expect((nomeDoPlanoNoApp as (n: string | null, p?: string[]) => string)(null, procs)).toBe(nomeDoPlano(null, procs))
    expect((nomeDoPlanoNoApp as (n: string | null, p?: string[]) => string)('Plano de tratamento', procs)).toBe('Peeling químico + Microagulhamento')
    expect(nomeDoPlanoNoApp('Manchas — laser')).toBe('Manchas — laser')
  })

  it('as telas do app passam os procedimentos', () => {
    for (const p of ['app/[slug]/cliente/planos/[id]/page.tsx', 'app/[slug]/cliente/home/page.tsx', 'app/[slug]/cliente/financeiro/page.tsx']) {
      const f = ler(p)
      expect(f, p).not.toMatch(/nomeDoPlanoNoApp\([^,)]*\)/)
    }
  })

  it('o PDV diz o nome pela mesma régua', () => {
    // Sem migration: os testes do PDV leem a ÚLTIMA migration que mexe em `pdv_comandas`
    // (pdv-comanda-vale-o-que-ficou e outros); o nome se acerta na leitura das comandas.
    const c = ler('lib/pdv/comandas.ts')
    expect(c).toMatch(/l\.origem === 'PLANO' && l\.treatment_plan_id \? nomeDoPlano\(l\.procedimento, procsDosPlanos\.get\(l\.treatment_plan_id\)/)
  })
})

/** A7 da 67ª (princípio 7): o nome digitado colava no nome sugerido ("…03/12/2026Mapa A06"). */
describe('A7 da 67ª: o nome do planejamento se escreve por cima', () => {
  it('os dois campos do nome selecionam o texto ao entrar', () => {
    expect(corpoDe(ler('components/branch/injetaveis-lista.tsx'), 'id="novo-planejamento-nome"', 400)
      + corpoDe(ler('components/branch/injetaveis-lista.tsx'), 'Novo planejamento', 3000)).toMatch(/onFocus=\{e => e\.currentTarget\.select\(\)\}/)
    expect(corpoDe(ler('components/branch/mapa-injetavel.tsx'), '{renomeando ? (', 600)).toMatch(/onFocus=\{e => e\.currentTarget\.select\(\)\}/)
  })
})

/**
 * A8 da 67ª (PT-17, o Heitor, 2026-11-02: "se o planejamento escolhido não
 * tiver nenhum ponto, avisar e confirmar se deseja continuar"; a regra: "pergunta
 * no Finalizar"). A pergunta só chegava depois do "Confirmar conclusão".
 * A janela do Finalizar pergunta ao abrir; o servidor segue recusando sem a
 * resposta.
 */
describe('A8 da 67ª: o planejamento sem ponto pergunta ao abrir o Finalizar', () => {
  it('a janela lê a pergunta ao abrir e a mostra no lugar do "Confirmar conclusão"', () => {
    const f = ler('components/branch/appointment-session.tsx')
    const janela = corpoDe(f, 'function FinishModal(', 14000)
    expect(janela).toContain('perguntaDoPlanejamentoVazioDaTela(')
    expect(janela).toMatch(/const perguntaVazio = state\?\.confirmarPlanejamentoVazio \? state\.error : perguntaAntes/)
  })

  it('a leitura vem do servidor, pelo planejamento gravado', () => {
    const a = ler('actions/injectable-map.ts')
    const corpo = corpoDe(a, 'export async function perguntaDoPlanejamentoVazioDaTela', 2500)
    expect(corpo).toContain("assertPermission(ctx, 'medical_records', 'VIEW')")
    expect(corpo).toContain('agendamentoAoAlcance(')
    expect(corpo).toContain('mapaDoTenant(')
  })
})

/** A9 da 67ª (DL-02: "perdeu, gera outro"; FI-13: "Gerar outro" cancela o anterior). */
describe('A9 da 67ª: o botão do link novo é "Gerar outro link"', () => {
  it('o documento e a lista de termos dizem o mesmo da ficha de saúde', () => {
    const e = ler('components/shared/enviar-link-de-assinatura.tsx')
    expect(e).not.toContain("'Novo link de assinatura'")
    expect(e).toContain("'Gerar outro link'")
    expect(ler('components/shared/termos-do-cliente.tsx')).not.toContain("'Novo link'")
  })
})
