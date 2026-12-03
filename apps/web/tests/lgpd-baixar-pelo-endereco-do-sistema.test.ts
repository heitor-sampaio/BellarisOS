import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const raiz = join(__dirname, '..')
const ler = (p: string) => existsSync(join(raiz, p)) ? readFileSync(join(raiz, p), 'utf8') : ''

type Recusa = 'nao-encontrado' | 'sem-acesso' | 'com-prontuario' | 'em-preparo' | 'expirado'
interface Pedido {
  client_id: string; tenant_id: string; requested_via: string; status: string; expires_at: string | null
  include_medical: boolean; medical_status: string; export_pdf_path: string | null; export_json_path: string | null
}
type Quem = { cliente: { fichas: string[] } } | { equipe: { tenantId: string; podeClientes: boolean; podeProntuario: boolean } }

async function modulo() {
  const m = await import('@/lib/lgpd/baixar-o-pacote').catch(() => ({})) as Record<string, unknown>
  return {
    endereco: m.enderecoDoBaixar as ((id: string, arquivo: 'pdf' | 'json') => string) | undefined,
    recusa: m.recusaDoBaixar as ((p: Pedido | null, quem: Quem, agora?: Date) => Recusa | null) | undefined,
  }
}

const ID = '00000000-0000-4000-8000-000000000001'
const REDE = '00000000-0000-4000-8000-0000000000aa'
const pedido = (o: Partial<Pedido> = {}): Pedido => ({
  client_id: 'c1', tenant_id: REDE, requested_via: 'equipe', status: 'completed', expires_at: '2026-12-31T00:00:00Z',
  include_medical: false, medical_status: 'not_requested', export_pdf_path: 'a.pdf', export_json_path: 'a.json', ...o,
})
const AGORA = new Date('2026-12-03T12:00:00Z')
const equipe = (o: Partial<{ podeClientes: boolean; podeProntuario: boolean; tenantId: string }> = {}): Quem =>
  ({ equipe: { tenantId: REDE, podeClientes: true, podeProntuario: false, ...o } })

/**
 * A11 da 67ª, pela resposta do Heitor à R89 (03/12: "Endereço do sistema, que
 * gera o link na hora (a proposta)"). O "Baixar" do pacote da LGPD era o link
 * assinado de 10 minutos, feito ao abrir a janela: clicado depois, o
 * armazenamento respondia um JSON cru ("InvalidJWT"). Agora o "Baixar" (PDF e
 * JSON), na ficha da equipe e no app da cliente, aponta para um endereço do
 * sistema; a rota confere a sessão, a permissão e o alcance (como a action) e
 * redireciona para o link assinado gerado na hora. A recusa volta à tela com
 * o aviso do sistema, nunca JSON cru.
 */
describe('A11 da 67ª: o Baixar da LGPD é um endereço do sistema que gera o link na hora', () => {
  it('o endereço do Baixar é do sistema, por pacote e arquivo', async () => {
    const { endereco } = await modulo()
    expect(endereco, 'enderecoDoBaixar em lib/lgpd/baixar-o-pacote').toBeTypeOf('function')
    expect(endereco!(ID, 'pdf')).toBe(`/api/lgpd/exportacoes/${ID}/pdf`)
    expect(endereco!(ID, 'json')).toBe(`/api/lgpd/exportacoes/${ID}/json`)
  })

  it('a equipe: Clientes em Gerenciar, o pacote da rede gerado pela ficha, o prontuário com o Prontuário em Gerenciar', async () => {
    const { recusa } = await modulo()
    expect(recusa, 'recusaDoBaixar em lib/lgpd/baixar-o-pacote').toBeTypeOf('function')
    expect(recusa!(pedido(), equipe(), AGORA)).toBeNull()
    expect(recusa!(pedido(), equipe({ podeClientes: false }), AGORA)).toBe('sem-acesso')
    expect(recusa!(null, equipe(), AGORA)).toBe('nao-encontrado')
    expect(recusa!(pedido({ tenant_id: 'outra' }), equipe(), AGORA)).toBe('nao-encontrado')
    expect(recusa!(pedido({ requested_via: 'portal' }), equipe(), AGORA), 'o pedido da cliente não é da equipe').toBe('nao-encontrado')
    const comProntuario = pedido({ include_medical: true, medical_status: 'approved' })
    expect(recusa!(comProntuario, equipe(), AGORA)).toBe('com-prontuario')
    expect(recusa!(comProntuario, equipe({ podeProntuario: true }), AGORA)).toBeNull()
    expect(recusa!(pedido({ status: 'processing' }), equipe(), AGORA)).toBe('em-preparo')
    expect(recusa!(pedido({ expires_at: '2026-12-01T00:00:00Z' }), equipe(), AGORA)).toBe('expirado')
  })

  it('a cliente: só o pacote de uma ficha dela, pronto e no prazo', async () => {
    const { recusa } = await modulo()
    expect(recusa, 'recusaDoBaixar').toBeTypeOf('function')
    const dela = pedido({ requested_via: 'portal' })
    expect(recusa!(dela, { cliente: { fichas: ['c1', 'c2'] } }, AGORA)).toBeNull()
    expect(recusa!(dela, { cliente: { fichas: ['c9'] } }, AGORA)).toBe('nao-encontrado')
    expect(recusa!(null, { cliente: { fichas: ['c1'] } }, AGORA)).toBe('nao-encontrado')
    expect(recusa!(pedido({ requested_via: 'portal', status: 'pending' }), { cliente: { fichas: ['c1'] } }, AGORA)).toBe('em-preparo')
    expect(recusa!(pedido({ requested_via: 'portal', expires_at: '2026-12-01T00:00:00Z' }), { cliente: { fichas: ['c1'] } }, AGORA)).toBe('expirado')
  })

  it('a recusa volta à tela com o aviso do sistema', async () => {
    const { textoDoAviso } = await import('@/lib/aviso-da-url')
    for (const chave of ['lgpd-nao-encontrado', 'lgpd-sem-acesso', 'lgpd-com-prontuario', 'lgpd-em-preparo', 'lgpd-expirado', 'lgpd-sem-arquivo']) {
      expect(textoDoAviso(chave), chave).toBeTruthy()
    }
  })

  it('a rota confere a sessão e a recusa, gera o link na hora e nunca responde JSON', () => {
    const r = ler('app/api/lgpd/exportacoes/[id]/[arquivo]/route.ts')
    expect(r.length, 'a rota app/api/lgpd/exportacoes/[id]/[arquivo]/route.ts').toBeGreaterThan(0)
    expect(r).toContain('getTenantContext()')
    expect(r).toContain('recusaDoBaixar(')
    expect(r).toContain('getCachedFichasDoLogin')
    expect(r).toContain("can(ctx, 'clients', 'MANAGE')")
    expect(r).toContain("can(ctx, 'medical_records', 'MANAGE')")
    expect(r).toContain('assinarOArquivoDoPacote(')
    expect(r).toContain('comAviso(')
    expect(r).not.toContain('NextResponse.json')
  })

  it('as actions dão o endereço do sistema, não o link assinado; a janela segue o link sem pedir outro', () => {
    const a = ler('actions/lgpd.ts')
    const equipeFn = a.slice(a.indexOf('export async function baixarExportacaoPelaEquipe'))
    const clienteFn = a.slice(a.indexOf('export async function getExportDownloadUrls'))
    expect(equipeFn.slice(0, equipeFn.indexOf('\n}\n'))).toContain('enderecoDoBaixar(')
    expect(clienteFn.slice(0, clienteFn.indexOf('\n}\n'))).toContain('enderecoDoBaixar(')
    expect(a).not.toContain('createSignedUrl')

    const c = ler('components/branch/exportar-lgpd-da-ficha.tsx')
    expect(c).not.toContain('preventDefault')
    expect(c).not.toContain('linkDoBaixarNaHora')
    expect(c).toMatch(/href=\{links\.pdf\}/)
    expect(c).toMatch(/href=\{links\.json\}/)
  })
})
