import type { Leitura } from '@/lib/uso/resumo'

/** O selo da leitura: o que pede atenção em destaque, o resto apagado. */
const TOM: Partial<Record<Leitura, string>> = {
  'Poucas abrem': 'aviso', 'Poucas usam': 'aviso', 'Abrem e não usam': 'perigo', 'Usam e não voltam': 'perigo', 'Em uso': 'bom',
}
export function LeituraDoUso({ leitura }: { leitura: Leitura }) {
  return <span className="sistema-selo" data-tom={TOM[leitura] ?? 'neutro'}>{leitura}</span>
}
