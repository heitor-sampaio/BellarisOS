import Link from 'next/link'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { rotuloDoRegistro, autorDoRegistro } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler, lerTodas } from '@estetica-os/nucleo/lib/db'
import { termoDaUrl } from '@estetica-os/nucleo/lib/texto'
import { BuscaNaUrl } from '@estetica-os/nucleo/components/shared/busca-na-url'
import { FiltroNaUrl } from '@/components/sistema/filtro-na-url'
import { MostrarSimulacoes } from '@/components/sistema/mostrar-simulacoes'
import { recentesQueCasam, registroCasa, type RegistroDaLista } from '@/lib/auditoria'
import { apareceNaLista } from '@/lib/redes/simulacao'
import { Dica } from '@estetica-os/nucleo/components/dica'

/**
 * Tudo o que a plataforma fez, do mais recente, com busca (o que, quem, a rede) e
 * filtro por rede. A busca vai a todos os registros; a tela mostra os 200 mais
 * recentes que casam. As simulações só com `?sim=1`.
 */
const NA_TELA = 200
const quando = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

export default async function AuditoriaPage({ searchParams }: {
  searchParams: Promise<{ q?: string; rede?: string; sim?: string }>
}) {
  await getPlatformContext({ verSistema: true })
  const { q, rede: pedida, sim } = await searchParams
  const termo = termoDaUrl(q)
  const admin = createAdminClient()
  const redes = await lerTodas<{ id: string; name: string }>((de, ate) => admin.from('tenants').select('id, name')
    .order('name').order('id').range(de, ate), 'listar as redes')
  const escolhida = redes.find(r => r.id === pedida) ?? null
  // A rede pedida pelo endereço entra na lista mesmo se for de simulação.
  const opcoes = redes.filter(r => r === escolhida || apareceNaLista(r.name, { sim }))
  const registros = await recentesQueCasam(async (de, ate) => {
    const consulta = admin.from('platform_audit_log').select('id, kind, at, dados, tenant_id, platform_staff(name), tenants(name)')
    return (await ler((escolhida ? consulta.eq('tenant_id', escolhida.id) : consulta)
      .order('at', { ascending: false }).order('id').range(de, ate), 'carregar a auditoria') ?? []) as unknown as RegistroDaLista[]
  }, r => registroCasa(r, { termo, sim: escolhida ? '1' : sim }), { maximo: NA_TELA })

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          {/* A apresentação mora na dica (2026-11-16); fora do h1, o título não muda de nome. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h1 className="suporte-titulo">Auditoria da plataforma</h1>
            <Dica rotulo="Sobre a auditoria">Os 200 registros mais recentes. Nada daqui se altera.</Dica>
          </div>
        </div>
      </div>
      <div className="suporte-filtros">
        <BuscaNaUrl inicial={termo} placeholder="Buscar o que, quem ou a rede…" rotulo="Buscar na auditoria" />
        <FiltroNaUrl nome="rede" valor={escolhida?.id ?? ''} rotulo="Rede"
          opcoes={[{ valor: '', rotulo: 'Todas as redes' }, ...opcoes.map(r => ({ valor: r.id, rotulo: r.name }))]} />
        <MostrarSimulacoes />
      </div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {registros.length === 0 ? <p className="suporte-vazio">{termo || escolhida ? 'Nenhum registro encontrado.' : 'Nenhum registro ainda.'}</p> : (
          <table className="cards-mobile suporte-tabela" aria-label="Auditoria">
            <thead><tr><th>Quando</th><th>Quem</th><th>O quê</th><th>Rede</th></tr></thead>
            <tbody>
              {registros.map(r => (
                <tr key={r.id}>
                  <td data-label="Quando" data-par>{quando(r.at)}</td>
                  <td data-label="Quem" data-par>{autorDoRegistro(r)}</td>
                  <td data-label="O quê">{rotuloDoRegistro(r.kind, r.dados)}</td>
                  <td data-label="Rede">
                    {r.tenant_id ? <Link href={`/redes/${r.tenant_id}`}>{r.tenants?.name ?? 'rede'}</Link> : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
