import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ler = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8').replace(/\r/g, '')
const corpoDe = (fonte: string, inicio: string, ate = 4000) => {
  const i = fonte.indexOf(inicio)
  return i < 0 ? '' : fonte.slice(i, i + ate)
}

const ID = '11111111-2222-4333-8444-555555555555'
const ROWS = [{ id: 'r1', fields: [{ id: 'mapa', type: 'injectable_map', label: 'Planejador de injetáveis' }] }]

/**
 * D3 da 68ª (PT-17: "pergunta no Finalizar … e só segue com Continuar sem
 * pontos"; regressão da A8 da 67ª). A pergunta ao abrir a janela lia só os
 * planejamentos que a tela mandava (`planejamentos`, tirados de
 * `fichaDigitada ?? respostasDaFicha`); a conclusão lê outra coisa: a ficha da
 * tela, senão a SALVA no banco. Quando as duas não batem (o planejamento novo
 * que chegou ao banco e não à lista da tela), a janela abria só com o
 * "Confirmar conclusão". A pergunta de antes passa a ler a MESMA ficha que a
 * conclusão grava (`fichaDaConclusao`).
 */
describe('D3 da 68ª: a pergunta ao abrir o Finalizar lê a ficha que a conclusão grava', () => {
  it('a ficha salva com o planejamento escolhido é a que a conclusão lê', async () => {
    const m = await import('@/lib/atendimento/ficha-da-conclusao') as Record<string, unknown>
    const escolher = m.fichaSalvaQueAConclusaoLe as ((formData: unknown) => { ficha: { rows: unknown[]; answers: Record<string, unknown> }; soComAplicado: boolean } | null) | undefined
    expect(escolher, 'fichaSalvaQueAConclusaoLe em lib/atendimento/ficha-da-conclusao').toBeTypeOf('function')
    const salva = { ficha: { formId: 'f1', name: 'Toxina', rows: ROWS, answers: { mapa: { view: 'rosto_f', points: [], planejamento: { id: ID, nome: 'Rugas da testa' } } } } }
    expect(escolher!(salva)).toMatchObject({ soComAplicado: false, ficha: { answers: { mapa: { planejamento: { id: ID } } } } })
    // O planejador vazio só vale com a aplicação deste atendimento (D6 da 7ª).
    expect(escolher!({ ficha: { ...salva.ficha, answers: {} } })).toMatchObject({ soComAplicado: true })
    // Sem ficha, ou sem o planejador, a conclusão não lê a salva.
    expect(escolher!(null)).toBeNull()
    expect(escolher!({ ficha: { formId: 'f1', name: 'X', rows: [{ id: 'r', fields: [{ id: 't', type: 'text', label: 'T' }] }], answers: { t: 'a' } } })).toBeNull()
  })

  it('a conclusão e a pergunta de antes usam a mesma leitura da ficha', () => {
    const fim = corpoDe(ler('actions/appointments.ts'), 'async function finishSessionInterno(', 9000)
    expect(fim).toContain('fichaDaConclusao(')
    const pergunta = corpoDe(ler('actions/injectable-map.ts'), 'export async function perguntaDoPlanejamentoVazioDaTela', 3500)
    expect(pergunta).toContain('fichaDaConclusao(')
    expect(pergunta).toContain('perguntaDoPlanejamentoVazio(')
  })

  it('a janela manda à pergunta a ficha da tela, a mesma que vai na conclusão', () => {
    const janela = corpoDe(ler('components/branch/appointment-session.tsx'), 'function FinishModal(', 14000)
    expect(janela).toMatch(/perguntaDoPlanejamentoVazioDaTela\(appointmentId, [^\n]*fichaDaPergunta/)
  })
})

/**
 * D4 da 68ª (PL-19: "O título é o nome que a rede deu ao plano"; princípio 3;
 * regressão em parte da A5 da 67ª). A comanda e o app diziam o nome; o
 * "Receber o plano" dizia "Plano de tratamento — 3 sessões".
 */
describe('D4 da 68ª: o Receber o plano diz o nome do plano', () => {
  it('o título leva o nome dado pela rede; sem ele, os procedimentos', async () => {
    const m = await import('@/lib/plano-de-tratamento/nome') as Record<string, unknown>
    const titulo = m.tituloDoPlanoNoReceber as ((nome: string | null, sessoes: { procedures: { name: string }[] }[]) => string) | undefined
    expect(titulo, 'tituloDoPlanoNoReceber em lib/plano-de-tratamento/nome').toBeTypeOf('function')
    const sessoes = [{ procedures: [{ name: 'Limpeza de pele' }] }, { procedures: [{ name: 'Peeling' }] }, { procedures: [{ name: 'Limpeza de pele' }] }]
    expect(titulo!('Manchas — laser', sessoes)).toBe('Manchas — laser · 3 sessões')
    expect(titulo!('Plano de tratamento', sessoes)).toBe('Limpeza de pele + Peeling · 3 sessões')
    expect(titulo!(null, [sessoes[0]!])).toBe('Limpeza de pele · 1 sessão')
  })

  it('o checkout lê o nome do plano e o põe no título', () => {
    expect(ler('lib/checkout/plano-para-checkout.ts')).toMatch(/\.select\('id, name, status,/)
    const w = ler('components/branch/checkout-wizard.tsx')
    expect(w).toContain('tituloDoPlanoNoReceber(plan.nome')
    expect(w).not.toMatch(/Plano de tratamento — \{plan\.sessions\.length\}/)
  })

  it('a linha do tempo da ficha diz o nome que a rede deu ao plano proposto e ao aceito', () => {
    for (const pagina of ['app/[slug]/clients/[id]/page.tsx', 'app/admin/clients/[id]/page.tsx']) {
      const t = ler(pagina)
      expect(corpoDe(t, "type: 'PLAN_PROPOSED'", 200), pagina).toContain('subtitle: nomeDadoAoPlano(plan.name)')
      expect(corpoDe(t, "type: 'PLAN_ACCEPTED'", 400), pagina).toContain('subtitle: nomeDadoAoPlano(plan.name)')
    }
  })
})

/**
 * D7 da 68ª (indicadores FU-04: "Vale em toda tela que mostra hora";
 * atendimento AG-70: "no relógio da unidade"). O "Em andamento" do painel da
 * rede dizia "desde 17:30 · até 18:15" no relógio de Campo Grande sem dizer
 * qual. A regra da grade da rede (R16, o Heitor, 26/11: "Cada coluna no
 * relógio da sua unidade, dizendo qual é"): um relógio só fora de Brasília, a
 * nota; relógios diferentes, cada linha o dela; em Brasília, nada.
 */
describe('D7 da 68ª: o Em andamento diz o relógio', () => {
  const item = (id: string, fuso: string) => ({ id, unidade: id, fuso })
  it('em Brasília, nada; um relógio só, a nota; relógios diferentes, cada linha', async () => {
    const m = await import('@/lib/agenda/em-andamento-da-equipe') as Record<string, unknown>
    const relogio = m.relogioDoEmAndamento as ((itens: { unidade: string | null; fuso: string }[]) => { nota: string | null; porLinha: boolean }) | undefined
    expect(relogio, 'relogioDoEmAndamento em lib/agenda/em-andamento-da-equipe').toBeTypeOf('function')
    expect(relogio!([item('Epitácio', 'America/Sao_Paulo')])).toEqual({ nota: null, porLinha: false })
    expect(relogio!([item('Bataguassu', 'America/Campo_Grande')])).toEqual({ nota: 'Horário de Campo Grande', porLinha: false })
    expect(relogio!([item('Bataguassu', 'America/Campo_Grande'), item('Epitácio', 'America/Sao_Paulo')])).toEqual({ nota: null, porLinha: true })
  })

  it('o bloco mostra a nota e, com relógios diferentes, o de cada linha', () => {
    const c = ler('components/shared/em-andamento-agora.tsx')
    // A página que já disse o relógio passa `relogioDaTela`: o bloco não repete a nota (coordenação da 68ª, 03/12).
    expect(c).toContain('relogioDoEmAndamento(visiveis, relogioDaTela)')
    expect(c).toContain('data-nota-do-fuso')
    // "desde 17:30 · até 18:15 (horário de Campo Grande)": o nome da cidade como é.
    expect(c).toMatch(/relogio\.porLinha \? ` \(\$\{nomeDoFuso\(item\.fuso\)\}\)` : ''/)
  })
})

/**
 * D8 da 68ª (CLAUDE.md §14: "Contar com a MENSAGEM de um erro lançado no
 * servidor na tela — em produção ela chega trocada; devolva { error } ou use
 * erroParaTela"). O primeiro "Confirmar conclusão" caiu em "Algo deu errado".
 * O `finishSession` já devolve `{ error }` de tudo o que acontece DENTRO dele;
 * o que sobra é a chamada que falha antes (a rede, a action de outro deploy):
 * o `useActionState` a joga na tela de erro. A janela a pega e diz o que fazer.
 */
describe('D8 da 68ª: o Confirmar conclusão nunca cai em "Algo deu errado"', () => {
  it('a chamada que falha vira a recusa na janela', async () => {
    const m = await import('@/lib/atendimento/conclusao-na-tela') as Record<string, unknown>
    const semLancar = m.conclusaoSemLancar as ((acao: (p: unknown, f: unknown) => Promise<unknown>) => (p: unknown, f: unknown) => Promise<{ error?: string }>) | undefined
    expect(semLancar, 'conclusaoSemLancar em lib/atendimento/conclusao-na-tela').toBeTypeOf('function')
    const caiu = semLancar!(async () => { throw new TypeError('Failed to fetch') })
    expect(await caiu(null, null)).toEqual({ error: m.CONCLUSAO_NAO_RESPONDEU })
    expect(String(m.CONCLUSAO_NAO_RESPONDEU)).toMatch(/Confira .*e tente de novo/)
    const deOutroDeploy = semLancar!(async () => { const e = new Error('Server Action "x" was not found on the server'); throw e })
    expect((await deOutroDeploy(null, null)).error).toMatch(/O BellarisOS foi atualizado/)
    const ok = semLancar!(async () => ({ avisos: [] as string[] }))
    expect(await ok(null, null)).toEqual({ avisos: [] })
  })

  it('a janela do Finalizar chama a conclusão por ela, e fecha na resposta (não no meio do desenho)', () => {
    const janela = corpoDe(ler('components/branch/appointment-session.tsx'), 'function FinishModal(', 14000)
    expect(janela).toMatch(/useActionState\(conclusaoSemLancar\(/)
    expect(janela).not.toContain('onClose(); router.refresh(); return null')
  })
})

/**
 * As pontas da área 2 (coordenação da 68ª, 03/12). PL-19 ("O título é o nome
 * que a rede deu ao plano") pela régua de `nomeDoPlano`: o nome dado ou, sem
 * ele, os procedimentos. E a nota do relógio não aparece duas vezes.
 */
describe('D4 da 68ª: o plano em aberto da ficha e do atendimento pela régua do nome', () => {
  it('o Financeiro da ficha chama o plano aceito não recebido por nomeDoPlano', () => {
    const f = corpoDe(ler('lib/clientes/financeiro-da-ficha.ts'), 'async function planosAceitosNaoRecebidos(', 3000)
    expect(f).toContain('procedimentosDosPlanos(')
    expect(f).toMatch(/nome: nomeDoPlano\(p\.name, /)
    expect(f).not.toContain("p.name?.trim() || 'Plano de tratamento'")
  })

  it('o aviso do plano em aberto no atendimento também', () => {
    const f = corpoDe(ler('lib/checkout/em-aberto-do-plano.ts'), 'export async function emAbertoDoPlano(', 1800)
    expect(f).toContain('procedimentosDosPlanos(')
    expect(f).toMatch(/nome: +nomeDoPlano\(plan\.name/)
  })
})

describe('D7 da 68ª: a nota do relógio não aparece em dobro', () => {
  const item = (id: string, fuso: string) => ({ id, unidade: id, fuso })
  it('a página que já disse o relógio: o bloco só diz o que for outro', async () => {
    const m = await import('@/lib/agenda/em-andamento-da-equipe') as Record<string, unknown>
    const relogio = m.relogioDoEmAndamento as (itens: { unidade: string | null; fuso: string }[], relogioDaTela?: string) => { nota: string | null; porLinha: boolean }
    expect(relogio([item('Bataguassu', 'America/Campo_Grande')], 'America/Campo_Grande')).toEqual({ nota: null, porLinha: false })
    expect(relogio([item('Epitácio', 'America/Sao_Paulo')], 'America/Campo_Grande')).toEqual({ nota: 'Horário de Brasília', porLinha: false })
    expect(relogio([item('Bataguassu', 'America/Campo_Grande'), item('Epitácio', 'America/Sao_Paulo')], 'America/Campo_Grande')).toEqual({ nota: null, porLinha: true })
  })

  it('o painel e a Agenda da unidade e a Agenda da rede dizem ao bloco o relógio que já disseram', () => {
    expect(ler('app/[slug]/dashboard/page.tsx')).toMatch(/<EmAndamentoAgora[^>]*relogioDaTela=\{fuso\}/)
    expect(ler('app/[slug]/agenda/page.tsx')).toMatch(/<EmAndamentoAgora[^>]*relogioDaTela=\{fusoDaTela\}/)
    // O `fuso` da Agenda da rede é o `fusoComum` das unidades mostradas: o mesmo que a nota da grade diz.
    expect(ler('app/admin/agenda/page.tsx')).toMatch(/<EmAndamentoAgora[^>]*relogioDaTela=\{fuso\}/)
    // O painel da rede não diz relógio nenhum: o bloco segue a régua de Brasília.
    expect(ler('app/admin/dashboard/page.tsx')).not.toMatch(/<EmAndamentoAgora[^>]*relogioDaTela/)
  })
})

describe('D4 da 68ª: o Copilot também chama o plano pela régua do nome (PL-19)', () => {
  it('os planos da cliente no Copilot: o nome dado ou, sem ele, os procedimentos', () => {
    const f = ler('lib/copilot/ferramentas/vendas.ts')
    expect(f).not.toContain("nome: p.name ?? 'Plano de tratamento'")
    expect(f).toContain('nome: nomeDoPlano(p.name, procedimentosDoPlanoEmOrdem(p.treatment_plan_sessions))')
  })
})
