import { describe, it, expect, vi, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { perguntasDoSite } from '@/lib/perguntas'
import { textoParaIAs } from '@/lib/llms'
import type { PlanoDoSite } from '@/lib/planos'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'

/**
 * O prazo do teste grátis é o do SISTEMA (o Heitor, 01/12: "não só o preço,
 * mas o tempo de periodo de teste também"). A administração grava
 * `platform_settings.dias_de_teste` (Configurações do sistema), e é por ele que
 * a rede nova nasce (`fimDoTesteParaHoje`). O site dizia "14 dias" escrito no
 * código, em nove lugares, com a produção em 30 e depois em 7 (princípio 3: o
 * que a tela mostra é o que vale). Sem o número, a página não chuta um
 * (princípio 4): diz "teste grátis" sem prazo.
 */
const raiz = path.resolve(__dirname, '..')
const migracoes = path.resolve(raiz, '../../supabase/migrations')

const plano: PlanoDoSite = {
  nome: 'Starter', descricao: null, valorCentavos: 19900, ordem: 0,
  recursos: {
    funcionalidades: FUNCIONALIDADES.map(f => f.chave).filter(c => c !== 'copilot') as PlanoDoSite['recursos']['funcionalidades'],
    limites: { unidades: 1, membros: null, whatsapp: 1 },
    adicionais: {},
  },
}

async function modulo() {
  return await import('@/lib/teste-gratis')
}

describe('prazoDoTeste', () => {
  it('diz os dias do sistema, no singular e no plural', async () => {
    const { prazoDoTeste } = await modulo()
    expect(prazoDoTeste(7)).toBe('7 dias')
    expect(prazoDoTeste(30)).toBe('30 dias')
    expect(prazoDoTeste(1)).toBe('1 dia')
  })

  it('sem o número (ou zero), nenhum prazo', async () => {
    const { prazoDoTeste } = await modulo()
    expect(prazoDoTeste(null)).toBeNull()
    expect(prazoDoTeste(0)).toBeNull()
  })
})

describe('lerDiasDeTeste', () => {
  beforeEach(async () => {
    const { _esquecerUltimoBom } = await modulo()
    _esquecerUltimoBom()
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://banco.test')
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'chave-publica')
  })

  it('pede pela chave pública, à função do site', async () => {
    const { lerDiasDeTeste } = await modulo()
    const f = vi.fn(async () => Response.json(7))
    vi.stubGlobal('fetch', f)
    expect(await lerDiasDeTeste()).toBe(7)
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://banco.test/rest/v1/rpc/teste_do_site')
    expect((init.headers as Record<string, string>).apikey).toBe('chave-publica')
  })

  it('sem nunca ter lido, a falha vira null — nunca um número inventado', async () => {
    const { lerDiasDeTeste } = await modulo()
    vi.stubGlobal('fetch', vi.fn(async () => new Response('erro', { status: 500 })))
    expect(await lerDiasDeTeste()).toBeNull()
  })

  it('depois de uma leitura boa, a falha devolve o último valor bom', async () => {
    const { lerDiasDeTeste } = await modulo()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json(7)))
    expect(await lerDiasDeTeste()).toBe(7)
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('sem rede') }))
    expect(await lerDiasDeTeste()).toBe(7)
  })

  it('resposta torta não vira número', async () => {
    const { lerDiasDeTeste } = await modulo()
    vi.stubGlobal('fetch', vi.fn(async () => Response.json('lixo')))
    expect(await lerDiasDeTeste()).toBeNull()
  })
})

describe('as perguntas e o /llms.txt dizem o prazo do sistema', () => {
  it('com 7 dias no sistema, "7 dias" e nunca "14 dias"', () => {
    const qs = perguntasDoSite([plano], 7)
    const custa = qs.find(q => q.p === 'Quanto custa?')!.r
    const como = qs.find(q => q.p === 'Como funciona o teste grátis?')!.r
    expect(custa).toContain('com 7 dias grátis')
    expect(como).toContain('por 7 dias')
    expect(JSON.stringify(qs)).not.toContain('14 dias')

    const ias = textoParaIAs({ site: 'https://s.test', comecar: 'https://c.test', privacidade: 'https://p.test', planos: [plano], perguntas: qs, diasDeTeste: 7 })
    expect(ias).toContain('Teste grátis (7 dias, tudo liberado, sem cartão)')
    expect(ias).not.toContain('14 dias')
  })

  it('sem o número, nenhum prazo escrito', () => {
    const qs = perguntasDoSite([plano], null)
    expect(JSON.stringify(qs)).not.toMatch(/\d+ dias?\b/)
    const ias = textoParaIAs({ site: 'https://s.test', comecar: 'https://c.test', privacidade: 'https://p.test', planos: [plano], perguntas: qs, diasDeTeste: null })
    expect(ias).not.toMatch(/\d+ dias?\b/)
  })
})

describe('nenhum prazo escrito no código do site', () => {
  const ARQUIVOS = [
    'app/layout.tsx', 'app/opengraph-image.tsx', 'app/page.tsx', 'app/llms.txt/route.ts',
    'components/conteudo.tsx', 'components/precos.tsx', 'components/calculadora.tsx',
    'lib/perguntas.ts', 'lib/llms.ts', 'lib/dados-estruturados.ts',
  ]
  it.each(ARQUIVOS)('%s não escreve "N dias"', arquivo => {
    const texto = fs.readFileSync(path.join(raiz, arquivo), 'utf8')
    expect(texto.match(/\b\d+ dias?\b/g) ?? []).toEqual([])
  })
})

describe('a migration', () => {
  const arquivo = fs.readdirSync(migracoes).find(a => /_teste_do_site\.sql$/.test(a))
  const sql = arquivo ? fs.readFileSync(path.join(migracoes, arquivo), 'utf8') : ''

  it('cria teste_do_site(): os dias de platform_settings, pela chave pública, sem abrir a tabela', () => {
    expect(arquivo, 'falta a migration *_teste_do_site.sql').toBeTruthy()
    expect(sql).toMatch(/create or replace function public\.teste_do_site\(\)\s+returns integer/i)
    expect(sql).toMatch(/security definer/i)
    expect(sql).toMatch(/select s\.dias_de_teste\s+from public\.platform_settings s/i)
    expect(sql).toMatch(/revoke execute on function public\.teste_do_site\(\) from public;/i)
    expect(sql).toMatch(/grant execute on function public\.teste_do_site\(\) to anon, authenticated, service_role;/i)
    expect(sql).not.toMatch(/create policy/i)
    expect(sql).toMatch(/notify pgrst, 'reload schema'/)
  })

  it('a trava das leituras da sessão a conta entre as públicas de propósito', () => {
    expect(sql).toMatch(/create or replace function public\.e2e_leituras_pela_sessao\(\)/i)
    expect(sql).toMatch(/p\.proname not in \('jwt_claim', 'planos_do_site', 'teste_do_site'\)/)
  })
})
