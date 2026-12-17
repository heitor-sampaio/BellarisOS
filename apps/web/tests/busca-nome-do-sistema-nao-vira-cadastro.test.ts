import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ALL_PERMISSIONS } from '@/lib/permissions'
import { paginasDaBusca, termoEhDeUmaPagina } from '@/lib/busca/paginas'
import { termoEhDeUmaAcao } from '@/lib/busca/acoes'

/**
 * O Heitor, 17/12, fora da lista da Conferência 2 (etapa 3, Busca): "Corrigir".
 * "agend" e "cadastro" viravam "Cadastrar … como cliente", ao lado do "Novo
 * agendamento". O termo que é o nome, ou o começo do nome, de uma ação ou de
 * uma página do sistema não vira oferta de cadastro. Até aqui só o nome
 * INTEIRO de uma página barrava (A6 da 15ª: "PDV", "Agenda").
 */
const ler = (arquivo: string) => readFileSync(join(__dirname, '..', arquivo), 'utf8')
const paginas = paginasDaBusca('centro', ALL_PERMISSIONS)

describe('o nome (ou o começo) de uma ação ou página não vira "Cadastrar … como cliente"', () => {
  it('"agend" é o começo de uma ação ("Agendar") e de uma página ("Agenda")', () => {
    expect(termoEhDeUmaAcao('agend')).toBe(true)
    expect(termoEhDeUmaAcao('Agend ')).toBe(true)
    expect(termoEhDeUmaPagina(paginas, 'agend')).toBe(true)
  })

  it('"cadastro" e "cadastrar" são o nome da ação de cadastrar', () => {
    expect(termoEhDeUmaAcao('cadastro')).toBe(true)
    expect(termoEhDeUmaAcao('Cadastrar')).toBe(true)
    expect(termoEhDeUmaAcao('novo agend')).toBe(true)
  })

  it('o começo do nome de uma página também ("estoq", "financ")', () => {
    expect(termoEhDeUmaPagina(paginas, 'estoq')).toBe(true)
    expect(termoEhDeUmaPagina(paginas, 'financ')).toBe(true)
  })

  it('nome de gente não é', () => {
    // "Ana", "Eva", "Bia": nome curto de gente não pode perder a oferta de
    // cadastro por começar um apelido de tela ("anamnese").
    for (const nome of ['Maria Souza', 'Olívia', 'Zélia Prado', 'Ana', 'Eva', 'Bia', 'Lia', 'Mel']) {
      expect(termoEhDeUmaAcao(nome), nome).toBe(false)
      expect(termoEhDeUmaPagina(paginas, nome), nome).toBe(false)
    }
  })

  it('a busca confere as duas antes do "Cadastrar «termo»"', () => {
    const fonte = ler('components/shared/busca-universal.tsx')
    expect(fonte).toMatch(/!termoEhDeUmaPagina\(paginas, limpo\) && !termoEhDeUmaAcao\(limpo\)/)
  })
})
