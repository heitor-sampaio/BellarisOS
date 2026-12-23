import { describe, it, expect } from 'vitest'
import { oQueSai, type TemplateDaCampanha } from '@/lib/campanhas/o-que-sai'
import type { MensagemDaCampanha } from '@/lib/campanhas/tipos'

/** O Heitor, 23/12: "permitir escolher texto livre se estiver dentro da janela, ou, template salvo". */
const t: TemplateDaCampanha = { id: 't1', header_text: 'Dezembro', body_text: 'Oi, {{nome}}! {{oferta}}', footer_text: 'Responda PARAR' }
const texto = (foraDaJanela = false): MensagemDaCampanha => ({ tipo: 'texto', texto: 'Oi, {{first_name}}!', imagem: 'r/x.jpg',
  foraDaJanela: foraDaJanela ? { templateId: 't1', valores: { nome: '{{first_name}}', oferta: '20%' }, imagem: null } : null })
const modelo: MensagemDaCampanha = { tipo: 'modelo', modelo: { templateId: 't1', valores: { nome: '{{first_name}}', oferta: '20%' }, imagem: null } }
const caso = (m: MensagemDaCampanha, oficial: boolean, janelaAberta: boolean) => oQueSai(m, { oficial, janelaAberta, nome: 'Dona Ivone Reis', template: t })

describe('o que sai para cada cliente', () => {
  it('texto livre: no Web sempre; na oficial, com a janela aberta', () => {
    const livre = { tipo: 'texto', texto: 'Oi, Ivone!', imagem: 'r/x.jpg' }
    expect(caso(texto(), false, false)).toEqual(livre)
    expect(caso(texto(), true, true)).toEqual(livre)
  })
  it('fora da janela na oficial: nada, ou o template escolhido', () => {
    expect(caso(texto(), true, false)).toEqual({ tipo: 'nada', motivo: 'fora_da_janela' })
    expect(caso(texto(true), true, false)).toEqual({ tipo: 'modelo', templateId: 't1', valores: { nome: 'Ivone', oferta: '20%' }, imagem: null })
  })
  it('template: na oficial como template; no Web como texto, com cabeçalho e rodapé', () => {
    expect(caso(modelo, true, true)).toEqual({ tipo: 'modelo', templateId: 't1', valores: { nome: 'Ivone', oferta: '20%' }, imagem: null })
    const web = caso(modelo, false, false)
    expect(web.tipo).toBe('texto')
    const saiu = (web as { texto: string }).texto
    expect(saiu.split('\n').filter(Boolean)).toEqual(['Dezembro', 'Oi, Ivone! 20%', 'Responda PARAR'])
  })
})
