import Link from 'next/link'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler, lerTodas } from '@estetica-os/nucleo/lib/db'
import { reaisDe } from '@estetica-os/nucleo/lib/redes/valor'
import { listaDeTrabalho, type ContatoCombinado, type RedeDaLista, type WhatsappParado } from '@/lib/redes/lista-de-trabalho'

/**
 * O INÍCIO (o Heitor, 28/12/2026): primeiro o que há para fazer, com o motivo em
 * cada linha (`listaDeTrabalho`), depois quatro números; os outros moram na
 * Receita. Os números saem do banco, numa conta só (`plataforma_indicadores`).
 * Nem a lista nem os números têm as redes [e2e] e [sim]. `?teste=1&grupo=…`
 * mostra só as [e2e] daquele grupo: é por onde
 * `e2e/sistema-relatorios-numeros.spec.ts` confere cada número num cenário fechado.
 */
interface Indicadores {
  total: number; em_teste: number; em_atraso: number; mrr_centavos: number; recebido_mes_centavos: number
  teste_vencendo_7d: number; sem_cobranca: number
}

export default async function InicioPage({ searchParams }: {
  searchParams: Promise<{ teste?: string; grupo?: string }>
}) {
  const ctx = await getPlatformContext({ verSistema: true })
  const params = await searchParams
  const comTeste = params.teste === '1'
  const grupo = comTeste && params.grupo ? params.grupo : null
  const admin = createAdminClient()
  const redesDaLista = () => {
    const q = admin.from('tenants').select('id, name, is_active, plan_status, trial_ends_at, em_atraso_desde')
    if (comTeste) return grupo ? q.like('name', '[e2e]%').like('name', `%${grupo}%`) : q.like('name', '[e2e]%')
    return q.not('name', 'like', '[e2e]%').not('name', 'like', '[sim]%')
  }
  const [ind, redes, contatos, parados] = await Promise.all([
    ler(admin.rpc('plataforma_indicadores', { p_somente_teste: comTeste, p_grupo: grupo }), 'calcular os indicadores da plataforma') as Promise<Indicadores | null>,
    lerTodas<RedeDaLista>((de, ate) => redesDaLista().order('id').range(de, ate), 'listar as redes que precisam de atenção'),
    lerTodas<ContatoCombinado>((de, ate) => admin.from('platform_trial_notes').select('tenant_id, proximo_contato, created_at')
      .order('id').range(de, ate), 'carregar os contatos combinados'),
    lerTodas<WhatsappParado>((de, ate) => admin.from('whatsapp_saude').select('tenant_id, motivos, whatsapp_numbers!inner(is_active, removido_em)')
      .eq('situacao', 'parado').eq('whatsapp_numbers.is_active', true).is('whatsapp_numbers.removido_em', null)
      .order('numero_id').range(de, ate), 'listar os números de WhatsApp parados'),
  ])
  const lista = listaDeTrabalho(redes, contatos, new Date(), parados)
  const i = ind ?? {} as Indicadores

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <h1 className="suporte-titulo">Início</h1>
          <p className="suporte-sub">{i.total ?? 0} {i.total === 1 ? 'rede' : 'redes'} no BellarisOS</p>
        </div>
        {ctx.podeEditar && <Link href="/redes/nova" className="btn-primary">Nova rede</Link>}
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <h2 className="overline suporte-secao-titulo">Precisam de atenção</h2>
        {lista.length === 0 ? <p className="suporte-vazio">Nada pendente.</p> : (
          <table className="cards-mobile suporte-tabela" aria-label="Precisam de atenção">
            <thead><tr><th>Rede</th><th>Motivo</th></tr></thead>
            <tbody>
              {lista.map(r => (
                <tr key={r.id}>
                  <td data-label=""><Link href={`/redes/${r.id}`} className="suporte-link-forte">{r.nome}</Link></td>
                  <td data-label="">
                    <span className="inicio-motivos">
                      {r.motivos.map(m => <span key={m.texto} className="sistema-selo" data-tom={m.tom}>{m.texto}</span>)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="sistema-kpis">
        <div className="card-brand sistema-kpi" data-kpi="mrr">
          <p className="overline">Receita recorrente (MRR)</p>
          <p className="sistema-kpi-valor">{reaisDe(i.mrr_centavos ?? 0)}</p>
          <p className="sistema-kpi-nota">cobrança ligada no Asaas{i.sem_cobranca ? ` · ${i.sem_cobranca} com plano e sem cobrança` : ''}</p>
        </div>
        <div className="card sistema-kpi" data-kpi="recebido">
          <p className="overline">Recebido no mês</p>
          <p className="sistema-kpi-valor">{reaisDe(i.recebido_mes_centavos ?? 0)}</p>
        </div>
        <div className="card sistema-kpi" data-kpi="em-teste">
          <p className="overline">Em teste</p>
          <p className="sistema-kpi-valor">{i.em_teste ?? 0}</p>
          <p className="sistema-kpi-nota">{i.teste_vencendo_7d ?? 0} acabam em 7 dias</p>
        </div>
        <div className="card sistema-kpi" data-kpi="em-atraso">
          <p className="overline">Em atraso</p>
          <p className="sistema-kpi-valor">{i.em_atraso ?? 0}</p>
        </div>
      </div>
    </div>
  )
}
