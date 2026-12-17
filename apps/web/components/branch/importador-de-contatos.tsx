'use client'

import { useEffect, useMemo, useRef, useState, useTransition } from 'react'
import { unicaOpcao } from '@/lib/uma-opcao'
import { usePathname, useRouter } from 'next/navigation'
import Link from 'next/link'
import { FileUp, Download, Loader2, AlertCircle, CheckCircle2, Search } from 'lucide-react'
import { SegSelect } from '@/components/shared/seg-select'
import { StageOptions } from './stage-options'
import { decodificar, lerCsv } from '@/lib/importacao/csv'
import { tituloDaImportacao } from '@/lib/importacao/titulo'
import { camposDoDestino, sugerirMapeamento, colunasQueFaltam, type ChaveDeCampo, type Destino } from '@/lib/importacao/campos'
import { validarLinha, marcarRepetidas, nomeDiferente, telefoneNaPrevia, avisoDaMenorNaPlanilha, avisoDoResponsavelNaoGravado, pacotesDaLinha, type LinhaValidada, type Referencias } from '@/lib/importacao/normalizar'
import { IMPORTACAO_DESCARTADA } from '@/lib/importacao/descartada'
import { importarContatos, andamentoDaImportacao, cruzamentoDaImportacao, type AndamentoDaImportacao, type CruzamentoDaLinha, type FatosDaPreviaDasFichas } from '@/actions/importacao'
import type { ImportacaoAnterior } from '@/lib/importacao/historico'
import { contarMotivos } from '@/lib/importacao/motivo-da-recusa'
import { avisoSemClienteDesde, quantasNovas, contagemDeQuemJaExiste, contaDaPrevia, contagemDaPrevia, oQueAMarcaFaz, destinoDeCadaLinha, linhasSemCardNovo, avisosDaLinhaNaPrevia, linhasQueJuntamNaPlanilha, linhasQueNaoJuntam, linhasDeOutroNomeQueJuntam, textoDoBotaoDeImportar, acompanhamentoFalhou, colunasQueNaoEntram, colunasQueAOportunidadeLeva, avisoDasColunasDaOportunidade, ondeEstaoOsImportados, placarDaImportacao, rotuloDasLinhasComAviso, rotuloDaEtapaDaImportacao, type Redirecionada } from '@/lib/importacao/o-que-entra'
import { abrirABusca } from '@/lib/busca/abrir'
import { FORMATO_DO_PACOTE_DE_ANTES, pacoteDeAntesLegivel } from '@/lib/importacao/pacote-legivel'
import { ehPortalDaRede, rotaClientes, rotaOportunidades } from '@/lib/rotas'
import { NotaDoFuso, useFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'

/**
 * Importar contatos de um CSV (2026-10-13): arquivo → colunas → prévia →
 * importação em segundo plano. O arquivo é lido AQUI (a prévia sai na hora,
 * nada vai ao servidor antes de confirmar); o servidor valida tudo de novo.
 */

const MAX_BYTES = 5 * 1024 * 1024
const MAX_LINHAS = 10_000

// O número com o milhar ("1.235"), como o resto do sistema (A1 e D13 da 40ª).
const numero = (n: number) => n.toLocaleString('pt-BR')
const plural = (n: number, um: string, varios: string) => `${n.toLocaleString('pt-BR')} ${n === 1 ? um : varios}`
const DESTINOS: Record<Destino, { rotulo: string; explica: string }> = {
  clientes: {
    rotulo: 'Como clientes',
    explica: 'Cada linha vira a FICHA de cliente da rede — com CPF, endereço e conta de fidelidade. Para migrar a base de outro sistema. Não cria acesso ao portal (isso se faz na ficha).',
  },
  contatos: {
    rotulo: 'Como contatos do CRM',
    explica: 'Cada linha vira só a PESSOA no CRM (nome, telefone, e-mail, rede social, tags), sem ficha clínica — para uma lista de contatos. Ela vira cliente depois, quando for atendida.',
  },
}

interface Props {
  podeClientes: boolean
  podeContatos: boolean
  podeOportunidade: boolean
  unidades: { id: string; nome: string }[]
  unidadeFixa: boolean
  funis: { id: string; name: string }[]
  etapas: { id: string; funnel_id: string; name: string }[]
  /** A primeira etapa do funil padrão. */
  etapaPadrao: string
  /** Quem pode ser responsável (null: só quem importa — e sem a coluna de responsável). */
  responsaveis: { id: string; name: string; email: string | null }[] | null
  /** Os procedimentos ativos (a coluna "procedimento de interesse" cita pelo nome). */
  procedimentos: { id: string; name: string }[]
  /** As origens do lead da clínica (A14 da 7ª): a da planilha casa com elas primeiro. */
  origens?: string[]
  eu: string | null
  /** F35: a coluna "Pacote de antes" (quem traz pacote de fora — o Financeiro em Gerenciar). */
  podePacote?: boolean
  /** A6 da 8ª: as importações anteriores, na própria aba. */
  historico?: ImportacaoAnterior[]
}

function Aviso({ tom, children }: { tom: 'erro' | 'ok' | 'espera'; children: React.ReactNode }) {
  const t = {
    erro:   { bg: 'var(--danger-soft)', cor: 'var(--danger)' },
    ok:     { bg: 'var(--success-soft)', cor: 'var(--success)' },
    espera: { bg: 'var(--warning-soft)', cor: 'var(--warning)' },
  }[tom]
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '9px 12px', borderRadius: 'var(--radius-field-token)', background: t.bg, color: t.cor, fontSize: 'var(--text-sm-sz)', fontWeight: 600 }}>
      {tom === 'ok' ? <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 2 }} /> : <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />}
      <div style={{ flex: 1 }}>{children}</div>
    </div>
  )
}

const rotuloCampo: React.CSSProperties = { fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }

export function ImportadorDeContatos(p: Props) {
  const destinosPossiveis = (['clientes', 'contatos'] as Destino[]).filter(d => d === 'clientes' ? p.podeClientes : p.podeContatos)
  const [passo, setPasso] = useState<1 | 2 | 3 | 4>(1)
  const [arquivo, setArquivo] = useState<{ nome: string; cabecalho: string[]; linhas: string[][]; numeros: number[]; separador: string } | null>(null)
  const [erroArquivo, setErroArquivo] = useState<string | null>(null)
  const [destino, setDestino] = useState<Destino>(destinosPossiveis[0] ?? 'clientes')
  const [branchId, setBranchId] = useState(unicaOpcao(p.unidades))
  const [mapa, setMapa] = useState<(ChaveDeCampo | null)[]>([])
  const [comOportunidade, setComOportunidade] = useState(false)
  const [etapaId, setEtapaId] = useState(p.etapaPadrao)
  const [responsavelId, setResponsavelId] = useState(p.eu ?? '')
  const [importacaoId, setImportacaoId] = useState<string | null>(null)
  const [andamento, setAndamento] = useState<AndamentoDaImportacao | null>(null)
  const [erroEnvio, setErroEnvio] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const router = useRouter()
  const fuso = useFuso()
  // A19 da 21ª: o fim da importação leva aonde os importados estão, no portal em que a pessoa está.
  const pathname = usePathname()
  const slugDoPortal = ehPortalDaRede(pathname) ? null : pathname.split('/')[1] || null

  async function lerArquivo(f: File | undefined) {
    setErroArquivo(null); setArquivo(null)
    if (!f) return
    if (f.size > MAX_BYTES) { setErroArquivo('O arquivo passa de 5 MB. Divida a planilha em partes.'); return }
    const lido = lerCsv(decodificar(new Uint8Array(await f.arrayBuffer())))
    if (!lido.cabecalho.length || !lido.linhas.length) { setErroArquivo('Não achei linhas neste arquivo. A primeira linha deve ser o cabeçalho.'); return }
    if (lido.linhas.length > MAX_LINHAS) { setErroArquivo(`O arquivo tem ${lido.linhas.length.toLocaleString('pt-BR')} linhas; o máximo é ${MAX_LINHAS.toLocaleString('pt-BR')} por importação.`); return }
    setArquivo({ nome: f.name, ...lido })
  }

  // A54 da 7ª simulação: o arquivo escolhido ANTES de a tela hidratar fica no
  // campo sem passar pelo onChange (o React ainda não estava lá), e o
  // "Continuar" ficava desligado. Ao montar, a tela lê o que já está no campo.
  const campoDoArquivo = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const f = campoDoArquivo.current?.files?.[0]
    if (f) void lerArquivo(f)
  }, [])

  // Os campos desta importação: os do card só com oportunidade; a unidade por
  // linha só na rede; a coluna de responsável só para quem escolhe responsável.
  const unidadePorLinha = destino === 'clientes' && !p.unidadeFixa
  const campos = useMemo(() => camposDoDestino(destino, { oportunidade: comOportunidade, unidadePorLinha, pacote: !!p.podePacote })
    .filter(c => c.chave !== 'op_responsavel' || p.responsaveis), [destino, comOportunidade, unidadePorLinha, p.responsaveis, p.podePacote])

  // As listas da rede com que a prévia resolve os nomes da planilha.
  const funilDaEtapa = p.etapas.find(e => e.id === etapaId)?.funnel_id
  const refs = useMemo<Referencias>(() => ({
    unidades: p.unidades,
    etapas: p.etapas.filter(e => e.funnel_id === funilDaEtapa).map(e => ({ id: e.id, nome: e.name })),
    membros: (p.responsaveis ?? []).map(r => ({ id: r.id, nome: r.name, email: r.email })),
    procedimentos: p.procedimentos.map(x => ({ id: x.id, nome: x.name })),
    origens: p.origens ?? [],
  }), [p.unidades, p.etapas, p.responsaveis, p.procedimentos, p.origens, funilDaEtapa])

  function irParaColunas() {
    if (!arquivo) return
    const oferecidos = new Set(campos.map(c => c.chave))
    setMapa(sugerirMapeamento(arquivo.cabecalho, destino, { oportunidade: comOportunidade, unidadePorLinha, pacote: !!p.podePacote })
      .map(c => (c && oferecidos.has(c) ? c : null)))
    setPasso(2)
  }

  function escolherCampo(i: number, campo: ChaveDeCampo | null) {
    // Cada campo vai para uma coluna só: escolher aqui tira da outra.
    setMapa(m => m.map((c, j) => (j === i ? campo : c === campo ? null : c)))
  }

  const faltando = colunasQueFaltam(destino, campos, mapa)
  // A unidade só se pergunta para os PACOTES de antes (pedido de 18/11): a
  // ficha é da REDE (H5, H16) — sem a coluna do pacote, não há o que perguntar.
  const comPacote = destino === 'clientes' && mapa.includes('pacote')

  const validadas = useMemo<LinhaValidada[]>(() => {
    if (passo < 3 || !arquivo) return []
    // O número é o da PLANILHA (linha em branco e célula de várias linhas contam).
    // Os avisos do card à parte: só valem na linha que cria card (A10 da 51ª).
    return marcarRepetidas(destino, arquivo.linhas.map((l, i) => {
      const avisosDoCard: string[] = []
      return { numero: arquivo.numeros[i] ?? i + 2, ...validarLinha(destino, mapa, l, refs, { avisosDoCard }), avisosDoCard }
    }))
  }, [passo, arquivo, destino, mapa, refs])
  const prontas = validadas.filter(l => !l.erros.length).length
  const comErro = validadas.length - prontas
  const nomeDe = (l: LinhaValidada) => (l.dados.name as string | undefined) || 'sem nome'
  const nomeDoProcedimento = (id: string) => p.procedimentos.find(x => x.id === id)?.name ?? 'Procedimento'

  // O que vai ser FUNDIDO (A15 da 5ª simulação): quem cada linha pronta
  // encontra na rede, pela regra da importação — antes só o resultado final
  // dizia "1 completado". E a ficha completada pelo TELEFONE (sem CPF) se
  // desmarca (cli-07: a filha com o telefone da mãe completava a ficha dela).
  const etapaDoCard = comOportunidade ? etapaId || null : null
  // O que a pessoa marca na prévia vale para o arquivo (`chaveDasEscolhas`); a
  // unidade dos pacotes de antes só refaz o cruzamento, porque sem ela o pacote
  // não entra e a linha pode ser "sem mudança" (R82).
  const unidadeDosPacotes = comPacote ? branchId || null : null
  const chaveDasEscolhas = passo === 3 ? `${destino}|${etapaDoCard ?? ''}|${validadas.length}|${mapa.join(',')}|${arquivo?.nome ?? ''}` : ''
  const chaveDoCruzamento = chaveDasEscolhas ? `${chaveDasEscolhas}|${unidadeDosPacotes ?? ''}` : ''
  const [cruzamento, setCruzamento] = useState<{
    chave: string; itens: CruzamentoDaLinha[]; comOportunidadeAberta: number[]; etapasAbertas: string[] | null
    fatos?: FatosDaPreviaDasFichas
  } | null>(null)
  // O que a pessoa marcou ou desmarcou na prévia (true = juntar), por arquivo.
  const [escolhas, setEscolhas] = useState<{ chave: string; m: Map<number, boolean> }>(() => ({ chave: '', m: new Map() }))
  // D2 da 62ª (IM-12, CLAUDE.md §14): sem o cruzamento, a prévia não diz o
  // destino nem libera o botão — cada linha caía em "ficha nova". O erro
  // aparece, e "Tentar de novo" pede outra vez (vale para a tentativa dele).
  const [tentativa, setTentativa] = useState(0)
  const chaveDaTentativa = `${chaveDoCruzamento}#${tentativa}`
  const [erroDoCruzamento, setErroDoCruzamento] = useState<{ chave: string; mensagem: string } | null>(null)
  useEffect(() => {
    if (!chaveDoCruzamento) return
    let vivo = true
    const desta = chaveDaTentativa
    const linhas = validadas.filter(l => !l.erros.length).map(l => ({
      numero: l.numero,
      phone: (l.dados.phone as string | undefined) ?? undefined,
      document: (l.dados.document as string | undefined) ?? undefined,
      email: (l.dados.email as string | undefined) ?? undefined,
      name: (l.dados.name as string | undefined) ?? undefined,
      // R82 e R84: o que a linha traz, para o servidor dizer se ela muda quem já existe (a conta da importação).
      dados: l.dados,
    }))
    cruzamentoDaImportacao({ destino, linhas, etapaId: comOportunidade ? etapaId : null, branchId: unidadeDosPacotes })
      .then(r => {
        if (!vivo) return
        if ('error' in r) { setErroDoCruzamento({ chave: desta, mensagem: r.error }); return }
        setCruzamento({ chave: chaveDoCruzamento, itens: r.itens, comOportunidadeAberta: r.comOportunidadeAberta, etapasAbertas: r.etapasAbertas, fatos: r.fatos })
      })
      .catch(() => {
        if (vivo) setErroDoCruzamento({ chave: desta, mensagem: 'Não consegui cruzar a planilha com o cadastro.' })
      })
    // Todo pedido novo começa sem o erro do anterior (a limpeza roda antes dele e ao sair da prévia).
    return () => { vivo = false; setErroDoCruzamento(null) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a chave resume as linhas (e a tentativa)
  }, [chaveDaTentativa])
  const cruzamentoAtual = cruzamento?.chave === chaveDoCruzamento ? cruzamento : null
  const cruzadosDoServidor = cruzamentoAtual?.itens ?? null
  const falhaDoCruzamento = !cruzadosDoServidor && erroDoCruzamento?.chave === chaveDaTentativa ? erroDoCruzamento.mensagem : null
  // O mesmo telefone sem CPF vem desmarcado, a não ser que o nome case (o
  // Heitor, 25/11: "Vem desmarcada, a não ser que o nome case").
  const escolhasDoArquivo = escolhas.chave === chaveDasEscolhas ? escolhas.m : null
  const naoCompletar = useMemo(() => destino === 'clientes'
    ? linhasQueNaoJuntam({ prontas: validadas.filter(l => !l.erros.length), cruzados: cruzadosDoServidor ?? [], escolhas: escolhasDoArquivo ?? new Map() })
    : new Set<number>(), [destino, validadas, cruzadosDoServidor, escolhasDoArquivo])
  const alternarJuntar = (n: number) => setEscolhas(e => {
    const m = new Map(e.chave === chaveDasEscolhas ? e.m : [])
    m.set(n, naoCompletar.has(n))
    return { chave: chaveDasEscolhas, m }
  })
  // R82 (o Heitor, 03/12: "A prévia diz \"sem mudança\", como o placar (a proposta)"):
  // nas fichas, a prévia faz a conta da gravação, linha a linha, com os fatos
  // do banco que o servidor leu — o que a linha de cima grava vale para a
  // seguinte da mesma ficha, também a que nasce na planilha. E o destino: a
  // linha de cima que dá CPF à ficha a tira do alcance do telefone, e a
  // seguinte vai aonde a gravação a põe.
  const fatosDasFichas = cruzamentoAtual?.fatos ?? null
  const argsDaConta = useMemo(() => destino === 'clientes' && cruzadosDoServidor && fatosDasFichas
    ? {
        prontas: validadas.filter(l => !l.erros.length), cruzados: cruzadosDoServidor, naoCompletar,
        fichas: fatosDasFichas.fichas, indicacoes: fatosDasFichas.indicacoes, branchId: unidadeDosPacotes,
        // O limite da 66ª (67ª): as outras fichas sem CPF do telefone, que a gravação acha.
        semCpfNoTelefoneDaRede: fatosDasFichas.semCpfNoTelefoneDaRede,
      }
    : null, [destino, validadas, cruzadosDoServidor, fatosDasFichas, naoCompletar, unidadeDosPacotes])
  const contaDasFichas = useMemo(() => argsDaConta ? contaDaPrevia(argsDaConta) : null, [argsDaConta])
  // D1 da 67ª (DC4; IM-12, IM-13): o que cada caixa de juntar faz MARCADA, pela mesma conta.
  const marcas = useMemo(() => {
    if (!argsDaConta) return null
    const m = new Map<number, Redirecionada | null>()
    const cruzadas = new Set(argsDaConta.cruzados.map(c => c.numero))
    for (const l of argsDaConta.prontas) if (l.mesmoTelefone && !cruzadas.has(l.numero)) m.set(l.numero, oQueAMarcaFaz(argsDaConta, l.numero))
    for (const c of argsDaConta.cruzados) if (c.como === 'telefone') m.set(c.numero, oQueAMarcaFaz(argsDaConta, c.numero))
    return m
  }, [argsDaConta])
  const semMudancaDasFichas = useMemo(() => contaDasFichas?.semMudanca ?? new Set<number>(), [contaDasFichas])
  const cruzados = useMemo(() => cruzadosDoServidor && destino === 'clientes'
    ? cruzadosDoServidor.map(c => ({ ...c, semMudanca: semMudancaDasFichas.has(c.numero) }))
    : cruzadosDoServidor, [destino, cruzadosDoServidor, semMudancaDasFichas])
  // As linhas que juntam com a ficha de uma linha de cima sem mudar nada nela: contam como "sem mudança", como no placar.
  const juntasSemMudanca = useMemo(() => contaDasFichas
    ? new Set([...contaDasFichas.semMudanca].filter(n => contaDasFichas.para.get(n) === 'planilha'))
    : new Set<number>(), [contaDasFichas])
  const pelaConta = contaDasFichas ? contagemDaPrevia(contaDasFichas) : null
  // A14 da 17ª: o botão diz quantas pessoas novas entram, não só quantas linhas.
  const juntamNaPlanilha = pelaConta?.juntamNaPlanilha ?? linhasQueJuntamNaPlanilha(destino, validadas.filter(l => !l.erros.length),
    new Set((cruzados ?? []).map(i => i.numero)), naoCompletar).length
  // Das que vão para quem já existe, as que não mudam nada contam à parte, como no placar.
  const quemJaExiste = contagemDeQuemJaExiste({ destino, cruzados: cruzados ?? [], naoCompletar })
  const completamQuemExiste = pelaConta?.completam ?? quemJaExiste.completam
  const semMudancaDoBotao = pelaConta?.semMudanca ?? quemJaExiste.semMudanca
  // A8 da 63ª (IM-12): a prévia só fala das fichas novas quando sabe que há alguma.
  const haFichaNova = cruzados !== null && quantasNovas({ prontas, juntamNaPlanilha, completam: completamQuemExiste }) > 0
  // A10 da 51ª (IM-06, IM-12): a linha que não cria card — a pessoa já tem
  // oportunidade aberta no funil, ou uma linha anterior dela cria o card —
  // não mostra os avisos do card, e o destino diz por quê.
  const semCardNovo = useMemo(() => etapaDoCard ? linhasSemCardNovo({
    destino, prontas: validadas.filter(l => !l.erros.length),
    comOportunidadeAberta: new Set(cruzamentoAtual?.comOportunidadeAberta ?? []),
    etapaDaTela: etapaDoCard, etapasAbertas: cruzamentoAtual?.etapasAbertas ? new Set(cruzamentoAtual.etapasAbertas) : null,
  }) : new Map(), [destino, validadas, cruzamentoAtual, etapaDoCard])
  // A13 da 33ª (IM-12): o destino de CADA linha pronta, pela mesma conta do botão.
  const destinos = cruzados === null ? new Map<number, string>() : destinoDeCadaLinha({ destino, prontas: validadas.filter(l => !l.erros.length), cruzados, naoCompletar, semCardNovo, juntasSemMudanca, redirecionadas: contaDasFichas?.redirecionadas })
  // D2 (F35): as que entram sem algum campo, a menor sem responsável (A5) e o
  // responsável que não vai para a ficha da adulta — a mesma conta do resultado (D6 da 43ª).
  const comAviso = validadas.filter(l => !l.erros.length).map(l => {
    const avisos = avisosDaLinhaNaPrevia(l, semCardNovo, !!etapaDoCard)
    if (destino !== 'clientes') return { ...l, avisos }
    const menor = avisoDaMenorNaPlanilha(l.dados)
    const naoGravado = avisoDoResponsavelNaoGravado(l.dados)
    return { ...l, avisos: [...avisos, ...(naoGravado ? [naoGravado] : []), ...(menor ? [menor] : [])] }
  }).filter(l => l.avisos.length)
  // A prévia mostra as linhas aos poucos (sem barra de rolagem na área de conteúdo — design.md).
  const [linhasAVista, setLinhasAVista] = useState(10)

  function importar() {
    if (!arquivo) return
    setErroEnvio(null)
    startTransition(async () => {
      // O envio que cai no meio (a rede, o servidor fora): a importação não começou (o Heitor, 17/12, fora da lista).
      let r: Awaited<ReturnType<typeof importarContatos>>
      try {
        r = await importarContatos({
          destino, branchId: destino === 'clientes' && comPacote ? branchId : null, nomeArquivo: arquivo.nome,
          mapeamento: mapa, linhas: arquivo.linhas, numeros: arquivo.numeros,
          oportunidade: comOportunidade && etapaId ? { etapaId, responsavelId: responsavelId || null } : null,
          naoCompletar: destino === 'clientes' ? [...naoCompletar] : [],
          // As de outro nome que a pessoa marcou: sem a marca, o servidor não as junta pelo telefone.
          juntar: destino === 'clientes' ? linhasDeOutroNomeQueJuntam({ prontas: validadas.filter(l => !l.erros.length), cruzados: cruzados ?? [], escolhas: escolhasDoArquivo ?? new Map() }) : [],
        })
      } catch {
        setErroEnvio(IMPORTACAO_DESCARTADA)
        return
      }
      if (!r.ok) { setErroEnvio(r.error); return }
      setImportacaoId(r.importacaoId)
      setAndamento(null)
      setPasso(4)
    })
  }

  // Acompanha a importação enquanto roda. A leitura que falha (ou não acha a
  // importação) tenta de novo no próximo intervalo; seguidas, a tela diz
  // (adendo da D2 da 62ª — o `.catch` vazio a deixava "Em andamento" calada).
  const rodando = !andamento || andamento.status === 'pendente' || andamento.status === 'importando'
  const [falhasDoAcompanhamento, setFalhasDoAcompanhamento] = useState(0)
  useEffect(() => {
    if (!importacaoId || !rodando) return
    let vivo = true
    const falhou = () => { if (vivo) setFalhasDoAcompanhamento(n => n + 1) }
    const ler = () => andamentoDaImportacao(importacaoId).then(a => {
      if (!vivo) return
      if (!a) { falhou(); return }
      setFalhasDoAcompanhamento(0)
      setAndamento(a)
      // Terminou: a lista de clientes ao lado passa a mostrar quem entrou.
      if (a.status === 'concluida' || a.status === 'falhou') router.refresh()
    }).catch(falhou)
    void ler()
    const t = setInterval(ler, 2000)
    return () => { vivo = false; clearInterval(t) }
  }, [importacaoId, rodando, router])

  function recomecar() {
    setPasso(1); setArquivo(null); setImportacaoId(null); setAndamento(null); setComOportunidade(false); setErroEnvio(null); setEscolhas({ chave: '', m: new Map() })
    // O cadastro mudou com a importação: o mesmo arquivo de novo cruza de novo (D2 da 62ª).
    setCruzamento(null); setErroDoCruzamento(null); setFalhasDoAcompanhamento(0)
  }

  const exemplo = (i: number) => arquivo?.linhas.find(l => (l[i] ?? '').trim())?.[i]?.trim() ?? ''

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 820 }}>
      <div>
        {/* A apresentação e as explicações dos passos moram nas dicas (2026-11-16). */}
        <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span>{tituloDaImportacao(destino)}</span>
          <Dica rotulo="Sobre a importação">De uma planilha em CSV, como clientes ou como contatos do CRM.</Dica>
        </h2>
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', marginTop: 4 }}>
          Passo {passo} de 4 · {['Arquivo', 'Colunas', 'Prévia', 'Importação'][passo - 1]}
        </p>
      </div>

      {/* 1. Arquivo e destino */}
      {passo === 1 && (
        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <label htmlFor="importar-arquivo" style={rotuloCampo}>Arquivo CSV</label>
              <Dica rotulo="Sobre o formato da planilha">
                A primeira linha é o cabeçalho. Até 5 MB e 10 mil linhas. No Excel: Arquivo → Salvar como → CSV.
              </Dica>
            </span>
            <input id="importar-arquivo" ref={campoDoArquivo} type="file" accept=".csv,text/csv" className="field"
              onChange={e => void lerArquivo(e.target.files?.[0])} />
            {arquivo && (
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', margin: 0 }}>
                <strong>{arquivo.nome}</strong> · {plural(arquivo.linhas.length, 'linha', 'linhas')}, {plural(arquivo.cabecalho.length, 'coluna', 'colunas')}
              </p>
            )}
            {erroArquivo && <Aviso tom="erro">{erroArquivo}</Aviso>}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={rotuloCampo}>Importar</span>
              {/* O que cada destino faz (era o parágrafo embaixo da escolha). */}
              <Dica rotulo="Clientes ou contatos do CRM">
                {destinosPossiveis.map((d, i) => (
                  <span key={d} data-explica-destino={d} style={{ display: 'block', marginTop: i ? 6 : 0 }}>
                    <strong>{DESTINOS[d].rotulo}:</strong> {DESTINOS[d].explica}
                  </span>
                ))}
              </Dica>
            </span>
            {destinosPossiveis.length > 1 ? (
              <SegSelect
                options={destinosPossiveis.map(d => ({ key: d, label: DESTINOS[d].rotulo }))}
                value={destino} onSelect={k => setDestino(k as Destino)} ariaLabel="Para onde vão as linhas"
              />
            ) : (
              <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700 }}>{DESTINOS[destino].rotulo}</span>
            )}
          </div>

          {/* A oportunidade se decide ANTES das colunas: com ela, a planilha
              pode trazer os campos do card (origem, valor, etapa…). */}
          {p.podeOportunidade && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid var(--hairline)', paddingTop: 14 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', cursor: 'pointer' }}>
                  <input type="checkbox" checked={comOportunidade} onChange={e => setComOportunidade(e.target.checked)} />
                  Criar oportunidade no funil
                </label>
                {/* O que a planilha traz por linha (era o parágrafo embaixo da etapa). */}
                <Dica rotulo="Sobre a oportunidade da importação">
                  A planilha também pode trazer, por linha, a origem, o valor, a etapa (deste funil), {p.responsaveis ? 'o responsável, ' : ''}o
                  procedimento de interesse e a campanha — a etapa{p.responsaveis ? ' e o responsável' : ''} daqui valem para as linhas sem.
                  Quem já tem oportunidade aberta neste funil não ganha outra.
                </Dica>
              </span>
              {comOportunidade && (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <label htmlFor="importar-etapa" style={rotuloCampo}>{rotuloDaEtapaDaImportacao(p.funis.length)}</label>
                    <select id="importar-etapa" className="field" value={etapaId} onChange={e => setEtapaId(e.target.value)}>
                      <StageOptions funnels={p.funis} stages={p.etapas} />
                    </select>
                  </div>
                  {p.responsaveis && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <label htmlFor="importar-responsavel" style={rotuloCampo}>Responsável</label>
                      <select id="importar-responsavel" className="field" value={responsavelId} onChange={e => setResponsavelId(e.target.value)}>
                        <option value="">Sem responsável</option>
                        {p.responsaveis.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                      </select>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button type="button" className="btn-primary" onClick={irParaColunas}
              disabled={!arquivo || (comOportunidade && !etapaId)}>
              Continuar
            </button>
          </div>
        </div>
      )}

      {/* 2. As colunas */}
      {passo === 2 && arquivo && (
        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
            Diga para onde vai cada coluna. As sugestões vieram do cabeçalho — confira.
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {arquivo.cabecalho.map((h, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr) minmax(0, 220px)', gap: 10, alignItems: 'center' }}>
                <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h || `Coluna ${i + 1}`}</span>
                <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{exemplo(i) || '—'}</span>
                <select aria-label={`Campo da coluna ${h || `Coluna ${i + 1}`}`} className="field"
                  value={mapa[i] ?? ''} onChange={e => escolherCampo(i, (e.target.value || null) as ChaveDeCampo | null)}>
                  <option value="">Não importar</option>
                  {(['pessoa', 'oportunidade'] as const).map(g => {
                    const doGrupo = campos.filter(c => c.grupo === g)
                    if (!doGrupo.length) return null
                    return (
                      <optgroup key={g} label={g === 'oportunidade' ? 'Oportunidade' : destino === 'clientes' ? 'Ficha do cliente' : 'Pessoa'}>
                        {doGrupo.map(c => <option key={c.chave} value={c.chave}>{c.rotulo}{c.obrigatorio ? ' *' : ''}</option>)}
                      </optgroup>
                    )
                  })}
                </select>
              </div>
            ))}
          </div>
          {/* A7 da 10ª: o formato do pacote, antes da prévia (o aviso só vinha depois, na ficha). */}
          {mapa.includes('pacote') && (
            <p data-formato-do-pacote style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', margin: 0, lineHeight: 1.5 }}>
              {/* A22 da 29ª (IM-22): o formato com as cinco partes — as duas últimas, opcionais. */}
              Pacote de antes: <strong style={{ color: 'var(--text)' }}>{FORMATO_DO_PACOTE_DE_ANTES}</strong> (o valor de referência e a
              validade, se tiver) — ex.: “Limpeza de pele; 10; 7; R$ 1.500,00; 31/12/2027”. Mais de um na mesma célula, separados por “|”. Sem o
              valor de referência, as sessões trazidas não entram na receita dos atendimentos, e a comissão de execução em percentual é R$ 0 (a de R$ fixo por sessão é paga).
            </p>
          )}
          {/* A unidade dos pacotes de antes (a ficha é da rede): só com a coluna do pacote. Com uma unidade, ela não se pergunta (A2 da 10ª). */}
          {comPacote && (
            p.unidades.length === 1 ? (
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 0 }}>
                Unidade dos pacotes de antes: <strong style={{ color: 'var(--text)' }}>{p.unidades[0]?.nome}</strong>
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxWidth: 360 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <label htmlFor="importar-unidade" style={rotuloCampo}>Unidade dos pacotes de antes</label>
                  <Dica rotulo="Sobre a unidade dos pacotes de antes">
                    Onde ficam os pacotes trazidos. Se a planilha tiver a coluna de unidade, o pacote de cada linha vai para a dela; esta vale para as linhas sem.
                  </Dica>
                </span>
                <select id="importar-unidade" className="field" value={branchId} onChange={e => setBranchId(e.target.value)}>
                  <option value="" disabled>Escolha a unidade</option>
                  {p.unidades.map(u => <option key={u.id} value={u.id}>{u.nome}</option>)}
                </select>
              </div>
            )
          )}
          {faltando.length > 0 && (
            <Aviso tom="espera">Escolha a coluna de: {faltando.join(', ')}.</Aviso>
          )}
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <button type="button" className="btn-ghost" onClick={() => setPasso(1)}>Voltar</button>
            <button type="button" className="btn-primary" onClick={() => setPasso(3)} disabled={faltando.length > 0 || (comPacote && !branchId)}>Continuar</button>
          </div>
        </div>
      )}

      {/* 3. A prévia */}
      {passo === 3 && arquivo && (
        <div className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div data-previa style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <Aviso tom={prontas ? 'ok' : 'erro'}>
              {plural(prontas, 'linha pronta', 'linhas prontas')} para importar
              {/* A da 74ª (princípio 7, "intuitivo não é explicativo"): o placar, sem explicar como ler. */}
              {comErro > 0 && <> · {plural(comErro, 'recusada', 'recusadas')}</>}
              {' '}
              {/* Como entra quem já existe (era o parágrafo no fim da prévia, 2026-11-16). */}
              <Dica rotulo="Como entra quem já está cadastrado">
                Quem já está cadastrado ({destino === 'clientes' ? 'pelo CPF ou, sem CPF, pelo telefone' : 'pelo telefone ou, sem ele, pelo e-mail'}) só tem o que está em
                branco completado — nada do que a rede já tem é trocado.{destino === 'contatos' && ' O mesmo telefone em duas linhas é a mesma pessoa: as tags se juntam, e o nome e o e-mail que ficam são os da primeira linha.'} A importação não dispara as
                automações de cadastro (boas-vindas, nova oportunidade); as de rotina — aniversário, quem não volta há
                tempo — passam a contar com quem entrou.
              </Dica>
            </Aviso>
            {/* A19 da 20ª (princípio 3): a coluna em "Não importar" sumia calada. */}
            {(() => {
              const deFora = colunasQueNaoEntram(arquivo.cabecalho, mapa).map(c => `“${c}”`)
              if (!deFora.length) return null
              const lista = deFora.length === 1 ? deFora[0] : `${deFora.slice(0, -1).join(', ')} e ${deFora[deFora.length - 1]}`
              // A20 da 21ª: a coluna que a oportunidade levaria diz como levá-la.
              const levadas = !comOportunidade && p.podeOportunidade
                ? colunasQueAOportunidadeLeva(arquivo.cabecalho, mapa, destino) : []
              const comoLevar = avisoDasColunasDaOportunidade(levadas, deFora.length)
              return (
                <p data-colunas-de-fora style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 0 }}>
                  {deFora.length === 1 ? `A coluna ${lista} não será importada.` : `As colunas ${lista} não serão importadas.`}
                  {comoLevar && <span data-colunas-da-oportunidade> {comoLevar}</span>}
                </p>
              )
            })()}
            {/* A22 da 25ª (princípio 3): sem "Cliente desde", as fichas novas são clientes novas de hoje.
                A8 da 63ª: só quando a importação cria alguma. */}
            {haFichaNova && (
              <>
                {avisoSemClienteDesde(destino, mapa) && (
                  <p data-sem-cliente-desde style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 0 }}>
                    {avisoSemClienteDesde(destino, mapa)}
                  </p>
                )}
              </>
            )}
            {/* A7 da 10ª: o que entra — era só "20 linhas prontas". A13 da 33ª (IM-12): CADA linha, com o destino dela. */}
            {prontas > 0 && (() => {
              const linhasProntas = validadas.filter(l => !l.erros.length)
              const faltam = linhasProntas.length - Math.min(linhasAVista, linhasProntas.length)
              return (
              <div data-amostra-da-importacao style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <span className="field-label">Como cada linha entra</span>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 'var(--text-sm-sz)', color: 'var(--text)', display: 'flex', flexDirection: 'column', gap: 2 }}>
                  {linhasProntas.slice(0, linhasAVista).map(l => {
                    const d = l.dados as Record<string, unknown>
                    const pacotes = destino === 'clientes' ? pacotesDaLinha(l.dados) : []
                    return (
                      <li key={l.numero}>
                        <strong>{nomeDe(l)}</strong>
                        {[
                          typeof d.phone === 'string' && d.phone ? telefoneNaPrevia(destino, d.phone) : null,
                          typeof d.email === 'string' && d.email ? d.email : null,
                          pacotes.length ? plural(pacotes.length, 'pacote de antes', 'pacotes de antes') : null,
                        ].filter(Boolean).map(t => ` · ${t}`).join('')}
                        <span style={{ color: 'var(--text-faint)' }}> (linha {l.numero})</span>
                        {destinos.get(l.numero) && (
                          <span data-destino-da-linha style={{ color: 'var(--text-muted)' }}>: {destinos.get(l.numero)}</span>
                        )}
                        {/* A22 da 29ª (IM-22): o que foi lido de cada pacote, com a validade e o valor. */}
                        {pacotes.length > 0 && (
                          <ul data-pacotes-da-amostra style={{ margin: '2px 0 0', paddingLeft: 16, color: 'var(--text-muted)' }}>
                            {pacotes.map((pc, i) => (
                              <li key={i}>{pacoteDeAntesLegivel(pc, nomeDoProcedimento(pc.procedimentoId), undefined, fuso)}</li>
                            ))}
                          </ul>
                        )}
                      </li>
                    )
                  })}
                </ul>
                {faltam > 0 && (
                  <button type="button" className="btn-ghost" data-mostrar-mais-linhas style={{ alignSelf: 'flex-start' }}
                    onClick={() => setLinhasAVista(n => n + 50)}>
                    Mostrar mais {Math.min(50, faltam)} {Math.min(50, faltam) === 1 ? 'linha' : 'linhas'} (faltam {numero(faltam)} de {numero(linhasProntas.length)})
                  </button>
                )}
              </div>
              )
            })()}
            {/* A7 da 10ª: o pacote sem valor de referência, avisado ANTES (princípio 4: conta R$ 0). */}
            {(() => {
              if (destino !== 'clientes') return null
              const semValor = validadas.filter(l => !l.erros.length).flatMap(l => pacotesDaLinha(l.dados)).filter(pc => pc.valor === null).length
              return semValor > 0 ? (
                <Aviso tom="espera">
                  <span data-pacotes-sem-valor>
                    {plural(semValor, 'pacote de antes sem valor de referência', 'pacotes de antes sem valor de referência')}: as sessões
                    trazidas não entram na receita dos atendimentos, e a comissão de execução em percentual é R$ 0 (a de R$ fixo por sessão é paga). Para contar, ponha o valor na
                    planilha (“procedimento; total; usadas; valor”).
                  </span>
                </Aviso>
              ) : null
            })()}
            <LinhasDoRelatorio rotulo={`${plural(comErro, 'linha recusada', 'linhas recusadas')}:`}
              atributo="data-linhas-recusadas" linhas={validadas.filter(l => l.erros.length).map(l => ({ linha: l.numero, nome: nomeDe(l), motivo: l.erros.join(' ') }))} />
            <LinhasDoRelatorio rotulo={`${plural(comAviso.length, 'linha entra', 'linhas entram')} com aviso:`}
              atributo="data-importadas-com-aviso" linhas={comAviso.map(l => ({ linha: l.numero, nome: nomeDe(l), motivo: (l.avisos ?? []).join(' ') }))} />
            {/* A16 da 7ª simulação: como a origem da planilha entra, antes de importar. */}
            <OrigensDaPlanilha validadas={validadas}
              brutas={mapa.indexOf('op_origem') >= 0 ? arquivo.linhas.map(l => (l[mapa.indexOf('op_origem')] ?? '').trim()) : null} />
            {cruzados !== null && (
              <OQueJunta destino={destino} validadas={validadas} cruzados={cruzados} naoCompletar={naoCompletar}
                alternar={alternarJuntar} marcas={marcas} destinos={destinos}
                completamPelaConta={pelaConta ? pelaConta.completam - pelaConta.semMudanca : null} />
            )}
            {falhaDoCruzamento && (
              <div data-cruzamento-falhou>
                <Aviso tom="erro">
                  <span style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                    <span>{falhaDoCruzamento}</span>
                    <button type="button" className="btn-ghost" onClick={() => setTentativa(t => t + 1)}>Tentar de novo</button>
                  </span>
                </Aviso>
              </div>
            )}
          </div>

          {comOportunidade && (
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 0, borderTop: '1px solid var(--hairline)', paddingTop: 12 }}>
              Cria oportunidade em <strong style={{ color: 'var(--text)' }}>
                {p.funis.find(f => f.id === funilDaEtapa)?.name} · {p.etapas.find(e => e.id === etapaId)?.name}
              </strong>
              {p.responsaveis && <>, responsável <strong style={{ color: 'var(--text)' }}>
                {p.responsaveis.find(r => r.id === responsavelId)?.name ?? 'nenhum'}
              </strong></>}
              {mapa.includes('op_etapa') || mapa.includes('op_responsavel') ? ' (quando a linha não diz outra)' : ''}.
            </p>
          )}

          {erroEnvio && <Aviso tom="erro">{erroEnvio}</Aviso>}
          <div style={{ display: 'flex', justifyContent: 'space-between' }}>
            <button type="button" className="btn-ghost" onClick={() => setPasso(2)} disabled={isPending}>Voltar</button>
            <button type="button" className="btn-primary" onClick={importar} disabled={!prontas || isPending || cruzados === null}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {isPending || (cruzados === null && !falhaDoCruzamento) ? <Loader2 size={14} className="animate-spin" /> : <FileUp size={14} />}
              {cruzados === null
                ? 'Conferindo o cadastro…'
                : textoDoBotaoDeImportar({ destino, prontas, juntamNaPlanilha, completam: completamQuemExiste, semMudanca: semMudancaDoBotao })}
            </button>
          </div>
        </div>
      )}

      {/* 4. A importação */}
      {passo === 4 && (
        <div data-importacao className="card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {(() => {
            const a = andamento
            const status = !a ? 'Aguardando' : a.status === 'concluida' ? 'Concluída' : a.status === 'falhou' ? 'Falhou' : a.status === 'importando' ? 'Em andamento' : 'Aguardando'
            const pct = a?.total ? Math.round((a.processadas / a.total) * 100) : 0
            return (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {rodando ? <Loader2 size={16} className="animate-spin" color="var(--brand)" /> : a?.status === 'concluida'
                    ? <CheckCircle2 size={16} color="var(--success)" /> : <AlertCircle size={16} color="var(--danger)" />}
                  <span style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>{status}</span>
                  {a && <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>· {numero(a.processadas)} de {plural(a.total, 'linha', 'linhas')}</span>}
                </div>
                {rodando && (
                  <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={`Importação: ${pct}%`}
                    style={{ height: 6, borderRadius: 99, background: 'var(--bg-app)', border: '1px solid var(--border)', overflow: 'hidden' }}>
                    <div style={{ width: `${pct}%`, height: '100%', background: 'var(--brand)', transition: 'width 300ms' }} />
                  </div>
                )}
                {a && (
                  <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', margin: 0 }}>
                    {placarDaImportacao({ novas: a.novas, completadas: a.completadas, semMudanca: a.sem_mudanca, comAviso: a.com_aviso, semMudancaComAviso: a.sem_mudanca_com_aviso, recusadas: a.com_erro, oportunidades: a.oportunidades, motivosDasRecusas: contarMotivos(a.erros) })}
                  </p>
                )}
                {a?.erro && <Aviso tom="erro">{a.erro}</Aviso>}
                {rodando && acompanhamentoFalhou(falhasDoAcompanhamento) && (
                  <div data-acompanhamento-falhou><Aviso tom="erro">Não consegui acompanhar a importação.</Aviso></div>
                )}
                {/* A6 da 8ª: o resultado lista as recusadas e as importadas com aviso. */}
                {a && <LinhasDoRelatorio rotulo={`${plural(a.com_erro, 'linha recusada', 'linhas recusadas')}:`} atributo="data-linhas-recusadas" linhas={a.erros} />}
                {a && <LinhasDoRelatorio rotulo={rotuloDasLinhasComAviso({ novas: a.novas, completadas: a.completadas, comAviso: a.com_aviso, semMudancaComAviso: a.sem_mudanca_com_aviso })} atributo="data-importadas-com-aviso" linhas={a.avisos} />}
                {/* A19 da 21ª: onde estão os que entraram (os contatos sem oportunidade só se acham na busca). */}
                {a?.status === 'concluida' && a.novas + a.completadas + a.sem_mudanca > 0 && (() => {
                  const onde = ondeEstaoOsImportados({ destino, comOportunidade, podeCriarOportunidade: p.podeOportunidade })
                  const href = onde.link === 'clientes' ? rotaClientes(pathname, slugDoPortal)
                    : onde.link === 'oportunidades'
                      ? `${rotaOportunidades(pathname, slugDoPortal)}${funilDaEtapa ? `?funil=${encodeURIComponent(funilDaEtapa)}` : ''}`
                      : null
                  return (
                    <div data-onde-estao-os-importados style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', margin: 0, flex: '1 1 320px' }}>{onde.texto}</p>
                      {href && (
                        <Link href={href} className="btn-ghost">{onde.link === 'clientes' ? 'Abrir Clientes' : 'Abrir Oportunidades'}</Link>
                      )}
                      {onde.link === 'busca' && (
                        <button type="button" className="btn-ghost" onClick={() => abrirABusca()}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          <Search size={14} /> Abrir a busca
                        </button>
                      )}
                    </div>
                  )
                })()}
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  {a && a.com_erro + a.com_aviso > 0 && importacaoId && (
                    <a href={`/api/importacoes/${importacaoId}/erros`} download className="btn-ghost"
                      style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Download size={14} /> Baixar o relatório (CSV)
                    </a>
                  )}
                  {!rodando && <button type="button" className="btn-ghost" onClick={recomecar}>Importar outro arquivo</button>}
                  <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', margin: 0 }}>
                    Pode sair desta tela: a importação continua.
                  </p>
                </div>
              </>
            )
          })()}
        </div>
      )}

      {passo !== 4 && p.historico && p.historico.length > 0 && <ImportacoesAnteriores itens={p.historico} />}
    </div>
  )
}

/**
 * As linhas do relatório — as recusadas ou as que entraram com aviso —, "Linha
 * 5 · Isabela: CPF inválido (…): importada sem o CPF." (A6 da 8ª simulação).
 */
function LinhasDoRelatorio({ rotulo, atributo, linhas }: {
  rotulo: string; atributo: string; linhas: { linha: number; nome?: string | null; motivo: string }[]
}) {
  if (!linhas.length) return null
  return (
    <div {...{ [atributo]: '' }} style={caixaDaPrevia}>
      <span style={forte}>{rotulo}</span>
      <ul style={listaDaPrevia}>
        {linhas.slice(0, 50).map(l => (
          <li key={`${l.linha}-${l.motivo.slice(0, 20)}`}>Linha {l.linha} · {l.nome || 'sem nome'}: {l.motivo}</li>
        ))}
      </ul>
      {linhas.length > 50 && <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>E mais {numero(linhas.length - 50)} — o relatório (CSV) traz todas.</span>}
    </div>
  )
}

const quando = (iso: string, fuso = 'America/Sao_Paulo') => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: fuso })
const SITUACAO: Record<string, string> = { concluida: 'Concluída', falhou: 'Falhou', importando: 'Em andamento', pendente: 'Aguardando' }

/** A6 da 8ª: as importações anteriores, com o placar e o relatório (CSV) enquanto ele vale (7 dias). */
function ImportacoesAnteriores({ itens }: { itens: ImportacaoAnterior[] }) {
  const fuso = useFuso()
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }} aria-labelledby="importacoes-anteriores">
      <h3 id="importacoes-anteriores" style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)' }}>Importações anteriores <NotaDoFuso fuso={fuso} prefixo="· " /></h3>
      {itens.map(i => (
        <div key={i.id} data-importacao-anterior className="card" style={{ padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}>
            <span style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0 }}>
              {i.arquivo} <span style={{ fontWeight: 600, color: 'var(--text-muted)' }}>· {i.destino === 'clientes' ? 'clientes' : 'contatos do CRM'}</span>
            </span>
            <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>{SITUACAO[i.status] ?? i.status} · {quando(i.concluidaEm ?? i.criadaEm, fuso)}</span>
          </div>
          <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
            {placarDaImportacao({ novas: i.novas, completadas: i.completadas, semMudanca: i.semMudanca, comAviso: i.comAviso, semMudancaComAviso: i.semMudancaComAviso, recusadas: i.recusadas, oportunidades: i.oportunidades, motivosDasRecusas: i.recusasPorMotivo })}
          </span>
          {i.temRelatorio && (
            <a href={`/api/importacoes/${i.id}/erros`} download style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', display: 'inline-flex', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
              <Download size={12} /> Baixar o relatório (as recusadas e as com aviso)
            </a>
          )}
          {i.relatorioVenceu && (
            <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>O relatório das linhas venceu (fica 7 dias: guarda dados pessoais).</span>
          )}
        </div>
      ))}
    </section>
  )
}

const listaDaPrevia: React.CSSProperties = {
  margin: 0, paddingLeft: 0, listStyle: 'none', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)',
  display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 260, overflowY: 'auto',
}
const caixaDaPrevia: React.CSSProperties = {
  display: 'flex', flexDirection: 'column', gap: 8, padding: '10px 12px',
  background: 'var(--bg-app)', border: '1px solid var(--hairline)', borderRadius: 'var(--radius-field-token)',
}
const forte: React.CSSProperties = { color: 'var(--text)', fontWeight: 'var(--weight-semibold)' }

/**
 * O que vai JUNTAR com quem já existe, na prévia (A15, cli-07):
 * - clientes: a ficha do mesmo CPF (é a mesma pessoa), e a ficha SEM CPF do
 *   mesmo telefone — essa com a caixa "Completar a ficha de X", que vem
 *   desmarcada (a linha vira uma ficha nova) a não ser que o nome case (o
 *   Heitor, 25/11; mãe e filha dividem número);
 * - contatos: a pessoa do mesmo telefone (ou, sem ele, do mesmo e-mail), a
 *   linha que repete o telefone de outra linha, e quem entra sem telefone.
 */
function OQueJunta({ destino, validadas, cruzados, naoCompletar, alternar, marcas = null, destinos = new Map(), completamPelaConta = null }: {
  destino: Destino; validadas: LinhaValidada[]; cruzados: CruzamentoDaLinha[] | null
  naoCompletar: Set<number>; alternar: (numero: number) => void
  /** D1 da 67ª: o que a caixa faz marcada (`oQueAMarcaFaz`): null = vai aonde a caixa diz. */
  marcas?: ReadonlyMap<number, Redirecionada | null> | null
  /** O destino de cada linha (`destinoDeCadaLinha`), o mesmo da lista da prévia. */
  destinos?: ReadonlyMap<number, string>
  /** As linhas que completam quem já existe, pela conta do botão (`contagemDaPrevia`). */
  completamPelaConta?: number | null
}) {
  const prontas = validadas.filter(l => !l.erros.length)
  const nomeDaLinha = (n: number) => (prontas.find(l => l.numero === n)?.dados.name as string | undefined) || 'sem nome'
  const itens = cruzados ?? []

  if (destino === 'clientes') {
    // A14: o mesmo telefone de uma linha anterior, com OUTRO nome (Karina ×
    // Bianca) — a rede escolhe: vira a ficha separada (o padrão: o nome não
    // casa — o Heitor, 25/11) ou junta. A que cruza com uma ficha da rede já está acima.
    const cruzadas = new Set(itens.map(i => i.numero))
    const mesmoTelefone = prontas.filter(l => l.mesmoTelefone && !cruzadas.has(l.numero))
    // D5 da 59ª (IM-12): o mesmo telefone com outro CPF são duas pessoas — sem caixa
    // de juntar (Decisão do Claude 10, 02/12), a prévia diz o fato da linha.
    const comOutroCpf = prontas.filter(l => l.mesmoTelefoneComCpf && !cruzadas.has(l.numero))
    if (!itens.length && !mesmoTelefone.length && !comOutroCpf.length) return null
    // R82: a linha sem mudança não completa nada (diz "sem mudança na ficha de X", como o placar).
    // D1 da 67ª: com a conta em série, o número é o do botão (a linha que vira ficha nova não completa).
    const peloCruzamento = contagemDeQuemJaExiste({ destino, cruzados: itens, naoCompletar })
    const completam = completamPelaConta ?? peloCruzamento.completam - peloCruzamento.semMudanca
    // Marcada, a linha vira ficha nova do mesmo jeito: a caixa não muda nada e não aparece (DC4).
    const semCaixa = (n: number) => { const m = marcas?.get(n); return m && 'nova' in m ? m : null }
    const fichaNovaSemCaixa = (r: { deQuem: string; linhaDoCpf: number }) => `ficha nova (a ficha de ${r.deQuem} ganha o CPF da linha ${r.linhaDoCpf})`
    // O que a caixa faz, à vista (A1 da 67ª, IM-15): "Juntar X com Y" ou "Completar a ficha de Y".
    const rotuloDaCaixa = (nome: string, padrao: { nome: string; linha: number | null }, m: Redirecionada | null | undefined) => {
      const alvo = m && 'linha' in m ? { nome: m.nome, linha: m.linha } : m && 'rede' in m ? { nome: m.nome, linha: null } : padrao
      const texto = alvo.linha === null ? `Completar a ficha de ${alvo.nome}` : `Juntar ${nome} com ${alvo.nome}`
      return { texto, aria: alvo.linha === null ? texto : `${texto} (linha ${alvo.linha})` }
    }
    const caixaVisivel = (rotulo: string) => <span data-o-que-a-caixa-faz style={{ ...forte, display: 'block' }}>{rotulo}</span>
    return (
      <>
      {mesmoTelefone.length > 0 && (
        <div style={caixaDaPrevia} data-mesmo-telefone-na-planilha>
          <span style={forte}>
            {plural(mesmoTelefone.length, 'linha tem', 'linhas têm')} o telefone de outra linha, com outro nome.
          </span>
          <ul style={listaDaPrevia}>
            {mesmoTelefone.map(l => {
              const nome = nomeDaLinha(l.numero)
              const de = l.mesmoTelefone!
              const separada = naoCompletar.has(l.numero)
              const nova = semCaixa(l.numero)
              if (nova) {
                return <li key={l.numero} data-sem-caixa>Linha {l.numero} · {nome} tem o mesmo telefone da linha {de.numero} · {de.nome}: {fichaNovaSemCaixa(nova)}</li>
              }
              const marca = marcas?.get(l.numero)
              const rotulo = rotuloDaCaixa(nome, { nome: de.nome, linha: de.numero }, marca)
              return (
                <li key={l.numero}>
                  <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
                    <input type="checkbox" checked={!separada} onChange={() => alternar(l.numero)}
                      aria-label={rotulo.aria} style={{ marginTop: 3, accentColor: 'var(--brand)' }} />
                    <span>
                      {caixaVisivel(rotulo.texto)}
                      Linha {l.numero} · {nome} tem o mesmo telefone da linha {de.numero} · {de.nome}:{' '}
                      {separada
                        ? <>{nome} vira uma ficha separada, com o mesmo telefone</>
                        : marca ? <>{destinos.get(l.numero)}</>
                        : <>junta com a ficha de <b style={forte}>{de.nome}</b> (completa só o que está em branco; o nome que fica é {de.nome})</>}
                    </span>
                  </label>
                </li>
              )
            })}
          </ul>
          {mesmoTelefone.some(l => !semCaixa(l.numero)) && <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
            Com outro nome, vem desmarcada: cada uma ganha a sua ficha (mãe e filha dividem o número). É a mesma pessoa? Marque, e a linha junta.
          </span>}
        </div>
      )}
      {comOutroCpf.length > 0 && (
        <div style={caixaDaPrevia} data-mesmo-telefone-com-cpf>
          <span style={forte}>
            {plural(comOutroCpf.length, 'linha tem', 'linhas têm')} o telefone de outra linha, com outro CPF.
          </span>
          <ul style={listaDaPrevia}>
            {comOutroCpf.map(l => (
              <li key={l.numero}>
                Linha {l.numero} · {nomeDaLinha(l.numero)} tem o mesmo telefone da linha {l.mesmoTelefoneComCpf!.numero} · {l.mesmoTelefoneComCpf!.nome}: cada uma vira a sua ficha
              </li>
            ))}
          </ul>
        </div>
      )}
      {itens.length > 0 && (
      <div style={caixaDaPrevia}>
        <span style={forte}>
          {completam > 0
            ? `Vai completar ${plural(completam, 'ficha que já existe', 'fichas que já existem')}: só o que está em branco é preenchido.`
            : 'Nenhuma ficha que já existe vai ser completada.'}
        </span>
        <ul style={listaDaPrevia}>
          {itens.map(i => {
            if (i.como === 'cpf') {
              return <li key={i.numero}>Linha {i.numero} · {nomeDaLinha(i.numero)} {i.semMudanca ? 'sem mudança na ficha de' : 'completa a ficha de'} <b style={forte}>{i.nome}</b> (o mesmo CPF)</li>
            }
            const nova = semCaixa(i.numero)
            if (nova) return <li key={i.numero} data-sem-caixa>Linha {i.numero} · {nomeDaLinha(i.numero)}: {fichaNovaSemCaixa(nova)}</li>
            const marca = marcas?.get(i.numero)
            const rotulo = rotuloDaCaixa(nomeDaLinha(i.numero), { nome: i.nome, linha: null }, marca)
            return (
              <li key={i.numero}>
                <label style={{ display: 'flex', gap: 8, alignItems: 'flex-start', cursor: 'pointer' }}>
                  <input type="checkbox" checked={!naoCompletar.has(i.numero)} onChange={() => alternar(i.numero)}
                    aria-label={rotulo.aria} style={{ marginTop: 3, accentColor: 'var(--brand)' }} />
                  <span>
                    {caixaVisivel(rotulo.texto)}
                    Linha {i.numero} · {nomeDaLinha(i.numero)}{' '}
                    {naoCompletar.has(i.numero)
                      ? <>vira uma ficha nova (com o mesmo telefone de <b style={forte}>{i.nome}</b>)</>
                      : marca ? <>{destinos.get(i.numero)}</>
                      : <>{i.semMudanca ? 'sem mudança na ficha de' : 'completa a ficha de'} <b style={forte}>{i.nome}</b> (o mesmo telefone, ficha sem CPF)</>}
                  </span>
                </label>
              </li>
            )
          })}
        </ul>
        {itens.some(i => i.como === 'telefone' && !semCaixa(i.numero)) && (
          <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
            Só vem marcada quando o nome também casa; com outro nome, a linha vira uma ficha nova (mãe e filha dividem o número). É a mesma pessoa? Marque.
          </span>
        )}
      </div>
      )}
      </>
    )
  }

  // Contatos: quem junta com quem já existe, quem repete o telefone de outra linha, e quem não tem telefone.
  const achados = new Set(itens.map(i => i.numero))
  const primeiraDoTelefone = new Map<string, number>()
  const naPlanilha: { numero: number; com: number }[] = []
  for (const l of prontas) {
    const fone = l.dados.phone as string | undefined
    if (!fone) continue
    const primeira = primeiraDoTelefone.get(fone)
    if (primeira === undefined) primeiraDoTelefone.set(fone, l.numero)
    else if (!achados.has(l.numero)) naPlanilha.push({ numero: l.numero, com: primeira })
  }
  const semTelefone = prontas.filter(l => !l.dados.phone)
  if (!itens.length && !naPlanilha.length && !semTelefone.length) return null
  // R84: a linha que não muda nada em quem já existe diz "sem mudança em X", como o placar.
  const juntam = itens.filter(i => !i.semMudanca).length + naPlanilha.length
  // A17 da 7ª simulação: a prévia dizia qual NOME fica, e não que o e-mail da
  // outra linha se perde (a regra D-10/A14: só se completa o vazio). O e-mail
  // que fica é o primeiro preenchido entre as linhas do telefone, na ordem.
  const emailDa = (n: number) => (prontas.find(l => l.numero === n)?.dados.email as string | undefined) || null
  const emailQueFica = (numero: number) => {
    const fone = prontas.find(l => l.numero === numero)?.dados.phone
    const antes = prontas.filter(l => l.numero < numero && l.dados.phone === fone)
    const com = antes.find(l => l.dados.email)
    return com ? { email: com.dados.email as string, linha: com.numero } : null
  }
  const emailQueSePerde = (numero: number) => {
    const meu = emailDa(numero)
    const fica = emailQueFica(numero)
    if (!meu || !fica || meu.toLowerCase() === fica.email.toLowerCase()) return null
    return <> — o e-mail desta linha ({meu}) não entra: fica o da linha {fica.linha} ({fica.email})</>
  }
  // A14: com OUTRO nome, a prévia diz qual fica — no CRM o telefone é uma
  // pessoa só (a conversa do WhatsApp é uma), e o nome dela não é trocado.
  const nomeQueFica = (nome: string) => <> — o nome que fica é <b style={forte}>{nome}</b></>
  const algumNomeDiferente = naPlanilha.some(r => nomeDiferente(nomeDaLinha(r.numero), nomeDaLinha(r.com)))
    || itens.some(i => nomeDiferente(nomeDaLinha(i.numero), i.nome))
  return (
    <div style={caixaDaPrevia}>
      {itens.length + naPlanilha.length > 0 && (
        <>
          <span style={forte}>
            {juntam > 0
              ? `${plural(juntam, 'linha junta', 'linhas juntam')} com quem já existe — completa o que está em branco e junta as tags.`
              : 'Nenhuma linha muda quem já existe.'}
          </span>
          <ul style={listaDaPrevia}>
            {itens.map(i => (
              <li key={i.numero}>
                Linha {i.numero} · {nomeDaLinha(i.numero)} {i.semMudanca ? 'sem mudança em' : 'junta com'} <b style={forte}>{i.nome}</b> ({i.como === 'email' ? 'o mesmo e-mail' : 'o mesmo telefone'})
                {nomeDiferente(nomeDaLinha(i.numero), i.nome) && nomeQueFica(i.nome)}
                {!i.semMudanca && i.como !== 'email' && emailDa(i.numero) && <> — o e-mail desta linha só entra se {i.nome} ainda não tiver um</>}
              </li>
            ))}
            {naPlanilha.map(r => {
              const outro = nomeDiferente(nomeDaLinha(r.numero), nomeDaLinha(r.com))
              return (
                <li key={r.numero}>
                  Linha {r.numero} · {nomeDaLinha(r.numero)} junta com a linha {r.com}{outro && <> · {nomeDaLinha(r.com)}</>} (o mesmo telefone)
                  {outro && nomeQueFica(nomeDaLinha(r.com))}
                  {emailQueSePerde(r.numero)}
                </li>
              )
            })}
          </ul>
          {algumNomeDiferente && (
            <span style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
              No CRM, um telefone é uma pessoa só. Duas pessoas no mesmo telefone? Importe como clientes: cada uma ganha a sua ficha.
            </span>
          )}
        </>
      )}
      {semTelefone.length > 0 && (
        <span>
          <b style={forte}>{plural(semTelefone.length, 'sem telefone', 'sem telefone')}</b> — entra só com o e-mail
          (linha {semTelefone.slice(0, 10).map(l => l.numero).join(', ')}{semTelefone.length > 10 ? '…' : ''}).
        </span>
      )}
    </div>
  )
}

/**
 * Como a ORIGEM da planilha entra (A16 da 7ª simulação, 2026-11-05; princípio
 * 3): a prévia dizia que "a origem se junta" e não dizia em quê. Mostra cada
 * valor da coluna e a origem que ele vira — a da clínica com o mesmo nome, o
 * apelido conhecido ("facebook" → Meta Ads) ou "Outro". Ela é a origem da
 * OPORTUNIDADE, e só dela: não vira tag da pessoa (T3 do Bloco Tags, 2026-11-14).
 */
function OrigensDaPlanilha({ validadas, brutas }: { validadas: LinhaValidada[]; brutas: string[] | null }) {
  if (!brutas) return null
  const pares = new Map<string, string>()
  validadas.forEach((l, i) => {
    const bruta = brutas[i]
    const vira = l.dados.op_origem as string | undefined
    if (bruta && vira && !l.erros.length && !pares.has(bruta)) pares.set(bruta, vira)
  })
  if (!pares.size) return null
  const lista = [...pares.entries()]
  return (
    <div data-origens-da-planilha style={caixaDaPrevia}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <span style={forte}>A origem de cada linha é a origem da oportunidade:</span>
        <Dica rotulo="Como a origem da planilha entra">
          A que não é uma das origens da rede (Oportunidades → Configurar funis) nem um apelido conhecido vira “Outro”.
        </Dica>
      </span>
      <span>
        {lista.slice(0, 12).map(([de, para]) => (de === para ? para : `${de} → ${para}`)).join(' · ')}
        {lista.length > 12 ? ' …' : ''}
      </span>
    </div>
  )
}
