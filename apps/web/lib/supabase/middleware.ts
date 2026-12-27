import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { type NextRequest, NextResponse } from 'next/server'
import { opcoesDoCookieDeSessao } from './cookie-de-sessao'
import { cabecalhoDoCsp, politicaDoAppDaRede } from '@/lib/seguranca/csp'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * XS-03: o endereço com um "%" que não se decodifica (o link cortado no meio, "/clients/%E0%A4%A") não
 * existe. O Next estoura ao casar a rota com ele e responde um 500 sem tela; vai à página não encontrada.
 */
function naoSeDecodifica(caminho: string): boolean {
  try { decodeURIComponent(caminho); return false } catch { return true }
}

export async function updateSession(request: NextRequest) {
  if (naoSeDecodifica(request.nextUrl.pathname)) {
    return NextResponse.rewrite(new URL('/_not-found', request.url))
  }
  try {
    // O caminho e o método seguem num cabeçalho para o servidor: é com eles que
    // a sessão de SUPORTE registra o que foi aberto e feito (lib/auth.ts). O
    // cabeçalho vindo do navegador é sobrescrito — não dá para forjar o registro.
    const cabecalhos = new Headers(request.headers)
    cabecalhos.set('x-bellaris-caminho', `${request.method} ${request.nextUrl.pathname}${request.nextUrl.search}`)

    // O CSP da clínica (lib/seguranca/csp.ts) — bloqueia no build, só avisa no
    // `next dev`. O nonce vai no cabeçalho do PEDIDO (o Next o lê e o põe nos
    // scripts dele) e no da resposta. As /api/* não levam (não são páginas).
    let csp: string | null = null
    let nomeDoCsp = cabecalhoDoCsp(false)
    if (!request.nextUrl.pathname.startsWith('/api/')) {
      const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
      const dev = process.env.NODE_ENV === 'development'
      csp = politicaDoAppDaRede({ nonce, supabase: process.env.NEXT_PUBLIC_SUPABASE_URL ?? '', dev, caminho: request.nextUrl.pathname })
      nomeDoCsp = cabecalhoDoCsp(dev)
      cabecalhos.set(nomeDoCsp, csp)
      cabecalhos.set('x-nonce', nonce)
    }
    const seguir = () => {
      const r = NextResponse.next({ request: { headers: cabecalhos } })
      if (csp) r.headers.set(nomeDoCsp, csp)
      return r
    }
    let supabaseResponse = seguir()

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll()
          },
          setAll(cookiesToSet: { name: string; value: string; options?: CookieOptions }[]) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
            // Os cookies renovados seguem para o servidor nesta requisição.
            cabecalhos.set('cookie', request.headers.get('cookie') ?? '')
            supabaseResponse = seguir()
            // O pedaço que vem VAZIO é para apagar (sessão trocada ou encurtada):
            // não pode ganhar a validade de 7 dias.
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value,
                opcoesDoCookieDeSessao(value, options))
            )
          },
        },
      }
    )

    // getClaims() valida o JWT localmente (ES256/WebCrypto) — sem round-trip ao
    // servidor de Auth em toda request. Quando o access token expira, o
    // getSession() interno renova via refresh token (7 dias) e o setAll acima
    // grava os novos cookies. Substitui o antigo getUser() (rede por request).
    const { data: claimsData, error: erroDaSessao } = await supabase.auth.getClaims()
    const user = claimsData?.claims ?? null

    const pathname = request.nextUrl.pathname
    // O pedido que não é GET (a action, o formulário enviado antes de o React
    // hidratar) se redireciona com 303: o navegador segue com GET. O 307
    // padrão REPETE o POST, e a action chegava a uma tela que não a tem —
    // "Failed to find Server Action", o 500 do primeiro login do Bruno (D17
    // da 6ª simulação: POST /login → POST /…/cliente → POST /update-password).
    const redirecionar = (url: URL) =>
      NextResponse.redirect(url, request.method === 'GET' || request.method === 'HEAD' ? 307 : 303)
    const isAuthRoute = pathname === '/login' || pathname === '/register'
      || pathname === '/reset-password' || pathname === '/update-password'
      // A volta do link de e-mail: é ela que ABRE a sessão (app/auth/confirm).
      || pathname === '/auth/confirm'
      // O link que confirma o e-mail, aberto também no celular, sem sessão.
      || pathname === '/auth/email'
      // O fim da sessão de suporte: funciona também com a sessão já derrubada
      // (vencida ou revogada), para devolver o atendente ao painel.
      || pathname === '/auth/suporte-fim'
      // A entrada do "entrar como": a aba nova chega do painel do suporte
      // (outro host) com o código — ainda sem sessão aqui.
      || pathname === '/auth/suporte-entrada'
    // Abre SEM sessão. É aqui que "página pública" se decide de verdade: a
    // página pode não chamar `getTenantContext` e ainda assim nunca ser vista,
    // porque o proxy manda para o login antes de ela renderizar.
    //
    // `/privacidade` precisa disso porque é lida por quem ainda não entrou, por
    // quem nunca vai entrar (o cliente da clínica) e por quem avalia o app na
    // loja — loja de aplicativo exige uma URL pública para publicar.
    // `/` é a landing, que já decide sozinha se redireciona.
    // `/excluir-conta` (2026-12-03): a loja também exige uma URL pública que
    // explique como excluir a conta; é para lá que vai quem acabou de excluir.
    // `/_not-found` (XS-03): o endereço que não se decodifica é reescrito para ela e volta a passar por aqui.
    const PUBLICAS = ['/privacidade', '/excluir-conta', '/_not-found']
    const isPublicRoute = pathname === '/'
      || PUBLICAS.includes(pathname)
      // O caminho exato, nunca o prefixo: `/schedule-studio/…` é o endereço de
      // uma unidade (o slug), e abria as telas dela sem sessão (PLAT-08).
      || pathname === '/schedule' || pathname.startsWith('/schedule/')
      // A conferência de um documento assinado: quem recebe o papel ou o PDF
      // (o cliente, um advogado, um juiz) não tem conta no sistema.
      || pathname === '/verificar' || pathname.startsWith('/verificar/')
      // O link de assinatura: o cliente abre sem conta; a identidade é o CPF
      // (ou o nascimento), conferido pelo banco.
      || pathname.startsWith('/assinar/')
      // O link da ficha de pré-atendimento: o mesmo molde — sem conta, a
      // identidade conferida pelo banco antes de qualquer pergunta.
      || pathname.startsWith('/pre-atendimento/')
      // Sair da lista dos e-mails do teste: o link assinado, aberto sem conta.
      || pathname === '/emails/sair'
      || pathname.startsWith('/api/')

    // A sessão SALVA de quem foi desativada (D25 da 31ª; CLAUDE.md §11): com o
    // token vencido, a renovação é recusada pela conta bloqueada no Auth
    // (`user_banned`, o bloqueio que desativar põe). Sem isto, a pessoa caía no
    // /login puro, sem saber por quê. Só o GET: o POST do login é outra pessoa
    // entrando no mesmo aparelho, e não se desvia. Os cookies apagados vão junto.
    const contaBloqueada = !user && (erroDaSessao as { code?: string } | null)?.code === 'user_banned'
    const avisoJaNaTela = pathname === '/login' && request.nextUrl.searchParams.get('acesso') === 'desativado'
    if (contaBloqueada && !isPublicRoute && request.method === 'GET' && !avisoJaNaTela
        && (!isAuthRoute || pathname === '/login')) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.search = '?acesso=desativado'
      const resposta = redirecionar(url)
      supabaseResponse.cookies.getAll().forEach(c => resposta.cookies.set(c))
      return resposta
    }

    if (!user && !isAuthRoute && !isPublicRoute) {
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      return redirecionar(url)
    }

    // A PLATAFORMA (a equipe do BellarisOS) mora em outros apps, em outros
    // hosts (sistema e suporte, 2026-10-06): a sessão de quem tem a marca não
    // vale aqui. Desfeita na hora (os cookies apagados vão na resposta) e de
    // volta ao login, com o aviso de onde a equipe entra. `/api/*` se defende
    // sozinha (`buildContext` recusa a marca também).
    const plataforma = (user?.app_metadata as { plataforma?: string } | undefined)?.plataforma
    if (user && plataforma && !pathname.startsWith('/api/')) {
      await supabase.auth.signOut({ scope: 'local' })
      const url = request.nextUrl.clone()
      url.pathname = '/login'
      url.search = '?acesso=plataforma'
      const resposta = redirecionar(url)
      // Leva os cookies apagados nesta mesma resposta.
      supabaseResponse.cookies.getAll().forEach(c => resposta.cookies.set(c))
      return resposta
    }

    // A senha dada por outra pessoa (o membro criado pela Equipe, a cliente
    // com o acesso criado pela clínica) se troca antes de qualquer tela
    // (2026-10-21): `app_metadata.senha_provisoria`, posta na criação e tirada
    // pela troca (`updatePasswordAction`). As /api/*, as telas de entrada e a
    // própria troca passam. A sessão de SUPORTE também: o atendente entra no
    // login do membro e não troca a senha dele (o banco e a action recusam).
    // As telas de `/auth/` (o seletor de rede, a unidade desativada) esperam
    // a troca como as outras (D5 da 58ª: o seletor abria, e a escolha chegava
    // à troca sem o `?primeiro=1`).
    const provisoria = (user?.app_metadata as { senha_provisoria?: boolean } | undefined)?.senha_provisoria === true
    if (user && provisoria && !isAuthRoute && !pathname.startsWith('/api/')) {
      const sid = (user as { session_id?: string }).session_id
      const { data: suporte } = sid
        ? await createAdminClient().from('support_sessions').select('id').eq('auth_session_id', sid).maybeSingle()
        : { data: null }
      if (!suporte) {
        const url = request.nextUrl.clone()
        url.pathname = '/update-password'
        url.search = '?primeiro=1'
        const resposta = redirecionar(url)
        supabaseResponse.cookies.getAll().forEach(c => resposta.cookies.set(c))
        return resposta
      }
    }

    return supabaseResponse
  } catch {
    // Mesmo na falha, o cabeçalho do registro do suporte é o do servidor: o
    // vindo do navegador não passa adiante.
    const limpos = new Headers(request.headers)
    limpos.set('x-bellaris-caminho', `${request.method} ${request.nextUrl.pathname}${request.nextUrl.search}`)
    return NextResponse.next({ request: { headers: limpos } })
  }
}
