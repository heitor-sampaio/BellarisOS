'use server'

import { getTenantContext } from '@/lib/auth'
import { recusaDaConfigDaRede } from '@/lib/configuracao-da-rede'
import { bloqueioDoSuporte } from '@/lib/suporte/travas'
import { mensagemDoErro } from '@/lib/db'
import { aplicarEscolha, ativosEExcedente } from '@/lib/planos/aplicar-escolha'
import type { Ativos } from '@/lib/planos/escolha-do-plano'
import { ENTRADA_DA_ESCOLHA } from '@/lib/planos/entrada-da-escolha'

/**
 * A Admin da rede escolhe o que fica no plano que passou a valer (a troca
 * feita pelo sistema, o fim do teste com plano menor): o resto é desativado
 * agora, e a equipe volta a trabalhar (R122-1, o Heitor, 17/12: "A equipe
 * inteira fica parada até a escolha"). Só a Admin da rede (o cargo de sistema
 * gravado), fora da sessão de suporte. Devolve `{ error }`, nunca lança.
 */
export async function escolherOQueFicaNoPlano(entrada: unknown): Promise<{ error?: string }> {
  const ctx = await getTenantContext()
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  const travado = bloqueioDoSuporte(ctx, 'escolher o que fica no plano')
  if (travado) return { error: travado }
  const escolha = ENTRADA_DA_ESCOLHA.safeParse(entrada)
  if (!escolha.success) return { error: 'A escolha veio inválida. Recarregue a página e tente de novo.' }
  try {
    return await aplicarEscolha(ctx, { saem: escolha.data.saem })
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}

/**
 * O que está ativo na rede (unidades, equipe, números), para a escolha dentro
 * do "Mudar plano" da Assinatura. Só a Admin da rede, como a própria aba.
 */
export async function oQueEstaAtivoNaRede(): Promise<{ ativos: Ativos; eu: string | null } | { error: string }> {
  const ctx = await getTenantContext()
  const daRede = recusaDaConfigDaRede(ctx)
  if (daRede) return { error: daRede }
  try {
    const { ativos } = await ativosEExcedente(ctx.tenantId!)
    return { ativos, eu: ctx.internalUserId }
  } catch (e) {
    return { error: mensagemDoErro(e) }
  }
}
