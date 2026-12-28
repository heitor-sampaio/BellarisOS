import { describe, expect, it } from 'vitest'
import { montarEmail, ORIGINAIS, type DadosDoEmail } from '@estetica-os/nucleo/lib/emails-do-teste/conteudo'
import { textosEmVigor, validarTexto } from '@estetica-os/nucleo/lib/emails-do-teste/textos'
import { rotuloDoRegistro } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { politicaDeConteudo } from '@estetica-os/nucleo/lib/plataforma/porta'

/** A edição dos e-mails do teste no Sistema (o Heitor, 27/12: "uma tela la no admin do sistema onde eu possa editar esses templates de email"). */
const IMAGEM = '0f8fad5b-d9cb-469f-a165-70867728950e.jpg'
const dados: DadosDoEmail = {
  nome: 'Helena Prado', temUnidade: true, base: 'https://app.exemplo.test', imagens: 'https://banco.exemplo.test/storage/v1/object/public/emails-do-teste',
  sair: '#', fimDoTeste: '2027-01-04T02:59:59Z', agora: new Date('2027-01-02T12:00:00Z'),
}
const original = () => { const { destino: _, ...t } = structuredClone(ORIGINAIS[1]!); return t }

describe('validarTexto', () => {
  it('o original passa como está, nos sete', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7]) {
      const { destino: _, ...t } = structuredClone(ORIGINAIS[n]!)
      expect(validarTexto(n, t)).toEqual({ ok: true, texto: t })
    }
  })
  it('tira o espaço das pontas e as quebras de linha', () => {
    const r = validarTexto(1, { ...original(), assunto: '  A agenda\nda clínica ' })
    expect(r.ok && r.texto.assunto).toBe('A agenda da clínica')
  })
  it.each([
    ['vazio', { assunto: ' ' }, 'Preencha o assunto.'],
    ['longo', { assunto: 'a'.repeat(121) }, 'O assunto passa de 120 letras.'],
    ['botão vazio', { botao: '' }, 'Preencha o texto do botão.'],
    ['dois passos', { passos: { titulo: 'x', lista: [['a', 'b'], ['c', 'd']] } }, 'São três passos.'],
    ['passo vazio', { passos: { titulo: 'x', lista: [['a', 'b'], ['', 'd'], ['e', 'f']] } }, 'Preencha o título do passo 2.'],
    ['imagem de fora', { tela: { arquivo: 'https://exemplo.test/x.jpg', alt: 'x' } }, 'A imagem não vale. Escolha de novo.'],
    ['imagem de outro e-mail', { tela: { arquivo: '2-conversas.jpg', alt: 'x' } }, 'A imagem não vale. Escolha de novo.'],
  ])('recusa %s', (_, campos, error) => {
    expect(validarTexto(1, { ...original(), ...campos })).toEqual({ ok: false, error })
  })
  it('recusa o e-mail que não existe e o que não é texto', () => {
    for (const [n, t] of [[0, original()], [8, original()], [1, null], [1, 'x'], [1, { assunto: 3 }]] as const) expect(validarTexto(n, t).ok).toBe(false)
  })
  it('a tela do botão não se edita: o que vier é ignorado', () => {
    const r = validarTexto(1, { ...original(), destino: 'https://exemplo.test' })
    expect(r.ok && 'destino' in r.texto).toBe(false)
  })
})

describe('o texto em vigor', () => {
  it('a edição vale; o que não serve volta ao original', () => {
    const t = textosEmVigor([
      { numero: 1, conteudo: { ...original(), assunto: 'Outro assunto', tela: { arquivo: IMAGEM, alt: 'A agenda nova' } } },
      { numero: 2, conteudo: { assunto: 'quebrado' } },
    ])
    expect(t[1]!.assunto).toBe('Outro assunto')
    expect(t[1]!.destino).toBe('/admin/agenda')
    expect(t[2]).toEqual(ORIGINAIS[2])
    expect(montarEmail(1, dados, t).html).toContain(`src="${dados.imagens}/${IMAGEM}"`)
    expect(montarEmail(1, dados, t).html).toContain(`src="${dados.base}/emails/1-cores.jpg"`)
  })
  it('o "Amanhã" usa o assunto editado do próximo', () => {
    const { destino: _, ...dois } = structuredClone(ORIGINAIS[2]!)
    const t = textosEmVigor([{ numero: 2, conteudo: { ...dois, assunto: 'Conversas em dia' } }])
    expect(montarEmail(1, dados, t).html).toContain('Amanhã: conversas em dia.')
  })
  it('marcação digitada aparece como texto', () => {
    const t = textosEmVigor([{ numero: 1, conteudo: { ...original(), abertura: '<script>x</script>' } }])
    expect(montarEmail(1, dados, t).html).not.toContain('<script>')
  })
})

describe('no Sistema', () => {
  it('a Auditoria diz qual e-mail', () => {
    expect(rotuloDoRegistro('emails.editado', { numero: 3 })).toBe('Editou um e-mail do teste grátis (e-mail 3)')
    expect(rotuloDoRegistro('emails.ligados', {})).toBe('Ligou os e-mails do teste grátis')
  })
  it('a prévia mostra as imagens do app da rede, e só delas', () => {
    const base = { nonce: 'a', supabase: 'https://x.supabase.co', formulario: [], dev: false }
    expect(politicaDeConteudo({ ...base, imagens: ['https://app.bellarisos.com'] })).toContain("img-src 'self' data: blob: https://x.supabase.co https://app.bellarisos.com;")
    expect(politicaDeConteudo(base)).toContain("img-src 'self' data: blob: https://x.supabase.co;")
  })
})
