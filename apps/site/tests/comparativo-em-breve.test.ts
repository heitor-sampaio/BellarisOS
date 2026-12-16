import { it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createElement } from 'react'
import { FUNCIONALIDADES } from '@estetica-os/nucleo/lib/planos/recursos'
import { Precos } from '@/components/precos'
import type { PlanoDoSite } from '@/lib/planos'

/**
 * PE-07 (Conferência 2, Site, 16/12): "o comparativo dos planos no site é o mesmo do sistema: a mesma tabela". O do
 * sistema diz "em breve" ao lado do que ainda não está no ar (hoje, os Anúncios); o do site dizia só "Incluído".
 */
const plano = {
  nome: 'Único', descricao: null, valorCentavos: 19900, ordem: 0,
  recursos: { funcionalidades: FUNCIONALIDADES.map(f => f.chave), limites: { unidades: null, whatsapp: null, membros: null }, adicionais: {} },
} as unknown as PlanoDoSite

it('a linha do que ainda não está no ar leva o selo, e as outras não', () => {
  const html = renderToStaticMarkup(createElement(Precos, { planos: [plano], comecar: 'https://c.test', prazo: null }))
  // O rótulo inteiro, para "Copilot (IA)" não casar com o adicional "Copilot (IA) avulso".
  const ehA = (linha: string, rotulo: string) => linha.includes(`>${rotulo}<`) || linha.includes(`>${rotulo} <`)
  const linhas = html.split('<tr').filter(l => FUNCIONALIDADES.some(f => ehA(l, f.rotulo)))
  expect(linhas.length).toBe(FUNCIONALIDADES.length)
  for (const f of FUNCIONALIDADES) {
    const linha = linhas.find(l => ehA(l, f.rotulo))!
    expect(/em breve/i.test(linha), f.rotulo).toBe('emBreve' in f && !!f.emBreve)
  }
})
