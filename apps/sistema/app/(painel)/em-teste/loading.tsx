/** O esqueleto da página enquanto a consulta das redes não volta. */
export default function Loading() {
  return (
    <div className="suporte-pilha-larga" role="status" aria-label="Carregando">
      <div className="skeleton" style={{ height: 36, width: 180 }} />
      <div className="sistema-kpis">
        {[0, 1, 2, 3].map(i => <div key={i} className="skeleton" style={{ height: 92 }} />)}
      </div>
      <div className="skeleton" style={{ height: 40, width: 280, maxWidth: '100%' }} />
      <div className="skeleton" style={{ height: 360 }} />
    </div>
  )
}
