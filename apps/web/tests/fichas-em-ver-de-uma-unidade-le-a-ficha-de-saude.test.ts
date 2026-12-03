import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * A sobra da D1 da 66ª simulação (plataforma:CG-17). Quem tem as Fichas em Ver
 * abre a aba Fichas e lê (o Heitor, 25/11, "8 - a": "o nível passa a se chamar
 * 'Ver': a pessoa abre a aba e lê, como já acontece"); a aba Fichas é a das
 * fichas de atendimento E a da ficha de saúde (plataforma.md, "Quem lê vê o
 * conteúdo"). Mas a ficha de saúde só era lida com `ctx.branchId === null`
 * ("só quem é da rede a vê aqui", da H7, que o Heitor trocou em 18/11 por "só
 * pela conta admin"): quem tem as Fichas em Ver de UMA unidade abria a aba e
 * não via a ficha de saúde, que é configuração da rede como as de atendimento
 * (lidas a qualquer abrangência). A leitura é a do servidor, depois da trava
 * da aba (`wantsForms` = a aba Fichas aberta pelo `abaLiberada`), e só para
 * ler: salvar segue só da Admin da rede (`recusaDaConfigDaRede`).
 */
const tela = readFileSync(join(__dirname, '..', 'app', '_shared', 'configuracoes.tsx'), 'utf8')

describe('a ficha de saúde na aba Fichas, a quem tem as Fichas em Ver de uma unidade', () => {
  it('a leitura da ficha de saúde depende da aba aberta, não da abrangência', () => {
    const leitura = tela.match(/const preAtendimento = ([^\n]*)\n/)
    expect(leitura, 'a leitura da ficha de saúde').toBeTruthy()
    const condicao = leitura?.[1] ?? ''
    expect(condicao).not.toMatch(/branchId/)
    expect(condicao.trim()).toBe('wantsForms')
  })

  it('pelo servidor (o cliente de serviço), com a rede da sessão', () => {
    expect(tela).toMatch(/const preAtendimento = wantsForms\s*\?\s*await Promise\.all\(\[\s*ler\(admin\.from\('forms'\)[\s\S]*?\.eq\('tenant_id', ctx\.tenantId!\)\.eq\('tipo', 'PRE_ATENDIMENTO'\)/)
  })

  it('e só para ler: a aba leva o "só para ler" à ficha de saúde', () => {
    const aba = readFileSync(join(__dirname, '..', 'components', 'admin', 'aba-de-fichas.tsx'), 'utf8')
    expect(aba).toMatch(/<SettingsPreAtendimento[^>]*soLeitura=\{soLeitura\}/)
    expect(tela).toMatch(/<AbaDeFichas[\s\S]*?soLeitura=\{soLeitura\}[\s\S]*?\/>/)
  })
})
