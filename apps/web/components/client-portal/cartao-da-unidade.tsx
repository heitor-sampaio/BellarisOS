import { Clock3, MapPin, MessageCircle, Phone } from 'lucide-react'
import type { AUnidade } from '@/lib/clientes/a-unidade'
import { NotaDoFuso } from '@/components/shared/fuso'

/**
 * O cartão "A clínica" do app (J-66): a unidade do endereço — onde fica,
 * como falar com ela e quando abre. Sem dado nenhum cadastrado, não aparece.
 */
export function CartaoDaUnidade({ unidade }: { unidade: AUnidade }) {
  if (!unidade.endereco && !unidade.telefone && !unidade.horario.length) return null
  const linha = { display: 'flex', alignItems: 'flex-start', gap: 8, fontSize: 'var(--text-sm-sz)', color: 'var(--text-soft)', lineHeight: 1.5 } as const
  return (
    <section data-a-unidade aria-label="A unidade">
      <p style={{
        fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)',
        letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 10,
      }}>
        A unidade
      </p>
      <div className="card" style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p style={{ fontWeight: 800, color: 'var(--text)', fontSize: 'var(--text-base-sz)', overflowWrap: 'anywhere' }}>{unidade.nome}</p>
        {unidade.endereco && (
          <p style={linha}>
            <MapPin size={15} color="var(--brand)" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{unidade.endereco}</span>
          </p>
        )}
        {unidade.telefone && (
          <p style={linha}>
            <Phone size={15} color="var(--brand)" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            <span>{unidade.telefone}</span>
          </p>
        )}
        {unidade.horario.length > 0 && (
          <div style={linha}>
            <Clock3 size={15} color="var(--brand)" aria-hidden="true" style={{ flexShrink: 0, marginTop: 2 }} />
            {/* A1 da 65ª (FU-04): o horário é o do relógio da unidade, e fora de Brasília a tela diz qual. */}
            <div>{unidade.horario.map(h => <p key={h}>{h}</p>)}<NotaDoFuso /></div>
          </div>
        )}
        {(unidade.whatsapp || unidade.ligar) && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 2 }}>
            {unidade.whatsapp && (
              <a href={unidade.whatsapp} target="_blank" rel="noopener noreferrer" className="btn-primary" style={{ flex: 1, justifyContent: 'center' }}>
                <MessageCircle size={14} aria-hidden="true" /> WhatsApp
              </a>
            )}
            {unidade.ligar && (
              <a href={unidade.ligar} className="btn-secondary" style={{ flex: 1, justifyContent: 'center' }}>
                <Phone size={14} aria-hidden="true" /> Ligar
              </a>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
