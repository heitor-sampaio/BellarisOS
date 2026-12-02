import Link from 'next/link'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { lerTodas } from '@estetica-os/nucleo/lib/db'
import { acompanharTestes, type AnotacaoDoBanco, type RedeEmTesteDoBanco } from '@/lib/redes/em-teste'
import { AcompanhamentoDaRede, DiaDoContato } from '@/components/sistema/acompanhamento-da-rede'

/**
 * As redes em teste grátis, para o follow-up (o Heitor, 02/12/2026: "uma
 * espécie de CRM pra saber exatamente quem entrou em periodo de testes…"):
 * há quanto tempo está no teste e quanto falta, o último acesso, o uso (unidades,
 * equipe, clientes, agendamentos), o contato de quem criou a rede e as
 * anotações com o próximo contato.
 *
 * Os fatos vêm de `plataforma_redes_em_teste` (agregada no banco) e das
 * anotações; todo número e texto sai de `acompanharTestes`. O ADMIN anota; o
 * GERENTE vê. As redes de teste ([e2e]) só com `?teste=1`.
 */
export default async function EmTestePage({ searchParams }: { searchParams: Promise<{ teste?: string }> }) {
  const ctx = await getPlatformContext({ verSistema: true })
  const comTeste = (await searchParams).teste === '1'

  const admin = createAdminClient()
  const [redesDoBanco, notasDoBanco] = await Promise.all([
    lerTodas<RedeEmTesteDoBanco>((de, ate) => admin.rpc('plataforma_redes_em_teste')
      .order('entrou_em', { ascending: false }).order('id').range(de, ate), 'carregar as redes em teste'),
    lerTodas((de, ate) => admin.from('platform_trial_notes')
      .select('id, tenant_id, nota, proximo_contato, created_at, platform_staff(name), tenants!inner(plan_status, is_active)')
      .eq('tenants.plan_status', 'trial').eq('tenants.is_active', true)
      .order('created_at', { ascending: false }).order('id').range(de, ate), 'carregar as anotações'),
  ])
  const anotacoes: AnotacaoDoBanco[] = (notasDoBanco as unknown as {
    id: string; tenant_id: string; nota: string; proximo_contato: string | null; created_at: string
    platform_staff: { name: string } | null
  }[]).map(n => ({
    id: n.id, tenant_id: n.tenant_id, nota: n.nota, proximo_contato: n.proximo_contato,
    created_at: n.created_at, autor: n.platform_staff?.name ?? null,
  }))
  const { redes, resumo } = acompanharTestes(
    redesDoBanco.filter(r => comTeste || !r.nome.startsWith('[e2e]')), anotacoes, new Date(),
  )

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <h1 className="suporte-titulo">Em teste</h1>
          <p className="suporte-sub">{redes.length} {redes.length === 1 ? 'rede no teste grátis' : 'redes no teste grátis'}</p>
        </div>
        <div className="suporte-filtros">
          <Link href={comTeste ? '/em-teste' : '/em-teste?teste=1'} className="filtro-toggle" aria-pressed={comTeste}>
            Redes de teste
          </Link>
        </div>
      </div>

      <div className="sistema-kpis" data-resumo-do-teste>
        {/* O número que importa mais é o preenchido (§13): quem contatar hoje. */}
        <div className="card-brand sistema-kpi">
          <p className="overline">Contato para hoje</p>
          <p className="sistema-kpi-valor" data-contato-para-hoje>{resumo.contatoParaHoje}</p>
        </div>
        <div className="card sistema-kpi">
          <p className="overline">Em teste</p>
          <p className="sistema-kpi-valor">{resumo.emTeste}</p>
        </div>
        <div className="card sistema-kpi">
          <p className="overline">Terminam em 7 dias</p>
          <p className="sistema-kpi-valor">{resumo.terminamEm7Dias}</p>
        </div>
        <div className="card sistema-kpi">
          <p className="overline">Nunca acessaram</p>
          <p className="sistema-kpi-valor">{resumo.nuncaAcessaram}</p>
        </div>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {redes.length === 0 ? <p className="suporte-vazio">Nenhuma rede em teste.</p> : (
          <table className="cards-mobile suporte-tabela">
            <thead>
              <tr>
                <th>Rede</th><th>Teste</th><th>Último acesso</th><th>Unidades</th><th>Equipe</th>
                <th>Clientes</th><th>Agendamentos</th><th>Próximo contato</th><th><span className="sr-only">Anotações</span></th>
              </tr>
            </thead>
            <tbody>
              {redes.map(r => (
                <tr key={r.id} data-rede-em-teste={r.id}>
                  <td data-label="">
                    <Link href={`/redes/${r.id}`} className="suporte-link-forte">{r.nome}</Link>
                    <span className="em-teste-quem">
                      {[r.responsavel.nome, r.responsavel.email ?? r.email, r.responsavel.telefone ?? r.telefone].filter(Boolean).join(' · ')}
                    </span>
                    {!r.responsavel.emailConfirmado && <span className="sistema-selo" data-tom="aviso">E-mail não confirmado</span>}
                  </td>
                  <td data-label="Teste" data-par>
                    <span data-dia-do-teste>{r.textoDoDia}</span>
                    <span className="em-teste-quem">{r.textoDoFim}</span>
                  </td>
                  <td data-label="Último acesso" data-par data-ultimo-acesso>{r.textoDoUltimoAcesso}</td>
                  <td data-label="Unidades" data-par data-unidades>{r.unidades}</td>
                  <td data-label="Equipe" data-par>{r.membros}</td>
                  <td data-label="Clientes" data-par>{r.clientes}</td>
                  <td data-label="Agendamentos" data-par>{r.agendamentos}</td>
                  <td data-label="Próximo contato" data-par data-proximo-contato>
                    <DiaDoContato dia={r.proximoContato} contato={r.contato} />
                  </td>
                  <td data-label="">
                    <AcompanhamentoDaRede podeEditar={ctx.podeEditar} rede={{
                      id: r.id, nome: r.nome, email: r.email, telefone: r.telefone, responsavel: r.responsavel,
                      anotacoes: r.anotacoes.map(a => ({
                        id: a.id, nota: a.nota, proximoContato: a.proximo_contato, em: a.created_at, autor: a.autor,
                      })),
                    }} />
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
