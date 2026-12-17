'use server'

import { after } from 'next/server'
import { revalidateTag } from 'next/cache'
import { getTenantContext, assertPermission, assertRecurso, can, alcancaUnidade } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler, mensagemDoErro } from '@/lib/db'
import { camposDoDestino, colunasQueFaltam, type ChaveDeCampo, type Destino } from '@/lib/importacao/campos'
import { processarImportacao, manterImportacoes, fatosDaPrevia, contatosSemMudanca, outrasFichasDoTelefone } from '@/lib/importacao/processar'
import { IMPORTACAO_DESCARTADA } from '@/lib/importacao/descartada'

import type { FichaDaPrevia } from '@/lib/importacao/mudanca-na-ficha'
import { variantesDoTelefone, pacotesDaLinha, type DadosDaLinha } from '@/lib/importacao/normalizar'
import { podeTrocarResponsavel } from '@/lib/crm/responsavel'
import type { LinhaDoRelatorio } from '@/lib/importacao/processar'
import { podeTrazerPacoteDeFora } from '@/lib/pacotes/de-fora'
import { mexeNaConfigDaRede, recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { contatosComOportunidadeAberta, etapasAbertasDoFunil } from '@/lib/importacao/oportunidade-aberta'
import { ehUuid } from '@/lib/id-da-rota'

/**
 * O importador de contatos (CSV), 2026-10-13. O navegador lê o arquivo, mapeia
 * as colunas e mostra a prévia; aqui chega o pedido, que é conferido INTEIRO
 * (permissão por destino, a unidade da sessão, o mapeamento, os limites, o
 * funil) e gravado para rodar em segundo plano (`lib/importacao/processar.ts`).
 * Cada linha é validada de novo lá: a prévia não é confiável.
 */

const MAX_LINHAS = 10_000
const MAX_COLUNAS = 100
const MAX_VALOR = 2_000
/** As linhas de cada pedido do cruzamento da prévia: abaixo do corte de 1.000 do PostgREST. */
const LOTE_DO_CRUZAMENTO = 500

type Ctx = Awaited<ReturnType<typeof getTenantContext>>

export interface PedidoDeImportacao {
  destino:      Destino
  /** A unidade dos pacotes de antes (só com a coluna do pacote; no portal da unidade, vale a da sessão). */
  branchId?:    string | null
  nomeArquivo:  string
  mapeamento:   (ChaveDeCampo | null)[]
  linhas:       string[][]
  /** A linha da planilha de cada registro (o relatório cita esta); sem ela, a posição. */
  numeros?:     number[]
  /** `responsavelId: null` é "Sem responsável"; ausente, quem importa. */
  oportunidade: { etapaId: string; responsavelId?: string | null } | null
  /** As linhas (numero) em que a prévia desmarcou "completar a ficha de X" (cli-07). */
  naoCompletar?: number[]
  /**
   * As linhas de OUTRO nome que a prévia marcou para juntar (o Heitor, 25/11:
   * "Vem desmarcada, a não ser que o nome case"): sem a marca, o servidor não
   * junta pelo telefone a linha cujo nome não casa com o da ficha.
   */
  juntar?: number[]
}

/** Os números de linha que a prévia manda: inteiros de planilha (> 1), sem repetição, até o teto. */
function numerosDeLinha(lista: unknown): number[] {
  if (!Array.isArray(lista)) return []
  return [...new Set(lista.filter((n): n is number => Number.isInteger(n) && n > 1))].slice(0, MAX_LINHAS)
}

/** A etapa é da rede E de um funil ativo: a de funil arquivado sumiria do quadro. */
async function etapaAtivaDaRede(tenantId: string, etapaId: string): Promise<boolean> {
  const e = await ler(createAdminClient().from('crm_stages').select('id, crm_funnels(archived_at)')
    .eq('id', etapaId).eq('tenant_id', tenantId).maybeSingle(), 'buscar a etapa')
  if (!e) return false
  const f = (e as unknown as { crm_funnels: { archived_at: string | null } | { archived_at: string | null }[] | null }).crm_funnels
  const funil = Array.isArray(f) ? f[0] : f
  return !!funil && !funil.archived_at
}

export async function importarContatos(pedido: PedidoDeImportacao): Promise<{ ok: true; importacaoId: string } | { ok: false; error: string }> {
  const ctx = await getTenantContext()
  const destino: Destino = pedido?.destino === 'contatos' ? 'contatos' : 'clientes'
  // As Importações são de quem é da rede (C73, F70; H8): a importação escolhe a unidade.
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { ok: false, error: daRede }
  assertPermission(ctx, destino === 'clientes' ? 'clients' : 'crm', 'MANAGE')

  // O mapeamento: só campos do destino, cada um uma vez, e os obrigatórios.
  // Os do card só com oportunidade; a unidade por linha, só a rede importando
  // clientes (quem é de unidade importa para a dela).
  const campos = camposDoDestino(destino, {
    oportunidade: !!pedido?.oportunidade, unidadePorLinha: destino === 'clientes' && !ctx.branchId,
    // A coluna do pacote de antes (F35): de quem traz pacote de fora — o Financeiro em Gerenciar.
    pacote: destino === 'clientes' && podeTrazerPacoteDeFora(ctx),
  })
  const permitidos = new Set(campos.map(c => c.chave))
  const mapa = Array.isArray(pedido?.mapeamento) ? pedido.mapeamento.slice(0, MAX_COLUNAS) : []
  const mapeamento = mapa.map(c => (typeof c === 'string' && permitidos.has(c as ChaveDeCampo) ? c as ChaveDeCampo : null))
  const usados = mapeamento.filter(Boolean)
  if (new Set(usados).size !== usados.length) return { ok: false, error: 'Cada campo do sistema vai para uma coluna só.' }
  const faltam = colunasQueFaltam(destino, campos, mapeamento)
  if (faltam.length) return { ok: false, error: `Escolha a coluna de ${faltam[0]}.` }

  const linhas = Array.isArray(pedido?.linhas) ? pedido.linhas : []
  if (!linhas.length) return { ok: false, error: 'O arquivo não tem linhas para importar.' }
  if (linhas.length > MAX_LINHAS) return { ok: false, error: `No máximo ${MAX_LINHAS.toLocaleString('pt-BR')} linhas por importação.` }
  const limpas = linhas.map(l => (Array.isArray(l) ? l : []).slice(0, mapeamento.length).map(v => String(v ?? '').slice(0, MAX_VALOR)))
  // Os números da planilha: inteiros, crescentes, um por linha — senão a posição.
  const nums = Array.isArray(pedido?.numeros) ? pedido.numeros : []
  const numerosValem = nums.length === limpas.length
    && nums.every((n, i) => Number.isInteger(n) && n > 1 && (i === 0 || n > nums[i - 1]!))
  const numeroDa = (i: number) => (numerosValem ? nums[i]! : i + 2)

  // A unidade dos PACOTES de antes (pedido de 18/11): a ficha é da REDE (H5,
  // H16), e a unidade só diz onde fica o pacote trazido — sem a coluna do
  // pacote, nenhuma unidade (a ficha nasce sem, como no cadastro pela rede).
  // A da sessão vence a do pedido, e tem de ser da rede.
  let branchId: string | null = null
  if (destino === 'clientes' && mapeamento.includes('pacote')) {
    branchId = ctx.branchId ?? pedido.branchId ?? null
    if (!branchId) return { ok: false, error: 'Escolha a unidade dos pacotes de antes.' }
    const unidade = await ler(createAdminClient().from('branches').select('id')
      .eq('id', branchId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar a unidade')
    if (!unidade || !alcancaUnidade(ctx, branchId)) return { ok: false, error: 'Unidade não encontrada.' }
  }

  // A oportunidade: o CRM em Gerenciar, o recurso do plano, a etapa (da rede,
  // de funil ativo) e o responsável — outro que não quem importa (ou ninguém)
  // só com o "todos" do CRM.
  let oportunidade: { etapaId: string; responsavelId: string | null } | null = null
  if (pedido.oportunidade) {
    assertPermission(ctx, 'crm', 'MANAGE')
    assertRecurso(ctx, 'oportunidades')
    const etapaId = String(pedido.oportunidade.etapaId ?? '')
    if (!etapaId || !(await etapaAtivaDaRede(ctx.tenantId!, etapaId))) return { ok: false, error: 'Etapa do funil não encontrada.' }
    const escolhido = pedido.oportunidade.responsavelId
    const responsavelId = escolhido === undefined ? (ctx.internalUserId ?? null) : (escolhido || null)
    if (responsavelId !== (ctx.internalUserId ?? null)) {
      if (!podeTrocarResponsavel(ctx)) return { ok: false, error: 'Seu cargo não define o responsável de outra pessoa.' }
      if (responsavelId) {
        const membro = await ler(createAdminClient().from('users').select('id, is_active')
          .eq('id', responsavelId).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o responsável')
        if (!membro || !(membro as { is_active: boolean }).is_active) return { ok: false, error: 'Responsável não encontrado nesta rede.' }
      }
    }
    // A coluna de responsável distribui os leads entre a equipe: a mesma trava
    // de escolher outro na tela.
    if (mapeamento.includes('op_responsavel') && !podeTrocarResponsavel(ctx)) {
      return { ok: false, error: 'Seu cargo não define o responsável de outra pessoa.' }
    }
    oportunidade = { etapaId, responsavelId }
  }

  const admin = createAdminClient()
  const { data: imp, error } = await admin.from('importacoes').insert({
    tenant_id: ctx.tenantId!, branch_id: branchId, criada_por: ctx.internalUserId ?? null, destino,
    nome_arquivo: String(pedido.nomeArquivo ?? 'arquivo.csv').slice(0, 200),
    mapeamento, oportunidade, total: limpas.length,
    nao_completar: destino === 'clientes' ? numerosDeLinha(pedido.naoCompletar) : [],
    juntar: destino === 'clientes' ? numerosDeLinha(pedido.juntar) : [],
  }).select('id').single<{ id: string }>()
  if (error) return { ok: false, error: `Não foi possível começar a importação: ${error.message}` }

  // As linhas do arquivo. Falhou no meio: a importação sai inteira — retomar
  // uma pela metade importaria um arquivo truncado sem ninguém saber.
  try {
    for (let i = 0; i < limpas.length; i += 1000) {
      await gravar(admin.from('importacao_linhas').insert(
        limpas.slice(i, i + 1000).map((valores, j) => ({ importacao_id: imp.id, numero: numeroDa(i + j), valores })),
      ), 'guardar as linhas da importação')
    }
  } catch (e) {
    const { error: naoApagou } = await admin.from('importacoes').delete().eq('id', imp.id)
    // Descartada, a tela diz (o Heitor, 17/12, fora da lista); sem apagar, não diz o que não aconteceu.
    if (!naoApagou) return { ok: false, error: IMPORTACAO_DESCARTADA }
    return { ok: false, error: e instanceof Error ? mensagemDoErro(e) : 'Não foi possível guardar o arquivo.' }
  }

  after(() => processarImportacao(imp.id, ctx))
  return { ok: true, importacaoId: imp.id }
}

/**
 * Quem uma linha da prévia encontra na rede (A15, cli-07). `semMudanca`: a
 * linha não muda nada nela (R82, o Heitor, 03/12: "A prévia diz \"sem
 * mudança\", como o placar (a proposta)").
 */
export interface CruzamentoDaLinha {
  numero: number; nome: string; como: 'cpf' | 'telefone' | 'email'
  /** Contatos (R84): a linha não muda nada no contato. Nas fichas, a prévia faz a conta (`semMudancaNaPrevia`). */
  semMudanca?: boolean
  /** Clientes: a ficha que a linha encontra (a chave de `fatos.fichas`). */
  id?: string
}

/** Clientes (R82): os fatos do banco para a prévia fazer a conta da gravação, linha a linha (`fatosDaPrevia`). */
export interface FatosDaPreviaDasFichas {
  fichas: Record<string, FichaDaPrevia>
  indicacoes: Record<string, string[]>
  /** Por linha: as fichas sem CPF da rede no telefone dela, da mais antiga à mais nova (só id e nome; `contaDaPrevia`). */
  semCpfNoTelefoneDaRede?: Record<string, { id: string; nome: string }[]>
}

/**
 * A prévia diz o que vai ser FUNDIDO antes de importar (A15 da 5ª simulação:
 * "10 linhas prontas", e a "Renata Quintas" sumiu na Luana Prado pelo
 * telefone — só o resultado dizia "1 completado"). Quem cada linha encontra,
 * com a regra da importação (`importacao_cruzamento`, a de
 * `lib/importacao/processar.ts`). Só lê. As linhas vêm da prévia (já
 * normalizadas); a importação valida tudo de novo. O nome vai junto: entre as
 * fichas sem CPF do telefone, vale a de mesmo nome (D4 da 29ª).
 *
 * Com a etapa (a importação cria oportunidade), diz também as linhas da pessoa
 * que JÁ tem oportunidade aberta no funil (IM-06): a pessoa é a do CRM, achada
 * como a importação a acha (o cruzamento de contatos), e a conta é a mesma
 * (`contatosComOportunidadeAberta`). E as etapas abertas do funil: a linha cujo
 * card vai para uma etapa fechada não segura o card da linha seguinte da mesma
 * pessoa. A10 da 51ª, decisão do Claude, 30/11.
 *
 * E, nos clientes, se a linha muda alguma coisa na ficha que encontra (R82):
 * com os `dados` da linha, a conta é a da importação (`linhasSemMudanca`); a
 * linha que não muda nada é "sem mudança", como no placar. `branchId` é a
 * unidade dos pacotes de antes escolhida na tela.
 */
export async function cruzamentoDaImportacao(entrada: {
  destino: Destino; linhas: { numero: number; phone?: string; document?: string; email?: string; name?: string; dados?: DadosDaLinha }[]
  etapaId?: string | null
  branchId?: string | null
}): Promise<{ itens: CruzamentoDaLinha[]; comOportunidadeAberta: number[]; etapasAbertas: string[] | null; fatos?: FatosDaPreviaDasFichas } | { error: string }> {
  const ctx = await getTenantContext()
  const destino: Destino = entrada?.destino === 'contatos' ? 'contatos' : 'clientes'
  if (!can(ctx, destino === 'clientes' ? 'clients' : 'crm', 'MANAGE')) return { itens: [], comOportunidadeAberta: [], etapasAbertas: null }
  const linhas = (Array.isArray(entrada?.linhas) ? entrada.linhas : []).slice(0, MAX_LINHAS)
  const texto = (v: unknown) => (typeof v === 'string' ? v.slice(0, 200) : '')
  const corpo = linhas
    .filter(l => Number.isInteger(l?.numero))
    .map(l => {
      const fone = texto(l.phone).replace(/\D/g, '')
      return { numero: l.numero, cpf: texto(l.document).replace(/\D/g, ''), fone, fones: fone ? variantesDoTelefone(fone) : [], email: texto(l.email), nome: texto(l.name) }
    })
  if (!corpo.length) return { itens: [], comOportunidadeAberta: [], etapasAbertas: null }
  const admin = createAdminClient()

  // R82 (fichas) e R84 (contatos): com os dados das linhas, a prévia confere o
  // que cada uma muda em quem encontra. É a leitura da importação, com as
  // travas de `importarContatos` (o módulo do destino em Gerenciar, acima).
  const dadosDa = new Map<number, DadosDaLinha>()
  for (const l of linhas) {
    if (Number.isInteger(l?.numero) && l.dados && typeof l.dados === 'object' && !Array.isArray(l.dados)) dadosDa.set(l.numero, l.dados)
  }
  if (dadosDa.size) {
    // As Importações são da Admin da rede (C73, F70; H8).
    const daRede = recusaDaConfigDaRede(ctx)
    if (daRede) return { error: daRede }
  }
  let unidade: string | null = null
  if (destino === 'clientes' && dadosDa.size) {
    // O pacote de antes é de quem traz pacote de fora (o Financeiro em Gerenciar).
    if (!podeTrazerPacoteDeFora(ctx) && [...dadosDa.values()].some(d => pacotesDaLinha(d).length > 0)) {
      return { error: 'Sem permissão para trazer pacote de fora: é de quem tem o Financeiro em Gerenciar.' }
    }
    // A unidade dos pacotes: a da sessão vence a da tela, e as duas e a de cada
    // linha são da rede e estão ao alcance de quem importa.
    unidade = ctx.branchId ?? entrada?.branchId ?? null
    const daLinha = [...dadosDa.values()].map(d => d.unidade).filter(u => u !== undefined && u !== null)
    if (ctx.branchId && daLinha.length) return { error: 'Unidade não encontrada.' }
    const conferir = [...new Set([...(unidade ? [unidade] : []), ...daLinha])]
    if (conferir.some(u => typeof u !== 'string' || !ehUuid(u) || !alcancaUnidade(ctx, u))) return { error: 'Unidade não encontrada.' }
    if (conferir.length) {
      let daRedeAs: { id: string }[] | null
      try {
        daRedeAs = await ler(admin.from('branches').select('id').eq('tenant_id', ctx.tenantId!).in('id', conferir as string[]),
          'buscar as unidades') as { id: string }[] | null
      } catch (e) {
        return { error: mensagemDoErro(e) }
      }
      const achadas = new Set((daRedeAs ?? []).map(b => b.id))
      if (conferir.some(u => !achadas.has(u as string))) return { error: 'Unidade não encontrada.' }
    }
  }

  type Achado = { numero: number; id: string; nome: string | null; como: CruzamentoDaLinha['como'] }
  // Em lotes (D2 da 62ª): o PostgREST corta a resposta em 1.000 linhas, e cada
  // pedido fica longe do limite de 8 s numa rede de muitas fichas.
  const cruzar = async (d: Destino) => {
    const achados: Achado[] = []
    for (let i = 0; i < corpo.length; i += LOTE_DO_CRUZAMENTO) {
      achados.push(...((await ler(admin.rpc('importacao_cruzamento', {
        p_tenant: ctx.tenantId!, p_destino: d, p_linhas: corpo.slice(i, i + LOTE_DO_CRUZAMENTO),
      }), 'cruzar a planilha com o cadastro') as Achado[] | null) ?? []))
    }
    return achados
  }
  let achados: Achado[]
  try {
    achados = await cruzar(destino)
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
  // R82: a linha que não muda nada na ficha que já existe, pela conta da importação.
  // Clientes (R82): os fatos do banco, e a prévia faz a conta da gravação linha a
  // linha (as escolhas dela decidem quem junta com quem). Contatos (R84, o
  // Heitor, 03/12: "Igual à ficha: \"sem mudança\" na prévia dos contatos (a
  // proposta)"): o servidor diz quais não mudam nada.
  let fatos: FatosDaPreviaDasFichas | undefined
  let semMudanca = new Set<number>()
  if (dadosDa.size) {
    try {
      // O limite da 66ª (67ª, IM-12): a gravação acha QUALQUER ficha sem CPF do telefone. Nas linhas
      // em que uma de cima pode dar o CPF à ficha cruzada, a prévia precisa das outras.
      const doTelefone = destino === 'clientes' ? await outrasFichasDoTelefone(admin, ctx.tenantId!, achados, corpo) : null
      if (destino === 'clientes') fatos = await fatosDaPrevia(admin, ctx.tenantId!, [...achados, ...(doTelefone?.pares ?? [])], dadosDa, doTelefone?.porLinha)
      else semMudanca = await contatosSemMudanca(admin, ctx.tenantId!, achados, dadosDa)
    } catch (e) {
      return { error: mensagemDoErro(e) }
    }
  }
  const itens: CruzamentoDaLinha[] = achados.map(a => ({
    numero: a.numero, nome: a.nome ?? 'sem nome', como: a.como,
    ...(fatos ? { id: a.id } : {}), ...(semMudanca.has(a.numero) ? { semMudanca: true } : {}),
  }))
  const comFatos = fatos ? { fatos } : {}
  const etapaId = ehUuid(entrada?.etapaId) ? entrada.etapaId : null
  if (!etapaId || !can(ctx, 'crm', 'MANAGE')) return { itens, comOportunidadeAberta: [], etapasAbertas: null, ...comFatos }
  try {
    const pessoas = destino === 'contatos' ? achados : await cruzar('contatos')
    const com = await contatosComOportunidadeAberta(admin, ctx.tenantId!, pessoas.map(p => p.id), etapaId)
    const linhasCom = pessoas.filter(p => com.has(p.id)).map(p => p.numero).sort((a, b) => a - b)
    return { itens, comOportunidadeAberta: linhasCom, etapasAbertas: await etapasAbertasDoFunil(admin, ctx.tenantId!, etapaId), ...comFatos }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

export interface AndamentoDaImportacao {
  status: string; total: number; processadas: number; novas: number; completadas: number
  sem_mudanca: number; com_erro: number; oportunidades: number; erro: string | null
  erros: LinhaDoRelatorio[]
  /** D2 (F35): as linhas que entraram sem algum campo ilegível. */
  com_aviso: number; avisos: LinhaDoRelatorio[]
  /** R72 (o Heitor, 01/12): das `com_aviso`, as das linhas sem mudança. */
  sem_mudanca_com_aviso: number
}

type ImportacaoLida = AndamentoDaImportacao & {
  id: string; destino: Destino; branch_id: string | null; erros_expiram_em: string | null
}

/**
 * A importação desta rede que ESTA pessoa alcança: só a Admin da rede (as
 * Importações são configuração da rede toda — o histórico e o relatório
 * inclusive, revisão de 24/11), com o módulo do destino em
 * Gerenciar. Sem recorte por unidade, nem nos clientes: a ficha é da REDE
 * (H16), e importar é configuração da rede toda, só da Admin da rede (o
 * Heitor, 18/11) — auditoria das regras, 18/11. O relatório de erros já
 * vencido não volta (é dado pessoal, 7 dias).
 */
async function importacaoAoAlcance(ctx: Ctx, id: string): Promise<ImportacaoLida | null> {
  const imp = await ler(createAdminClient().from('importacoes')
    .select('id, destino, branch_id, status, total, processadas, novas, completadas, sem_mudanca, com_erro, oportunidades, erro, erros, erros_expiram_em, com_aviso, avisos, sem_mudanca_com_aviso')
    .eq('id', id).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'ler a importação') as ImportacaoLida | null
  if (!imp) return null
  if (!mexeNaConfigDaRede(ctx)) return null
  if (!can(ctx, imp.destino === 'clientes' ? 'clients' : 'crm', 'MANAGE')) return null
  if (imp.erros_expiram_em && imp.erros_expiram_em < new Date().toISOString()) { imp.erros = []; imp.avisos = [] }
  return imp
}

/** A tela do importador acompanha a sua importação (a das Ações em lote é a lista). */
export async function andamentoDaImportacao(id: string): Promise<AndamentoDaImportacao | null> {
  const ctx = await getTenantContext()
  if (!can(ctx, 'clients', 'MANAGE') && !can(ctx, 'crm', 'MANAGE')) return null
  await manterImportacoes(ctx.tenantId!)
  const a = await importacaoAoAlcance(ctx, id)
  if (!a) return null
  // Terminou: a lista de clientes (cache, lib/cached-queries) precisa ver o que
  // entrou. Do `after()` a invalidação não chega à tela; daqui, sim — e a tela
  // recarrega ao ver "concluída".
  // D3 da 29ª: a "Última visita" importada mora no cache das últimas visitas
  // (`getCachedUltimasVisitas`, tag `appointments:`) — a lista oscilava até 5
  // minutos entre "Sem visitas" e a data de antes.
  if (a.status === 'concluida' || a.status === 'falhou') {
    revalidateTag(`clients:${ctx.tenantId!}`, { expire: 0 })
    revalidateTag(`appointments:${ctx.tenantId!}`, { expire: 0 })
  }
  return {
    status: a.status, total: a.total, processadas: a.processadas, novas: a.novas, completadas: a.completadas,
    sem_mudanca: a.sem_mudanca, com_erro: a.com_erro, oportunidades: a.oportunidades, erro: a.erro,
    erros: (a.erros ?? []).slice(0, 50),
    com_aviso: a.com_aviso ?? 0, avisos: (a.avisos ?? []).slice(0, 50),
    sem_mudanca_com_aviso: a.sem_mudanca_com_aviso ?? 0,
  }
}

/** "Tentar de novo" da importação interrompida: continua de onde parou. */
export async function retomarImportacao(id: string): Promise<{ ok: boolean; error?: string }> {
  const ctx = await getTenantContext()
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { ok: false, error: daRede }
  const imp = await importacaoAoAlcance(ctx, id)
  if (!imp) return { ok: false, error: 'Importação não encontrada nesta rede.' }
  if (imp.status !== 'falhou') return { ok: false, error: 'Só a importação que falhou ou parou continua.' }
  const admin = createAdminClient()
  const { count, error } = await admin.from('importacao_linhas').select('numero', { count: 'exact', head: true }).eq('importacao_id', id)
  if (error) return { ok: false, error: `Não foi possível conferir o que falta: ${error.message}` }
  if (!count) return { ok: false, error: 'Não sobrou linha para importar.' }
  const reaberta = await ler(admin.from('importacoes')
    .update({ status: 'pendente', concluida_em: null, atualizada_em: new Date().toISOString() })
    .eq('id', id).eq('tenant_id', ctx.tenantId!).eq('status', 'falhou').select('id').maybeSingle(), 'reabrir a importação')
  if (!reaberta) return { ok: false, error: 'A importação já voltou a rodar.' }
  after(() => processarImportacao(id, ctx))
  return { ok: true }
}
