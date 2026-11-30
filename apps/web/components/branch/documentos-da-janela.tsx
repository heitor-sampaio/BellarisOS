'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { FileCheck, FileText, PenLine } from 'lucide-react'
import { rotaNoPortal } from '@/lib/rotas'
import { documentosDaJanela } from '@/actions/documentos-da-janela'
import type { DocumentoDaJanela } from '@/lib/documentos/na-janela'
import { EnviarLinkDeAssinatura } from '@/components/shared/enviar-link-de-assinatura'
import { DefinirPagamento } from '@/components/shared/definir-pagamento'
import { useSinais } from '@/components/shared/realtime-refresher'

/**
 * Os termos e contratos do agendamento na janela da agenda (A34 da 6ª
 * simulação): o título, a situação e se bloqueia o início — a recepção vê antes
 * de iniciar se falta a assinatura. Sem documento, não mostra nada.
 */
export function DocumentosDaJanela({ appointmentId, slug, concluido = false, aoLer }: {
  appointmentId: string; slug: string
  /** D5 da 46ª (DQ-07): o concluído também mostra os documentos; o aberto não "bloqueia o início" de mais nada. */
  concluido?: boolean
  /** D12 da 51ª: a janela desliga o Iniciar com o termo que bloqueia por assinar — ela recebe a lista lida. */
  aoLer?: (docs: DocumentoDaJanela[]) => void
}) {
  const pathname = usePathname()
  const [docs, setDocs] = useState<DocumentoDaJanela[] | null>(null)
  // D4 da 43ª: o contrato cujo pagamento está sendo definido (formulário aberto).
  const [pagando, setPagando] = useState<string | null>(null)
  const [leitura, setLeitura] = useState(0)
  const recarregar = useCallback(() => setLeitura(n => n + 1), [])
  useEffect(() => {
    let vivo = true
    documentosDaJanela(appointmentId).then(r => { if (vivo) { setDocs(r); aoLer?.(r) } }).catch(() => { /* sem a lista, o bloco não aparece */ })
    return () => { vivo = false }
  }, [appointmentId, leitura, aoLer])
  // A13 da 43ª: a janela aberta acompanha o documento — montado de novo (o
  // cadastro completado), assinado, dispensado: cada um marca o sinal da agenda.
  useSinais(['agenda'], recarregar, true, 500)

  if (!docs?.length) return null
  return (
    <div data-documentos-do-agendamento style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <p className="overline">Documentos</p>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        {docs.map(d => (
          <li key={d.id} style={{ display: 'flex', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap', fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
            {d.assinado
              ? <FileCheck size={14} style={{ color: 'var(--success)', flexShrink: 0 }} aria-hidden="true" />
              : <FileText size={14} style={{ color: d.bloqueia ? 'var(--warning)' : 'var(--text-faint)', flexShrink: 0 }} aria-hidden="true" />}
            {/* A29 da 7ª: o nome inteiro (quebra a linha), e não cortado sem dica. */}
            <span data-titulo-do-documento title={d.titulo} style={{ flex: '1 1 160px', minWidth: 0, overflowWrap: 'anywhere' }}>{d.titulo}</span>
            {/* A4 da 33ª: "Faltam dados: CPF, … · bloqueia o início" encolhe e quebra a linha (saía cortado no card). */}
            <span style={{ flex: '0 1 auto', minWidth: 0, overflowWrap: 'anywhere', fontWeight: 700, color: d.assinado ? 'var(--success)' : d.bloqueia ? 'var(--warning)' : 'var(--text-muted)' }}>
              {d.situacao}{!d.assinado && d.bloqueia && !concluido ? ' · bloqueia o início' : ''}
            </span>
            {/* A23 da 9ª: colher a assinatura daqui, a quem está na janela (2026-11-16: sem o módulo Documentos). */}
            {d.podeColher && (
              <Link href={rotaNoPortal(pathname, slug, `/documentos/${d.id}/assinar?voltar=${encodeURIComponent(pathname)}`)} data-colher-assinatura
                style={{ flexShrink: 0, display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none' }}>
                <PenLine size={12} aria-hidden="true" /> Colher assinatura
              </Link>
            )}
            {/* A9 da 11ª: o que falta no cadastro, com o caminho para completar. */}
            {d.podeCompletar && d.clienteId && (
              <Link href={rotaNoPortal(pathname, slug, `/clients/${d.clienteId}?aba=dados`)} data-completar-cadastro
                style={{ flexShrink: 0, fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--brand)', textDecoration: 'none' }}>
                Completar o cadastro
              </Link>
            )}
            {/* D3 da 46ª (DD-02): quem não completa lê quem completa. */}
            {d.quemCompleta && (
              <span data-quem-completa style={{ flexBasis: '100%', fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
                {d.quemCompleta}
              </span>
            )}
            {/* A8 da 11ª: o link de assinatura também daqui, não só da ficha. */}
            {/* A6 da 46ª: o link novo cancela o velho de todos os documentos do momento — a janela relê. */}
            {d.podeEnviarLink && <EnviarLinkDeAssinatura documentoId={d.id} jaEnviadoAte={d.linkAte} compacto aoGerar={recarregar} />}
            {/* D4 da 43ª (DG-01, DQ-06): quem colhe define o pagamento do contrato daqui, como na ficha. */}
            {d.podeDefinirPagamento && pagando !== d.id && (
              <button type="button" className="btn-secondary" data-definir-pagamento-do-contrato onClick={() => setPagando(d.id)}
                style={{ flexShrink: 0, padding: '4px 10px', fontSize: 'var(--text-xs-sz)' }}>
                Definir pagamento
              </button>
            )}
            {/* A6b da 46ª (DG-01): o combinado se troca até a assinatura, como na ficha. */}
            {d.podeTrocarPagamento && pagando !== d.id && (
              <span data-pagamento-do-contrato style={{ flexBasis: '100%', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
                <span>Pagamento: {d.pagamento?.rotulo}</span>
                <button type="button" className="btn-ghost" data-trocar-pagamento-do-contrato onClick={() => setPagando(d.id)}
                  style={{ padding: '4px 10px', fontSize: 'var(--text-xs-sz)' }}>
                  Trocar pagamento
                </button>
              </span>
            )}
            {(d.podeDefinirPagamento || d.podeTrocarPagamento) && pagando === d.id && (
              <div style={{ flexBasis: '100%' }}>
                <DefinirPagamento documentoId={d.id} atual={d.pagamento?.valor} descontoAtual={d.pagamento?.desconto}
                  total={d.valorDoAtendimento} aoTerminar={() => { setPagando(null); recarregar() }} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
