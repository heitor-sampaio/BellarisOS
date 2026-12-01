import { describe, it, expect } from 'vitest'
import { textoDaUnificacao } from '@/lib/clients/unificacoes'

/**
 * O "Alterou: …" do Unificar fala o nome que a ficha usa (princípio 3; o
 * vizinho do A4 da 57ª, que alinhou o "O que já aconteceu" das Automações).
 * Dizia "sexo" onde a ficha diz "Gênero", não tinha "cidade" (saía o código
 * `city`) e "nascimento" onde a ficha diz "Data de nascimento". Um mapa só:
 * `ROTULO_DO_CAMPO_DA_FICHA` (`lib/automacoes/resumo-do-fato.ts`).
 */
describe('textoDaUnificacao', () => {
  it('fala o nome do campo da ficha', () => {
    expect(textoDaUnificacao(['gender'])).toBe('Alterou: gênero')
    expect(textoDaUnificacao(['city'])).toBe('Alterou: cidade')
    expect(textoDaUnificacao(['birth_date', 'notes'])).toBe('Alterou: data de nascimento, anotações')
  })
  it('passaporte/RNE é um "documento" só; o CPF é "CPF"', () => {
    expect(textoDaUnificacao(['documento_tipo', 'documento_numero', 'document'])).toBe('Alterou: documento, CPF')
  })
  it('o código da coluna nunca aparece', () => {
    expect(textoDaUnificacao(['coluna_nova'])).toBe('Alterou: outro dado do cadastro')
  })
  it('nada alterado: a ficha já tinha tudo', () => {
    expect(textoDaUnificacao([])).toBe('Nada mudou: a ficha já tinha o que foi digitado')
    expect(textoDaUnificacao(null)).toBe('Nada mudou: a ficha já tinha o que foi digitado')
  })
})
