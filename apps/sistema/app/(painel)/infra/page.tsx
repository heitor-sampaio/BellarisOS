import { ChevronRight } from 'lucide-react'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler, lerTodas } from '@estetica-os/nucleo/lib/db'
import { Dica } from '@estetica-os/nucleo/components/dica'
import { AtualizaSozinha } from '@/components/sistema/atualiza-sozinha'
import type { Saude } from '@/lib/inicio/saude'
import { diaDe, horaDe } from '@/lib/infra/aviso'
import { lerSituacaoDaInfra } from '@/lib/infra/ler'
import { nomeDoServico, SERVICOS, TAREFAS } from '@/lib/infra/servicos'
import { atrasoDaTarefa, conferenciaParada, haQuantoTempo, LENTO_MS, saudeDaInfra, situacaoDoServico, type Medida, type TarefaDoBanco } from '@/lib/infra/situacao'

type Resumo = {
  horas: { servico: string; hora: number; falhas: number; lentas: number }[]
  mes: { servico: string; total: number; falhas: number }[]
}
type QuedaDaTela = { id: string; servico: string; desde: string; ate: string | null; erro: string | null }

const HORAS = Array.from({ length: 24 }, (_, i) => 23 - i)
const TRINTA_DIAS = 30 * 86_400_000
const segundosDe = (ms: number) => `${(ms / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`
/** Arredonda para baixo: com uma falha no mês, não é 100%. */
const noAr = (m: { total: number; falhas: number }) => `${(Math.floor((1 - m.falhas / m.total) * 1000) / 10).toLocaleString('pt-BR')}%`

/**
 * A INFRA (o Heitor, 31/12/2026: "um monitoramento de infra, com status dos
 * serviços, conferidos a cada 5 minutos"). Quem confere é o Automations Cron
 * (`scripts/infra.mjs`); aqui só se lê.
 */
export default async function InfraPage() {
  await getPlatformContext({ verSistema: true })
  const admin = createAdminClient()
  const agora = new Date()
  const [{ rodada, abertas }, resumo, tarefas, quedas] = await Promise.all([
    lerSituacaoDaInfra(admin),
    ler(admin.rpc('infra_resumo', { p_lento_ms: LENTO_MS }), 'somar as conferências') as Promise<Resumo | null>,
    ler(admin.from('platform_infra_tarefas').select('job, desde, ultima_em, ok, ms, ultimo_ok_em'), 'ler as tarefas') as Promise<TarefaDoBanco[] | null>,
    lerTodas<QuedaDaTela>((de, ate) => admin.from('platform_infra_quedas').select('id, servico, desde, ate, erro')
      .or(`ate.is.null,desde.gte.${new Date(agora.getTime() - TRINTA_DIAS).toISOString()}`)
      .order('desde', { ascending: false }).order('id').range(de, ate), 'ler as quedas'),
  ])
  const geral = saudeDaInfra(rodada, abertas, agora)
  // Com a conferência parada, o último resultado não diz nada de agora.
  const atuais = rodada && !conferenciaParada(rodada, agora) ? rodada.medidas : {}

  const linha = (chave: string) => ({
    medida: atuais[chave],
    situacao: situacaoDoServico(atuais[chave], abertas.includes(chave)),
    horas: resumo?.horas.filter(h => h.servico === chave) ?? [],
    mes: resumo?.mes.find(m => m.servico === chave),
  })

  return (
    <div className="suporte-pilha-larga">
      <AtualizaSozinha segundos={60} />
      <div className="suporte-cabecalho">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h1 className="suporte-titulo">Infra</h1>
            <Dica rotulo="Sobre a infra">
              Cada serviço é conferido a cada 5 minutos. Fora do ar é a segunda falha seguida, e lento é acima de 3 segundos. As barras são as últimas 24 horas; a porcentagem, as conferências que deram certo em 30 dias.
            </Dica>
          </div>
          {rodada && <p className="suporte-sub">Última conferência às {horaDe(rodada.em)} de {diaDe(rodada.em)}</p>}
        </div>
      </div>

      <div className="card infra-geral" data-infra="geral" data-tom={geral.tom}>
        <p>{geral.texto.charAt(0).toUpperCase() + geral.texto.slice(1)}</p>
        {rodada && !rodada.avisa && <span className="sistema-selo" data-tom="aviso">Aviso por e-mail desligado</span>}
      </div>

      {[{ titulo: 'Nossos serviços', nosso: true }, { titulo: 'De que dependemos', nosso: false }].map(grupo => (
        <section key={grupo.titulo} className="card inicio-bloco" aria-label={grupo.titulo}>
          <h2 className="overline suporte-secao-titulo">{grupo.titulo}</h2>
          {SERVICOS.filter(s => s.nosso === grupo.nosso).map(s => s.chave === 'tarefas'
            ? <Tarefas key={s.chave} nome={s.nome} tarefas={tarefas ?? []} agora={agora} {...linha(s.chave)} />
            : <div key={s.chave} className="infra-linha" data-servico={s.chave}><Colunas nome={s.nome} {...linha(s.chave)} /></div>)}
        </section>
      ))}

      <section className="card inicio-bloco" aria-label="Quedas em 30 dias">
        <h2 className="overline suporte-secao-titulo">Quedas em 30 dias</h2>
        {quedas.length ? quedas.map(q => (
          <div key={q.id} className="inicio-linha" data-queda={q.servico}>
            <span>{nomeDoServico(q.servico)}{q.erro && <span className="suporte-texto-fraco">, {q.erro}</span>}</span>
            <span className="inicio-nota">
              {diaDe(q.desde)}, {horaDe(q.desde)}{' '}
              {q.ate
                ? <>até {diaDe(q.ate) === diaDe(q.desde) ? '' : `${diaDe(q.ate)}, `}{horaDe(q.ate)}</>
                : <span className="sistema-selo" data-tom="perigo">aberta há {haQuantoTempo(q.desde, agora)}</span>}
            </span>
          </div>
        )) : <p className="suporte-vazio">Nenhuma queda.</p>}
      </section>
    </div>
  )
}

interface Linha { nome: string; medida?: Medida; situacao: Saude; horas: Resumo['horas']; mes?: Resumo['mes'][number] }

function Colunas({ nome, medida, situacao, horas, mes }: Linha) {
  const comFalha = horas.filter(h => h.falhas).length
  const lentas = horas.filter(h => !h.falhas && h.lentas).length
  return (
    <>
      <span className="infra-nome">{nome}</span>
      <span><span className="sistema-selo" data-tom={situacao.tom} title={medida?.erro}>{situacao.texto}</span></span>
      <span className="infra-tempo">{medida?.ok && medida.ms > 0 ? segundosDe(medida.ms) : ''}</span>
      <span className="infra-barras" role="img" aria-label={`Últimas 24 horas: ${comFalha} com falha, ${lentas} com lentidão`}>
        {HORAS.map(hora => {
          const h = horas.find(x => x.hora === hora)
          return <span key={hora} data-tom={!h ? undefined : h.falhas ? 'perigo' : h.lentas ? 'aviso' : 'bom'} />
        })}
      </span>
      <span className="infra-mes">{mes ? noAr(mes) : ''}</span>
    </>
  )
}

/** As tarefas numa linha só, que abre com uma por uma. */
function Tarefas({ tarefas, agora, ...linha }: Linha & { tarefas: TarefaDoBanco[]; agora: Date }) {
  const texto = { funcionando: 'em dia', 'fora do ar': 'atrasada', instável: 'atrasada' }[linha.situacao.texto] ?? linha.situacao.texto
  return (
    <details className="inicio-motivo" data-servico="tarefas">
      <summary className="infra-linha">
        <Colunas {...linha} situacao={{ ...linha.situacao, texto }} />
        <ChevronRight size={16} aria-hidden="true" />
      </summary>
      <ul>
        {TAREFAS.map(t => {
          const l = tarefas.find(x => x.job === t.chave)
          const atraso = l && atrasoDaTarefa(l, t.limite, agora)
          const quando = l?.ultima_em ? `rodou às ${horaDe(l.ultima_em)} de ${diaDe(l.ultima_em)}` : 'ainda não rodou'
          return (
            <li key={t.chave} data-tarefa={t.chave}>
              <span>{t.nome}</span>
              {atraso ? <span className="sistema-selo" data-tom="perigo">sem dar certo há {haQuantoTempo(atraso, agora)}</span>
                : <span className="suporte-texto-fraco">{quando}{l?.ok === false && ', com falha'}</span>}
            </li>
          )
        })}
      </ul>
    </details>
  )
}
