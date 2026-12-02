import { SeloUnidadeDesativada } from '@/components/shared/selo-unidade-desativada'
import { notFound } from 'next/navigation'
import { unidadesParaCriar } from '@/lib/unidades/da-tela'
import { idOu404 } from '@/lib/id-da-rota'
import Link from 'next/link'
import { assertPermission, alcancaUnidade } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { toggleBranchStatus } from '@/actions/branches'
import type { ComponentProps } from 'react'
import { BranchEditForm } from '@/components/admin/branch-edit-form'
import { SalasDaUnidade, type SalaDaUnidade } from '@/components/admin/salas-da-unidade'
import { createAdminClient } from '@/lib/supabase/admin'
import { ArrowLeft, PowerOff, Users } from 'lucide-react'
import { ler } from '@/lib/db'
import { DesativarUnidade } from '@/components/admin/desativar-unidade'
import { oQueFicaNaUnidade, resumoDoQueFica, temOQueFicou } from '@/lib/unidades/desativar'
import { CaminhosDoQueFicou } from '@/components/admin/o-que-ficou'
import { origemDoApp, enderecoDoAppDaCliente } from '@/lib/unidades/app-da-cliente'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { ReativarUnidade } from '@/components/admin/reativar-unidade'

interface Props {
  params: Promise<{ id: string }>
}

export default async function BranchDetailPage({ params }: Props) {
  const { id } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(id)
  const ctx = await portalDaRede()
  assertPermission(ctx, 'settings', 'MANAGE')

  const branch = await ler(createAdminClient()
    .from('branches')
    .select(`
      id, name, slug, document, state_registration,
      email, phone, address, city, state, zip_code, horario, fuso,
      is_active, created_at
    `)
    .eq('id', id)
    .eq('tenant_id', ctx.tenantId!)
    .maybeSingle(), 'carregar a unidade')
  // `users.role` saía no embed acima e a coluna não existe desde os cargos
  // dinâmicos: o PostgREST respondia 42703, o `ler` parava e esta tela quebrava
  // para toda unidade. Ninguém aqui lia o cargo — saiu do select (2026-09-27).

  if (!branch) notFound()
  // A sessão só lê sinais (o Heitor, 19/11, "vai na 2"): a unidade se lê pelo
  // servidor, e a abrangência que a RLS conferia se confere aqui.
  if (!alcancaUnidade(ctx, branch.id as string)) notFound()

  // As salas da unidade (D5, 2026-10-30): as ativas e as desativadas.
  const salas = ((await ler(createAdminClient().from('rooms').select('id, name, is_active')
    .eq('branch_id', id).order('name'), 'carregar as salas')) ?? []) as SalaDaUnidade[]

  // O que fica para trás se ela sair do ar (C67, F70) e para onde a equipe pode ir.
  // F72: também na desativada — o que ficou e os caminhos continuam aqui depois do clique.
  const oQueFica = await oQueFicaNaUnidade(createAdminClient(), ctx.tenantId!, id)
  const outrasAtivas = branch.is_active
    ? (await unidadesParaCriar(ctx.tenantId!)).filter(b => b.id !== id).map(b => ({ id: b.id, nome: b.name }))
    : []

  // A29 da 32ª (princípio 3): quem é da unidade é quem a tem entre as unidades
  // dela (a principal ou uma das outras — a régua da Equipe da unidade), e quem
  // atende NELA é o "Atende" (`atende_em`, a régua do cartão em Configurações).
  // Contava só a principal: "0 membros ativos" ao lado de "1 pessoa atende aqui".
  const members = ((await ler(createAdminClient().from('users').select('id, name, is_active')
    .eq('tenant_id', ctx.tenantId!).or(`branch_id.eq.${id},outras_unidades.cs.{${id}}`), 'carregar a equipe da unidade')) ?? []) as
    { id: string; name: string; is_active: boolean }[]
  const activeMembers = members.filter(u => u.is_active).length
  const atendemAqui = ((await ler(createAdminClient().from('users').select('id')
    .eq('tenant_id', ctx.tenantId!).eq('is_active', true).contains('atende_em', [id]), 'carregar quem atende na unidade')) ?? []).length

  return (
    <div style={{ maxWidth: 760 }}>

      {/* Breadcrumb */}
      <div style={{ marginBottom: 24 }}>
        <Link
          href="/admin/settings?tab=unidades"
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 6,
            fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)',
            textDecoration: 'none',
          }}
        >
          <ArrowLeft size={13} /> Configurações · Unidades
        </Link>
      </div>

      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 32 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
            <h1 style={{
              fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)',
              letterSpacing: 'var(--tracking-tight)', color: 'var(--text)', margin: 0,
            }}>
              {branch.name}
            </h1>
            {/* A4 da 44ª (UN-13): a desativada leva o selo de todo o sistema. */}
            {branch.is_active ? <span className="chip chip-success">Ativa</span> : <SeloUnidadeDesativada />}
          </div>
          {/* O endereço cru ("/jardins") não dizia nada (C61, F70): o que se usa é o app da cliente. */}
          {branch.is_active && (
            <p data-app-da-cliente-da-unidade style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', overflowWrap: 'anywhere' }}>
              App da cliente: <b style={{ color: 'var(--text)' }}>{enderecoDoAppDaCliente(await origemDoApp(), branch.slug)}</b>
            </p>
          )}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          {/* Desativar pede confirmação e diz o que fica para trás (C61/C67, F70); reativar é um clique.
              Os dois são da Admin da rede (o Heitor, 18/11: "Configuração da rede toda só pela conta
              admin"): a tela não os mostra a mais ninguém (§14), e a action recusa. */}
          {!mexeNaConfigDaRede(ctx) ? null : branch.is_active ? (
            <DesativarUnidade
              branchId={id} nome={branch.name} oQueFica={oQueFica} outras={outrasAtivas}
              className="btn-secondary" style={{ gap: 6, fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}
            >
              <PowerOff size={13} /> Desativar
            </DesativarUnidade>
          ) : (
            // D10 da 33ª: a recusa (o limite do plano) aparece ao lado do botão, não na tela de erro.
            <ReativarUnidade
              reativar={async () => {
                'use server'
                const r = await toggleBranchStatus(id, true)
                return r
              }}
              className="btn-secondary" style={{ gap: 6, fontSize: 'var(--text-xs-sz)', color: 'var(--success)' }}
            />
          )}
        </div>
      </div>

      {/* F72 (D2 da 14ª): a desativada diz o que ficou nela e leva a resolver. */}
      {!branch.is_active && temOQueFicou(oQueFica) && (
        <div data-o-que-ficou className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 20 }}>
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)', fontWeight: 600, lineHeight: 1.5 }}>
            {resumoDoQueFica(branch.name, { ...oQueFica, fixos: [] })} Continua nos totais da rede, com o selo “Unidade desativada”.
          </p>
          <CaminhosDoQueFicou branchId={id} oQueFica={oQueFica} />
        </div>
      )}

      {/* Equipe da unidade — resumo rápido */}
      <div className="card-sm" style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 28, padding: '12px 18px' }}>
        <Users size={16} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
        <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
          <strong style={{ fontWeight: 'var(--weight-extrabold)' }}>{activeMembers}</strong>
          <span style={{ color: 'var(--text-muted)' }}>
            {' '}membro{activeMembers !== 1 ? 's' : ''} ativo{activeMembers !== 1 ? 's' : ''}
            {members.length > activeMembers ? ` · ${members.length - activeMembers} inativo${members.length - activeMembers !== 1 ? 's' : ''}` : ''}
          </span>
        </span>
        {branch.is_active && (
          <span data-quem-atende-na-unidade style={{ fontSize: 'var(--text-xs-sz)', color: atendemAqui ? 'var(--text-muted)' : 'var(--warning)' }}>
            {atendemAqui === 0 ? 'Ninguém atende nesta unidade ainda' : atendemAqui === 1 ? '1 pessoa atende aqui' : `${atendemAqui} pessoas atendem aqui`}
          </span>
        )}
      </div>

      {/* Formulário de edição */}
      <BranchEditForm branch={branch as unknown as ComponentProps<typeof BranchEditForm>['branch']} />

      <SalasDaUnidade branchId={id} salas={salas} />

    </div>
  )
}
