/**
 * A marca "Menor" no bloco da agenda (decisão 2 do Heitor, 2026-11-05): a
 * menor de idade é atendida com o responsável. O selo é uma palavra, com o
 * responsável (ou a falta dele) no `title`; o bloco que tem altura diz a linha
 * dele à vista (`LinhaDoResponsavel` — CL-06; A5 da 58ª, decisão do Claude, 01/12).
 */
export interface MenorDoAgendamento {
  /** "Responsável: Marta Lima (Mãe) · (71) 98888-7777", ou nulo sem responsável no cadastro. */
  responsavel: string | null
}

/** O responsável da menor, ou a falta dele: o texto do selo, da linha e da dica do bloco. */
export function textoDoResponsavel(menor: MenorDoAgendamento): string {
  return menor.responsavel ?? 'Menor de idade, sem responsável legal no cadastro'
}

export function SeloDoMenor({ menor }: { menor?: MenorDoAgendamento | null }) {
  if (!menor) return null
  const dica = textoDoResponsavel(menor)
  return (
    <span data-menor title={dica} aria-label={`Menor de idade. ${dica}`} style={{
      flexShrink: 0, fontSize: 'var(--text-overline)', fontWeight: 'var(--weight-bold)',
      color: menor.responsavel ? 'var(--brand)' : 'var(--warning)',
    }}>
      Menor
    </span>
  )
}

/** A linha do responsável (ou da falta dele) no bloco da grade que tem altura para ela. */
export function LinhaDoResponsavel({ menor }: { menor?: MenorDoAgendamento | null }) {
  if (!menor) return null
  return (
    <div data-responsavel-do-bloco style={{
      fontSize: 'var(--text-overline)', lineHeight: 1.25, marginTop: 1,
      color: menor.responsavel ? 'var(--text-muted)' : 'var(--warning)',
      overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
    }}>
      {textoDoResponsavel(menor)}
    </div>
  )
}
