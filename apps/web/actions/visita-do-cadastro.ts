'use server'

import { headers } from 'next/headers'
import { createAdminClient } from '@/lib/supabase/admin'
import { resumoDoEndereco } from '@/lib/cadastro/email-a-confirmar'
import { ehVisita } from '@/lib/cadastro/visita'
import { origemDoCadastro } from '@estetica-os/nucleo/lib/cadastro/origem'

const ROBO = /bot|crawl|spider|facebookexternalhit|lighthouse/i

/**
 * Alguém abriu o cadastro (o funil da aba "Em teste" do sistema, o Heitor,
 * 2026-12-24). Roda sem sessão: aceita só o número sorteado na aba e o endereço
 * da página, de onde tira a campanha. Falhar não muda nada para quem se cadastra.
 */
export async function registrarVisitaDoCadastro(id: string, busca: string, referrer: string): Promise<void> {
  if (!ehVisita(id) || typeof busca !== 'string' || typeof referrer !== 'string') return
  if (ROBO.test((await headers()).get('user-agent') ?? '')) return
  const origem = origemDoCadastro(new URLSearchParams(busca.slice(0, 4000)), referrer.slice(0, 2000))
  const { error } = await createAdminClient().rpc('cadastro_visita', {
    p_id: id, p_ip: await resumoDoEndereco() ?? '', p_origem: origem ?? {},
  })
  if (error) console.error('[cadastro] visita:', error.message)
}
