import type { CSSProperties } from 'react'
import { Lock } from 'lucide-react'
import { CONFIG_DA_REDE } from '@/lib/configuracao-da-rede'

/**
 * O aviso da configuração da REDE TODA a quem não é a Admin da rede (CU-01 e
 * CU-03; o Heitor, 18/11: "Configuração da rede toda só pela conta admin"):
 * "Esta configuração é só da Admin da rede." e "Quem muda: …", pelo nome das
 * Admins ativas. Um só, para as abas de Configurações, as Automações e as
 * Notificações (D5 da 55ª: as duas telas não diziam quem muda).
 *
 * Sem hook nem estado: serve à página do servidor e à lista do navegador.
 */
export function AvisoDaConfigDaRede({ texto = CONFIG_DA_REDE, quemMuda, style }: {
  texto?: string
  /** As Admins da rede ativas (`adminsAtivasDaRede`). */
  quemMuda: readonly string[]
  style?: CSSProperties
}) {
  const nomes = quemMuda.length <= 1 ? quemMuda.join('') : `${quemMuda.slice(0, -1).join(', ')} e ${quemMuda[quemMuda.length - 1]}`
  return (
    <div className="card" data-config-da-rede style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '14px 18px', ...style }}>
      <Lock size={15} aria-hidden style={{ color: 'var(--text-faint)', flexShrink: 0, marginTop: 2 }} />
      <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', lineHeight: 'var(--leading-snug)' }}>
        {texto}
        {nomes && <> <span data-quem-muda>Quem muda: {nomes}.</span></>}
      </p>
    </div>
  )
}
