import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ondeEstaAPerguntaDaFicha } from '@/lib/clients/textos-do-cadastro'

/**
 * A11, A13 e A8 da 45ª (princípio 7 — o Heitor, 26/11: "Ser intuitivo é
 * justamente o contrario, ser facil de usar mesmo sem muitas explicações").
 *
 * A11: cadastrar a mesma cliente de novo trazia a mesma pergunta em três
 * blocos — o texto da caixa ("Se é outra pessoa…, cadastre mesmo assim"), os
 * botões e o rodapé do "Cadastrar", que a repetia inteira. Uma pergunta só, com
 * os dois botões; o rodapé (a recusa do clique) só diz onde ela está (CL-12).
 * A13: a Início do app tinha "Agendar agora" e "Agendar procedimento". Um só.
 * A8: o texto do formulário de procedimento falava em "o profissional" (nome
 * de cargo, CLAUDE.md §1, o Heitor, 13/11).
 */

const fonte = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

describe('A11: a ficha que já existe pergunta uma vez', () => {
  it('a caixa diz o fato e oferece os dois botões, sem repetir a pergunta em frase', () => {
    const f = fonte('components/branch/client-form.tsx')
    expect(f).not.toContain('Se é outra pessoa (mãe e filha dividem o telefone), cadastre mesmo assim.')
    expect(f).toContain('Cadastrar mesmo assim')
    expect(f).toContain('Unificar com a ficha de {pergunta.nome}')
  })
  it('o rodapé do "Cadastrar" diz onde a pergunta está, sem repeti-la', () => {
    const f = fonte('components/branch/client-form.tsx')
    expect(f).toMatch(/pergunta\.tipo === 'jaExiste'\s*\?\s*ondeEstaAPerguntaDaFicha\(pergunta\.nome, pergunta\.motivo\)/)
    expect(ondeEstaAPerguntaDaFicha('Ana', 'TELEFONE')).toBe('Responda antes de cadastrar: a pergunta sobre a ficha de Ana está logo abaixo do telefone e do e-mail.')
    expect(ondeEstaAPerguntaDaFicha('Ana', 'CPF')).toBe('Responda antes de cadastrar: a pergunta sobre a ficha de Ana está logo abaixo do CPF.')
    expect(ondeEstaAPerguntaDaFicha('Ana', 'NOME_E_NASCIMENTO')).toBe('Responda antes de cadastrar: a pergunta sobre a ficha de Ana está logo abaixo da data de nascimento.')
  })
})

describe('A13: um botão de agendar na Início do app', () => {
  it('só o "Agendar procedimento"; o vazio diz só que não há agendamento', () => {
    const h = fonte('app/[slug]/cliente/home/page.tsx')
    expect(h).not.toContain('Agendar agora')
    expect(h.split('href={`/${slug}/cliente/agendamentos/novo`}').length - 1).toBe(1)
    expect(h).toContain('Agendar procedimento')
    expect(h).toContain('Nenhum agendamento próximo.')
  })
})

describe('A8: o formulário de procedimento não fala em cargo', () => {
  it('a ficha de atendimento é "preenchida durante o atendimento", sem "pelo profissional"', () => {
    const p = fonte('components/admin/procedure-form.tsx')
    expect(p).not.toContain('preenchida pelo profissional')
    expect(p).toContain('Opcional — preenchida durante o atendimento.')
  })
})
