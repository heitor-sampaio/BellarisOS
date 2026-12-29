import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { formatDia } from '@estetica-os/utils'
import { LeituraDoUso } from '@/components/sistema/leitura-do-uso'
import { filtrosDoUso, lerUso, type PedidoDeUso } from '@/lib/uso/ler'

/** As redes que têm uma funcionalidade e o que cada uma fez com ela. Nunca diz quem. */
const simNao = (v: boolean) => v ? 'Sim' : 'Não'

export default async function UsoDaFuncionalidadePage({ params, searchParams }: {
  params: Promise<{ chave: string }>; searchParams: Promise<PedidoDeUso>
}) {
  await getPlatformContext({ verSistema: true })
  const { chave } = await params
  const pedido = await searchParams
  const f = (await lerUso(pedido)).funcionalidades.find(x => x.chave === chave)
  if (!f) notFound()
  const filtros = new URLSearchParams(filtrosDoUso(pedido)).toString()

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <Link href={`/redes/uso${filtros ? `?${filtros}` : ''}`} className="suporte-voltar">← Uso</Link>
          <h1 className="suporte-titulo">{f.rotulo}</h1>
          <p className="suporte-sub">{f.tem} {f.tem === 1 ? 'rede tem' : 'redes têm'} · últimos {pedido.periodo === '90' ? 90 : 30} dias</p>
        </div>
        <LeituraDoUso leitura={f.leitura} />
      </div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {f.redes.length === 0 ? <p className="suporte-vazio">Nenhuma rede ativa tem.</p> : (
          <table className="cards-mobile suporte-tabela">
            <thead><tr><th>Rede</th>{f.abriram !== null && <th>Abriu</th>}<th>Usou</th><th>Voltou</th><th>Pessoas</th><th>Última vez</th></tr></thead>
            <tbody>
              {f.redes.map(r => (
                <tr key={r.id} data-rede={r.id}>
                  <td data-label=""><Link href={`/redes/${r.id}`} className="suporte-link-forte">{r.nome}</Link></td>
                  {f.abriram !== null && <td data-label="Abriu" data-par>{simNao(r.abriu)}</td>}
                  <td data-label="Usou" data-par>{simNao(r.usou)}</td>
                  <td data-label="Voltou" data-par>{simNao(r.voltou)}</td>
                  <td data-label="Pessoas" data-par>{r.pessoas}</td>
                  <td data-label="Última vez" data-par>{r.ultimo ? formatDia(r.ultimo) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
