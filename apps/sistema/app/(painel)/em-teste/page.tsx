import Link from 'next/link'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler, lerTodas } from '@estetica-os/nucleo/lib/db'
import { acompanharTestes, fatosDoCadastro, type AnotacaoDoBanco, type RedeEmTeste, type RedeEmTesteDoBanco } from '@/lib/redes/em-teste'
import { AcompanhamentoDaRede, DiaDoContato } from '@/components/sistema/acompanhamento-da-rede'
import { SituacaoDaRede } from '@/components/sistema/situacao-da-rede'
import { DIAS_DO_FUNIL, funilDoCadastro, inicioDoFunil } from '@/lib/redes/funil-do-cadastro'
import { textoDosEmails, type EmailsDaRede } from '@/lib/redes/emails-do-teste'
import { ehSimulacao } from '@/lib/redes/simulacao'

/** O dia do instante em Brasília, dd/mm/aaaa. */
const diaCurto = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

/**
 * As redes em teste grátis, para o follow-up (o Heitor, 02/12/2026: "uma
 * espécie de CRM pra saber exatamente quem entrou em periodo de testes…"):
 * há quanto tempo está no teste e quanto falta, o último acesso, o uso (unidades,
 * equipe, clientes, agendamentos), o contato de quem criou a rede e as
 * anotações com o próximo contato.
 *
 * Os fatos vêm de `plataforma_redes_em_teste` (agregada no banco) e das
 * anotações; todo número e texto sai de `acompanharTestes`. O ADMIN anota,
 * edita e apaga; o GERENTE vê. A aba "Saíram do teste" (`?ver=saiu`) mostra
 * quem saiu nos últimos 30 dias, com a situação. As redes de teste ([e2e]) só
 * com `?teste=1`. As de simulação ([sim]) aparecem na lista, mas não contam
 * nos números do topo (`ehSimulacao`).
 */
export default async function EmTestePage({ searchParams }: { searchParams: Promise<{ teste?: string; ver?: string }> }) {
  const ctx = await getPlatformContext({ verSistema: true })
  const params = await searchParams
  const comTeste = params.teste === '1'
  const verSaidas = params.ver === 'saiu'

  const admin = createAdminClient()
  const redesDoBanco = (await lerTodas<RedeEmTesteDoBanco>((de, ate) => admin.rpc('plataforma_redes_em_teste')
    .order('entrou_em', { ascending: false }).order('id').range(de, ate), 'carregar as redes em teste'))
    .filter(r => comTeste || !r.nome.startsWith('[e2e]'))

  // As anotações só das redes da tela (em teste e as que saíram há até 30
  // dias), em lotes: a lista de ids vai na URL do PostgREST.
  const ids = redesDoBanco.map(r => r.id)
  const lotes: string[][] = []
  for (let i = 0; i < ids.length; i += 100) lotes.push(ids.slice(i, i + 100))
  const notasDoBanco = (await Promise.all(lotes.map(lote => lerTodas((de, ate) => admin.from('platform_trial_notes')
    .select('id, tenant_id, nota, proximo_contato, created_at, updated_at, platform_staff(name)')
    .in('tenant_id', lote)
    .order('created_at', { ascending: false }).order('id').range(de, ate), 'carregar as anotações')))).flat()
  const anotacoes: AnotacaoDoBanco[] = (notasDoBanco as unknown as {
    id: string; tenant_id: string; nota: string; proximo_contato: string | null; created_at: string
    updated_at: string | null; platform_staff: { name: string } | null
  }[]).map(n => ({
    id: n.id, tenant_id: n.tenant_id, nota: n.nota, proximo_contato: n.proximo_contato,
    created_at: n.created_at, updated_at: n.updated_at, autor: n.platform_staff?.name ?? null,
  }))
  const emails = new Map((await lerTodas<EmailsDaRede & { tenant_id: string }>((de, ate) => admin.rpc('emails_do_teste_resumo')
    .order('tenant_id').range(de, ate), 'carregar os e-mails do teste')).map(e => [e.tenant_id, e]))
  const agora = new Date()
  const { redes, saidas } = acompanharTestes(redesDoBanco, anotacoes, agora)
  // Os números do topo sem as redes de simulação; a lista as mostra.
  const { resumo } = acompanharTestes(redesDoBanco.filter(r => !ehSimulacao(r.nome)), anotacoes, agora)
  const abandonaram = (await ler(admin.rpc('plataforma_cadastros_abandonados', { p_desde: inicioDoFunil(agora).toISOString() }),
    'contar quem abriu o cadastro e não enviou') as number | null) ?? 0
  const funil = funilDoCadastro(redesDoBanco.filter(r => !ehSimulacao(r.nome)).map(fatosDoCadastro), abandonaram, agora)
  const lista = verSaidas ? saidas : redes
  const link = (saiu: boolean, teste: boolean) => {
    const q = new URLSearchParams()
    if (saiu) q.set('ver', 'saiu')
    if (teste) q.set('teste', '1')
    const s = q.toString()
    return s ? `/em-teste?${s}` : '/em-teste'
  }
  const dadosDaJanela = (r: RedeEmTeste) => ({
    id: r.id, nome: r.nome, email: r.email, telefone: r.telefone, responsavel: r.responsavel,
    emails: emails.has(r.id) ? textoDosEmails(emails.get(r.id)!, agora) : null,
    anotacoes: r.anotacoes.map(a => ({
      id: a.id, nota: a.nota, proximoContato: a.proximo_contato, em: a.created_at,
      editadaEm: a.updated_at ?? null, autor: a.autor,
    })),
  })

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <h1 className="suporte-titulo">Em teste</h1>
          <p className="suporte-sub">{resumo.emTeste} {resumo.emTeste === 1 ? 'rede no teste grátis' : 'redes no teste grátis'}</p>
        </div>
        <div className="suporte-filtros">
          <Link href={link(verSaidas, !comTeste)} className="filtro-toggle" aria-pressed={comTeste}>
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

      <section className="card funil-cadastro" aria-labelledby="funil-do-cadastro">
        <h2 id="funil-do-cadastro" className="overline">Do cadastro à assinatura, últimos {DIAS_DO_FUNIL} dias</h2>
        <ol>
          {funil.map(e => (
            <li key={e.chave} data-etapa-do-funil={e.chave} data-maior-perda={e.maiorPerda || undefined}>
              <span className="funil-cadastro-nome">{e.nome}</span>
              <span className="funil-cadastro-trilho" aria-hidden="true"><span style={{ width: `${e.parte * 100}%` }} /></span>
              <span className="funil-cadastro-numero" data-chegaram>{e.chegaram}</span>
              <span className="funil-cadastro-perda" data-pararam>{e.textoDosQuePararam}</span>
            </li>
          ))}
        </ol>
      </section>

      <div className="tabs-bar" role="tablist" aria-label="Redes em teste e que saíram">
        <Link href={link(false, comTeste)} role="tab" aria-selected={!verSaidas} className="em-teste-aba">
          Em teste ({redes.length})
        </Link>
        <Link href={link(true, comTeste)} role="tab" aria-selected={verSaidas} className="em-teste-aba">
          Saíram do teste ({saidas.length})
        </Link>
      </div>

      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {lista.length === 0 ? (
          <p className="suporte-vazio">{verSaidas ? 'Nenhuma rede saiu do teste nos últimos 30 dias.' : 'Nenhuma rede em teste.'}</p>
        ) : (
          <table className="cards-mobile suporte-tabela">
            <thead>
              <tr>
                <th>Rede</th>
                {verSaidas ? <><th>Situação</th><th>Fim do teste</th></> : <th>Teste</th>}
                <th>Etapa</th><th>Último acesso</th><th>Unidades</th><th>Equipe</th>
                <th>Clientes</th><th>Agendamentos</th><th>Próximo contato</th><th><span className="sr-only">Anotações</span></th>
              </tr>
            </thead>
            <tbody>
              {lista.map(r => (
                <tr key={r.id} data-rede-em-teste={r.id}>
                  <td data-label="">
                    <Link href={`/redes/${r.id}`} className="suporte-link-forte">{r.nome}</Link>
                    <span className="em-teste-quem">
                      {[r.responsavel.nome, r.responsavel.email ?? r.email, r.responsavel.telefone ?? r.telefone].filter(Boolean).join(' · ')}
                    </span>
                    {r.origem && <span className="em-teste-quem" data-origem>Veio de: {r.origem}</span>}
                    {!r.responsavel.emailConfirmado && <span className="sistema-selo" data-tom="aviso">E-mail não confirmado</span>}
                  </td>
                  {verSaidas ? <>
                    <td data-label="Situação" data-par>
                      <SituacaoDaRede ativa={r.ativa} planStatus={r.situacao} />
                      {r.pagouEm && <span className="em-teste-quem">pagou em {diaCurto(r.pagouEm)}</span>}
                    </td>
                    <td data-label="Fim do teste" data-par>{r.fimDoTeste ? diaCurto(r.fimDoTeste) : '—'}</td>
                  </> : (
                    <td data-label="Teste" data-par>
                      <span data-dia-do-teste>{r.textoDoDia}</span>
                      <span className="em-teste-quem">{r.textoDoFim}</span>
                    </td>
                  )}
                  <td data-label="Etapa" data-par data-etapa={r.etapa.chave}>
                    {r.etapa.texto}
                    {r.etapa.ha && <span className="em-teste-quem">{r.etapa.ha}</span>}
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
                    <AcompanhamentoDaRede podeEditar={ctx.podeEditar} rede={dadosDaJanela(r)} />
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
