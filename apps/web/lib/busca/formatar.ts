import { formatBRL } from '@estetica-os/utils'
import { telefoneLegivel } from '@/lib/busca/texto'
import type { ResultadoDaBusca, TipoDoServidor } from '@/lib/busca/tipos'
import { FUSO_PADRAO, fusoValido, nomeDoFuso } from '@/lib/unidades/fuso'

/** Uma linha de `busca_universal`, como o banco a devolve. */
export interface LinhaDaBusca {
  tipo:      string
  id:        string
  titulo:    string | null
  subtitulo: string | null
  extra:     Record<string, unknown> | null
}

const TIPOS_DO_BANCO: ReadonlySet<string> = new Set<TipoDoServidor>([
  'cliente', 'oportunidade', 'contato', 'agendamento', 'membro', 'procedimento', 'pacote', 'produto',
])

const texto = (v: unknown): string | null =>
  typeof v === 'string' && v.trim() ? v.trim() : null

const numero = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN
  return Number.isFinite(n) ? n : null
}

const juntar = (partes: (string | null | undefined)[]): string | null => {
  const ok = partes.filter((p): p is string => !!p)
  return ok.length > 0 ? ok.join(' · ') : null
}

/** "qua, 08/10 às 14:30", no fuso da clínica (F62b: o do recorte da busca). */
export function quandoLegivel(iso: string, fuso = 'America/Sao_Paulo'): string {
  const d = new Date(iso)
  const dia = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short', day: '2-digit', month: '2-digit', timeZone: fuso,
  }).format(d).replace('.', '')
  const hora = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit', minute: '2-digit', timeZone: fuso,
  }).format(d)
  return `${dia} às ${hora}`
}

/**
 * O "quando" da linha do agendamento (A4 da 65ª e a revisão; FU-02, FU-04): no
 * relógio da unidade DELE e, com o nome dele, quando não é o da tela ou quando
 * a tela não está em Brasília, como a ficha, a janela e a agenda já dizem:
 * "sex, 04/12 às 10:00 (horário de Manaus)". Sem a unidade, o relógio da tela.
 * Decisão do Claude, 03/12 (65ª).
 */
function quandoComORelogio(iso: string, fusoDaTela?: string, fusoDele?: string): string {
  const tela = fusoValido(fusoDaTela)
  const fuso = fusoDele ? fusoValido(fusoDele) : tela
  const quando = quandoLegivel(iso, fuso)
  return fuso !== tela || fuso !== FUSO_PADRAO ? `${quando} (${nomeDoFuso(fuso)})` : quando
}

const DESFECHO: Record<string, string> = { WON: 'ganha', LOST: 'perdida' }

/**
 * A linha da cliente para quem a acha pelo Prontuário, sem o Clientes: só o
 * nome (e "Arquivada"), sem o telefone e o e-mail — a ficha dela também não
 * os mostra (lib/clientes/ficha-so-do-prontuario.ts).
 */
export function semOCadastro(r: ResultadoDaBusca): ResultadoDaBusca {
  if (r.tipo !== 'cliente') return r
  return { ...r, subtitulo: r.arquivada ? 'Arquivada' : null }
}

/**
 * Uma linha do banco → um resultado com o texto pronto para a tela. Tipo que o
 * banco devolver e a tela não conhecer fica de fora (não vira um item mudo).
 */
export function resultadoDaLinha(
  l: LinhaDaBusca, fuso?: string,
  /** O fuso de cada unidade (`unidade_id` → fuso): o agendamento sai no relógio dela. */
  fusosDasUnidades?: Readonly<Record<string, string>>,
): ResultadoDaBusca | null {
  if (!TIPOS_DO_BANCO.has(l.tipo)) return null
  const tipo = l.tipo as TipoDoServidor
  const x = l.extra ?? {}
  const titulo = texto(l.titulo) ?? 'Sem nome'

  switch (tipo) {
    case 'cliente':
      // A arquivada (A19) diz que está arquivada, antes do telefone.
      return x.arquivada === true
        ? { tipo, id: l.id, titulo, subtitulo: juntar(['Arquivada', telefoneLegivel(l.subtitulo), texto(x.email)]), arquivada: true }
        : { tipo, id: l.id, titulo, subtitulo: juntar([telefoneLegivel(l.subtitulo), texto(x.email)]) }

    case 'oportunidade': {
      const desfecho = DESFECHO[texto(x.desfecho) ?? '']
      return {
        tipo, id: l.id, titulo,
        subtitulo: juntar([
          texto(l.subtitulo) ? `${texto(l.subtitulo)}${desfecho ? ` (${desfecho})` : ''}` : desfecho ?? null,
          texto(x.dono) ?? 'sem responsável',
        ]),
        funilId: texto(x.funilId),
      }
    }

    case 'agendamento': {
      const quando = texto(x.quando)
      const unidadeId = texto(x.unidade_id)
      return {
        tipo, id: l.id, titulo,
        subtitulo: juntar([
          quando ? quandoComORelogio(quando, fuso, unidadeId ? fusosDasUnidades?.[unidadeId] : undefined) : null,
          texto(l.subtitulo),
          texto(x.profissional),
          texto(x.unidade),
        ]),
        // D5 da 29ª: para abrir na agenda, no dia (o do banco, no fuso da unidade).
        dia: texto(x.dia),
        unidadeId,
      }
    }

    case 'membro':
      return {
        tipo, id: l.id, titulo,
        subtitulo: juntar([
          texto(l.subtitulo),
          texto(x.unidade) ?? 'Rede',
          x.ativo === false ? 'desativado' : null,
        ]),
      }

    case 'procedimento': {
      const preco = numero(x.preco)
      const duracao = numero(x.duracao)
      return {
        tipo, id: l.id, titulo,
        subtitulo: juntar([
          texto(l.subtitulo),
          preco !== null ? formatBRL(preco) : null,
          duracao ? `${duracao} min` : null,
        ]),
      }
    }

    case 'pacote': {
      const preco = numero(x.preco)
      const sessoes = numero(x.sessoes)
      return {
        tipo, id: l.id, titulo,
        subtitulo: juntar([
          sessoes ? `${sessoes} ${sessoes === 1 ? 'sessão' : 'sessões'}` : null,
          preco !== null ? formatBRL(preco) : null,
        ]),
      }
    }

    case 'produto':
      return {
        tipo, id: l.id, titulo,
        subtitulo: juntar([texto(x.sku) ? `SKU ${texto(x.sku)}` : null, texto(l.subtitulo)]),
      }

    // A pessoa sem oportunidade (A15): diz que ainda não tem card, e como achá-la.
    case 'contato':
      return {
        tipo, id: l.id, titulo,
        subtitulo: juntar([telefoneLegivel(l.subtitulo), texto(x.email), 'sem oportunidade — abrir cria uma']),
      }

    case 'conversa':
      return null
  }
}

const CANAL: Record<string, string> = {
  whatsapp: 'WhatsApp', instagram: 'Instagram', messenger: 'Messenger', email: 'E-mail', manual: 'Manual',
}

/** O subtítulo de uma conversa: canal, caixa e o começo da última mensagem. */
export function subtituloDaConversa(c: {
  channel: string | null; caixa: string | null; last_message: string | null
}): string | null {
  const ultima = texto(c.last_message)
  return juntar([
    CANAL[c.channel ?? ''] ?? c.channel,
    c.caixa,
    ultima ? (ultima.length > 60 ? `${ultima.slice(0, 57)}…` : ultima) : null,
  ])
}
