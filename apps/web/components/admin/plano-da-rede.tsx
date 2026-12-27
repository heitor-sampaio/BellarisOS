import { Check, Minus } from 'lucide-react'
import { FUNCIONALIDADES, LIMITES, type RecursosDoPlano } from '@estetica-os/nucleo/lib/planos/recursos'
import { oQueSemPlanoLibera } from '@/lib/redes/texto-do-plano'
import { Dica } from '@/components/shared/dica'
import { ForaDoApp } from '@/components/shared/fora-do-app'

/**
 * O que o plano da rede inclui, do lado da CLÍNICA (Configurações →
 * Assinatura): cada funcionalidade do catálogo, dentro ou fora, e o uso de
 * cada limite ("2 de 3"). Sem plano, tudo liberado; o Copilot, só
 * no teste grátis (27/12) ou com plano (J-7: ele custa por uso). Mudar de plano é com o
 * BellarisOS — a tela não oferece nada além de mostrar. Pelo app, nem a dica
 * de como ampliar (o Heitor, 2026-12-03: "pelo app, não dá pra contrar
 * adicional e nem mudar plano, apenas pela versão desktop").
 */
export function PlanoDaRede({ recursos, uso, extras = { whatsapp: 0, copilot: false }, planStatus = null, noApp = false }: {
  /** O que a rede usa DE FATO: o retrato do plano mais os adicionais (recursosEfetivos). */
  recursos: RecursosDoPlano | null
  uso: Record<'unidades' | 'membros' | 'whatsapp', number>
  /** O que veio de adicional: para dizer "1 do plano + 2 adicionais" e "contratado à parte". */
  extras?: { whatsapp: number; copilot: boolean }
  /** A situação da assinatura: sem plano, o teste grátis se diz como tal. */
  planStatus?: string | null
  /** O servidor viu a marca do app no pedido (`pedidoVemDoApp`). */
  noApp?: boolean
}) {
  const grupos = [...new Set(FUNCIONALIDADES.map(f => f.grupo))]
  return (
    <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* O "como ampliar" mora na dica do título (2026-11-16 — era uma linha fixa no pé). */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        <p className="overline">O que o seu plano inclui</p>
        {recursos !== null && (
          <ForaDoApp noApp={noApp}>
            <Dica rotulo="Como ampliar o plano">
              Para incluir uma funcionalidade ou ampliar um limite, fale com o BellarisOS pela Ajuda.
            </Dica>
          </ForaDoApp>
        )}
      </div>
      {recursos === null ? (
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
          <ForaDoApp noApp={noApp} senao={oQueSemPlanoLibera(planStatus, true)}>{oQueSemPlanoLibera(planStatus)}</ForaDoApp>
        </p>
      ) : (
        <>
          <ul className="plano-da-rede-limites">
            {LIMITES.map(l => {
              const limite = recursos.limites[l.chave]
              return (
                <li key={l.chave}>
                  {limite === null ? `${l.rotulo}: ${uso[l.chave]} · ilimitado` : `${l.rotulo}: ${uso[l.chave]} de ${limite}`}
                  {l.chave === 'whatsapp' && limite !== null && extras.whatsapp > 0 && (
                    <span className="plano-da-rede-estado"> ({limite - extras.whatsapp} do plano + {extras.whatsapp} {extras.whatsapp === 1 ? 'adicional' : 'adicionais'})</span>
                  )}
                </li>
              )
            })}
          </ul>
          <div className="plano-da-rede-grupos">
            {grupos.map(g => (
              <div key={g}>
                <p className="overline" style={{ marginBottom: 6 }}>{g}</p>
                <ul className="plano-da-rede-lista">
                  {FUNCIONALIDADES.filter(f => f.grupo === g).map(f => {
                    const dentro = recursos.funcionalidades.includes(f.chave)
                    return (
                      <li key={f.chave} data-dentro={dentro}>
                        {dentro ? <Check size={14} aria-hidden /> : <Minus size={14} aria-hidden />}
                        <span>{f.rotulo}</span>
                        <span className="plano-da-rede-estado">
                          {!dentro ? 'Fora do plano'
                            : f.chave === 'copilot' && extras.copilot ? 'Contratado à parte'
                            : 'emBreve' in f && f.emBreve ? 'Incluído · em breve' : 'Incluído'}
                        </span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
