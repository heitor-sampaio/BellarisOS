'use client'

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { HORARIO_PADRAO, MEIA_NOITE, FIM_NO_CAMPO, periodoAoAbrirODia, type Horario, type Intervalo } from '@/lib/agenda/horario'
import { aoDesligarAs24Horas, comAPausa, diasQueValem, nomeDoCampoDoHorario, resumoDoEditorDeHorario } from '@/lib/unidades/horario-no-editor'
import { Dica } from '@/components/shared/dica'

/**
 * O horário de funcionamento (2026-10-21): da unidade (Configurações →
 * Unidades) e do profissional (Equipe). Uma linha por dia — fechado, ou um
 * período com pausa opcional. Vai ao servidor num campo oculto (JSON), que a
 * action confere (`normalizarHorario`); vazio = sem cadastro (a unidade usa o
 * padrão; o profissional segue a unidade).
 */

const DIAS: { chave: string; nome: string }[] = [
  { chave: '1', nome: 'Segunda' }, { chave: '2', nome: 'Terça' }, { chave: '3', nome: 'Quarta' },
  { chave: '4', nome: 'Quinta' }, { chave: '5', nome: 'Sexta' }, { chave: '6', nome: 'Sábado' }, { chave: '0', nome: 'Domingo' },
]

/** O dia inteiro: da meia-noite à meia-noite (o `24:00` que `normalizarHorario` aceita). */
const DIA_INTEIRO: Intervalo = { de: '00:00', ate: '24:00' }
const diaInteiro = (lista: Intervalo[]) => lista.length === 1 && lista[0]!.de === '00:00' && lista[0]!.ate === '24:00'

/**
 * A4 da 29ª (princípios 3 e 7): o campo de hora não aceita "24:00". O fim à
 * meia-noite aparece nele como 23:59, e a linha diz que é a meia-noite; ao
 * gravar, 23:59 no fim vira 24:00 (`normalizarHorario`) — um formato só.
 */
const noCampo = (ate: string) => (ate === MEIA_NOITE ? FIM_NO_CAMPO : ate)
const ehAMeiaNoite = (ate: string) => ate === MEIA_NOITE || ate === FIM_NO_CAMPO
/** O resumo "Fica assim" diz o fim à meia-noite como será gravado: 24:00. */
const comAMeiaNoite = (dias: Record<string, Intervalo[]>): Record<string, Intervalo[]> =>
  Object.fromEntries(Object.entries(dias).map(([k, l]) => [k, l.map(i => (ehAMeiaNoite(i.ate) ? { ...i, ate: MEIA_NOITE } : i))]))

/** O nome do campo de hora (Abre, Pausa, às, Fecha) ao lado dele, como o "às" de antes (A2 da 62ª). */
const nomeECampo = { display: 'flex', alignItems: 'center', gap: 6 } as const
const nomeDoCampo = { fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)', color: 'var(--text-muted)' } as const

const copiar = (h: Horario): Record<string, Intervalo[]> =>
  Object.fromEntries(DIAS.map(d => [d.chave, (h.dias[d.chave] ?? []).map(i => ({ ...i }))]))

export function EditorDeHorario({ nome, valor, seguir, base, dentroDe = null }: {
  /** O nome do campo oculto (o que a action lê). */
  nome:    string
  valor:   Horario | null
  /** Oferece "segue o horário da unidade" (o profissional): marcado = sem cadastro próprio. */
  seguir?: string
  /**
   * De onde parte quem ainda não tem horário próprio (J-9): o da unidade do
   * membro (`horarioDeQuemDeixaDeSeguir`). Sem ele, o padrão comercial.
   */
  base?:   Horario | null
  /**
   * O horário da unidade em que o próprio vale (quem é de uma unidade só): o
   * "Fica assim" diz o cruzamento, o que vale de fato (`diasQueValem`, AG-10).
   */
  dentroDe?: Horario | null
}) {
  const [segue, setSegue] = useState(!!seguir && !valor)
  const [dias, setDias]   = useState<Record<string, Intervalo[]>>(() => copiar(valor ?? base ?? HORARIO_PADRAO))
  // Até alguém mexer num dia, o horário próprio acompanha a base (a unidade
  // pode ter mudado no formulário enquanto "segue" estava marcado).
  const [mexeu, setMexeu] = useState(false)
  // A1 da 12ª: o "Aberta 24 horas" ligado por engano se desfaz com um toque —
  // volta o horário de antes do atalho (não 7 × "Escolher o horário").
  const [antesDas24, setAntesDas24] = useState<Record<string, Intervalo[]> | null>(null)
  const todosInteiros = DIAS.every(d => diaInteiro(dias[d.chave] ?? []))

  const mudar = (dia: string, lista: Intervalo[]) => { setMexeu(true); setAntesDas24(null); setDias(prev => ({ ...prev, [dia]: lista })) }
  const rotulo = { fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)' } as const

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <input type="hidden" name={nome} value={segue ? '' : JSON.stringify({ dias })} />

      {seguir && (
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text)', cursor: 'pointer' }}>
          <input type="checkbox" checked={segue} onChange={e => {
            setSegue(e.target.checked)
            if (!e.target.checked && !valor && !mexeu) setDias(copiar(base ?? HORARIO_PADRAO))
          }} />
          {seguir}
        </label>
      )}

      {/* A2 da 9ª: a clínica 24 h preenchia 14 campos — ajusta a segunda e repete (o domingo também).
          A11 da 11ª: e o atalho direto, "24 horas, todos os dias" (00:00 à meia-noite). */}
      {!segue && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
          <button type="button" className="btn-ghost" data-repetir-horario
            style={{ fontSize: 'var(--text-xs-sz)' }}
            disabled={!(dias['1'] ?? []).length}
            onClick={() => { const seg = dias['1'] ?? []; setMexeu(true); setAntesDas24(null); setDias(Object.fromEntries(DIAS.map(d => [d.chave, seg.map(i => ({ ...i }))]))) }}>
            Repetir o horário de segunda em todos os dias (domingo incluído)
          </button>
          <button type="button" className="btn-ghost" data-aberta-24-horas
            aria-pressed={todosInteiros}
            style={{ fontSize: 'var(--text-xs-sz)', ...(todosInteiros ? { color: 'var(--brand)', background: 'var(--brand-soft)' } : {}) }}
            onClick={() => {
              setMexeu(true)
              if (todosInteiros) {
                // Desfaz: o horário de antes do atalho; se ele já veio 24 h, todos os dias saem
                // das 24 h (A24 da 34ª: a base da unidade 24 h devolvia as 24 h, e nada mudava).
                setDias(antesDas24 ?? aoDesligarAs24Horas(base))
                setAntesDas24(null)
                return
              }
              setAntesDas24(dias)
              setDias(Object.fromEntries(DIAS.map(d => [d.chave, [{ ...DIA_INTEIRO }]])))
            }}>
            Aberta 24 horas, todos os dias
          </button>
          {todosInteiros && (
            <span data-desfazer-24-horas style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', alignSelf: 'center', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>Ligado.</span>
              {/* A legenda de uso mora na dica (2026-11-16). */}
              <Dica rotulo="Como desfazer as 24 horas">Toque de novo para voltar ao horário de antes.</Dica>
            </span>
          )}
        </div>
      )}

      {!segue && DIAS.map(({ chave, nome: nomeDoDia }) => {
        const lista = dias[chave] ?? []
        const aberto = lista.length > 0
        return (
          <div key={chave} data-dia={chave} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minHeight: 'var(--altura-controle)' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, width: 120, cursor: 'pointer', ...rotulo }}>
              <input type="checkbox" checked={aberto} aria-label={`${nomeDoDia} abre`}
                onChange={e => mudar(chave, e.target.checked ? periodoAoAbrirODia(base, chave) : [])} />
              {nomeDoDia}
            </label>
            {!aberto && <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)' }}>Fechado</span>}
            {/* O dia inteiro (00:00 à meia-noite): o campo de hora não mostra "24:00", então a linha diz. */}
            {diaInteiro(lista) && (
              <span data-dia-inteiro style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
                24 horas
                <button type="button" className="btn-ghost" style={{ fontSize: 'var(--text-xs-sz)' }}
                  aria-label={`Escolher o horário de ${nomeDoDia}`}
                  onClick={() => mudar(chave, periodoAoAbrirODia(base, chave, { semDiaInteiro: true }))}>
                  Escolher o horário
                </button>
              </span>
            )}
            {/* A2 da 62ª (AG-01, princípio 7): cada campo com o seu nome, na ordem do dia —
                "Abre 07:00 · Pausa 12:00 às 13:00 · Fecha 22:00". Eram dois períodos sem nome
                ("07:00 às 12:00 e 13:00 às 22:00"), e a pausa foi escrita no lugar do fechamento.
                O que se grava continua os períodos (nomeDoCampoDoHorario). */}
            {!diaInteiro(lista) && lista.length > 0 && (() => {
              const campoDe = (n: number) => {
                const i = lista[n]!
                const c = nomeDoCampoDoHorario(nomeDoDia, n, lista.length, 'de')
                return (
                  <label style={nomeECampo}>
                    <span style={nomeDoCampo}>{c.nome}</span>
                    <input type="time" className="field" style={{ width: 110 }} value={i.de} aria-label={c.rotulo}
                      onChange={e => mudar(chave, lista.map((x, k) => k === n ? { ...x, de: e.target.value } : x))} />
                  </label>
                )
              }
              const campoAte = (n: number) => {
                const i = lista[n]!
                const c = nomeDoCampoDoHorario(nomeDoDia, n, lista.length, 'ate')
                return (
                  <>
                    <label style={nomeECampo}>
                      <span style={nomeDoCampo}>{c.nome}</span>
                      <input type="time" className="field" style={{ width: 110 }} value={noCampo(i.ate)} aria-label={c.rotulo}
                        onChange={e => mudar(chave, lista.map((x, k) => k === n ? { ...x, ate: e.target.value } : x))} />
                    </label>
                    {ehAMeiaNoite(i.ate) && (
                      <span data-ate-a-meia-noite style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>meia-noite (24:00)</span>
                    )}
                  </>
                )
              }
              return (
                <>
                  {campoDe(0)}
                  {lista.slice(1).map((_, k) => (
                    <span key={k} data-pausa-do-dia style={nomeECampo}>
                      {campoAte(k)}
                      {campoDe(k + 1)}
                    </span>
                  ))}
                  {campoAte(lista.length - 1)}
                  {/* O X tira o período depois da pausa (A7 da 5ª simulação): era "Tirar a pausa",
                      que juntava os dois — a profissional de 07–12 e 18–22 ficava 07–22. */}
                  {lista.slice(1).map((i, k) => (
                    <button key={k} type="button" className="btn-ghost" aria-label={`Tirar o período das ${i.de} às ${i.ate} de ${nomeDoDia}`}
                      title={`Tirar o período das ${i.de} às ${i.ate}`} style={{ padding: '4px 6px' }}
                      onClick={() => mudar(chave, lista.filter((_, j) => j !== k + 1))}>
                      <X size={13} />
                    </button>
                  ))}
                </>
              )
            })()}
            {lista.length === 2 && (
              <button type="button" className="btn-ghost" aria-label={`Juntar os períodos de ${nomeDoDia}`}
                style={{ fontSize: 'var(--text-xs-sz)' }}
                onClick={() => mudar(chave, [{ de: lista[0]!.de, ate: lista[1]!.ate }])}>
                Sem pausa
              </button>
            )}
            {/* A6 da 55ª (AG-64): também no dia de 24 horas, que segue da meia-noite à meia-noite. */}
            {aberto && lista.length === 1 && (
              <button type="button" className="btn-ghost" style={{ gap: 4, fontSize: 'var(--text-xs-sz)' }}
                onClick={() => mudar(chave, comAPausa(lista))}>
                <Plus size={12} /> Pausa
              </button>
            )}
          </div>
        )
      })}

      {/* A25 da 19ª (princípio 3): o horário em texto, à vista antes de salvar — o "Repetir"
          abre o domingo, e quem repetiu achava que ele seguia fechado. */}
      {!segue && (
        <p data-resumo-do-horario aria-live="polite" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 'var(--weight-semibold)' }}>
          {resumoDoEditorDeHorario(diasQueValem(comAMeiaNoite(dias), dentroDe))}
        </p>
      )}
    </div>
  )
}
