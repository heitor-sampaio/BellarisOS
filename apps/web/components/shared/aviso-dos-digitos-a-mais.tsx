/**
 * O telefone digitado com mais dígitos do que a máscara guarda (A16 da 18ª; A2
 * da 64ª; princípio 3): `maskTelefoneDigitando` corta em 11, e o campo diz o
 * que ficou. Só avisa; não recusa. O mesmo texto do cadastro rápido da agenda.
 */
export function AvisoDosDigitosAMais({ ficou }: { ficou: string }) {
  return (
    <span data-telefone-com-digitos-a-mais role="status" style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
      Número com dígitos a mais: confira. Ficou {ficou}.
    </span>
  )
}
