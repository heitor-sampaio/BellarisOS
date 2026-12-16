import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as escolha from '@/lib/tags/escolha'

/**
 * TG-07 e TG-14 (Conferência 2, etapa 5). "VIP" e "vip" são a mesma tag, e a
 * consulta que filtra por `cs` distingue a caixa: com `?tags=vip` o botão do
 * Financeiro marcava "VIP" e a lista vinha vazia. A tag do endereço passa a ter
 * o nome do vocabulário ANTES da consulta; a que não está nele fica como veio
 * (marcada, contando 0: TF-01). E o inbox oferece as mesmas tags das outras
 * telas, não só as que já estão em algum contato.
 */
const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('a tag do endereço com o nome do vocabulário', () => {
  const nomear = (escolha as Record<string, unknown>).comONomeDoVocabulario as (t: string[], v: string[]) => string[]
  it('troca a grafia pela da rede, sem repetir', () => {
    expect(nomear(['vip', 'VIP', ' gestante '], ['Gestante', 'VIP'])).toEqual(['VIP', 'Gestante'])
  })
  it('a que não está no vocabulário fica como veio', () => {
    expect(nomear(['Nome velho', 'vip'], ['VIP'])).toEqual(['Nome velho', 'VIP'])
  })
})

describe('quem filtra por `cs` nomeia a tag antes de consultar', () => {
  for (const tela of ['app/admin/financeiro/page.tsx', 'app/[slug]/financeiro/page.tsx', 'app/_shared/lista-de-planejamentos.tsx']) {
    it(tela, () => {
      const f = fonte(tela)
      const nomeia = f.indexOf('comONomeDoVocabulario(')
      const consulta = Math.max(f.indexOf('comAsTags('), f.indexOf('listarPlanejamentos({'))
      expect(nomeia, 'nomeia').toBeGreaterThan(-1)
      expect(nomeia, 'antes da consulta').toBeLessThan(consulta)
    })
  }
})

it('o inbox lê as opções de tags da mesma fonte das outras telas', () => {
  const f = fonte('actions/inbox.ts')
  const corpo = f.slice(f.indexOf('export async function opcoesDoInbox'), f.indexOf('export async function opcoesDoInbox') + 1500)
  expect(corpo).toMatch(/comAsArquivadasEmUso\(/)
})
