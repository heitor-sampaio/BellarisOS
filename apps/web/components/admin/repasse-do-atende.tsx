'use client'

import type { PendenciasDoMembro } from '@/lib/equipe/repasse'
import { useState } from 'react'
import { CANCELAR, LinhaDoAgendamento, motivoDeNaoRepassar } from '@/components/admin/desativar-membro'
import { Dica } from '@/components/shared/dica'

/**
 * Desmarcar uma unidade no "Atende" com agendamentos em aberto ali (D3 da 9ª
 * simulação, 2026-11-07; decidido pelo princípio 3): a Priscila passou a
 * atender só na Menino Deus, e os dela na Moinhos sumiram da grade sem aviso.
 * A janela de editar mostra o que fica, com o MESMO repasse do Desativar (H6):
 * para quem atende ali e está livre, um a um ou todos, ou cancelar — ou deixar
 * com ela (a grade da unidade mantém a coluna enquanto houver agendamento).
 */
export function RepasseDoAtende({ dados, escolhas, aoEscolher }: {
  dados: PendenciasDoMembro & { unidades: string }
  escolhas: Record<string, string>
  aoEscolher: (e: Record<string, string>) => void
}) {
  const texto = { fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', lineHeight: 1.5 } as const
  const linha = { display: 'flex', flexDirection: 'column', gap: 6, padding: '10px 0', borderTop: '1px solid var(--border)' } as const
  const n = dados.agendamentos.length
  // R106 (o Heitor, 11/12: "A linha que fica diz o motivo, como a regra"): o "Todos para" diz, na linha que não foi
  // para a pessoa escolhida, por quê (AG-67) — como o Desativar. Escolher de novo na linha tira o aviso dela.
  const [avisos, setAvisos] = useState<Record<string, string>>({})

  function todosPara(pessoa: string) {
    const e: Record<string, string> = {}
    const motivos: Record<string, string> = {}
    const nomeDela = dados.quemAtende.find(p => p.id === pessoa)?.nome ?? ''
    for (const a of dados.agendamentos) {
      if (pessoa === CANCELAR) e[a.id] = CANCELAR
      else if (!pessoa || a.livres.some(p => p.id === pessoa)) e[a.id] = pessoa || (escolhas[a.id] ?? '')
      else {
        e[a.id] = escolhas[a.id] ?? ''
        motivos[a.id] = motivoDeNaoRepassar(a, pessoa, nomeDela)
      }
    }
    setAvisos(motivos)
    aoEscolher(e)
  }

  return (
    <section data-repasse-do-atende role="alert" style={{
      gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 8,
      background: 'var(--warning-soft)', borderRadius: 'var(--radius-field-token)', padding: '10px 12px',
    }}>
      <p style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)', color: 'var(--text)' }}>
        {dados.nome} tem {n} {n === 1 ? 'agendamento' : 'agendamentos'} em aberto em {dados.unidades}. Sem atender lá, quem
        fica com {n === 1 ? 'ele' : 'eles'}?{' '}
        {/* O "como fica" do que não se repassa mora na dica (2026-11-16). */}
        <span style={{ color: 'var(--text-muted)' }}>
          <Dica rotulo="O que acontece com o que ficar sem repasse">
            O que ficar com {dados.nome} continua na agenda de {dados.unidades}, na coluna dessa pessoa, até alguém remarcar ou trocar quem atende.
          </Dica>
        </span>
      </p>
      {!dados.podeRepassarAgendamentos ? (
        <p style={texto}>Seu cargo não repassa agendamentos (pede a Agenda em Gerenciar, de todos): eles ficam com {dados.nome}.</p>
      ) : (
        <>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 4, ...texto }}>
            Todos para
            <select className="filtro-select" defaultValue="" onChange={e => todosPara(e.target.value)}>
              <option value="">Escolher um a um</option>
              {dados.quemAtende.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              <option value={CANCELAR}>Cancelar todos</option>
            </select>
          </label>
          <div>
            {dados.agendamentos.map(a => (
              <LinhaDoAgendamento key={a.id} a={a} nome={dados.nome} valor={escolhas[a.id] ?? ''} aviso={avisos[a.id]} estilo={linha}
                deNovo="salve aqui de novo" onEscolher={v => {
                  setAvisos(av => { const sem = { ...av }; delete sem[a.id]; return sem })
                  aoEscolher({ ...escolhas, [a.id]: v })
                }} />
            ))}
          </div>
        </>
      )}
    </section>
  )
}

/** O repasse escolhido, no formato de `EntradaDoRepasse` (lib/equipe/repasse.ts). */
export function repasseDasEscolhas(escolhas: Record<string, string>) {
  return {
    agendamentos: Object.entries(escolhas).filter(([, p]) => p && p !== CANCELAR).map(([id, para]) => ({ id, para })),
    cancelar: Object.entries(escolhas).filter(([, p]) => p === CANCELAR).map(([id]) => id),
    oportunidades: [],
  }
}
