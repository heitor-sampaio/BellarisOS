import 'server-only'
import { contarMotivos } from '@/lib/importacao/motivo-da-recusa'
import { randomUUID } from 'node:crypto'
import type { TenantContext } from '@estetica-os/types'
import { createAdminClient } from '@/lib/supabase/admin'
import { comViaDaImportacao } from '@estetica-os/nucleo/lib/supabase/via-da-escrita'
import { gravar, ler, lerTodas } from '@/lib/db'
import { criarOportunidadeCore } from '@/lib/crm/oportunidade'
import { fichasDoTelefoneDoLead, fichaDaOportunidadeImportada } from '@/lib/crm/ficha-do-telefone'
import { propagarDadosDaPessoa } from '@/lib/contatos/propagar'
import type { ChaveDeCampo, Destino } from './campos'
import { validarLinha, chaveDaPessoa, nomeDiferente, variantesDoTelefone, pacotesDaLinha, avisoDoResponsavelNaoGravado, type DadosDaLinha } from './normalizar'
import { camposPelaIdade, dadosDaFicha, unidadeDosPacotes, chaveDoPacote, fichaAtualDoRegistro, fichaDaPrevia, mudancaNaFicha, type FichaDaPrevia } from './mudanca-na-ficha'
import { ehMenorDeIdade, avisoDoMenor, responsavelDaFicha } from '@/lib/clients/menor'
import { trazerPacoteCore } from '@/lib/pacotes/trazer'
import { mensagemDoErro } from '@/lib/db'
import { referenciasDaRede } from './referencias'
import { avisoDaLinhaJuntada, linhasQuePedemAsFichasDoTelefone } from './o-que-entra'
import { ehUuid } from '@/lib/id-da-rota'
import { gravarPreferencia } from '@/lib/campanhas/preferencia'
import { contatosComOportunidadeAberta } from './oportunidade-aberta'

/**
 * Grava uma importação de contatos em segundo plano (2026-10-13).
 *
 * Linha a linha, valida DE NOVO (a prévia do navegador não é confiável),
 * acha a pessoa que já existe e só completa o VAZIO (nunca troca o que a
 * clínica tem), cria quem não existe e, se pedido, a oportunidade — sem evento
 * de domínio nenhum: uma planilha não pode disparar mil automações de
 * boas-vindas. Acesso ao portal não é criado (a clínica cria na ficha).
 *
 * O que a linha cita por nome (unidade, etapa, responsável, procedimento) é
 * resolvido contra as listas da rede montadas AQUI (`referenciasDaRede`).
 *
 * Mesmo padrão do histórico do WhatsApp: reivindica a linha antes de rodar
 * (carimbando a `execucao`), dá sinal de vida a cada pedaço — e todo sinal
 * filtra pela própria execução: a passagem que perdeu a vez (um "Tentar de
 * novo" de uma que parecia morta) para de gravar em vez de sobrescrever a
 * nova. As linhas do arquivo saem conforme são gravadas.
 */

const PEDACO = 100
/** As fichas que a prévia lê de cada vez: o `in` cabe na URL do PostgREST. */
const LOTE_DA_PREVIA = 200
const MAX_ERROS = 2000
const SEM_SINAL_MS = 15 * 60_000
const RETENCAO_MS = 7 * 86_400_000
export const INTERROMPIDA_IMPORTACAO = 'Interrompida'

type Admin = ReturnType<typeof createAdminClient>
const agora = () => new Date().toISOString()
const expiraEm = () => new Date(Date.now() + RETENCAO_MS).toISOString()
/** As pausas antes de tentar de novo a gravação do andamento (F26). */
const ESPERAS_DO_ANDAMENTO_MS = [2_000, 5_000]
const esperar = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms))

/** A passagem perdeu a vez: outra reivindicou a importação. Para sem gravar. */
class PerdeuAVez extends Error {}

interface Pedido {
  id: string; tenant_id: string; branch_id: string | null; destino: Destino
  mapeamento: (ChaveDeCampo | null)[]
  oportunidade: { etapaId: string; responsavelId: string | null } | null
  processadas: number; novas: number; completadas: number; sem_mudanca: number
  com_erro: number; oportunidades: number; erros: LinhaDoRelatorio[]
  /** D2 (F35): as linhas que entraram sem algum campo ilegível. */
  com_aviso: number; avisos: LinhaDoRelatorio[] | null
  /** R72 (o Heitor, 01/12): das `com_aviso`, as das linhas sem mudança (não entraram). */
  sem_mudanca_com_aviso?: number | null
  /** As linhas em que a prévia desmarcou "completar a ficha de X" (cli-07): o telefone não junta. */
  nao_completar: number[] | null
  /** As linhas de OUTRO nome que a prévia marcou para juntar: sem a marca, o telefone não junta (25/11). */
  juntar: number[] | null
}

type Resultado = 'nova' | 'completada' | 'sem_mudanca'
/** Uma linha do relatório: a da planilha, o nome que ela trazia e o motivo (A6). */
export interface LinhaDoRelatorio { linha: number; nome?: string | null; motivo: string }

/**
 * A manutenção (o cron de hora em hora, e quem abre a tela): sem sinal há 15
 * min a passagem morreu (deploy no meio) — vira falha, retomável; o relatório
 * de erros guarda o valor errado (dado pessoal) e some depois de 7 dias; e as
 * linhas de uma importação que nunca terminou também. Sem `tenantId`, todas as
 * redes (o cron).
 */
export async function manterImportacoes(tenantId?: string): Promise<void> {
  const admin = createAdminClient()

  let interrompidas = admin.from('importacoes').update({
    status: 'falhou', concluida_em: agora(), erros_expiram_em: expiraEm(),
    erro: `${INTERROMPIDA_IMPORTACAO}: a importação parou no meio (o servidor reiniciou). Tente de novo — continua de onde parou.`,
  }).in('status', ['pendente', 'importando']).lt('atualizada_em', new Date(Date.now() - SEM_SINAL_MS).toISOString())
  if (tenantId) interrompidas = interrompidas.eq('tenant_id', tenantId)
  await gravar(interrompidas, 'liberar as importações interrompidas')

  let expiradas = admin.from('importacoes').update({ erros: [] }).lt('erros_expiram_em', agora()).neq('erros', '[]')
  if (tenantId) expiradas = expiradas.eq('tenant_id', tenantId)
  await gravar(expiradas, 'expirar os relatórios de erro')
  // D2 (F35): as importadas com aviso também guardam o valor errado — o mesmo prazo.
  let avisosVencidos = admin.from('importacoes').update({ avisos: [] }).lt('erros_expiram_em', agora()).neq('avisos', '[]')
  if (tenantId) avisosVencidos = avisosVencidos.eq('tenant_id', tenantId)
  await gravar(avisosVencidos, 'expirar os avisos das importações')

  let consulta = admin.from('importacoes').select('id')
    .eq('status', 'falhou').lt('concluida_em', new Date(Date.now() - RETENCAO_MS).toISOString()).limit(500)
  if (tenantId) consulta = consulta.eq('tenant_id', tenantId)
  const velhas = await ler(consulta, 'achar as importações velhas') as { id: string }[] | null
  if (velhas?.length) {
    await gravar(admin.from('importacao_linhas').delete().in('importacao_id', velhas.map(v => v.id)), 'apagar as linhas das importações velhas')
  }
}

/**
 * Toda escrita da importação leva a via dela (`importacao:<id>`): a Auditoria
 * junta as fichas criadas por ela numa linha só, sem perder cada registro (o
 * Heitor, 17/12, fora da lista: "Corrigir").
 */
export async function processarImportacao(importacaoId: string, ctx: TenantContext): Promise<void> {
  return comViaDaImportacao(importacaoId, () => processarNaViaDaImportacao(importacaoId, ctx))
}

async function processarNaViaDaImportacao(importacaoId: string, ctx: TenantContext): Promise<void> {
  const admin = createAdminClient()
  const execucao = randomUUID()
  const { data: p, error: erroDaVez } = await admin.from('importacoes')
    .update({ status: 'importando', execucao, iniciada_em: agora(), atualizada_em: agora(), erro: null })
    .eq('id', importacaoId).eq('status', 'pendente').eq('tenant_id', ctx.tenantId!)
    .select('id, tenant_id, branch_id, destino, mapeamento, oportunidade, processadas, novas, completadas, sem_mudanca, com_erro, oportunidades, erros, nao_completar, juntar, com_aviso, avisos, sem_mudanca_com_aviso')
    .maybeSingle<Pedido>()
  if (erroDaVez) { console.error('[importacao] reivindicar:', erroDaVez.message); return }
  if (!p) return   // outra passagem já pegou

  const placar = {
    processadas: p.processadas, novas: p.novas, completadas: p.completadas, sem_mudanca: p.sem_mudanca,
    com_erro: p.com_erro, oportunidades: p.oportunidades, com_aviso: p.com_aviso ?? 0,
    sem_mudanca_com_aviso: p.sem_mudanca_com_aviso ?? 0,
  }
  const erros = [...(p.erros ?? [])]
  const avisos = [...(p.avisos ?? [])]
  const vistas = new Map<string, { numero: number; nome: string | undefined }>()
  /**
   * Grava o andamento — só se esta passagem ainda é a dona da importação.
   *
   * Um engasgo do banco (o tempo limite de UMA gravação) não derruba a
   * importação inteira (F26, 2026-11-05): o andamento é o placar inteiro, da
   * própria passagem — gravar de novo é seguro —, e tenta mais duas vezes.
   */
  const sinal = async (extra: Record<string, unknown> = {}) => {
    for (let vez = 0; ; vez++) {
      const { data, error } = await admin.from('importacoes')
        .update({ ...placar, erros, avisos, ...extra, atualizada_em: agora() })
        .eq('id', importacaoId).eq('execucao', execucao).select('id')
      if (error) {
        if (vez < ESPERAS_DO_ANDAMENTO_MS.length) { await esperar(ESPERAS_DO_ANDAMENTO_MS[vez]!); continue }
        throw new Error(`Gravar o andamento da importação: ${error.message}`)
      }
      if (!data?.length) throw new PerdeuAVez()
      return
    }
  }

  try {
    const usa = (c: ChaveDeCampo) => p.mapeamento.includes(c)
    const refs = await referenciasDaRede(admin, p.tenant_id, {
      unidades:      p.destino === 'clientes',
      etapaId:       usa('op_etapa') ? p.oportunidade?.etapaId : null,
      membros:       usa('op_responsavel'),
      // A coluna do pacote de antes (F35) cita o procedimento pelo nome.
      procedimentos: usa('op_procedimentos') || usa('pacote'),
      origens:       usa('op_origem'),
    })

    for (;;) {
      const linhas = await ler(admin.from('importacao_linhas').select('numero, valores')
        .eq('importacao_id', importacaoId).order('numero').limit(PEDACO), 'ler as linhas da importação') as
        { numero: number; valores: string[] }[] | null
      if (!linhas?.length) break

      for (const l of linhas) {
        // Os avisos do card à parte (A10 da 51ª): só valem se o card nascer.
        const doCard: string[] = []
        const { dados, erros: problemas, avisos: daLinha } = validarLinha(p.destino, p.mapeamento, l.valores, refs, { avisosDoCard: doCard })
        const nome = (dados.name as string | undefined) ?? null
        // A repetida é só da ficha (clientes): no contato, a segunda linha junta à pessoa (D-10).
        // A14: o mesmo telefone com OUTRO nome não é repetida — vira a ficha
        // separada, a não ser que a prévia a tenha marcado para juntar
        // (`juntar`); a regra mora em gravarCliente, que a confere sozinha (o
        // Heitor, 25/11: "Vem desmarcada, a não ser que o nome case").
        if (!problemas.length && p.destino === 'clientes') {
          const chave = chaveDaPessoa(p.destino, dados)
          const primeira = vistas.get(chave)
          if (primeira === undefined) vistas.set(chave, { numero: l.numero, nome: dados.name as string | undefined })
          else if (!(chave.startsWith('fone:') && nomeDiferente(dados.name as string | undefined, primeira.nome))) {
            problemas.push(`Repetida na planilha (igual à linha ${primeira.numero}).`)
          }
        }
        if (problemas.length) {
          placar.com_erro++
          if (erros.length < MAX_ERROS) erros.push({ linha: l.numero, nome, motivo: problemas.join(' ') })
        } else {
          try {
            const r = await gravarLinha(admin, p, ctx, dados, l.numero)
            placar[r.resultado === 'nova' ? 'novas' : r.resultado === 'completada' ? 'completadas' : 'sem_mudanca']++
            if (r.oportunidade) placar.oportunidades++
            // D2 (F35): a linha entrou, e o que ficou de fora dela vai para o relatório.
            // A10 da 51ª (IM-18): sem card (a pessoa já tem um aberto no funil),
            // o "a oportunidade entra com…" não é da linha.
            const todos = [...(daLinha ?? []), ...(r.oportunidade ? doCard : []), ...r.avisos]
            if (todos.length) {
              placar.com_aviso++
              // R72: a linha sem mudança não entrou — o aviso dela se conta à parte.
              if (r.resultado === 'sem_mudanca') placar.sem_mudanca_com_aviso++
              if (avisos.length < MAX_ERROS) avisos.push({ linha: l.numero, nome, motivo: todos.join(' ') })
            }
          } catch (e) {
            placar.com_erro++
            if (erros.length < MAX_ERROS) erros.push({ linha: l.numero, nome, motivo: e instanceof Error ? e.message : 'Erro ao gravar.' })
          }
        }
        placar.processadas++
      }
      // O andamento primeiro, as linhas depois: se cair entre os dois, o pedaço
      // é gravado de novo na retomada — e gravar de novo é seguro (o repetido só
      // completa o vazio); perder as contagens não seria.
      await sinal()
      await gravar(admin.from('importacao_linhas').delete().eq('importacao_id', importacaoId)
        .in('numero', linhas.map(l => l.numero)), 'tirar as linhas gravadas')
    }
    // R93: a contagem por motivo, sem o nome da pessoa, fica depois que a lista some (7 dias).
    await sinal({ status: 'concluida', concluida_em: agora(), erros_expiram_em: expiraEm(), recusas_por_motivo: contarMotivos(erros) })
  } catch (e) {
    if (e instanceof PerdeuAVez) return
    console.error('[importacao]', importacaoId, e)
    try {
      await sinal({
        status: 'falhou', concluida_em: agora(), erros_expiram_em: expiraEm(), recusas_por_motivo: contarMotivos(erros),
        erro: e instanceof Error ? e.message.slice(0, 500) : 'erro',
      })
    } catch (e2) {
      if (!(e2 instanceof PerdeuAVez)) console.error('[importacao] marcar a falha:', e2)
    }
  }
}

/** A pessoa do CRM com este telefone — com ou sem o nono dígito. */
async function pessoaDoTelefone(admin: Admin, tenantId: string, fone: string): Promise<{
  id: string; name: string | null; phone: string | null; email: string | null; social_media: string | null; tags: string[] | null
} | null> {
  return await ler(admin.from('contacts').select('id, name, phone, email, social_media, tags')
    .eq('tenant_id', tenantId).overlaps('identifiers', variantesDoTelefone(fone))
    .order('created_at').limit(1).maybeSingle(), 'buscar a pessoa pelo telefone') as never
}

/**
 * A pessoa do CRM com este e-mail (sem caixa) — a linha de contato que só tem
 * e-mail (D-10, 2026-10-29). A pessoa mais antiga, como pelo telefone.
 */
async function pessoaDoEmail(admin: Admin, tenantId: string, email: string): Promise<{
  id: string; name: string | null; phone: string | null; email: string | null; social_media: string | null; tags: string[] | null
} | null> {
  const exato = email.replace(/[\\%_]/g, c => '\\' + c)
  return await ler(admin.from('contacts').select('id, name, phone, email, social_media, tags')
    .eq('tenant_id', tenantId).ilike('email', exato)
    .order('created_at').limit(1).maybeSingle(), 'buscar a pessoa pelo e-mail') as never
}

/** A pessoa da linha: pelo telefone; sem ele (contato só com e-mail), pelo e-mail. */
async function pessoaDaLinha(admin: Admin, tenantId: string, dados: DadosDaLinha) {
  const fone = dados.phone as string | undefined
  if (fone) return pessoaDoTelefone(admin, tenantId, fone)
  const email = dados.email as string | undefined
  return email ? pessoaDoEmail(admin, tenantId, email) : null
}

/** Uma linha válida: a pessoa (nova, completada ou igual) e a oportunidade, se pedida. */
async function gravarLinha(
  admin: Admin, p: Pedido, ctx: TenantContext, dados: DadosDaLinha, numero: number,
): Promise<{ resultado: Resultado; oportunidade: boolean; avisos: string[] }> {
  // Sem telefone só no contato que só tem e-mail (D-10): a ficha exige o telefone.
  const fone = dados.phone as string | undefined
  let resultado: Resultado
  let clientId: string | null = null
  const avisos: string[] = []
  if (p.destino === 'clientes') {
    const r = await gravarCliente(admin, p, ctx, dados, (p.nao_completar ?? []).includes(numero), (p.juntar ?? []).includes(numero))
    resultado = r.resultado
    clientId = r.clientId
    avisos.push(...r.avisos)
  } else {
    const r = await gravarContato(admin, p.tenant_id, ctx, dados)
    resultado = r.resultado
    if (r.aviso) avisos.push(r.aviso)
  }

  if (!p.oportunidade) return { resultado, oportunidade: false, avisos }
  // A oportunidade vai para a pessoa que JÁ existe (o gatilho a acha pelo
  // telefone EXATO): com o número dela, e não o da planilha, que pode ser a
  // outra forma (com o nono dígito).
  const pessoa = await pessoaDaLinha(admin, p.tenant_id, dados)
  if (pessoa && await temOportunidadeAberta(admin, p.tenant_id, pessoa.id, p.oportunidade.etapaId)) {
    return { resultado, oportunidade: false, avisos }
  }
  // D11 (C5, F70): o contato com o telefone de UMA ficha ativa — o card nasce
  // ligado a ela; de mais de uma, sem ficha, e o relatório diz.
  if (!clientId && (pessoa?.phone || fone)) {
    const ligacao = fichaDaOportunidadeImportada(await fichasDoTelefoneDoLead(p.tenant_id, pessoa?.phone || fone))
    clientId = ligacao.clientId
    if (ligacao.aviso) avisos.push(ligacao.aviso)
  }
  const nome = (dados.name as string | undefined) ?? fone ?? (dados.email as string)
  const texto = (c: ChaveDeCampo) => (dados[c] as string | undefined) ?? null
  // A etapa e o responsável da LINHA vencem os da tela (vazio = os da tela).
  // O responsável da linha já passou pela trava do cargo (a action recusa a
  // coluna para quem não troca responsável) e é da equipe ativa (refs).
  const criada = await criarOportunidadeCore(admin, ctx, {
    nome, telefone: pessoa?.phone || fone || null, email: texto('email'), social: texto('social_media'),
    origem: texto('op_origem'), observacoes: texto('op_observacoes'),
    valor: dados.op_valor ? Number(dados.op_valor) : null,
    crmStageId: texto('op_etapa') ?? p.oportunidade.etapaId,
    procedureIds: (dados.op_procedimentos as string[] | undefined) ?? [],
    utmSource: texto('op_utm_source'), utmMedium: texto('op_utm_medium'), utmCampaign: texto('op_utm_campaign'),
  }, {
    semEventos: true, origemDaLinha: true, responsavelId: texto('op_responsavel') ?? p.oportunidade.responsavelId, clientId,
    // Sem telefone o gatilho não acha a pessoa (criaria outra): a oportunidade vai para a do e-mail.
    ...(!fone && pessoa ? { contatoId: pessoa.id } : {}),
  })
  if ('error' in criada) throw new Error(`Oportunidade: ${criada.error}`)
  return { resultado, oportunidade: true, avisos }
}

/** Só o que está VAZIO no cadastro entra; as tags se juntam. */
function soOVazio(atual: Record<string, unknown>, dados: Record<string, unknown>, campos: readonly string[]): Record<string, unknown> {
  const patch: Record<string, unknown> = {}
  for (const c of campos) {
    if (c === 'tags') continue
    const v = dados[c]
    const a = atual[c]
    if (v && (a === null || a === undefined || a === '')) patch[c] = v
  }
  const novas = (dados.tags as string[] | undefined) ?? []
  const tags = (atual.tags as string[] | null) ?? []
  const juntas = [...new Set([...tags, ...novas])]
  if (juntas.length !== tags.length) patch.tags = juntas
  return patch
}

/** O contato do CRM como a importação o lê. */
type ContatoDaImportacao = { name: string | null; email: string | null; social_media: string | null; tags: string[] | null }

/**
 * O que a linha muda no contato que já existe: só o vazio, e as tags se juntam
 * (D-10). O nome que é só o número (o que a conversa põe quando o WhatsApp não
 * manda nome) conta como vazio. A gravação (`gravarContato`) e a prévia
 * (`contatosSemMudanca`, R84: o Heitor, 03/12, "Igual à ficha: \"sem
 * mudança\" na prévia dos contatos (a proposta)") usam esta conta.
 */
export function mudancaNoContato(pessoa: ContatoDaImportacao, dados: DadosDaLinha): { patch: Record<string, unknown>; nomeAtual: string | null } {
  const atual = pessoa.name?.trim() ?? ''
  const semNome = !atual || /^[\d\s+().-]+$/.test(atual)
  const nomeAtual = semNome ? null : atual
  return { patch: soOVazio({ ...pessoa, name: nomeAtual }, dados, ['name', 'email', 'social_media', 'tags']), nomeAtual }
}

/**
 * As linhas da prévia de contatos que não mudam nada no contato que já existe
 * (R84, o Heitor, 03/12: "Igual à ficha: \"sem mudança\" na prévia dos
 * contatos (a proposta)"). A conta é a da gravação (`mudancaNoContato`), linha
 * a linha na ordem da planilha: o que uma linha completa vale para a seguinte
 * do mesmo contato. Os contatos se leem num pedido por lote. Só lê.
 */
export async function contatosSemMudanca(
  admin: Admin, tenantId: string,
  achados: readonly { numero: number; id: string }[], linhas: ReadonlyMap<number, DadosDaLinha>,
): Promise<Set<number>> {
  const comDados = achados.filter(a => linhas.has(a.numero)).sort((a, b) => a.numero - b.numero)
  const contatos = new Map<string, ContatoDaImportacao>()
  const ids = [...new Set(comDados.map(a => a.id))]
  for (let i = 0; i < ids.length; i += LOTE_DA_PREVIA) {
    const lote = ids.slice(i, i + LOTE_DA_PREVIA)
    const lidos = await ler(admin.from('contacts').select('id, name, email, social_media, tags').eq('tenant_id', tenantId).in('id', lote),
      'ler os contatos que a planilha encontra') as (ContatoDaImportacao & { id: string })[] | null
    for (const c of lidos ?? []) contatos.set(c.id, c)
  }
  const sem = new Set<number>()
  for (const a of comDados) {
    const atual = contatos.get(a.id)
    if (!atual) continue
    const { patch } = mudancaNoContato(atual, linhas.get(a.numero)!)
    if (!Object.keys(patch).length) { sem.add(a.numero); continue }
    contatos.set(a.id, { ...atual, ...patch } as ContatoDaImportacao)
  }
  return sem
}

/** Os campos que a ficha recebe: o responsável legal só na da menor (A5), pelo nascimento que ela fica tendo. */
function camposDaFicha(existente: Record<string, unknown> | null, dados: Record<string, unknown>) {
  const nascimento = ((existente?.birth_date as string | null | undefined) || (dados.birth_date as string | undefined)) ?? null
  const menor = ehMenorDeIdade(nascimento)
  return { nascimento, menor, campos: camposPelaIdade(menor) }
}

/** Os pacotes de fora (não cancelados) das fichas, por `chaveDoPacote`, num pedido por lote. */
async function pacotesDeFora(admin: Admin, ids: readonly string[]): Promise<Map<string, Set<string>>> {
  const saida = new Map<string, Set<string>>()
  for (let i = 0; i < ids.length; i += LOTE_DA_PREVIA) {
    const lote = ids.slice(i, i + LOTE_DA_PREVIA)
    const lidos = await lerTodas<{ client_id: string; total_sessions: number; usadas_antes: number; service_packages: { procedure_id: string } | null }>(
      (de, ate) => admin.from('client_packages')
        .select('id, client_id, total_sessions, usadas_antes, service_packages!inner(procedure_id)')
        .in('client_id', lote).eq('de_fora', true).is('cancelado_em', null)
        .order('id').range(de, ate) as never,
      'ler os pacotes de fora das fichas')
    for (const r of lidos) {
      if (!r.service_packages) continue
      const chaves = saida.get(r.client_id) ?? new Set<string>()
      chaves.add(chaveDoPacote({ procedureId: r.service_packages.procedure_id, total: r.total_sessions, usadas: r.usadas_antes }))
      saida.set(r.client_id, chaves)
    }
  }
  return saida
}

/** As fichas ativas da rede com o nome de quem indicou (`fichas_pelo_nome`). */
async function fichasPeloNome(admin: Admin, tenantId: string, nome: string): Promise<{ id: string }[]> {
  return ((await ler(admin.rpc('fichas_pelo_nome', { p_tenant: tenantId, p_nome: nome }),
    'procurar a ficha de quem indicou')) ?? []) as { id: string }[]
}

/** A linha traz algum pacote de antes de procedimento que é um id (os outros não vão ao banco). */
const temPacoteComId = (linha: DadosDaLinha) => pacotesDaLinha(linha).some(p => ehUuid(p.procedimentoId))

/** Quantos nomes de quem indicou a prévia procura ao mesmo tempo. */
const PREVIA_EM_PARALELO = 8

/**
 * Os fatos do banco que a prévia das fichas precisa para fazer a conta da
 * gravação (`semMudancaNaPrevia`, R82: o Heitor, 03/12, "A prévia diz \"sem
 * mudança\", como o placar (a proposta)"): de cada ficha que a planilha
 * encontra, o que está preenchido (não o valor), as tags, a indicação, a idade
 * e os pacotes de fora; e as fichas com o nome de cada "Indicado por" da
 * planilha. Tudo em lote: as fichas e os pacotes num pedido por lote, e cada
 * nome uma vez. Só lê.
 */
/**
 * As fichas SEM CPF da rede em cada telefone (o limite anotado na 66ª, 67ª;
 * IM-12): a gravação acha qualquer uma delas pelo telefone
 * (`cliente_por_telefone`), e a prévia precisa delas quando uma linha de cima
 * dá o CPF à ficha que o cruzamento trouxe. Só o id e o nome, da mais antiga à
 * mais nova (a ordem da gravação), pela mesma regra do telefone
 * (`fichas_do_telefone`). Só lê.
 */
export async function fichasSemCpfDoTelefone(
  admin: Admin, tenantId: string, fones: readonly string[],
): Promise<Map<string, { id: string; nome: string }[]>> {
  const saida = new Map<string, { id: string; nome: string }[]>()
  const fila = [...new Set(fones.filter(Boolean))]
  const procurar = async () => {
    for (let fone = fila.shift(); fone !== undefined; fone = fila.shift()) {
      const achadas = await ler(admin.rpc('fichas_do_telefone', { p_tenant: tenantId, p_digitos: fone }),
        'buscar as fichas do telefone') as { id: string; nome: string | null; sem_cpf: boolean }[] | null
      saida.set(fone, (achadas ?? []).filter(f => f.sem_cpf).map(f => ({ id: f.id, nome: f.nome ?? '' })))
    }
  }
  await Promise.all(Array.from({ length: Math.min(PREVIA_EM_PARALELO, fila.length) }, procurar))
  return saida
}

/**
 * As outras fichas sem CPF do telefone para a prévia (`contaDaPrevia`): nas
 * linhas que pedem (`linhasQuePedemAsFichasDoTelefone`), a lista quando há
 * mais de uma, e os pares (linha, ficha) para ler os fatos delas.
 */
export async function outrasFichasDoTelefone(
  admin: Admin, tenantId: string,
  achados: readonly { numero: number; id: string; como: string }[], linhas: readonly { numero: number; fone: string }[],
): Promise<{ porLinha: Record<string, { id: string; nome: string }[]>; pares: { numero: number; id: string }[] }> {
  const pedem = linhasQuePedemAsFichasDoTelefone(achados, linhas)
  const foneDa = new Map(linhas.map(l => [l.numero, l.fone]))
  const doFone = await fichasSemCpfDoTelefone(admin, tenantId, pedem.map(n => foneDa.get(n) ?? ''))
  const porLinha: Record<string, { id: string; nome: string }[]> = {}
  const pares: { numero: number; id: string }[] = []
  for (const n of pedem) {
    const lista = doFone.get(foneDa.get(n) ?? '') ?? []
    if (lista.length < 2) continue
    porLinha[String(n)] = lista
    for (const f of lista) pares.push({ numero: n, id: f.id })
  }
  return { porLinha, pares }
}

export async function fatosDaPrevia(
  admin: Admin, tenantId: string,
  achados: readonly { numero: number; id: string }[], linhas: ReadonlyMap<number, DadosDaLinha>,
  /** As fichas sem CPF do telefone de cada linha que pediu (`outrasFichasDoTelefone`); vão junto, como vieram. */
  semCpfNoTelefoneDaRede?: Record<string, { id: string; nome: string }[]>,
): Promise<{ fichas: Record<string, FichaDaPrevia>; indicacoes: Record<string, string[]>; semCpfNoTelefoneDaRede?: Record<string, { id: string; nome: string }[]> }> {
  const comDados = achados.filter(a => linhas.has(a.numero))
  const ids = [...new Set(comDados.map(a => a.id))]
  const registros: Record<string, unknown>[] = []
  for (let i = 0; i < ids.length; i += LOTE_DA_PREVIA) {
    const lote = ids.slice(i, i + LOTE_DA_PREVIA)
    const lidos = await ler(admin.from('clients').select(`id, indicada_por, ${camposPelaIdade(true).join(', ')}`)
      .eq('tenant_id', tenantId).in('id', lote), 'ler as fichas que a planilha encontra') as Record<string, unknown>[] | null
    registros.push(...(lidos ?? []))
  }
  const comPacote = [...new Set(comDados.filter(a => temPacoteComId(linhas.get(a.numero)!)).map(a => a.id))]
    .filter(id => registros.some(r => r.id === id))
  const pacotes = comPacote.length ? await pacotesDeFora(admin, comPacote) : new Map<string, Set<string>>()
  const fichas: Record<string, FichaDaPrevia> = {}
  for (const r of registros) fichas[r.id as string] = fichaDaPrevia(fichaAtualDoRegistro(r, pacotes.get(r.id as string)))

  const nomes = [...new Set([...linhas.values()]
    .map(l => (typeof l.referred_by === 'string' ? l.referred_by.trim() : '')).filter(Boolean))]
  const indicacoes: Record<string, string[]> = {}
  const fila = [...nomes]
  const procurar = async () => {
    for (let nome = fila.shift(); nome !== undefined; nome = fila.shift()) {
      indicacoes[nome] = (await fichasPeloNome(admin, tenantId, nome)).map(f => f.id)
    }
  }
  await Promise.all(Array.from({ length: Math.min(PREVIA_EM_PARALELO, fila.length) }, procurar))
  return { fichas, indicacoes, ...(semCpfNoTelefoneDaRede && Object.keys(semCpfNoTelefoneDaRede).length ? { semCpfNoTelefoneDaRede } : {}) }
}

async function gravarCliente(
  admin: Admin, p: Pedido, ctx: TenantContext, linhaDaPlanilha: DadosDaLinha,
  /** A prévia desmarcou "completar a ficha de X" nesta linha (cli-07): o telefone não junta. */
  naoCompletarPeloTelefone = false,
  /** A prévia marcou juntar esta linha de OUTRO nome com a ficha do telefone (25/11). */
  juntarComOutroNome = false,
): Promise<{ resultado: Resultado; clientId: string; avisos: string[] }> {
  // A ficha guarda o telefone como o cadastro (o de fora com o "+", cli-06); a
  // busca continua pelos dígitos. A "última visita" da planilha é a coluna
  // `ultima_visita_antes` (a de antes do sistema).
  const digitos = linhaDaPlanilha.phone as string | undefined
  const dados = dadosDaFicha(linhaDaPlanilha)
  const avisos: string[] = []
  // Quem já existe: pelo CPF; sem achar, a ficha SEM CPF do mesmo telefone (o
  // cadastro rápido de quem marcou às pressas) — a regra do cadastro manual.
  // Telefone de uma ficha COM CPF pode ser de outra pessoa (mãe e filha).
  let existente: Record<string, unknown> | null = null
  if (dados.document) {
    existente = await ler(admin.from('clients').select('*')
      .eq('tenant_id', p.tenant_id).eq('document', dados.document as string).maybeSingle(), 'buscar o cliente pelo CPF')
  }
  const peloCpf = !!existente
  if (!existente && !naoCompletarPeloTelefone) {
    const { data: id, error } = await admin.rpc('cliente_por_telefone', {
      p_tenant: p.tenant_id, p_digitos: digitos as string, p_sem_cpf: true,
      // Duas fichas sem CPF no telefone: vale a de mesmo nome; sem ela, a mais antiga (D4 da 29ª).
      p_nome: (dados.name as string | undefined) ?? null,
    })
    if (error) throw new Error(`Procurar o cliente pelo telefone: ${error.message}`)
    if (id) existente = await ler(admin.from('clients').select('*').eq('id', id as string).maybeSingle(), 'buscar o cliente')
    // O nome não casa (mãe e filha no mesmo número): só junta com a marca da
    // prévia — o servidor confere sozinho, mesmo que a prévia não tenha cruzado
    // a planilha (o Heitor, 25/11: "Vem desmarcada, a não ser que o nome case").
    if (existente && !juntarComOutroNome && nomeDiferente(dados.name as string | undefined, existente.name as string | undefined)) {
      existente = null
    }
  }

  // A5: o responsável legal só vai para a ficha da MENOR (pelo nascimento que a
  // ficha fica tendo); na adulta, a planilha não o grava e a linha diz por quê.
  const { nascimento, menor, campos } = camposDaFicha(existente, dados)
  // A mesma conta da prévia (D6 da 43ª), com o nascimento que a ficha fica tendo.
  const naoGravado = avisoDoResponsavelNaoGravado(dados as DadosDaLinha, nascimento)
  if (naoGravado) avisos.push(naoGravado)
  // A menor que fica sem responsável é avisada no resultado (avisar, não barrar — princípio 2).
  const responsavel = responsavelDaFicha({
    responsavel_nome: (existente?.responsavel_nome as string | null | undefined) || (menor ? dados.responsavel_nome as string | undefined : null),
  })
  const doMenor = avisoDoMenor({ nascimento, responsavel })
  if (doMenor) avisos.push(doMenor)

  let clientId: string
  let resultado: Resultado
  let posDaJuntada = 0
  // A unidade dos pacotes de antes: a da LINHA ou a escolhida na tela (só com a
  // coluna do pacote — sem ela, nula: a ficha é da REDE, H5/H16).
  const branchId = unidadeDosPacotes(linhaDaPlanilha, p.branch_id)
  // O que a linha muda na ficha: a MESMA conta da prévia (R82, `semMudancaNaPrevia`),
  // com os fatos do banco de agora (o que as linhas de cima já gravaram).
  const pacotesDaFicha = existente && branchId && temPacoteComId(linhaDaPlanilha)
    ? (await pacotesDeFora(admin, [existente.id as string])).get(existente.id as string) : undefined
  const atual = existente ? fichaAtualDoRegistro(existente, pacotesDaFicha) : null
  const indicadoPor = typeof linhaDaPlanilha.referred_by === 'string' ? linhaDaPlanilha.referred_by.trim() : ''
  const comONome = indicadoPor && !atual?.indicada ? await fichasPeloNome(admin, p.tenant_id, indicadoPor) : []
  const mudanca = mudancaNaFicha(atual, linhaDaPlanilha, branchId, { fichasComONome: () => comONome })
  if (existente) {
    clientId = existente.id as string
    posDaJuntada = avisos.length
    const patch = mudanca.patch
    if (!Object.keys(patch).length) resultado = 'sem_mudanca'
    else {
      await gravar(admin.from('clients').update({ ...patch, updated_at: agora() })
        .eq('id', clientId).eq('tenant_id', p.tenant_id), 'completar o cliente')
      resultado = 'completada'
    }
  } else {
    // A situação vale só para quem nasce — quem já existe mantém a da clínica.
    // As tags são só as da planilha: o sistema não põe tag de unidade (T1).
    const tags = [...new Set((dados.tags as string[] | undefined) ?? [])]
    const linha: Record<string, unknown> = { tenant_id: p.tenant_id, branch_id: branchId, is_active: dados.ativo !== 'false', tags }
    for (const c of campos) if (c !== 'tags' && dados[c]) linha[c] = dados[c]
    const { data: novo, error } = await admin.from('clients').insert(linha).select('id').single<{ id: string }>()
    if (error) {
      if (error.code === '23505') throw new Error('Já existe um cliente com este CPF nesta rede.')
      throw new Error(`Cadastrar o cliente: ${error.message}`)
    }
    // A conta de pontos nasce com o cliente, como no cadastro da tela.
    await gravar(admin.rpc('fidelidade_conta', { p_cliente: novo.id }), 'abrir a conta de fidelidade')
    clientId = novo.id
    resultado = 'nova'
  }

  // "Aceita campanhas por WhatsApp": é do celular da linha, e não desfaz quem pediu para sair (23/12).
  if (dados.campanhas && dados.phone) {
    await gravarPreferencia({ tenantId: p.tenant_id, telefone: dados.phone as string, situacao: dados.campanhas === 'true' ? 'ACEITOU' : 'SAIU', origem: 'importacao', clientId,
      por: { id: ctx.internalUserId ?? null, nome: ctx.userName || 'Equipe' } })
  }

  // "Indicado por": a ficha de quem indicou, se for uma só (`mudancaNaFicha`).
  if (mudanca.indicaQuem) {
    await gravar(admin.from('clients').update({ indicada_por: mudanca.indicaQuem })
      .eq('id', clientId).eq('tenant_id', p.tenant_id).is('indicada_por', null), 'ligar a indicação')
    if (resultado === 'sem_mudanca') resultado = 'completada'
  } else if (mudanca.avisoDaIndicacao) {
    avisos.push(mudanca.avisoDaIndicacao)
  }

  // A8 / decisão 1 (c): o pacote de antes — o mesmo de "Trazer pacote de fora",
  // na unidade da linha. Importar de novo não o traz duas vezes; o que o banco
  // recusa fica de fora com o motivo (a ficha já entrou).
  avisos.push(...mudanca.avisosDosPacotes)
  for (const pacote of mudanca.pacotes) {
    if (!branchId) continue
    try {
      await trazerPacoteCore(admin, p.tenant_id, ctx.internalUserId ?? null, {
        clientId, branchId, procedureId: pacote.procedimentoId, total: pacote.total, usadas: pacote.usadas,
        valor: pacote.valor, validade: pacote.validade,
      })
      if (resultado === 'sem_mudanca') resultado = 'completada'
    } catch (e) {
      avisos.push(`Pacote de antes não registrado: ${mensagemDoErro(e)}`)
    }
  }
  // A30 da 22ª: em quem a linha entrou, e o que dela ficou de fora. A9 da 55ª:
  // depois de tudo gravado, para dizer se ela mudou a ficha ("Já estava em"),
  // no lugar em que o aviso sempre veio.
  if (existente) {
    const juntada = avisoDaLinhaJuntada({
      mudou: resultado !== 'sem_mudanca', como: peloCpf ? 'cpf' : 'telefone',
      existente: { nome: (existente.name as string | null) ?? null, email: (existente.email as string | null) ?? null },
      linha: { nome: (dados.name as string | undefined) ?? null, email: (dados.email as string | undefined) ?? null },
    })
    if (juntada) avisos.splice(posDaJuntada, 0, juntada)
  }
  return { resultado, clientId, avisos }
}

/**
 * O contato do CRM pelo telefone — com ou sem o nono dígito, como o WhatsApp o
 * guarda —, ou, sem telefone, pelo e-mail (D-10). A pessoa que já existe
 * junta as tags da planilha; o resto, só o vazio (D-10, decisão do Heitor de
 * 2026-10-29). A origem NÃO vira tag (T3 do Bloco Tags, 2026-11-14): ela é do
 * card da oportunidade.
 */
async function gravarContato(admin: Admin, tenantId: string, ctx: TenantContext, linha: DadosDaLinha): Promise<{ resultado: Resultado; aviso?: string }> {
  const fone = linha.phone as string | undefined
  const dados: DadosDaLinha = linha
  const pessoa = await pessoaDaLinha(admin, tenantId, dados)
  if (pessoa) {
    // A mesma conta da prévia (R84, `contatosSemMudanca`).
    const { patch, nomeAtual } = mudancaNoContato(pessoa, dados)
    // A30 da 22ª: a linha juntada diz em quem entrou e o que dela ficou de fora
    // (A9 da 55ª: a que não muda nada, "Já estava em").
    const aviso = avisoDaLinhaJuntada({
      mudou: Object.keys(patch).length > 0, como: fone ? 'telefone' : 'email',
      existente: { nome: nomeAtual, email: pessoa.email },
      linha: { nome: (dados.name as string | undefined) ?? null, email: (dados.email as string | undefined) ?? null },
    }) ?? undefined
    if (!Object.keys(patch).length) return { resultado: 'sem_mudanca', aviso }
    // O nome é da PESSOA, e as cópias acompanham (conversas, oportunidades) —
    // a mesma porta da edição pela tela.
    const { name, ...resto } = patch
    if (name) await propagarDadosDaPessoa(admin, ctx, pessoa.id, { nome: name as string })
    if (Object.keys(resto).length) {
      await gravar(admin.from('contacts').update({ ...resto, updated_at: agora() })
        .eq('id', pessoa.id).eq('tenant_id', tenantId), 'completar o contato')
    }
    return { resultado: 'completada', aviso }
  }
  await gravar(admin.from('contacts').insert({
    tenant_id: tenantId, name: (dados.name as string | undefined) ?? null, phone: fone ?? null,
    email: (dados.email as string | undefined) ?? null, social_media: (dados.social_media as string | undefined) ?? null,
    identifiers: fone ? [fone] : [], tags: (dados.tags as string[] | undefined) ?? [],
  }), 'criar o contato')
  return { resultado: 'nova' }
}

/**
 * Importar de novo não duplica a oportunidade: a pessoa já tem uma aberta no
 * mesmo funil? A conta é a da prévia (`contatosComOportunidadeAberta`).
 */
async function temOportunidadeAberta(admin: Admin, tenantId: string, contatoId: string, etapaId: string): Promise<boolean> {
  return (await contatosComOportunidadeAberta(admin, tenantId, [contatoId], etapaId)).has(contatoId)
}
