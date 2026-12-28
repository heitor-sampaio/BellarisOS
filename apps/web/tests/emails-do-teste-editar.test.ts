import { describe, expect, it } from 'vitest'
import { montarEmail, modeloOriginal, type DadosDoEmail } from '@estetica-os/nucleo/lib/emails-do-teste/conteudo'
import { MARCACOES, modelosEmVigor, preencher, validarModelo } from '@estetica-os/nucleo/lib/emails-do-teste/modelo'
import { rotuloDoRegistro } from '@estetica-os/nucleo/lib/plataforma/auditoria'
import { politicaDeConteudo } from '@estetica-os/nucleo/lib/plataforma/porta'

/** A edição dos e-mails do teste em HTML (o Heitor, 28/12: "ele ta muito engessado, quero que ele seja um editor html"). */
const BASE = 'https://app.exemplo.test'
const dados: DadosDoEmail = {
  nome: 'Helena Prado', temUnidade: true, base: BASE, sair: `${BASE}/emails/sair?t=a&b=c`,
  fimDoTeste: '2027-01-04T02:59:59Z', agora: new Date('2027-01-02T12:00:00Z'),
}
const SAIR = '<a href="{{link_sair}}">Sair</a>'
const valida = (html: string, assunto = 'Assunto') => validarModelo(1, { assunto, html })
const erro = (html: string, assunto?: string) => { const r = valida(html, assunto); return r.ok ? null : r.error }
const monta = (html: string, d: Partial<DadosDoEmail> = {}, assunto = 'Assunto') =>
  montarEmail(1, { ...dados, ...d }, { ...modelosEmVigor([], BASE), 1: { assunto, html } })

describe('o que o Salvar aceita e recusa', () => {
  it('os sete originais passam como estão', () => {
    for (const n of [1, 2, 3, 4, 5, 6, 7]) expect(validarModelo(n, modeloOriginal(n, BASE))).toEqual({ ok: true, modelo: modeloOriginal(n, BASE) })
  })
  it('HTML livre passa sem mudar uma letra', () => {
    const html = `<style>@media (max-width:480px){.a{color:red}}</style>\n<!--[if mso]><p>x</p><![endif]-->\n<p>Olá</p>${SAIR}`
    expect(valida(html)).toEqual({ ok: true, modelo: { assunto: 'Assunto', html } })
  })
  it.each([
    ['sem o link de sair', '<p>x</p>', 'Falta o link de sair da lista: um link com href="{{link_sair}}".'],
    ['o link de sair só como texto', '<p>{{link_sair}}</p>', 'Falta o link de sair da lista: um link com href="{{link_sair}}".'],
    ['o link de sair só num comentário', `<!-- ${SAIR} -->`, 'Falta o link de sair da lista: um link com href="{{link_sair}}".'],
    ['o link de sair só para um grupo', `{{#com_unidade}}${SAIR}{{/com_unidade}}`, 'O link de sair precisa aparecer com e sem unidade.'],
    ['marcação errada', `{{nmoe}}${SAIR}`, 'Não conheço a marcação {{nmoe}}.'],
    ['marcação sem fechar', `{{nome}${SAIR}`, 'Há uma marcação sem fechar: {{nome}.'],
    ['trecho sem fechar', `{{#com_unidade}}x${SAIR}`, 'O trecho {{#com_unidade}} não foi fechado.'],
    ['trecho sem abrir', `x{{/sem_unidade}}${SAIR}`, 'O trecho {{/sem_unidade}} não foi aberto.'],
    ['trecho dentro de trecho', `{{#com_unidade}}{{#sem_unidade}}x{{/sem_unidade}}{{/com_unidade}}${SAIR}`, 'Um trecho não pode ficar dentro de outro.'],
    ['vazio', ' ', 'O e-mail está vazio.'],
    ['grande demais', `${SAIR}${'a'.repeat(100_000)}`, 'O e-mail passou de 100 mil letras; o Gmail corta o fim.'],
  ])('recusa %s', (_, html, mensagem) => expect(erro(html)).toBe(mensagem))
  it('o assunto: obrigatório, numa linha, sem trecho nem marcação errada', () => {
    expect(erro(SAIR, '  ')).toBe('Preencha o assunto.')
    expect(erro(SAIR, 'a'.repeat(151))).toBe('O assunto passa de 150 letras.')
    expect(erro(SAIR, '{{nmoe}}')).toBe('Não conheço a marcação {{nmoe}}.')
    expect(erro(SAIR, '{{#com_unidade}}x{{/com_unidade}}')).toBe('No assunto não cabe trecho por grupo.')
    const r = valida(SAIR, ' Oi\n{{nome}} ')
    expect(r.ok && r.modelo.assunto).toBe('Oi {{nome}}')
  })
  it('recusa e-mail que não existe e o que não é texto', () => {
    for (const [n, m] of [[0, { assunto: 'a', html: SAIR }], [8, { assunto: 'a', html: SAIR }], [1, null], [1, { assunto: 1, html: 2 }]] as const) expect(validarModelo(n, m).ok).toBe(false)
  })
})

describe('o preenchimento', () => {
  it('troca cada marcação', () => {
    const { html } = monta(`{{saudacao}}|{{nome}}|{{fim_do_teste}}|{{assunto_de_amanha}}|<a href="{{link_do_botao}}">a</a>${SAIR}`)
    expect(html).toContain('Oi, Helena.|Helena|termina amanhã, 03/01/2027|o WhatsApp da equipe num lugar só|')
    expect(html).toContain(`href="${BASE}/login?para=%2Fadmin%2Fagenda"`)
    expect(html).toContain(`href="${BASE}/emails/sair?t=a&amp;b=c"`)
    expect(html).not.toContain('{{')
  })
  it('cada grupo recebe o seu trecho, e o link do botão muda', () => {
    const m = `{{#com_unidade}}COM{{/com_unidade}}{{#sem_unidade}}SEM{{/sem_unidade}}<a href="{{link_do_botao}}">a</a>${SAIR}`
    expect(monta(m).html).toMatch(/^COM</)
    expect(monta(m, { temUnidade: false }).html).toMatch(/^SEM<a href="[^"]*%2Fsetup"/)
  })
  it('o nome que não é de gente não entra, nem no assunto', () => {
    const e = monta(`{{saudacao}}{{nome}}${SAIR}`, { nome: '<img src=x> golpe.com' }, 'Para {{nome}}')
    expect(e.html).toMatch(/^Oi!<a/)
    expect(e.assunto).toBe('Para')
  })
  it('o assunto leva o nome sem código de HTML', () => {
    expect(monta(SAIR, { nome: "D'Ávila" }, 'Oi, {{nome}} & cia').assunto).toBe("Oi, D'Ávila & cia")
  })
  it('a versão em texto sai do HTML: sem etiqueta, com os endereços', () => {
    const { texto } = monta(`<head><title>t</title><style>.a{}</style></head><!-- c --><h1>Um &amp; dois</h1><p>Linha<br>outra</p><img src="x" alt="foto"><a href="{{link_do_botao}}">Abrir</a>${SAIR}`)
    expect(texto).toContain('Um & dois')
    expect(texto).toContain('Linha\noutra')
    expect(texto).toContain(`Abrir: ${BASE}/login?para=%2Fadmin%2Fagenda`)
    expect(texto).toContain(`Sair: ${dados.sair}`)
    expect(texto).not.toMatch(/<|\.a\{| c |foto/)
  })
  it('toda marcação do menu é aceita e se preenche', () => {
    for (const m of MARCACOES) {
      expect(erro(`${m.antes}${m.depois ?? ''}${SAIR}`), m.rotulo).toBeNull()
      expect(preencher(`${m.antes}${m.depois ?? ''}`, {
        saudacao: 'a', nome: 'b', fim_do_teste: 'c', link_do_botao: 'd', link_sair: 'e', assunto_de_amanha: 'f',
      }, true)).not.toContain('{{')
    }
  })
})

describe('o que está em vigor', () => {
  it('a edição vale; o que não serve volta ao original', () => {
    const v = modelosEmVigor([{ numero: 1, conteudo: { assunto: 'Outro', html: SAIR } }, { numero: 2, conteudo: { assunto: 'x', html: 'quebrado' } }], BASE)
    expect(v[1]).toEqual({ assunto: 'Outro', html: SAIR })
    expect(v[2]).toEqual(modeloOriginal(2, BASE))
  })
  it('o "Amanhã" usa o assunto editado do próximo', () => {
    const v = modelosEmVigor([{ numero: 2, conteudo: { assunto: 'Conversas em dia', html: SAIR } }], BASE)
    expect(montarEmail(1, dados, v).html).toContain('Amanhã: conversas em dia.')
  })
})

describe('no Sistema', () => {
  it('a Auditoria diz qual e-mail', () => {
    expect(rotuloDoRegistro('emails.editado', { numero: 3 })).toBe('Editou um e-mail do teste grátis (e-mail 3)')
    expect(rotuloDoRegistro('emails.ligados', {})).toBe('Ligou os e-mails do teste grátis')
  })
  it('a prévia mostra as imagens liberadas, e só delas', () => {
    const base = { nonce: 'a', supabase: 'https://x.supabase.co', formulario: [], dev: false }
    expect(politicaDeConteudo({ ...base, imagens: ['https:'] })).toContain("img-src 'self' data: blob: https://x.supabase.co https:;")
    expect(politicaDeConteudo(base)).toContain("img-src 'self' data: blob: https://x.supabase.co;")
  })
})
