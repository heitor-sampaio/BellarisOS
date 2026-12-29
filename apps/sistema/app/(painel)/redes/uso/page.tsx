import Link from 'next/link'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { SegSelect } from '@estetica-os/nucleo/components/shared/seg-select'
import { Dica } from '@estetica-os/nucleo/components/dica'
import { FiltroNaUrl } from '@/components/sistema/filtro-na-url'
import { LeituraDoUso } from '@/components/sistema/leitura-do-uso'
import { filtrosDoUso, lerUso, PERIODOS, type PedidoDeUso } from '@/lib/uso/ler'
import { DIAS_PARA_JULGAR } from '@/lib/uso/resumo'

/** Que funcionalidades as redes abrem, usam e voltam a usar (docs/regras/plataforma.md, "O uso das funcionalidades"). */
const quando = (iso: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...o }).format(new Date(iso))

export default async function UsoPage({ searchParams }: { searchParams: Promise<PedidoDeUso> }) {
  await getPlatformContext({ verSistema: true })
  const pedido = await searchParams
  const { funcionalidades, contaDesde, calculadoEm } = await lerUso(pedido)
  const areas = [...new Set(funcionalidades.map(f => f.grupo))].sort((a, b) => a.localeCompare(b, 'pt-BR'))
  const area = areas.find(a => a === pedido.area) ?? ''
  const filtros = filtrosDoUso(pedido)
  const para = (chave: string) => `/redes/uso/${chave}${Object.keys(filtros).length ? `?${new URLSearchParams(filtros)}` : ''}`

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h1 className="suporte-titulo">Uso das funcionalidades</h1>
            <Dica rotulo="Sobre o uso">
              Conta as redes que abriram ou usaram algo no período, sem as internas. Voltaram: usaram em duas semanas diferentes.
              A leitura pela abertura começa {DIAS_PARA_JULGAR} dias depois do primeiro registro.
            </Dica>
          </div>
          <p className="suporte-sub">
            calculado às {quando(calculadoEm, { hour: '2-digit', minute: '2-digit' })}
            {contaDesde && ` · aberturas desde ${quando(`${contaDesde}T12:00:00-03:00`, { day: '2-digit', month: '2-digit', year: 'numeric' })}`}
          </p>
        </div>
      </div>

      <div className="suporte-filtros">
        <SegSelect options={PERIODOS} value={pedido.periodo === '90' ? '90' : '30'} basePath="/redes/uso" paramName="periodo"
          extraParams={{ ...filtrosDoUso({ ...pedido, periodo: undefined }), ...(area && { area }) }} ariaLabel="Período" />
        <FiltroNaUrl nome="area" valor={area} rotulo="Grupo" opcoes={[{ valor: '', rotulo: 'Todos os grupos' }, ...areas.map(a => ({ valor: a, rotulo: a }))]} />
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="cards-mobile suporte-tabela">
          <thead><tr><th>Funcionalidade</th><th>Leitura</th><th>Têm</th><th>Abriram</th><th>Usaram</th><th>Voltaram</th><th>Pessoas</th></tr></thead>
          <tbody>
            {funcionalidades.filter(f => !area || f.grupo === area).map(f => (
              <tr key={f.chave} data-uso={f.chave}>
                <td data-label=""><Link href={para(f.chave)} className="suporte-link-forte">{f.rotulo}</Link></td>
                <td data-label="Leitura" data-par><LeituraDoUso leitura={f.leitura} /></td>
                <td data-label="Têm" data-par>{f.tem}</td>
                <td data-label="Abriram" data-par>{f.abriram ?? '—'}</td>
                <td data-label="Usaram" data-par>{f.usaram}</td>
                <td data-label="Voltaram" data-par>{f.voltaram}</td>
                <td data-label="Pessoas" data-par>{f.pessoas}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
