import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * A mesma trava de formularios-nao-se-limpam-na-recusa (Conferência 2, etapa 3),
 * agora no sistema e no suporte: o React 19 limpa o `<form action={fn}>` também
 * quando o servidor recusa. Provas na tela: e2e/sistema-recusa-guarda-o-digitado.spec.ts.
 */
const APPS = join(__dirname, '..', '..')
const PODEM: Record<string, string> = {
  'sistema/app/(painel)/layout.tsx': 'sair: sem campo',
  'suporte/app/(painel)/layout.tsx': 'sair: sem campo',
}

const arquivos = (pasta: string): string[] => readdirSync(pasta).flatMap(n => {
  const c = join(pasta, n)
  return statSync(c).isDirectory() ? arquivos(c) : c.endsWith('.tsx') ? [c] : []
})

const formularios = ['sistema/components', 'sistema/app', 'suporte/components', 'suporte/app']
  .flatMap(p => arquivos(join(APPS, p))).flatMap(c => {
    const s = readFileSync(c, 'utf8').replace(/\r\n/g, '\n')
    return [...s.matchAll(/<form\b[^>]*?\baction=\{/g)].map(m => ({
      arquivo: relative(APPS, c).replace(/\\/g, '/'), abertura: s.slice(m.index, m.index + 300),
    }))
  })

describe('no sistema e no suporte, a recusa do servidor não limpa o formulário', () => {
  it('acha os formulários', () => { expect(formularios.length).toBeGreaterThan(8) })

  it('todo <form action> com campo envia por enviarSemLimpar', () => {
    const faltam = formularios.filter(f => !PODEM[f.arquivo] && !f.abertura.includes('onSubmit={enviarSemLimpar(')).map(f => f.arquivo)
    expect(faltam).toEqual([])
  })
})
