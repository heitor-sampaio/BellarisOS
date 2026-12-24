import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Destaques, UmSistema } from '@/components/conteudo'
import { perguntasDoSite } from '@/lib/perguntas'
import { TELAS } from '@/lib/telas'

/**
 * As campanhas no site (o Heitor, 2026-12-23: "agora atualiza o site com a nova
 * funcionalidade de campanhas de disparo"). Só o que o sistema faz
 * (`docs/regras/automacoes.md`, "Os públicos das campanhas" e "A campanha por
 * WhatsApp"), sem prometer entrega nem esconder a tarifa e o limite da Meta.
 */
const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
const destaques = renderToStaticMarkup(createElement(Destaques)).split('<article').slice(1)
const campanhas = destaques.find(d => texto(d).includes('✦ Campanhas')) ?? ''

describe('as campanhas têm destaque próprio no site', () => {
  it('diz os canais, o público, o ritmo e o resultado', () => {
    const t = texto(campanhas)
    expect(t).toMatch(/WhatsApp/)
    expect(t).toMatch(/aviso no celular/i)
    expect(t).toMatch(/público/i)
    expect(t).toMatch(/intervalo/i)
    expect(t).toMatch(/respond/i)
  })

  it('mostra a tela da campanha, e a foto existe', () => {
    expect(campanhas).toContain('campanha.png')
    const tela = (TELAS as Record<string, { arquivo: string; descricao: string }>).campanha
    expect(tela?.descricao).toMatch(/campanha/i)
    expect(fs.existsSync(path.resolve(__dirname, '..', 'public', tela!.arquivo.slice(1)))).toBe(true)
  })

  it('conta a mensagem chegando e a resposta, como na campanha da foto', () => {
    expect(campanhas).toContain('data-demo="campanha"')
    const t = texto(campanhas)
    expect(t).toContain('Black Friday')
    expect(t).toContain('Juliana Cardoso')
  })

  it('o destaque das automações não repete a campanha', () => {
    const automacoes = destaques.find(d => texto(d).includes('✦ Automações'))!
    expect(texto(automacoes)).not.toMatch(/campanha/i)
  })

  it('a frente de Marketing diz o público', () => {
    expect(texto(renderToStaticMarkup(createElement(UmSistema)))).toMatch(/Campanhas por WhatsApp e no app, por público/)
  })
})

describe('a pergunta da campanha', () => {
  const p = perguntasDoSite([]).find(q => /campanha/i.test(q.p))
  it('existe, e diz a tarifa e o limite da Meta e como sair', () => {
    expect(p?.r).toMatch(/tarifa/i)
    expect(p?.r).toMatch(/limite/i)
    expect(p?.r).toMatch(/PARAR/)
  })
})
