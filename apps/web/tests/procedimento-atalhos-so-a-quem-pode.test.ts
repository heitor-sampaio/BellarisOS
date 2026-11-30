import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/**
 * D13 da 51ª simulação (CLAUDE.md §14: "Botão que a pessoa não pode usar (o módulo em Ver, sem o módulo): a tela
 * esconde"): no Editar procedimento, "Abrir Configurações → Documentos" e "Cadastrar insumo no Estoque" apareciam a
 * quem não tem esses módulos e levavam a "Você não tem acesso a esta área". Cada atalho só aparece a quem cria lá:
 * o modelo de documento é configuração da rede toda, só da Admin da rede (`mexeNaConfigDaRede`, o Heitor, 18/11); o
 * insumo é do cadastro de produtos, de quem tem o Estoque em Gerenciar (Bloco Estoque, 14–15/11).
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('D13 da 51ª: os atalhos do Editar procedimento só a quem pode criar lá', () => {
  it('o catálogo decide pela permissão de cada destino', () => {
    const cat = fonte('app/_shared/catalogo-de-procedimentos.tsx')
    expect(cat).toMatch(/const podeCriar = \{ documentos: mexeNaConfigDaRede\(ctx\), insumo: can\(ctx, 'stock', 'MANAGE'\) \}/)
    // As três janelas (novo, editar, o novo do vazio) recebem.
    expect(cat.match(/<ProcedureModal\b[^>]*podeCriar=\{podeCriar\}/g)?.length).toBe(3)
  })

  it('a janela leva ao formulário', () => {
    const modal = fonte('components/admin/procedure-modal.tsx')
    expect(modal).toMatch(/podeCriar=\{podeCriar\}/)
  })

  it('o formulário: o link dos documentos e o do estoque só com a permissão', () => {
    const f = fonte('components/admin/procedure-form.tsx')
    expect(f).toMatch(/podeCriar\?: \{ documentos: boolean; insumo: boolean \}/)
    expect(f.match(/podeCriar=\{podeCriar\.documentos\}/g)?.length).toBe(2)
    expect(f).toMatch(/\{visiveis\.length === 0 && criar && podeCriar && \(/)
    expect(f).toMatch(/\{podeCriar\.insumo && \(<>\{' '\}\s*<Link href=\{rotaNoPortal\(pathname, null, '\/estoque'\)\}/)
    // Sem a permissão, o padrão é não mostrar.
    expect(f).toMatch(/podeCriar = \{ documentos: false, insumo: false \}/)
  })
})
