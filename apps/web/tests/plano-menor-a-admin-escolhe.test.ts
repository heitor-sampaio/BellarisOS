import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

/**
 * O plano com menos unidades, membros ou números do que a rede tem ativos
 * (R111-7, R120 e R122, o Heitor, 17/12):
 * - R111-7: "precisa escolher qual manter, as outras são deletadas, com cuidado
 *   de não apagar nada alem dos acessos" — e R120-1: deletar é DESATIVAR.
 * - R120-3: membros e números, "Igual às unidades: a Admin escolhe quais ficam".
 * - R122-1: "A equipe inteira fica parada até a escolha".
 * - R122-2: "Quando o plano menor começa a valer, no próximo ciclo".
 * - R122-3: "A tela da escolha pede o repasse de cada um, como o Desativar de hoje".
 * - R122-4: "Desconecta, e as mensagens para ele param de chegar".
 * - R122-5: "Mantém o Atende, como no desativar de hoje".
 */
const WEB = join(__dirname, '..')
const RAIZ = join(WEB, '..', '..')
const ler = (rel: string) => readFileSync(join(WEB, rel), 'utf8')
const lerDaRaiz = (rel: string) => readFileSync(join(RAIZ, rel), 'utf8')

describe('o portão: a equipe inteira fica parada até a escolha (R122-1)', () => {
  it('sem nada acima do plano, ninguém é levado', async () => {
    const { destinoPeloPlano } = await import('@/lib/planos/escolha-do-plano')
    expect(destinoPeloPlano({ excede: {}, ehAdminDaRede: false, caminho: 'GET /admin/dashboard' })).toBeNull()
    expect(destinoPeloPlano({ excede: null, ehAdminDaRede: true, caminho: 'GET /admin/dashboard' })).toBeNull()
  })

  it('acima do plano, a Admin da rede cai na escolha, e a escolha (e as actions dela) passam', async () => {
    const { destinoPeloPlano, ROTA_DA_ESCOLHA } = await import('@/lib/planos/escolha-do-plano')
    const excede = { unidades: { ativos: 3, limite: 1 } }
    expect(destinoPeloPlano({ excede, ehAdminDaRede: true, caminho: 'GET /admin/dashboard' })).toBe(ROTA_DA_ESCOLHA)
    expect(destinoPeloPlano({ excede, ehAdminDaRede: true, caminho: 'GET /escolha-do-plano' })).toBeNull()
    expect(destinoPeloPlano({ excede, ehAdminDaRede: true, caminho: 'POST /escolha-do-plano' })).toBeNull()
  })

  it('o resto da equipe fica atrás do aviso, em qualquer endereço (o da escolha também)', async () => {
    const { destinoPeloPlano, ROTA_DA_ESCOLHA } = await import('@/lib/planos/escolha-do-plano')
    const excede = { membros: { ativos: 5, limite: 3 } }
    expect(destinoPeloPlano({ excede, ehAdminDaRede: false, caminho: 'GET /recepcao/checkout' })).toBe(ROTA_DA_ESCOLHA)
    expect(destinoPeloPlano({ excede, ehAdminDaRede: false, caminho: 'POST /escolha-do-plano' })).toBe(ROTA_DA_ESCOLHA)
  })

  it('o buildContext leva ao portão depois do da rede bloqueada, e só a equipe', () => {
    const auth = ler('lib/auth.ts')
    const bloqueada = auth.indexOf("redirect('/conta-suspensa')")
    const portao = auth.indexOf('destinoPeloPlano(')
    expect(portao).toBeGreaterThan(bloqueada)
    expect(auth.slice(portao - 200, portao)).toMatch(/!isClient/)
  })

  it('a tela da escolha fica fora dos layouts e é endereço reservado', () => {
    expect(existsSync(join(WEB, 'app/escolha-do-plano/page.tsx'))).toBe(true)
    expect(ler('lib/unidades/endereco.ts')).toContain("'escolha-do-plano'")
  })

  it('o aviso da equipe diz que a Admin da rede precisa escolher o que fica no plano', () => {
    expect(ler('app/escolha-do-plano/page.tsx')).toContain('A Admin da rede precisa escolher o que fica no plano.')
  })

  it('a situação da rede em cache leva o que passa do plano (o portão lê a cada tela)', () => {
    const cache = lerDaRaiz('packages/nucleo/src/lib/redes/cache.ts')
    expect(cache).toContain("rpc('rede_excedente_do_plano'")
    expect(cache).toMatch(/excede/)
  })
})

describe('a escolha: o que fica cabe no plano, e quem escolhe fica', () => {
  const ativos = { unidades: ['u1', 'u2', 'u3'], membros: ['eu', 'm2', 'm3'], whatsapp: ['w1', 'w2'] }
  const nada = { unidades: [], membros: [], whatsapp: [] }

  it('recusa enquanto o que fica passar do limite', async () => {
    const { recusaDaEscolha } = await import('@/lib/planos/escolha-do-plano')
    const excede = { unidades: { ativos: 3, limite: 1 } }
    expect(recusaDaEscolha({ excede, ativos, eu: 'eu', escolha: { saem: { ...nada, unidades: ['u2'] } } }))
      .toBe('Fica até 1 unidade: escolha mais 1 para desativar.')
    expect(recusaDaEscolha({ excede, ativos, eu: 'eu', escolha: { saem: { ...nada, unidades: ['u2', 'u3'] } } })).toBeNull()
  })

  it('o id que não é da rede não conta', async () => {
    const { recusaDaEscolha } = await import('@/lib/planos/escolha-do-plano')
    const excede = { whatsapp: { ativos: 2, limite: 1 } }
    expect(recusaDaEscolha({ excede, ativos, eu: 'eu', escolha: { saem: { ...nada, whatsapp: ['de-outra-rede'] } } }))
      .toBe('Fica até 1 número de WhatsApp: escolha mais 1 para desativar.')
  })

  it('fica pelo menos uma unidade', async () => {
    const { recusaDaEscolha } = await import('@/lib/planos/escolha-do-plano')
    const excede = { unidades: { ativos: 3, limite: 1 } }
    expect(recusaDaEscolha({ excede, ativos, eu: 'eu', escolha: { saem: { ...nada, unidades: ['u1', 'u2', 'u3'] } } }))
      .toBe('Fica pelo menos uma unidade.')
  })

  it('quem escolhe não se desativa (ninguém desativa a si mesmo)', async () => {
    const { recusaDaEscolha } = await import('@/lib/planos/escolha-do-plano')
    const excede = { membros: { ativos: 3, limite: 2 } }
    expect(recusaDaEscolha({ excede, ativos, eu: 'eu', escolha: { saem: { ...nada, membros: [{ id: 'eu' }] } } }))
      .toBe('Você não pode desativar o seu próprio acesso.')
    expect(recusaDaEscolha({ excede, ativos, eu: 'eu', escolha: { saem: { ...nada, membros: [{ id: 'm3' }] } } })).toBeNull()
  })

  it('o que não passa do limite não se desativa por aqui', async () => {
    const { recusaDaEscolha } = await import('@/lib/planos/escolha-do-plano')
    const excede = { unidades: { ativos: 3, limite: 2 } }
    expect(recusaDaEscolha({ excede, ativos, eu: 'eu', escolha: { saem: { ...nada, unidades: ['u3'], whatsapp: ['w1'] } } }))
      .toBe('Só se desativa por aqui o que passa do plano.')
  })
})

describe('desativar, não apagar (R120-1), e o repasse de cada um (R122-3)', () => {
  it('a escolha desativa pelos mesmos caminhos do Desativar de hoje, sem apagar nada', () => {
    const aplicar = ler('lib/planos/aplicar-escolha.ts')
    expect(aplicar).toContain('desativarUnidade(')
    expect(aplicar).toContain('desativarMembro(')
    expect(aplicar).toContain('desligarNumero(')
    expect(aplicar).not.toMatch(/\.delete\(/)
  })

  it('o Desativar da Equipe e o da escolha são o MESMO (o repasse, o Auth, o suporte, o evento)', () => {
    expect(ler('actions/team.ts')).toMatch(/return desativarMembro\(/)
    expect(ler('lib/equipe/desativar.ts')).toContain('aplicarRepasse(')
    expect(ler('lib/equipe/desativar.ts')).toContain('ban_duration')
  })

  it('o desativar da unidade é um só, e passa a principal adiante sem tirar o Atende (R122-5)', () => {
    expect(ler('actions/branches.ts')).toContain('desativarUnidade(')
    const unidade = ler('lib/unidades/desativar-unidade.ts')
    expect(unidade).toContain('principalAoDesativar')
    expect(unidade).not.toMatch(/atende_em/)
  })

  it('o número: a uazapi desconecta, o oficial só desliga (R122-4)', () => {
    const numero = ler('lib/whatsapp/desligar.ts')
    expect(numero).toContain('desconectarInstancia(')
    expect(numero).toMatch(/is_active:\s*false/)
    expect(ler('actions/uazapi-connection.ts')).toContain('desligarNumero(')
  })

  it('a janela do Desativar também só GUARDA o repasse, para a escolha', () => {
    const janela = ler('components/admin/desativar-membro.tsx')
    expect(janela).toMatch(/aoEscolher\?:/)
    expect(janela).toMatch(/if \(aoEscolher\)/)
  })
})

describe('a descida pela própria tela vale no próximo ciclo (R122-2)', () => {
  it('a troca de plano leva a escolha ao sistema, que a guarda com o agendado', () => {
    const tipos = lerDaRaiz('packages/types/src/assinatura.ts')
    expect(tipos).toMatch(/escolha\?: EscolhaDoPlano/)
    expect(lerDaRaiz('apps/sistema/app/api/interno/assinatura/route.ts')).toMatch(/escolha:/)
    expect(lerDaRaiz('apps/sistema/lib/redes/assinatura-pela-rede.ts')).toMatch(/escolha/)
    expect(lerDaRaiz('supabase/migrations/20270207900002_plano_menor_a_admin_escolhe.sql')).toContain("jsonb_build_object('escolha'")
  })

  it('quando o cron aplica a descida, pede ao app da rede que desative o escolhido', () => {
    expect(lerDaRaiz('apps/sistema/lib/redes/cobranca.ts')).toContain('aplicarEscolhaNoAppDaRede(')
    expect(lerDaRaiz('packages/nucleo/src/lib/plataforma/escolha-no-app-da-rede.ts')).toContain('/api/interno/escolha-do-plano')
    const rota = ler('app/api/interno/escolha-do-plano/route.ts')
    expect(rota).toContain('segredoInternoConfere(')
    expect(rota).toContain('aplicarEscolha(')
  })

  it('o desativar pelo cron fica na Auditoria com quem escolheu', () => {
    expect(lerDaRaiz('packages/nucleo/src/lib/supabase/ator-da-escrita.ts')).toContain('export function comoOAtor')
    expect(ler('app/api/interno/escolha-do-plano/route.ts')).toContain('comoOAtor(')
  })

  it('a escolha aplicada fica no registro da plataforma, com rótulo', async () => {
    const { rotuloDoRegistro } = await import('@estetica-os/nucleo/lib/plataforma/auditoria')
    expect(rotuloDoRegistro('assinatura.escolha_do_plano', {})).toBe('Escolheu o que fica no plano e desativou o resto')
    expect(ler('lib/planos/aplicar-escolha.ts')).toContain("'assinatura.escolha_do_plano'")
  })
})
