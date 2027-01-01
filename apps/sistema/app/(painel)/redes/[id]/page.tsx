import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { registrarVisitaDaRede, rotuloDoRegistro, autorDoRegistro, type TipoDeRegistroDaPlataforma } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler } from '@estetica-os/nucleo/lib/db'
import { lerAssinatura } from '@estetica-os/nucleo/lib/redes/assinatura'
import { usoDoCopilot, descreverUsoDoCopilot } from '@estetica-os/nucleo/lib/planos/uso-do-copilot'
import { configDoAsaas } from '@/lib/asaas/cliente'
import { BotaoConversar } from '@/components/sistema/botao-conversar'
import { contatoDoTelefone } from '@/lib/conversas/contato'
import { lerRede } from '@/lib/conversas/ler'
import { SituacaoDaRede } from '@/components/sistema/situacao-da-rede'
import { ContatoNaPagina } from '@/components/sistema/acompanhamento-da-rede'
import { lerContatoDaRede } from '@/lib/redes/contato'
import { reaisDe } from '@estetica-os/nucleo/lib/redes/valor'
import { BlocosDaRede } from '@/components/sistema/blocos-da-rede'
import { urlDoHost } from '@estetica-os/nucleo/lib/plataforma/destino'

/**
 * Uma rede, para ADMINISTRAR: a situação, o plano, o valor e o próximo
 * vencimento no topo, e o resto em abas (`?aba=`): Assinatura (com os dados e o
 * acesso), Contato (as anotações e os e-mails do teste), Equipe e Registro. Cada
 * aba lê só o que mostra. Abrir fica registrado, como no suporte.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const quando = (iso: string | null) => iso
  ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))
  : '—'

const dia = (iso: string) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

const ABAS = [
  { chave: 'assinatura', rotulo: 'Assinatura' },
  { chave: 'contato',    rotulo: 'Contato' },
  { chave: 'equipe',     rotulo: 'Equipe' },
  { chave: 'registro',   rotulo: 'Registro' },
] as const

export default async function RedeDoSistemaPage({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ aba?: string }>
}) {
  const ctx = await getPlatformContext({ verSistema: true })
  const { id } = await params
  if (!UUID.test(id)) notFound()
  const pedida = (await searchParams).aba
  const aba = ABAS.find(x => x.chave === pedida)?.chave ?? 'assinatura'
  const a = await lerAssinatura(id)
  if (!a) notFound()

  const admin = createAdminClient()
  const emTeste = a.rede.planStatus === 'trial'
  const so = <T,>(chave: typeof aba, leitura: () => Promise<T>): Promise<T | null> => aba === chave ? leitura() : Promise.resolve(null)
  const [planos, membros, cargos, registros, copilot, contato, interna] = await Promise.all([
    ler(admin.from('platform_plans').select('id, nome, valor_centavos, ativo').order('ordem').order('nome'), 'carregar os planos'),
    so('equipe', () => ler(admin.from('users').select('id, name, email, is_active, branch_id, role_id').eq('tenant_id', id).order('name'), 'carregar a equipe da rede')),
    so('equipe', () => ler(admin.from('tenant_roles').select('id, label').eq('tenant_id', id), 'carregar os cargos')),
    so('registro', () => ler(admin.from('platform_audit_log').select('id, kind, at, dados, platform_staff(name)').eq('tenant_id', id)
      .order('at', { ascending: false }).limit(100), 'carregar o registro da rede')),
    // O consumo do Copilot no mês (só quando o plano o inclui; no teste grátis, o do teste inteiro).
    aba === 'assinatura' && (emTeste || (a.assinatura?.recursos && (a.assinatura.recursos.funcionalidades.includes('copilot') || a.assinatura.adicionais.copilot)))
      ? usoDoCopilot(admin, id, a.assinatura?.recursos ?? null, emTeste).then(descreverUsoDoCopilot)
      : Promise.resolve(null),
    so('contato', () => lerContatoDaRede({ id, nome: a.rede.nome, email: a.rede.email, telefone: a.rede.telefone ?? null }, new Date())),
    so('assinatura', () => ler(admin.from('platform_redes_internas').select('tenant_id').eq('tenant_id', id).maybeSingle(), 'ver se a rede é interna')),
  ])
  await registrarVisitaDaRede(ctx, id)
  const doChat = ctx.podeEditar ? await lerRede(id) : null
  const podeConversar = !!doChat && !!(contatoDoTelefone(doChat.responsavel_telefone, null) ?? contatoDoTelefone(doChat.telefone, null))
  const nomeDoCargo = new Map(((cargos ?? []) as { id: string; label: string }[]).map(c => [c.id, c.label]))
  const asaas = configDoAsaas()
  const listaDePlanos = ((planos ?? []) as { id: string; nome: string; valor_centavos: number; ativo: boolean }[])
    .map(p => ({ id: p.id, nome: p.nome, valorCentavos: p.valor_centavos, ativo: p.ativo }))

  const nomeDoPlano = a.assinatura?.planoId ? (listaDePlanos.find(p => p.id === a.assinatura!.planoId)?.nome ?? a.rede.planName) : null
  const vencimento = a.assinatura?.proximoVencimento ? dia(`${a.assinatura.proximoVencimento}T12:00:00`)
    : emTeste && a.rede.trialEndsAt ? `teste até ${dia(a.rede.trialEndsAt)}` : '—'

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <Link href="/redes" className="suporte-voltar">← Redes</Link>
          <h1 className="suporte-titulo">{a.rede.nome}</h1>
          <p className="suporte-sub">desde {quando(a.rede.createdAt)}{ctx.podeEditar && <> · <a href={`${urlDoHost('suporte')}/redes/${id}`} className="suporte-voltar">ver no suporte (diagnóstico, membros, entrar como)</a></>}</p>
        </div>
        <div className="suporte-filtros">
          {podeConversar && <BotaoConversar rede={id} />}
          <SituacaoDaRede ativa={a.rede.ativa} planStatus={a.rede.planStatus} />
        </div>
      </div>

      <dl className="card rede-resumo" data-resumo-da-rede>
        {[['Plano', nomeDoPlano ?? 'Sem plano'], ['Por mês', a.assinatura ? reaisDe(a.assinatura.totalCentavos) : '—'], ['Próximo vencimento', vencimento]].map(([rotulo, valor]) => (
          <div key={rotulo}><dt className="rede-resumo-rotulo">{rotulo}</dt> <dd className="rede-resumo-valor"><strong>{valor}</strong></dd></div>
        ))}
      </dl>

      <nav className="tabs-bar sistema-abas" aria-label="Abas da rede">
        {ABAS.map(x => (
          <Link key={x.chave} href={x.chave === 'assinatura' ? `/redes/${id}` : `/redes/${id}?aba=${x.chave}`} scroll={false}
            aria-current={x.chave === aba ? 'page' : undefined}>{x.rotulo}</Link>
        ))}
      </nav>

      {/* Em blocos de leitura; cada um abre o modal do que edita (2026-10-07). O Gerente vê travado. */}
      {aba === 'assinatura' && <fieldset className="sistema-leitura" disabled={!ctx.podeEditar}>
        <BlocosDaRede
          tenantId={id}
          rede={{
            planStatus: a.rede.planStatus, trialEndsAt: a.rede.trialEndsAt, emAtrasoDesde: a.rede.emAtrasoDesde,
            temDocumento: !!a.rede.documento, ativa: a.rede.ativa, desligadaMotivo: a.rede.desligadaMotivo,
          }}
          dados={{ nome: a.rede.nome, documento: a.rede.documento ?? '', email: a.rede.email, telefone: a.rede.telefone ?? '' }}
          assinatura={a.assinatura}
          nomeDoPlano={nomeDoPlano}
          faturas={a.faturas}
          planos={listaDePlanos}
          asaasPronto={asaas.temChave}
          copilot={copilot}
          interna={!!interna}
        />
      </fieldset>}

      {contato && <ContatoNaPagina rede={contato} podeEditar={ctx.podeEditar} />}

      {aba === 'equipe' && <section className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <h2 className="overline suporte-secao-titulo">Equipe ({(membros ?? []).length})</h2>
        <table className="cards-mobile suporte-tabela" aria-label="Equipe">
          <thead><tr><th>Membro</th><th>Cargo</th><th>Situação</th><th></th></tr></thead>
          <tbody>
            {((membros ?? []) as { id: string; name: string; email: string; is_active: boolean; branch_id: string | null; role_id: string | null }[]).map(m => (
              <tr key={m.id}>
                <td data-label=""><span className="suporte-link-forte">{m.name}</span><span className="suporte-texto-fraco"> · {m.email}</span></td>
                <td data-label="Cargo" data-par>{(m.role_id && nomeDoCargo.get(m.role_id)) || '—'}{m.branch_id ? '' : ' · rede'}</td>
                <td data-label="Situação" data-par>{m.is_active ? 'Ativo' : 'Desativado'}</td>
                {/* Reenviar acesso e reativar são atendimento: moram no suporte (link acima). */}
                <td data-label=""></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>}

      {aba === 'registro' && <section className="card suporte-secao">
        <h2 className="overline">Registro</h2>
        {(registros ?? []).length === 0 ? <p className="suporte-texto-fraco">Nada registrado.</p> : (
          <ul className="suporte-lista suporte-lista-densa">
            {((registros ?? []) as unknown as { id: string; kind: TipoDeRegistroDaPlataforma; at: string; dados: Record<string, unknown> | null; platform_staff: { name: string } | null }[]).map(r => (
              <li key={r.id}>{rotuloDoRegistro(r.kind, r.dados)}
                <span className="suporte-texto-fraco"> · {quando(r.at)} · {autorDoRegistro(r)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>}
    </div>
  )
}
