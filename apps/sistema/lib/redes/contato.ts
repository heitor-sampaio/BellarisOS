import 'server-only'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler, lerTodas } from '@estetica-os/nucleo/lib/db'
import { acompanharTestes, type AnotacaoDoBanco, type RedeEmTeste, type RedeEmTesteDoBanco } from '@/lib/redes/em-teste'
import { textoDosEmails, type EmailsDaRede } from '@/lib/redes/emails-do-teste'
import type { RedeAcompanhada } from '@/components/sistema/acompanhamento-da-rede'

/** As anotações das redes, em lotes: a lista de ids vai na URL do PostgREST. */
export async function lerAnotacoes(ids: string[]): Promise<AnotacaoDoBanco[]> {
  const admin = createAdminClient()
  const lotes: string[][] = []
  for (let i = 0; i < ids.length; i += 100) lotes.push(ids.slice(i, i + 100))
  const linhas = (await Promise.all(lotes.map(lote => lerTodas((de, ate) => admin.from('platform_trial_notes')
    .select('id, tenant_id, nota, proximo_contato, created_at, updated_at, platform_staff(name)')
    .in('tenant_id', lote)
    .order('created_at', { ascending: false }).order('id').range(de, ate), 'carregar as anotações')))).flat()
  return (linhas as unknown as {
    id: string; tenant_id: string; nota: string; proximo_contato: string | null; created_at: string
    updated_at: string | null; platform_staff: { name: string } | null
  }[]).map(({ platform_staff, ...n }) => ({ ...n, autor: platform_staff?.name ?? null }))
}

export const anotacoesDaTela = (anotacoes: AnotacaoDoBanco[]): RedeAcompanhada['anotacoes'] => anotacoes.map(a => ({
  id: a.id, nota: a.nota, proximoContato: a.proximo_contato, em: a.created_at,
  editadaEm: a.updated_at ?? null, autor: a.autor,
}))

export const contatoDaLinha = (r: RedeEmTeste, emails: EmailsDaRede | undefined, agora: Date): RedeAcompanhada => ({
  id: r.id, nome: r.nome, email: r.email, telefone: r.telefone, responsavel: r.responsavel,
  emails: emails ? textoDosEmails(emails, agora) : null,
  anotacoes: anotacoesDaTela(r.anotacoes),
})

/**
 * O contato de UMA rede, em qualquer situação. Quem a criou vem de
 * `plataforma_redes_em_teste`, que só tem a rede em teste e a que saiu há até 30
 * dias; nas outras fica o contato da própria rede.
 */
export async function lerContatoDaRede(
  rede: { id: string; nome: string; email: string | null; telefone: string | null }, agora: Date,
): Promise<RedeAcompanhada> {
  const admin = createAdminClient()
  const [linha, anotacoes, emails] = await Promise.all([
    ler(admin.rpc('plataforma_redes_em_teste').eq('id', rede.id).maybeSingle(), 'carregar quem criou a rede') as Promise<RedeEmTesteDoBanco | null>,
    lerAnotacoes([rede.id]),
    ler(admin.rpc('emails_do_teste_resumo').eq('tenant_id', rede.id).maybeSingle(), 'carregar os e-mails do teste') as Promise<EmailsDaRede | null>,
  ])
  if (linha) {
    const { redes, saidas } = acompanharTestes([linha], anotacoes, agora)
    return contatoDaLinha([...redes, ...saidas][0]!, emails ?? undefined, agora)
  }
  return {
    id: rede.id, nome: rede.nome, email: rede.email, telefone: rede.telefone, responsavel: null,
    emails: emails ? textoDosEmails(emails, agora) : null, anotacoes: anotacoesDaTela(anotacoes),
  }
}
