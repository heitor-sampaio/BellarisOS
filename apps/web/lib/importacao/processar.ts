import 'server-only'
import { randomUUID } from 'node:crypto'
import type { TenantContext } from '@estetica-os/types'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { criarOportunidadeCore } from '@/lib/crm/oportunidade'
import { fichasDoTelefoneDoLead, fichaDaOportunidadeImportada } from '@/lib/crm/ficha-do-telefone'
import { propagarDadosDaPessoa } from '@/lib/contatos/propagar'
import type { ChaveDeCampo, Destino } from './campos'
import { validarLinha, chaveDaPessoa, nomeDiferente, variantesDoTelefone, telefoneDaFichaImportada, pacotesDaLinha, avisoDoResponsavelNaoGravado, CAMPOS_DO_RESPONSAVEL, type DadosDaLinha } from './normalizar'
import { ehMenorDeIdade, avisoDoMenor, responsavelDaFicha } from '@/lib/clients/menor'
import { trazerPacoteCore, jaTemOPacoteDeFora } from '@/lib/pacotes/trazer'
import { mensagemDoErro } from '@/lib/db'
import { referenciasDaRede } from './referencias'
import { avisoDaLinhaJuntada } from './o-que-entra'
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

export async function processarImportacao(importacaoId: string, ctx: TenantContext): Promise<void> {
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
    await sinal({ status: 'concluida', concluida_em: agora(), erros_expiram_em: expiraEm() })
  } catch (e) {
    if (e instanceof PerdeuAVez) return
    console.error('[importacao]', importacaoId, e)
    try {
      await sinal({
        status: 'falhou', concluida_em: agora(), erros_expiram_em: expiraEm(),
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
    semEventos: true, responsavelId: texto('op_responsavel') ?? p.oportunidade.responsavelId, clientId,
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

/**
 * O que vai para a ficha, pelo nome da COLUNA (unidade, situação, responsável
 * e pacote são tratados à parte). A migração (F35): "cliente desde" e a
 * "última visita" do sistema de antes (`ultima_visita_antes` — não é
 * atendimento).
 */
const CAMPOS_DO_CLIENTE = [
  'name', 'phone', 'document', 'email', 'birth_date', 'gender', 'zip_code', 'address', 'address_number',
  'address_complement', 'neighborhood', 'city', 'state', 'referred_by', 'notes', 'tags',
  'cliente_desde', 'ultima_visita_antes',
] as const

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
  const dados: Record<string, unknown> = {
    ...linhaDaPlanilha,
    ...(digitos ? { phone: telefoneDaFichaImportada(digitos) } : {}),
    ultima_visita_antes: linhaDaPlanilha.ultima_visita,
  }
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
  const nascimento = ((existente?.birth_date as string | null | undefined) || (dados.birth_date as string | undefined)) ?? null
  const menor = ehMenorDeIdade(nascimento)
  const campos: readonly string[] = menor ? [...CAMPOS_DO_CLIENTE, ...CAMPOS_DO_RESPONSAVEL] : CAMPOS_DO_CLIENTE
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
  const branchId = (dados.unidade as string | undefined) ?? p.branch_id
  if (existente) {
    clientId = existente.id as string
    posDaJuntada = avisos.length
    const patch = soOVazio(existente, dados, campos)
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

  // "Indicado por" (decisão do Heitor, 2026-11-10): o nome que bate com UMA
  // ficha da clínica (sem caixa nem acento) LIGA a indicação; senão, o texto
  // fica como sempre e a linha diz que não ligou. A ficha que já tem quem a
  // indicou não muda (só o vazio se completa).
  const indicadoPor = typeof dados.referred_by === 'string' ? dados.referred_by.trim() : ''
  if (indicadoPor && !existente?.indicada_por) {
    const fichas = ((await ler(admin.rpc('fichas_pelo_nome', { p_tenant: p.tenant_id, p_nome: indicadoPor }),
      'procurar a ficha de quem indicou')) ?? []) as { id: string; name: string }[]
    const outras = fichas.filter(f => f.id !== clientId)
    if (outras.length === 1) {
      await gravar(admin.from('clients').update({ indicada_por: outras[0]!.id })
        .eq('id', clientId).eq('tenant_id', p.tenant_id).is('indicada_por', null), 'ligar a indicação')
      if (resultado === 'sem_mudanca') resultado = 'completada'
    } else {
      avisos.push(outras.length === 0
        ? `Indicada por “${indicadoPor}”: nenhuma ficha com esse nome — ficou o texto, sem ligar.`
        : `Indicada por “${indicadoPor}”: ${outras.length} fichas com esse nome — ficou o texto, sem ligar (escolha na ficha, aba Dados).`)
    }
  }

  // A8 / decisão 1 (c): o pacote de antes — o mesmo de "Trazer pacote de fora",
  // na unidade da linha. Importar de novo não o traz duas vezes; o que o banco
  // recusa fica de fora com o motivo (a ficha já entrou).
  for (const pacote of pacotesDaLinha(linhaDaPlanilha)) {
    if (!branchId) { avisos.push('Pacote de antes não registrado: escolha a unidade.'); continue }
    if (await jaTemOPacoteDeFora(admin, clientId, { procedureId: pacote.procedimentoId, total: pacote.total, usadas: pacote.usadas })) continue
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
    const atual = pessoa.name?.trim() ?? ''
    // Sem nome = vazio, ou só o número (o que a conversa põe quando o WhatsApp não manda nome).
    const semNome = !atual || /^[\d\s+().-]+$/.test(atual)
    const patch = soOVazio({ ...pessoa, name: semNome ? null : atual }, dados, ['name', 'email', 'social_media', 'tags'])
    // A30 da 22ª: a linha juntada diz em quem entrou e o que dela ficou de fora
    // (A9 da 55ª: a que não muda nada, "Já estava em").
    const aviso = avisoDaLinhaJuntada({
      mudou: Object.keys(patch).length > 0, como: fone ? 'telefone' : 'email',
      existente: { nome: semNome ? null : atual, email: pessoa.email },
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
