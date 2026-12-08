import Link from 'next/link'
import { AlertTriangle, ChevronRight } from 'lucide-react'
import { quandoDoAbertoDeAntes, destinoDoAbertoDeAntes } from '@/lib/agenda/abertos-de-antes-na-tela'
import { Dica } from '@/components/shared/dica'
import type { AbertoDeAntes, GrupoDeAbertos } from '@/lib/metrics/abertos-de-antes'

/**
 * O aviso dos atendimentos de dias anteriores ainda abertos (J-32), na agenda
 * e no dashboard da unidade, em dois grupos (agenda-03, 2026-11-02): os que a
 * cliente CHEGOU (ou começaram) e nada foi fechado, e os agendados que
 * passaram SEM CHEGADA — "marcar falta ou concluir?". Cada linha leva à tela
 * do atendimento. Os números vêm de lib/metrics (ind-02). Só no portal da
 * unidade e no dashboard da rede (H3), com a unidade de cada linha.
 *
 * D1 da 71ª: a hora sai no relógio da unidade do agendamento e, quando não é
 * o da tela, diz qual. A1 da 71ª: quem tem a Agenda sem o Atendimento abre o
 * agendamento na agenda (a janela dele), não a tela do atendimento.
 */
export function AbertosDeAntes({ base, abertos, semChegada, mostrarUnidade = false, relogioDaTela, abreNaAgenda = false }: {
  /** Onde abre o atendimento: `/<slug>/agenda` na unidade, `/admin/agenda` na rede (H3). */
  base: string
  abertos: GrupoDeAbertos; semChegada: GrupoDeAbertos
  /** No dashboard da rede com mais de uma unidade, cada linha diz a dela. */
  mostrarUnidade?: boolean
  /** O relógio que a tela já diz (a `NotaDoFuso` da unidade); sem ele, o de Brasília. */
  relogioDaTela?: string
  /** Sem o Atendimento em Ver: a linha abre o agendamento na agenda. */
  abreNaAgenda?: boolean
}) {
  if (!abertos.total && !semChegada.total) return null
  return (
    <section data-abertos-de-antes role="status" style={{
      background: 'var(--warning-soft)', borderRadius: 'var(--radius-card-token)', padding: '14px 18px',
      display: 'flex', flexDirection: 'column', gap: 12,
    }}>
      {abertos.total > 0 && (
        <Grupo base={base} mostrarUnidade={mostrarUnidade} relogioDaTela={relogioDaTela} abreNaAgenda={abreNaAgenda} grupo={abertos} chave="abertos"
          titulo={abertos.total === 1 ? 'atendimento de dias anteriores ainda aberto' : 'atendimentos de dias anteriores ainda abertos'}
          acao="Abra para concluir ou registrar o que houve."
          porque="O check-in foi feito (ou o atendimento começou) e nada foi fechado." />
      )}
      {semChegada.total > 0 && (
        <Grupo base={base} mostrarUnidade={mostrarUnidade} relogioDaTela={relogioDaTela} abreNaAgenda={abreNaAgenda} grupo={semChegada} chave="sem-chegada"
          titulo={semChegada.total === 1 ? 'agendamento de dias anteriores passou sem check-in' : 'agendamentos de dias anteriores passaram sem check-in'}
          acao="Abra cada um: marcar falta ou concluir?"
          porque="Ninguém fez o check-in. A falta não registrada distorce a agenda e os números." />
      )}
    </section>
  )
}

function Grupo({ base, mostrarUnidade, relogioDaTela, abreNaAgenda, grupo, chave, titulo, acao, porque }: {
  base: string; mostrarUnidade: boolean; relogioDaTela?: string; abreNaAgenda: boolean; grupo: GrupoDeAbertos; chave: 'abertos' | 'sem-chegada'; titulo: string
  /** O pedido de ação: fica à vista (o aviso trava o dia). */
  acao: string
  /** O porquê: mora na dica do título (2026-11-16, "A explicação mora na dica"). */
  porque: string
}) {
  const naRede = base.startsWith('/admin/')
  const rotulo = (s: AbertoDeAntes['status']) =>
    s === 'ARRIVED' ? 'Check-in' : s === 'IN_PROGRESS' ? 'Em atendimento' : s === 'CONFIRMED' ? 'Confirmado' : 'Agendado'
  return (
    <div data-grupo={chave} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-extrabold)', color: 'var(--warning)' }}>
        <AlertTriangle size={15} aria-hidden style={{ flexShrink: 0 }} />
        <span>{grupo.total} {titulo}</span>
        <Dica rotulo={chave === 'abertos' ? 'Sobre os atendimentos abertos' : 'Sobre os agendamentos sem check-in'}>{porque}</Dica>
      </p>
      <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)' }}>{acao}</p>
      <ul style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        {grupo.itens.map(a => (
          <li key={a.id}>
            <Link href={destinoDoAbertoDeAntes(base, a, { abreNaAgenda, naRede })} style={{
              display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', borderRadius: 'var(--radius-field-token)',
              background: 'var(--surface)', textDecoration: 'none', color: 'var(--text)', fontSize: 'var(--text-sm-sz)',
            }}>
              <strong style={{ flexShrink: 0 }}>{quandoDoAbertoDeAntes(a, relogioDaTela)}</strong>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.clientName}</span>
              <span style={{ color: 'var(--text-muted)', fontSize: 'var(--text-xs-sz)', whiteSpace: 'nowrap' }}>
                · {rotulo(a.status)} · {a.professionalName}{mostrarUnidade ? ` · ${a.branchName}` : ''}
              </span>
              <ChevronRight size={14} aria-hidden style={{ marginLeft: 'auto', color: 'var(--text-faint)', flexShrink: 0 }} />
            </Link>
          </li>
        ))}
      </ul>
      {grupo.total > grupo.itens.length && (
        <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)' }}>e mais {grupo.total - grupo.itens.length}.</p>
      )}
    </div>
  )
}
