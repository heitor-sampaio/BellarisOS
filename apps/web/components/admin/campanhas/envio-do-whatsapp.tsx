'use client'

import { useState, useTransition } from 'react'
import { formatDia } from '@estetica-os/utils'
import { cancelarEnvio, continuarEnvio, pausarEnvio, reenviarFalhas } from '@/actions/campanha-whatsapp'
import type { Rodada, MotivoDaEspera } from '@/lib/campanhas/rodada'
import type { ResultadoDaRodada } from '@/lib/metrics/campanhas'
import type { PaginaDeDestinatarios } from '@/lib/campanhas/destinatarios'
import type { FalhasDaRodada } from '@/lib/campanhas/reenvio'
import type { OpcoesDoWhatsapp } from '@/lib/campanhas/opcoes'
import type { SituacaoDaRodada } from '@/lib/campanhas/tipos'
import { contarMotivo, MOTIVOS } from '@/lib/campanhas/rotulos'
import { formatarPreco } from '@/lib/whatsapp/cobranca'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { useFuso } from '@/components/shared/fuso'
import { DestinatariosDoEnvio } from './destinatarios'
import { EditarEnvio } from './editar-envio'

const SITUACAO: Record<SituacaoDaRodada, { nome: string; cor: string }> = {
  NA_FILA:   { nome: 'Na fila',   cor: 'var(--text-muted)' },
  ENVIANDO:  { nome: 'Enviando',  cor: 'var(--success)' },
  PAUSADA:   { nome: 'Pausado',   cor: 'var(--warning)' },
  CONCLUIDA: { nome: 'Concluído', cor: 'var(--info)' },
  CANCELADA: { nome: 'Cancelado', cor: 'var(--text-muted)' },
}
const ESPERA: Record<MotivoDaEspera, string> = {
  horario:        'Fora do horário.',
  maximo_do_dia:  'Máximo do dia atingido.',
  limite_da_meta: 'Limite da Meta atingido.',
  velocidade:     'A Meta pediu para enviar mais devagar.',
  rede_bloqueada: 'O acesso da rede está bloqueado.',
}
const n = (x: number) => x.toLocaleString('pt-BR')
const texto = { fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' } as const

/** Um envio da campanha por WhatsApp: o andamento, os comandos, o resultado e quem está nele. */
export function EnvioDoWhatsapp({ rodada, resultado: r, primeira, reenvio, opcoes, podeMexer }: {
  rodada: Rodada
  resultado: ResultadoDaRodada
  primeira: PaginaDeDestinatarios
  /** Só no terminado, para quem mexe. */
  reenvio: { quantas: number; ficam: FalhasDaRodada['ficam'] } | null
  /** Só no pausado, para quem mexe. */
  opcoes: OpcoesDoWhatsapp | null
  podeMexer: boolean
}) {
  const fuso = useFuso()
  const [erro, setErro] = useState<string | null>(null)
  const [editando, setEditando] = useState(false)
  const [indo, startTransition] = useTransition()
  const fazer = (acao: () => Promise<{ error?: string }>) => startTransition(async () => {
    const x = await acao().catch(() => ({ error: 'Não consegui agora. Tente de novo.' }))
    setErro(x.error ?? null)
  })
  const andando = rodada.situacao === 'NA_FILA' || rodada.situacao === 'ENVIANDO'
  const pausado = rodada.situacao === 'PAUSADA'
  const quando = (d: string) => formatarNoFuso(d, "dd/MM 'às' HH:mm", fuso)

  const naLista = r.total - r.puladas
  const feitas = naLista - r.faltam - r.canceladas
  const contas: [string, number][] = [
    ['Enviadas', r.enviadas], ['Entregues', r.entregues], ['Lidas', r.lidas], ['Responderam', r.respondidas], ['Pediram para sair', r.sairam],
    ['Falharam', r.falharam], ['Não recebem', r.puladas], ['Faltam', r.faltam],
    ...(r.incertas ? [['Sem confirmação', r.incertas] as [string, number]] : []),
    ...(r.canceladas ? [['Canceladas', r.canceladas] as [string, number]] : []),
  ]
  const f = reenvio?.ficam
  const ficam = f ? [
    f.semWhatsapp && `${n(f.semWhatsapp)} sem WhatsApp`,
    f.seguradas && `${n(f.seguradas)} que a Meta segurou há menos de 24 horas`,
    f.sairam && `${n(f.sairam)} que não ${f.sairam === 1 ? 'recebe' : 'recebem'} mais`,
  ].filter(Boolean) : []

  return (
    <section className="card" data-envio={rodada.situacao} style={{ padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>
            {`Envio por WhatsApp de ${formatDia(rodada.dia)}`}
          </h2>
          <p style={{ ...texto, fontWeight: 'var(--weight-bold)' }}>
            <span style={{ color: SITUACAO[rodada.situacao].cor }}>{SITUACAO[rodada.situacao].nome}</span>
            {` · ${n(feitas)} de ${n(naLista)}`}
          </p>
          {andando && rodada.espera_motivo && rodada.espera_ate && (
            <p style={texto}>{`${ESPERA[rodada.espera_motivo]} Continua em ${quando(rodada.espera_ate)}.`}</p>
          )}
          {r.termina && <p style={texto}>{`Termina por volta de ${quando(r.termina)}`}</p>}
          {pausado && rodada.motivo && <p role="status" style={{ ...texto, color: 'var(--warning)', fontWeight: 'var(--weight-bold)' }}>{rodada.motivo}</p>}
        </div>
        {podeMexer && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {andando && <button type="button" className="btn-secondary" disabled={indo} onClick={() => fazer(() => pausarEnvio(rodada.id))}>Pausar envio</button>}
            {pausado && <button type="button" className="btn-primary" disabled={indo} onClick={() => fazer(() => continuarEnvio(rodada.id))}>Continuar envio</button>}
            {pausado && opcoes && <button type="button" className="btn-secondary" disabled={indo} onClick={() => setEditando(true)}>Editar envio</button>}
            {(andando || pausado) && (
              <button type="button" className="btn-ghost" disabled={indo} onClick={() => {
                if (confirm(`Cancelar o envio? ${r.faltam === 1 ? '1 cliente que falta não recebe' : `${n(r.faltam)} clientes que faltam não recebem`}, e não dá para voltar.`)) fazer(() => cancelarEnvio(rodada.id))
              }}>Cancelar envio</button>
            )}
            {!!reenvio?.quantas && <button type="button" className="btn-secondary" disabled={indo} onClick={() => fazer(() => reenviarFalhas(rodada.id))}>{`Enviar de novo para ${n(reenvio.quantas)}`}</button>}
          </div>
        )}
      </div>
      {erro && <p role="alert" style={{ color: 'var(--danger)', fontWeight: 700 }}>{erro}</p>}
      {ficam.length > 0 && <p style={texto}>{`Ficam de fora: ${ficam.join(', ')}.`}</p>}

      <dl style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(max(110px, 20%), 1fr))', gap: '14px 16px', margin: 0 }}>
        {contas.map(([nome, valor]) => (
          <div key={nome}>
            <dt className="overline" style={{ color: 'var(--text-muted)' }}>{nome}</dt>
            <dd style={{ margin: 0, fontSize: 'var(--text-name)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>{n(valor)}</dd>
          </div>
        ))}
      </dl>
      {r.puladas > 0 && <p style={texto}>{`Não recebem: ${MOTIVOS.flatMap(m => r.puladasPor[m] ? [contarMotivo(m, r.puladasPor[m])] : []).join(', ')}.`}</p>}
      {r.custo !== null && <p style={texto}>{`Custo estimado na Meta: ${formatarPreco(r.custo)}`}</p>}

      <DestinatariosDoEnvio rodadaId={rodada.id} primeira={primeira} />
      {editando && opcoes && <EditarEnvio rodada={rodada} opcoes={opcoes} onFechar={() => setEditando(false)} />}
    </section>
  )
}
