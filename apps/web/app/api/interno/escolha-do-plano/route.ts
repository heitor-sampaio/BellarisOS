import { NextResponse, type NextRequest } from 'next/server'
import { z } from 'zod'
import type { TenantContext } from '@estetica-os/types'
import { segredoInternoConfere } from '@estetica-os/nucleo/lib/interno'
import { comoOAtor } from '@estetica-os/nucleo/lib/supabase/ator-da-escrita'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler, mensagemDoErro } from '@/lib/db'
import { getCachedMember } from '@/lib/cached-queries'
import { ALL_PERMISSIONS, ALL_REPORT_TABS } from '@/lib/permissions'
import { aplicarEscolha } from '@/lib/planos/aplicar-escolha'
import { ENTRADA_DA_ESCOLHA } from '@/lib/planos/entrada-da-escolha'

/**
 * A descida de plano que a rede agendou passou a valer (o cron do SISTEMA a
 * aplicou), e ela levava a escolha do que fica (R122-2, o Heitor, 17/12:
 * "Quando o plano menor começa a valer, no próximo ciclo"). O sistema pede
 * aqui, ao app da rede, que desative o resto pelos mesmos caminhos do
 * Desativar de hoje (`aplicarEscolha`): o repasse, o Auth, o cache do membro e
 * a uazapi moram neste app.
 *
 * Pública no proxy: se defende pelo segredo entre os apps (`INTERNO_SECRET`),
 * como `/api/interno/expirar`. Age em nome de quem escolheu, e só se ela ainda
 * é a Admin da rede ativa (o cargo de sistema gravado); senão, nada sai, e o
 * portão (R122-1) leva a Admin da rede à escolha.
 */
export const dynamic = 'force-dynamic'

const CORPO = z.object({ tenantId: z.string().uuid(), escolha: ENTRADA_DA_ESCOLHA })

export async function POST(req: NextRequest) {
  if (!segredoInternoConfere(req.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Sem acesso.' }, { status: 401 })
  }
  const corpo = CORPO.safeParse(await req.json().catch(() => null))
  if (!corpo.success || !corpo.data.escolha.ator) return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  const { tenantId, escolha } = corpo.data
  const ator = escolha.ator!
  try {
    const linha = await ler(createAdminClient().from('users').select('auth_id')
      .eq('id', ator.id).eq('tenant_id', tenantId).maybeSingle(), 'buscar quem escolheu') as { auth_id: string | null } | null
    const membro = linha?.auth_id ? await getCachedMember(linha.auth_id) : null
    if (!linha?.auth_id || !membro?.isActive || !membro.ehAdminDaRede || membro.id !== ator.id) {
      return NextResponse.json({ error: 'Quem escolheu não é mais a Admin da rede.' })
    }
    // O contexto da Admin da rede que escolheu: a rede inteira, com tudo.
    const ctx: TenantContext = {
      userId: linha.auth_id, internalUserId: membro.id, userName: membro.name, roleLabel: membro.roleLabel ?? '',
      tenantId, branchId: null, unidades: null, role: 'NETWORK_ADMIN', roleId: membro.roleId ?? null,
      clientId: null, permissions: ALL_PERMISSIONS, reportTabs: [...ALL_REPORT_TABS],
      providesServices: membro.providesServices ?? false, atendeEm: membro.atendeEm ?? [],
      isNetworkAdmin: true, isClient: false, plano: null,
    }
    const r = await comoOAtor(linha.auth_id, () => aplicarEscolha(ctx, { saem: escolha.saem }))
    return NextResponse.json(r.error ? { error: r.error } : { ok: true })
  } catch (e) {
    console.error('[interno/escolha-do-plano]', tenantId, mensagemDoErro(e))
    return NextResponse.json({ error: 'Não deu para aplicar a escolha.' }, { status: 502 })
  }
}
