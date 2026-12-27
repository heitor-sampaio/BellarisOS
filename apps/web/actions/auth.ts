'use server'

import { origemPublicaDe } from '@/lib/origem'
import { erroDoAuth } from '@/lib/erro-do-auth'
import { headers } from 'next/headers'
import { after } from 'next/server'
import { emSessaoDeSuporte } from '@/lib/suporte/sessao'

import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { LoginSchema, RegisterSchema, ResetPasswordSchema, UpdatePasswordSchema } from '@estetica-os/validators'
import type { JwtClaims } from '@estetica-os/types'
import { destinoPelosClaims, contaSemVinculo } from '@/lib/destino-da-sessao'
import { bonusDePrimeiroAcesso } from '@/lib/fidelidade/bonus'
import { semearRede, fimDoTesteParaHoje } from '@/lib/redes/criar'
import { comLoginNovo } from '@/lib/login-novo'
import { visitaConcluida } from '@/lib/cadastro/visita'
import { liberarEntrada, liberarQuemFicouNoMeio, muitosCadastrosDaqui } from '@/lib/cadastro/email-a-confirmar'
import { telefoneDoCadastro } from '@estetica-os/utils'
import { destinoPedido } from '@/lib/destino-pedido'
import { enviarEmailsDoTeste } from '@/lib/emails-do-teste/enviar'
import { registrarEntradaNaAuditoria } from '@/lib/auditoria/entrada'
import { registrarEntradaDaClienteNaAuditoria } from '@/lib/clientes/entrada-na-auditoria'

export async function registerAction(
  _prevState: { error: string } | { concluido: true } | undefined,
  formData: FormData,
) {
  const raw = {
    email:           formData.get('email'),
    password:        formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  }

  const parsed = RegisterSchema.safeParse(raw)
  if (!parsed.success) {
    const msg = parsed.error.errors[0]?.message ?? 'Dados inválidos'
    return { error: msg }
  }

  const { password } = parsed.data
  const email = parsed.data.email.toLowerCase()
  // O nome de quem se cadastra (o Heitor, 2026-12-27: "pedir nome no cadastro tambem"). O e-mail digitado
  // no lugar dele é recusado: era o que ficava gravado como nome até hoje.
  const nome = String(formData.get('nome') ?? '').trim().replace(/\s+/g, ' ')
  if (!/\p{L}/u.test(nome) || nome.includes('@') || nome.length > 100) return { error: 'Informe o seu nome.' }
  // O WhatsApp de quem se cadastra (o Heitor, 2026-12-23: "coloca o whatsapp no cadastro").
  const whatsapp = telefoneDoCadastro(String(formData.get('whatsapp') ?? ''))?.gravar
  if (!whatsapp) return { error: 'Informe o WhatsApp com DDD.' }
  if (await muitosCadastrosDaqui()) return { error: 'Muitos cadastros seguidos. Tente de novo em uma hora.' }
  const supabase = await createClient()
  const admin = createAdminClient()

  // O login nasce pelo SERVIDOR, pela administração do Auth (o Heitor,
  // 2026-12-14: "tudo que envolve registro no banco tem que ser feito pelo
  // servidor"). Até 14/12 era o `signUp` público, que exigia o cadastro aberto
  // ligado no Supabase: com ele, qualquer um criava login direto pela chave
  // pública, sem passar por aqui. Agora o cadastro aberto fica desligado no
  // Auth, e só o servidor cria login. A senha é a que a própria pessoa
  // escolheu: não é provisória (tests/senha-provisoria.test.ts).
  //
  // Nasce SEM confirmar, e só se libera depois de ter a rede: o app do sistema
  // promove a ADMIN o e-mail da variável que entra confirmado e sem rede.
  const { data: criado, error: erroAoCriar } = await admin.auth.admin.createUser({
    email, password, email_confirm: false,
  })
  if (erroAoCriar) {
    if (erroAoCriar.code === 'email_exists') return { error: 'Este e-mail já está cadastrado.' }
    return { error: 'Erro ao criar conta. Tente novamente.' }
  }
  const authUser = criado.user
  if (!authUser) return { error: 'Erro ao criar conta. Tente novamente.' }

  // A rede nasce pelo MESMO caminho do "Nova rede" do /sistema
  // (lib/redes/criar.ts), em teste pelos dias da configuração da plataforma.
  // A rede não nasceu: o login some junto (`comLoginNovo`) — nenhum login sem
  // vínculo (o Heitor, 2026-11-01). Antes ficava solto, e a pessoa nem podia
  // tentar de novo com o mesmo e-mail ("já cadastrado").
  const rede = await comLoginNovo(admin, authUser.id, async () => {
    return semearRede({
      authId: authUser.id, email, nomeDoResponsavel: nome, nomeDaRede: 'Minha rede',
      slugBase: email.split('@')[1]?.split('.')[0] ?? 'clinica',
      telefone: whatsapp, telefoneDoResponsavel: whatsapp,
      planStatus: 'trial', trialEndsAt: await fimDoTesteParaHoje(),
    })
  }, r => !r.ok)
  if (!rede.ok) return { error: 'Erro ao configurar conta. Tente novamente.' }
  await visitaConcluida(formData.get('visita'), rede.tenantId)
  // O primeiro e-mail do teste, depois da resposta: se falhar, o cron de hora em hora tenta de novo.
  after(() => enviarEmailsDoTeste({ tenantId: rede.tenantId })
    .catch(e => console.error('[cadastro] e-mail do teste:', e instanceof Error ? e.message : e)))

  // Entra direto; o e-mail se confirma ao assinar um plano (o Heitor,
  // 2026-12-23: "pode deixar entrar direto … a gente pede para confirmar o
  // email quando for assinar um plano"). Não liberou agora: o login libera.
  const entrou = await liberarEntrada(admin, authUser.id)
    && !(await supabase.auth.signInWithPassword({ email, password })).error
  if (!entrou) return { error: 'Conta criada, mas não deu para entrar. Entre pelo login.' }

  // A página leva ao /setup depois de avisar o GTM do cadastro concluído
  // (app/(auth)/register/page.tsx): com o redirect daqui, a tela não sabia
  // que o cadastro tinha dado certo.
  return { concluido: true as const }
}

/** O que lê quem tenta entrar com a conta desativada pela clínica — com a senha certa ou não. */
const MENSAGEM_DE_DESATIVADO = 'Seu acesso foi desativado. Fale com quem administra a rede.'

/** O que a equipe da plataforma lê quando tenta entrar na clínica. */
const AVISO_DA_PLATAFORMA = 'A equipe da plataforma entra por admin.bellarisos.com ou suporte.bellarisos.com.'

export async function loginAction(
  _prevState: { error: string } | { redirectTo: string } | undefined,
  formData: FormData,
) {
  const raw = { email: formData.get('email'), password: formData.get('password') }
  const parsed = LoginSchema.safeParse(raw)
  if (!parsed.success) return { error: 'Dados inválidos' }

  const supabase = await createClient()
  let { error } = await supabase.auth.signInWithPassword(parsed.data)
  // Quem se cadastrou antes de 23/12 e não abriu o e-mail lia "senha
  // incorreta". O Auth só diz isto com a senha certa: libera e entra.
  if (error?.code === 'email_not_confirmed' && await liberarQuemFicouNoMeio(parsed.data.email)) {
    ({ error } = await supabase.auth.signInWithPassword(parsed.data))
  }
  // A conta desativada pela clínica (`ban_duration`, §11) responde
  // `user_banned`: dizer "senha incorreta" fazia a pessoa tentar de novo e
  // pedir outra senha (J-68). O Auth diz `user_banned` antes de conferir a
  // senha, e a tela diz SEMPRE o porquê (5ª simulação, 2026-11-01, o Heitor:
  // "concordo"): conferir a senha antes (`senha_da_conta_confere`, que saiu)
  // era um oráculo de senha sem limite de tentativas.
  if (error?.code === 'user_banned') return { error: MENSAGEM_DE_DESATIVADO }
  if (error) return { error: 'E-mail ou senha incorretos' }

  // Cliente final: o primeiro login marca o primeiro acesso e, se a rede
  // configurou, dá o bônus. Acessório — nunca impede a entrada.
  const { data: { user } } = await supabase.auth.getUser()
  const clienteId = (user?.app_metadata as JwtClaims | undefined)?.client_id
  if (clienteId) await bonusDePrimeiroAcesso(clienteId)

  // A equipe da plataforma entra pelos apps dela (outros hosts): a sessão
  // recém-aberta é desfeita e o login diz onde. O primeiro admin
  // (PLATAFORMA_ADMIN_EMAIL) é promovido lá, no sistema — não aqui.
  if ((user?.app_metadata as { plataforma?: string } | undefined)?.plataforma) {
    await supabase.auth.signOut({ scope: 'local' })
    return { error: AVISO_DA_PLATAFORMA }
  }

  // Login sem vínculo — nem membro de uma rede nem cliente com ficha (o
  // Heitor: "não deve ter como ter um login sem vínculo"): não entra, e diz
  // por quê. Antes voltava mudo ao formulário, com a sessão aberta.
  if (user && await contaSemVinculo(user.id)) {
    await supabase.auth.signOut({ scope: 'local' })
    return { error: 'Esta conta não tem acesso a nenhuma rede.' }
  }

  // A entrada fica na auditoria (CF3b), a do membro e a da cliente (AD-04, CF3
  // aprovado: na rede em que ela entra); acessória, nunca impede.
  if (user && !clienteId) await registrarEntradaNaAuditoria(user.id)
  if (user && clienteId) await registrarEntradaDaClienteNaAuditoria(user.id)

  // A senha dada por outra pessoa se troca antes de tudo (o proxy também leva lá).
  if ((user?.app_metadata as { senha_provisoria?: boolean } | undefined)?.senha_provisoria === true) {
    return { redirectTo: '/update-password?primeiro=1' }
  }

  return { redirectTo: destinoPedido(String(formData.get('para') ?? ''), await destinoDaSessao(supabase)) }
}

/**
 * Para onde a pessoa da sessão vai: o portal dela. Resolve direto, sem a
 * navegação extra por /auth/redirect — que fica de reserva (OAuth, links
 * mágicos, erro inesperado).
 */
async function destinoDaSessao(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string> {
  // A mesma conta do /login com a sessão aberta (J-67); sem destino, a reserva.
  return (await destinoPelosClaims(supabase)) ?? '/auth/redirect'
}

export async function logoutAction() {
  // Na sessão de SUPORTE, "sair" é sair da conta do membro e voltar ao painel.
  if (await emSessaoDeSuporte()) redirect('/auth/suporte-fim')
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}

export async function resetPasswordAction(
  _prevState: { error: string } | { success: boolean } | undefined,
  formData: FormData,
) {
  const parsed = ResetPasswordSchema.safeParse({ email: formData.get('email') })
  if (!parsed.success) return { error: parsed.error.errors[0]?.message ?? 'E-mail inválido' }


  const supabase = await createClient()
  // O link volta por /auth/confirm, que troca o código por sessão e segue para
  // a tela da nova senha. Até 2026-09-28 apontava para /auth/update-password,
  // que não existia: todo "esqueci minha senha" terminava num 404.
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    // O endereço público de quem pediu (lib/origem), não uma variável: o mesmo
    // app atende app.bellarisos.com e o domínio do app Android.
    redirectTo: `${origemPublicaDe(await headers())}/auth/confirm?next=/update-password`,
  })

  if (error) return { error: 'Erro ao enviar e-mail. Tente novamente.' }
  return { success: true }
}

/**
 * A nova senha, com a sessão que o link de recuperação abriu (/auth/confirm).
 * Sem essa sessão o link já expirou ou foi usado — e não há o que trocar.
 */
export async function updatePasswordAction(
  _prevState: { error: string } | { redirectTo: string } | undefined,
  formData: FormData,
) {
  const parsed = UpdatePasswordSchema.safeParse({
    password:        formData.get('password'),
    confirmPassword: formData.get('confirmPassword'),
  })
  if (!parsed.success) return { error: parsed.error.errors[0]?.message ?? 'Dados inválidos' }

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'O link expirou ou já foi usado. Peça um novo.' }

  // A senha do membro não muda pelo suporte (o banco também barra).
  if (await emSessaoDeSuporte()) return { error: 'No modo suporte, a senha desta conta não muda.' }
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password })
  if (error) {
    // A mensagem do Auth é em inglês: a senha igual à atual, a fraca, muitas
    // tentativas — em português (lib/erro-do-auth, D12 de 2026-10-29).
    return { error: erroDoAuth(error) }
  }

  // Trocada, a senha deixa de ser provisória: a marca sai (só o servidor
  // escreve app_metadata) e a sessão renova, para o token novo já vir sem ela
  // — senão o proxy (que lê a marca do TOKEN, getClaims) levaria de volta à
  // troca até o token vencer. D15 da 39ª: a renovação não era conferida, e a
  // 2ª troca (a marca já fora da conta, ainda no token) nem renovava — a
  // pessoa voltava à troca com a senha já mudada. Renova se a conta OU o token
  // têm a marca; não renovou, a sessão fecha e ela entra com a senha nova.
  const marcada = (m: unknown) => (m as { senha_provisoria?: boolean } | undefined)?.senha_provisoria === true
  const naConta = marcada(user.app_metadata)
  const noToken = marcada((await supabase.auth.getClaims()).data?.claims?.app_metadata)
  if (naConta) {
    const { error: eMarca } = await createAdminClient().auth.admin.updateUserById(user.id, { app_metadata: { senha_provisoria: null } })
    if (eMarca) return { error: 'A senha foi trocada, mas não consegui liberar a entrada. Tente de novo.' }
  }
  if (naConta || noToken) {
    const { data: renovada, error: eRenova } = await supabase.auth.refreshSession()
    if (eRenova || !renovada.session || marcada(renovada.session.user.app_metadata)) {
      await supabase.auth.signOut({ scope: 'local' })
      return { redirectTo: '/login' }
    }
  }

  return { redirectTo: await destinoDaSessao(supabase) }
}
