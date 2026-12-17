import { emailParaMostrar } from '@/lib/conta/email-do-membro'
import { cargosAcimaDoMeu } from '@/lib/equipe/cargo-acima'
import { unidadesParaCriar, unidadesParaLer } from '@/lib/unidades/da-tela'
import { getCachedTodasAsUnidades } from '@/lib/cached-queries'
import { desativadasDoMembro } from '@/lib/unidades/do-membro'
import { assertPermission, can, temRecurso, unidadesDoContexto, alcancaUnidade } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { unidadeDoFiltroDaEquipe } from '@/lib/equipe/unidade-do-filtro'
import { contagemDeMembros } from '@/lib/equipe/contagem'
import { DesativarMembro } from '@/components/admin/desativar-membro'
import { ComissaoDoMembro, SemComissao } from '@/components/admin/comissao-do-membro'
import { regrasDaRede, procedimentosParaComissao, procedimentosComComissaoGeral, configDeComissaoDaRede } from '@/lib/comissoes/leitura'
import { cargosQueVendem } from '@/lib/vendas/equipe-da-venda'
import { AdminTeamForm } from '@/components/admin/team-form'
import { TeamMemberEdit } from '@/components/admin/team-member-edit'
import { fusosDasUnidades } from '@/lib/unidades/fuso-da-unidade'
import { TeamFilters } from '@/components/admin/team-filters'
import { ReativarMembro } from '@/components/admin/reativar-membro'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import { iniciaisDoNome } from '@estetica-os/utils'
import { ler } from '@/lib/db'
import { contemSemAcento, termoDaUrl } from '@/lib/texto'
import { falaDaTela } from '@/lib/unidades/uma-so'
import { createAdminClient } from '@/lib/supabase/admin'
import { listaDeUnidades, unidadesDaLinhaDaEquipe, seloDoAtende } from '@/lib/equipe/atende'
import { Dica } from '@/components/shared/dica'
import { cargosQueSeDaoPelaEquipe, avisoDoMembroSemAcesso } from '@/lib/cargos/sem-acesso'
import { cargosSemAcesso } from '@/lib/equipe/cargos-sem-acesso'
import { abreAEquipe } from '@/lib/equipe/quem-abre-a-equipe'

function Initials({ name }: { name: string }) {
  const letters = iniciaisDoNome(name)
  return (
    <div style={{
      width: 36, height: 36, borderRadius: '50%',
      background: 'var(--brand-soft)', border: '1.5px solid var(--brand-soft-border)',
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      fontSize: 'var(--text-2xs)', fontWeight: 'var(--weight-bold)', color: 'var(--brand)',
      flexShrink: 0,
    }}>
      {letters}
    </div>
  )
}

export default async function AdminTeamPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; branch?: string; unidade?: string; role?: string; status?: string }>
}) {
  const ctx = await portalDaRede()
  // "Ver" abre a lista sem as ações, como já acontece no portal da unidade.
  // Antes o menu aparecia com Ver e o clique caía em Forbidden.
  // D5 da 40ª (CM-04): quem muda a comissão (o Financeiro em Gerenciar) chega ao chip sem a Equipe.
  if (!abreAEquipe(ctx.permissions, temRecurso(ctx, 'comissoes'))) assertPermission(ctx, 'team', 'VIEW')
  const canManage = ctx.permissions.team === 'MANAGE'

  const { q = '', branch: doFiltro = '', unidade = '', role = '', status = '' } = await searchParams
  // D3 da 53ª (CLAUDE.md §6): o drill-down da rede é `?unidade=<id|slug>`; o `?branch=` do filtro segue valendo.
  const branch = unidadeDoFiltroDaEquipe({ branch: doFiltro, unidade }, await unidadesParaLer(ctx.tenantId!), id => alcancaUnidade(ctx, id))

  const admin = createAdminClient()
  // A sessão só lê sinais (o Heitor, 19/11, "vai na 2"): a equipe se lê pelo
  // servidor, e a abrangência que a RLS de `users` aplicava vai na consulta.
  const minhas = unidadesDoContexto(ctx)

  // Dados para os filtros + lista de membros em paralelo
  const [branches, tenantRoles, membersResult] = await Promise.all([
    // Onde a pessoa entra e atende: as unidades ATIVAS (lib/unidades/da-tela).
    unidadesParaCriar<{ horario: unknown }>(ctx.tenantId!, 'horario'),

    ler(admin
      .from('tenant_roles')
      .select('id, key, label, is_system')
      .eq('tenant_id', ctx.tenantId!)
      .order('is_system', { ascending: false })
      .order('label'), 'carregar os cargos'),

    ler((() => {
      let query = admin
        .from('users')
        .select('id, name, email, role_id, is_active, branch_id, outras_unidades, provides_services, atende_em, atende_em_todas, horario, comissao_venda_pct, registro_conselho, conta_excluida_em, branches(name)')
        .eq('tenant_id', ctx.tenantId!)
      if (minhas) query = query.or(`branch_id.in.(${minhas.join(',')}),outras_unidades.ov.{${minhas.join(',')}}`)

      // A unidade do filtro: a principal ou uma das outras (EQ1a). Só um uuid entra no `or`.
      if (/^[0-9a-f-]{36}$/i.test(branch)) query = query.or(`branch_id.eq.${branch},outras_unidades.cs.{${branch}}`)
      else if (branch) query = query.eq('branch_id', branch)
      if (role)   query = query.eq('role_id', role)
      if (status === 'active')   query = query.eq('is_active', true)
      if (status === 'inactive') query = query.eq('is_active', false)

      return query.order('name')
    })(), 'carregar a equipe'),
  ])

  // A busca por nome/e-mail é feita aqui, sem acento ("joao" acha "João").
  // Ia crua para dentro do `.or()` do PostgREST — uma vírgula ou um parêntese
  // digitados quebravam a consulta. A equipe de uma rede é lista curta.
  const termo   = termoDaUrl(q)
  const members = (membersResult ?? []).filter(m => contemSemAcento([m.name, emailParaMostrar(m) ?? ''], termo))

  // A comissão de cada um é do financeiro, não da equipe: quem gere a equipe
  // sem `financial: MANAGE` não vê nem muda quanto cada um ganha.
  const podeComissao = can(ctx, 'financial', 'MANAGE') && temRecurso(ctx, 'comissoes')
  const [regras, procedimentos, comGeral, quemVende, configDaComissao] = podeComissao
    ? await Promise.all([regrasDaRede(ctx.tenantId!), procedimentosParaComissao(ctx.tenantId!, ctx.branchId), procedimentosComComissaoGeral(ctx.tenantId!, ctx.branchId), cargosQueVendem(ctx.tenantId!), configDeComissaoDaRede(ctx.tenantId!)])
    : [null, [], [], new Set<string>(), null]
  // O Heitor, 25/11 ("Diz o percentual da rede"): o chip de quem vende diz a comissão de venda da rede.
  const vendaDaRede = configDaComissao ? { plano: configDaComissao.plano_pct, produto: configDaComissao.produto_pct } : undefined

  // Na rede de uma unidade (PO2), o cargo "Admin da rede" é "Admin".
  const fala = await falaDaTela(ctx.tenantId)
  // A11 da 26ª: o fuso de cada unidade — a edição diz em que relógio vale o horário próprio.
  const fusos = await fusosDasUnidades(ctx.tenantId)
  const allRoles = (tenantRoles ?? []).map(r => ({ ...r, label: fala(r.label) }))
  // Cargos atribuíveis pela UI: os da rede e o "Não definido" (item 20 de
  // 18/11, o Heitor: "pode criar, e quem tem cargo não definido não tem
  // permissão de nada"); o Admin da rede entra abaixo, só para quem o tem.
  const assignableRoles = cargosQueSeDaoPelaEquipe(allRoles)
  // Item 21: os cargos que não abrem módulo nenhum (o "Não definido" e o da rede todo em Sem acesso).
  const semAcesso = await cargosSemAcesso(createAdminClient(), ctx, allRoles)
  // O cargo de SISTEMA Admin da rede (`key` + `is_system`, nunca o rótulo —
  // lib/equipe/admin-da-rede.ts). Revisão do Heitor (2026-10-29): só quem o TEM
  // dá esse cargo e altera quem o tem; a própria Admin edita "atende", comissão
  // e horário com o cargo travado (D2). As actions conferem de novo.
  const cargoDeAdmin = allRoles.find(r => r.key === 'NETWORK_ADMIN' && r.is_system)
  const souAdmin = !!cargoDeAdmin && ctx.roleId === cargoDeAdmin.id
  // A11 da 40ª (EQ-13): a última Admin ativa não é rebaixada nem desativada — a
  // janela dela não diz "outra Admin da rede muda." quando não há outra.
  const souAUltimaAdmin = souAdmin && cargoDeAdmin && ctx.internalUserId
    ? ((await ler(admin.from('users').select('id').eq('tenant_id', ctx.tenantId!).eq('role_id', cargoDeAdmin.id)
        .eq('is_active', true).neq('id', ctx.internalUserId).limit(1), 'contar as Admins da rede')) ?? []).length === 0
    : false
  // A9 da 7ª simulação: a Admin vem PRIMEIRO, como na tela de Cargos (era a última da lista).
  // C62 (F70; H7 = b): o cargo com mais acesso que o de quem age aparece
  // desligado, dizendo por quê — a action também recusa.
  const acimaDoMeu = await cargosAcimaDoMeu(createAdminClient(), ctx, assignableRoles.filter(r => !r.is_system).map(r => r.id), souAdmin)
  const comTrava = assignableRoles.map(r => (acimaDoMeu.has(r.id) ? { ...r, acimaDoMeu: true } : r))
  const rolesParaDar = (souAdmin && cargoDeAdmin ? [cargoDeAdmin, ...comTrava] : comTrava)
    .map(r => ({ ...r, semAcesso: semAcesso.has(r.id) }))
  /** Quem age pode mexer neste membro? A Admin da rede, só outra Admin (ou ela mesma). */
  const podeMexerEm = (m: { id: string; role_id: string | null }) =>
    !cargoDeAdmin || m.role_id !== cargoDeAdmin.id || souAdmin || m.id === ctx.internalUserId
  // Mapa id → label (inclui sistema, para exibir o Admin da rede)
  const roleLabel = Object.fromEntries(allRoles.map(r => [r.id, r.label]))
  // Filtro por cargo: value = role_id
  const filterRoles = allRoles.map(r => ({ key: r.id, label: r.label }))

  const branchMap: Record<string, string> = {}
  for (const b of branches ?? []) branchMap[b.id] = b.name
  // A5 da 44ª (princípio 3): a edição mostra a unidade desativada que a pessoa tem.
  const todasAsUnidades = await getCachedTodasAsUnidades(ctx.tenantId!)

  const hasFilters = !!(q || branch || role || status)

  // O "Atende" por unidade (decisão 2 da 8ª): a unidade sem ninguém marcado
  // (a nova nasce assim — princípio 6) diz, e quem atende diz onde.
  const ativosQueAtendem = (await ler(createAdminClient().from('users').select('atende_em')
    .eq('tenant_id', ctx.tenantId!).eq('is_active', true).eq('provides_services', true), 'carregar onde a equipe atende')) ?? []
  const comAlguem = new Set(ativosQueAtendem.flatMap(u => (u.atende_em as string[] | null) ?? []))
  const semNinguem = (branches ?? []).filter(b => !comAlguem.has(b.id))
  const variasUnidades = (branches ?? []).length > 1
  const ondeAtende = (m: { atende_em?: string[] | null }) =>
    (branches ?? []).filter(b => (m.atende_em ?? []).includes(b.id)).map(b => b.name)
  // A24 da 20ª (princípio 3): o desativado não leva o selo "Atende em…".
  const selo = (m: { is_active: boolean | null; provides_services: boolean | null; atende_em?: string[] | null }) =>
    seloDoAtende({ ativo: !!m.is_active, atende: !!m.provides_services, onde: ondeAtende(m), variasUnidades })

  return (
    <div>
      <RealtimeRefresher topicos={['equipe']} />
      {/* Header */}
      {/* `flexWrap` para o botão de adicionar descer em vez de espremer o
          título quando a largura não dá para os dois lado a lado. */}
      <div style={{
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
        gap: 12, flexWrap: 'wrap', marginBottom: 24,
      }}>
        <div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--text-muted)' }}>
            <h1 style={{
              fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)',
              letterSpacing: 'var(--tracking-tight)', color: 'var(--text)',
            }}>
              Equipe
            </h1>
            {/* A11 da 12ª (princípio 3): quem só vê a equipe lê por que não há lápis nem
                "Novo membro" — na dica do título (2026-11-16). */}
            {!canManage && (
              <Dica rotulo="Sobre a equipe">
                <span data-equipe-so-leitura>Você vê a equipe. Cadastrar e editar é de quem tem a Equipe em Gerenciar no cargo.</span>
              </Dica>
            )}
          </div>
          <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)', marginTop: 4 }}>
            {fala(contagemDeMembros(members.length, hasFilters ? 'encontrados' : 'em toda a rede'))}
          </p>
        </div>
        {canManage && (
          <AdminTeamForm branches={branches ?? []} roles={rolesParaDar} isNetworkAdmin={ctx.branchId === null} podeComissao={podeComissao}
            cargoDeAdminId={souAdmin && cargoDeAdmin ? cargoDeAdmin.id : null} />
        )}
      </div>

      {semNinguem.length > 0 && (
        <p data-ninguem-atende role="status" style={{
          marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--radius-field-token)',
          background: 'var(--warning-soft)', color: 'var(--warning)', fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)',
        }}>
          {/* A13 da 39ª (princípio 7, o Heitor, 26/11: intuitivo não é explicativo): a faixa diz o
              estado, sem o caminho até o “Atende clientes”. */}
          {semNinguem.length === 1 && !variasUnidades
            ? 'Ninguém atende nesta unidade ainda.'
            : `Ninguém atende ${semNinguem.length === 1 ? 'na unidade' : 'nas unidades'} ${listaDeUnidades(semNinguem.map(b => b.name))} ainda.`}
        </p>
      )}

      {/* Filtros */}
      <div style={{ marginBottom: 16 }}>
        <TeamFilters
          branches={branches ?? []}
          roles={filterRoles}
          initialQ={q}
          initialBranch={branch}
          initialRole={role}
          initialStatus={status}
        />
      </div>

      {/* Tabela */}
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        {!members.length ? (
          <div style={{ padding: '48px 24px', textAlign: 'center' }}>
            <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-sm-sz)' }}>
              {hasFilters
                ? 'Nenhum membro encontrado com esses filtros.'
                : 'Nenhum membro cadastrado ainda.'}
            </p>
          </div>
        ) : (
          /* Rede de segurança: se a tela for MUITO estreita, a tabela rola na
             horizontal em vez de empurrar a página inteira para o lado.
             `cards-mobile`: no celular cada membro vira um bloco. Antes duas
             colunas eram simplesmente escondidas (`hide-mobile`) e o resto
             ainda rolava 38px na horizontal — agora nada some nem rola. */
          <div style={{ overflowX: 'auto' }}>
          <table className="cards-mobile" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 320 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)' }}>
                {/* Unidade e cargo saem da tabela no celular e reaparecem sob o
                    nome: cinco colunas em 390px ou viram rolagem lateral sem
                    fim, ou espremem o nome — que é a única coluna que importa
                    para achar alguém. */}
                {([
                  { h: 'Membro',   cls: '' },
                  { h: 'Unidade',  cls: 'hide-mobile' },
                  { h: 'Cargo',    cls: 'hide-mobile' },
                  { h: 'Situação', cls: '' },
                  // R64 (o Heitor, 30/11): a coluna da comissão, com ✓ ou ✗ em cada linha.
                  ...(regras ? [{ h: 'Comissão', cls: '' }] : []),
                  { h: '',         cls: '' },
                ]).map(({ h, cls }) => (
                  <th key={h} className={cls} style={{
                    padding: '12px 20px', textAlign: 'left',
                    fontSize: 'var(--text-overline)', fontWeight: 'var(--weight-bold)',
                    letterSpacing: 'var(--tracking-overline)', textTransform: 'uppercase',
                    color: 'var(--text-muted)',
                  }}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {members.map((m, i) => {
                const principal = (m.branches as unknown as { name: string } | null)?.name
                  ?? (m.branch_id ? branchMap[m.branch_id] : null)
                // As unidades dela (EQ1a): a principal e as outras, "A (principal), B e C" (A28 da 18ª).
                const outras = ((m as { outras_unidades?: string[] | null }).outras_unidades ?? []).map(u => branchMap[u]).filter(Boolean) as string[]
                const branchName = m.branch_id
                  ? unidadesDaLinhaDaEquipe(principal ?? '—', outras)
                  : fala('A rede inteira')
                const label = (m.role_id ? roleLabel[m.role_id] : null) ?? '—'

                return (
                  <tr
                    key={m.id}
                    style={{ borderBottom: i < members.length - 1 ? '1px solid var(--hairline)' : undefined }}
                  >
                    <td data-label="" style={{ padding: '14px 20px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <Initials name={m.name} />
                        <div>
                          <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 'var(--weight-bold)', color: 'var(--text)' }}>
                            {m.name}
                          </p>
                          <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)', marginTop: 1 }}>
                            {emailParaMostrar(m)}
                          </p>
                          {/* Item 21 de 18/11: o cargo dela não abre módulo nenhum — avisa, à vista. */}
                          {m.is_active && !!m.role_id && semAcesso.has(m.role_id) && (
                            <p data-sem-acesso style={{
                              fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-semibold)', color: 'var(--warning)',
                              marginTop: 3, maxWidth: 360,
                            }}>
                              {avisoDoMembroSemAcesso(!!m.provides_services)}
                            </p>
                          )}
                          {/* Cargo, unidade e "atende" moram AQUI no celular,
                              numa linha só. As colunas próprias existem, mas
                              saem com .so-desktop: repetidas no card elas diziam
                              a mesma coisa duas vezes, e o chip do cargo não
                              cabia em meia largura — quebrava e deixava o card
                              torto. */}
                          <p className="show-mobile" style={{
                            fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)',
                            marginTop: 3, gap: 5, flexWrap: 'wrap',
                          }}>
                            {label}
                            {selo(m) ? ` · ${selo(m)}` : ''}
                            {' · '}
                            {branchName}
                          </p>
                        </div>
                      </div>
                    </td>

                    <td data-label="Unidade" className="so-desktop" style={{ padding: '14px 20px' }}>
                      {/* A26 da 21ª: a coluna espremida quebrava em 6 linhas. Uma
                          largura mínima no span (o td a tabela ignora), até duas
                          linhas, e a lista inteira no title (design.md, A36 da 12ª). */}
                      <span data-unidades-do-membro title={branchName} style={{
                        fontSize: 'var(--text-sm-sz)', color: 'var(--text-soft)',
                        display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden',
                        minWidth: 200, maxWidth: 320,
                      }}>
                        {branchName}
                      </span>
                    </td>

                    <td data-label="Cargo" className="so-desktop" style={{ padding: '14px 20px' }}>
                      {/* A13 da 25ª: o "Atende em A e B" (nowrap) espremia as ações; os chips quebram a
                          linha, e o selo, até duas linhas, com o texto inteiro no title (design.md). */}
                      <div data-cargo-do-membro style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                      <span className="chip chip-brand">{label}</span>
                      {selo(m) && (
                        <span className="chip chip-success" data-atende-em title={selo(m) ?? undefined}>
                          <span style={{ whiteSpace: 'normal', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', maxWidth: 200 }}>
                            {selo(m)}
                          </span>
                        </span>
                      )}
                      </div>
                    </td>

                    <td data-label="Situação" data-par style={{ padding: '14px 20px' }}>
                      <span className={m.is_active ? 'chip chip-success' : 'chip chip-muted'}>
                        {m.is_active ? 'Ativo' : (m as { conta_excluida_em?: string | null }).conta_excluida_em ? 'Conta excluída' : 'Inativo'}
                      </span>
                    </td>

                    {/* R64 (o Heitor, 30/11: "Coloca um header de comissão na coluna"): ✓ ou ✗, a frase na dica. */}
                    {regras && (
                      <td data-label="Comissão" style={{ padding: '14px 20px' }}>
                        {podeMexerEm(m) && ((m.provides_services || regras.has(m.id) || (!!m.role_id && quemVende.has(m.role_id as string)) || (m as { comissao_venda_pct?: number | null }).comissao_venda_pct != null)
                          ? <ComissaoDoMembro membro={{ id: m.id, nome: m.name }} regras={regras.get(m.id) ?? []}
                              procedimentos={procedimentos} comGeral={comGeral} atende={!!m.provides_services}
                              vendaPct={(m as { comissao_venda_pct?: number | null }).comissao_venda_pct ?? null} vendaDaRede={vendaDaRede} />
                          : <SemComissao />)}
                      </td>
                    )}

                    <td data-label="" style={{ padding: '14px 20px', textAlign: 'right' }}>
                      {/* A5 da 22ª: a 1440 px a coluna cortava ("Cargo e uni…"): as ações quebram a linha. */}
                      <div data-acoes-do-membro style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', alignItems: 'center', gap: 2 }}>
                      {canManage && podeMexerEm(m) && <TeamMemberEdit
                        member={{
                          id:               m.id,
                          name:             m.name,
                          email:            emailParaMostrar(m) ?? '',
                          roleId:           m.role_id ?? null,
                          branchId:         m.branch_id ?? null,
                          outrasUnidades:   ((m as { outras_unidades?: string[] | null }).outras_unidades ?? []) as string[],
                          providesServices: !!m.provides_services, horario: (m as { horario?: unknown }).horario ?? null,
                          atendeEm: ((m as { atende_em?: string[] | null }).atende_em ?? []) as string[],
                          atendeEmTodas: !!(m as { atende_em_todas?: boolean | null }).atende_em_todas,
                          registroConselho: (m as { registro_conselho?: string | null }).registro_conselho ?? null,
                        }}
                        branches={branches ?? []}
                        desativadas={desativadasDoMembro(todasAsUnidades, {
                          branchId: m.branch_id ?? null, outrasUnidades: (m as { outras_unidades?: string[] | null }).outras_unidades ?? [],
                        })}
                        fusos={fusos}
                        editaveisDoAtende={ctx.branchId === null ? null : [ctx.branchId]}
                        roles={rolesParaDar}
                        canChooseScope={ctx.branchId === null}
                        redirectPath="/admin/team"
                        // Travado só para a própria Admin; outra Admin troca o cargo dela.
                        cargoFixo={cargoDeAdmin && m.role_id === cargoDeAdmin.id && m.id === ctx.internalUserId
                          ? { id: cargoDeAdmin.id, label: cargoDeAdmin.label, ultimaAdmin: souAUltimaAdmin } : undefined}
                        cargoDeAdminId={souAdmin ? cargoDeAdmin?.id : undefined}
                      />}
                      {/* Não se oferece desativar a si mesmo: trancaria a pessoa do lado de fora
                          (a action também recusa). A Admin da rede, só outra Admin. */}
                      {canManage && m.id !== ctx.internalUserId && podeMexerEm(m) && (m.is_active ? (
                        <DesativarMembro membroId={m.id} nome={m.name} redirectPath="/admin/team" atende={!!m.provides_services} />
                      ) : (
                        (m as { conta_excluida_em?: string | null }).conta_excluida_em
                        // R86 (o Heitor, 2026-12-03): quem excluiu a conta não volta; o que ficou se repassa.
                        ? <DesativarMembro membroId={m.id} nome={m.name} redirectPath="/admin/team" atende={!!m.provides_services} contaExcluida />
                        : <ReativarMembro membroId={m.id} nome={m.name} atende={!!m.provides_services} redirectPath="/admin/team" />
                      ))}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
          </div>
        )}
      </div>
    </div>
  )
}
