import Link from 'next/link'
import { BuscaNaUrl } from '@estetica-os/nucleo/components/shared/busca-na-url'
import type { ConversaDaLista } from '@/lib/conversas/ler'

export function ListaDeConversas({ conversas, temMais, aberta, q, proximas }: {
  conversas: ConversaDaLista[]; temMais: boolean; aberta: string | null; q: string; proximas: number
}) {
  const busca = { ...(q && { q }) }
  return (
    <section className="conversas-lista" aria-label="Lista de conversas">
      <div className="conversas-lista-topo">
        <h1 className="suporte-titulo">Conversas</h1>
        <div className="conversas-busca"><BuscaNaUrl inicial={q} placeholder="Nome, telefone ou rede" rotulo="Buscar conversa" /></div>
      </div>
      <ul>
        {conversas.map(c => (
          <li key={c.id}>
            <Link href={`/conversas?${new URLSearchParams({ c: c.id, ...busca })}`} scroll={false}
              className="conversas-item" data-conversa={c.id} aria-current={c.id === aberta ? 'true' : undefined}>
              <span className="conversas-item-nome">{c.titulo}</span>
              <span className="conversas-item-hora">{c.quando}</span>
              <span className="conversas-item-rede" data-sem={c.rede ? undefined : ''}>{c.rede ?? 'Sem rede'}</span>
              <span className="conversas-item-resumo">{c.resumo}</span>
              {c.naoLidas > 0 && <span className="suporte-contador" aria-label={`${c.naoLidas} não lidas`}>{c.naoLidas}</span>}
            </Link>
          </li>
        ))}
      </ul>
      {!conversas.length && <p className="suporte-vazio">{q ? 'Nenhuma conversa encontrada.' : 'Nenhuma conversa ainda.'}</p>}
      {temMais && (
        <Link className="btn-ghost conversas-mais" scroll={false}
          href={`/conversas?${new URLSearchParams({ ...(aberta && { c: aberta }), ...busca, lista: String(proximas) })}`}>Mostrar mais</Link>
      )}
    </section>
  )
}
