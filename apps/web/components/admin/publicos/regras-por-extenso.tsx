import type { Juncao } from '@/lib/publicos/tipos'

/** As regras de um público, uma por linha, com o E ou o OU entre elas. */
export function RegrasPorExtenso({ frases, juncao }: { frases: readonly string[]; juncao: Juncao }) {
  return (
    <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
      {frases.map((f, i) => (
        <li key={i} style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text)', lineHeight: 1.5, overflowWrap: 'anywhere' }}>
          {i > 0 && <span style={{ color: 'var(--text-muted)', fontWeight: 'var(--weight-bold)' }}>{juncao} </span>}
          {f}
        </li>
      ))}
    </ul>
  )
}
