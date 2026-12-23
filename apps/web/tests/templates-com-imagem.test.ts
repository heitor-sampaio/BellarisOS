import { describe, expect, it } from 'vitest'
import { daMeta } from '@/lib/templates/importar'
import { montarComponentesMeta, montarParametrosEnvio, validarTemplate, type TemplateRascunho } from '@/lib/templates/core'

/** O template com cabeçalho de imagem (o Heitor, 23/12: "nao fica nada de fora agora, ja escreve o plano da feature completa"). */
const base: TemplateRascunho = { name: 'promo', category: 'MARKETING', language: 'pt_BR', header_text: null, body_text: 'Oi, {{nome}}', footer_text: null, buttons: [], example_values: { nome: 'Ana' },
  header_formato: 'IMAGE', header_imagem_path: 'rede/templates/x.jpg' }

describe('template com imagem', () => {
  it('cria com o exemplo que a Meta guardou', () =>
    expect(montarComponentesMeta(base, 'h:123')[0]).toEqual({ type: 'HEADER', format: 'IMAGE', example: { header_handle: ['h:123'] } }))
  it('manda a imagem no cabeçalho, antes do corpo', () =>
    expect(montarParametrosEnvio(base, { nome: 'Bia' }, 'midia-9')).toEqual([
      { type: 'header', parameters: [{ type: 'image', image: { id: 'midia-9' } }] },
      { type: 'body', parameters: [{ type: 'text', parameter_name: 'nome', text: 'Bia' }] }]))
  it('sem imagem escolhida não vai à Meta', () =>
    expect(validarTemplate({ ...base, header_imagem_path: null })).toEqual(['Escolha a imagem do cabeçalho.']))
  it('o de texto continua igual', () =>
    expect(montarComponentesMeta({ ...base, header_formato: 'TEXT', header_imagem_path: null, header_text: 'Oi' })[0]).toEqual({ type: 'HEADER', format: 'TEXT', text: 'Oi' }))
  it('importado com imagem dá para enviar; com vídeo, não', () => {
    const t = (format: string) => daMeta({ id: '1', name: 'x', status: 'APPROVED', category: 'MARKETING', language: 'pt_BR', components: [{ type: 'HEADER', format }, { type: 'BODY', text: 'Promo' }] })
    expect(t('IMAGE')).toMatchObject({ header_formato: 'IMAGE', nao_suportado: null })
    expect(t('VIDEO')).toMatchObject({ header_formato: 'TEXT', nao_suportado: expect.stringMatching(/vídeo/) })
  })
})
