import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { montarEmail, type DadosDoEmail } from '@/lib/emails-do-teste/conteudo'

/**
 * Os sete e-mails do teste grátis (o Heitor, 27/12: "Cada dia explicando e
 * mostrando em detalhes uma das principais funcionalidades"; "com o final
 * conforme a rede").
 */
const BASE = 'https://app.exemplo.test'
const dados = (p: Partial<DadosDoEmail> = {}): DadosDoEmail => ({
  nome: 'Helena Prado', temUnidade: true, base: BASE, imagens: `${BASE}/imagens`, sair: `${BASE}/emails/sair?t=abc.def`,
  fimDoTeste: '2027-01-04T02:59:59Z', agora: new Date('2027-01-02T12:00:00Z'), ...p,
})
const SETE = [1, 2, 3, 4, 5, 6, 7] as const
const ESPERADO = {
  1: ['O dia da clínica numa tela só', 'Abrir a agenda', '/admin/agenda'],
  2: ['O WhatsApp da equipe num lugar só', 'Conectar meu WhatsApp', '/admin/settings?tab=integrations'],
  3: ['Do atendimento ao prontuário, sem papel', 'Abrir um atendimento', '/admin/agenda'],
  4: ['Vendeu, recebeu, está no caixa', 'Fazer uma venda', '/admin/pdv?nova=1'],
  5: ['A mensagem certa, para o público certo', 'Criar meu primeiro público', '/admin/notificacoes/publicos/novo'],
  6: ['O app da sua cliente', 'Dar acesso a uma cliente', '/admin/clients'],
  7: ['Peça ao Copilot', 'Escolher meu plano', '/admin/settings?tab=assinatura'],
} as const
const link = (destino: string) => `${BASE}/login?para=${encodeURIComponent(destino)}`
const semTags = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe.each(SETE)('o e-mail %i', numero => {
  const [assunto, botao, destino] = ESPERADO[numero]
  const com = montarEmail(numero, dados())
  const sem = montarEmail(numero, dados({ temUnidade: false }))

  it('tem o assunto, o dia, a saudação e três passos', () => {
    expect(com.assunto).toBe(assunto)
    expect(com.html).toContain(assunto)
    expect(semTags(com.html)).toContain(`E-mail ${numero} de 7`)
    expect(semTags(com.html)).toContain('Oi, Helena.')
    expect(com.html.match(/data-passo/g)).toHaveLength(3)
  })

  it('com a unidade, leva à tela do dia; a tela existe', () => {
    expect(com.html).toContain(`href="${link(destino)}"`)
    expect(semTags(com.html)).toContain(botao)
    expect(semTags(com.html)).not.toContain('Criar minha unidade')
    expect(existsSync(path.join(process.cwd(), 'app', destino.split('?')[0]!, 'page.tsx'))).toBe(true)
  })

  it('sem a unidade, leva a criá-la', () => {
    expect(sem.html).toContain(`href="${link('/setup')}"`)
    expect(semTags(sem.html)).toContain('Criar minha unidade')
    // Nem o plano: sem unidade, o /admin leva ao /setup.
    expect(semTags(sem.html)).not.toContain(botao)
  })

  it('tem duas telas com texto alternativo, em endereço público e leves', () => {
    const fotos = [...com.html.matchAll(/<img src="([^"]+)" alt="([^"]+)"/g)]
    expect(fotos).toHaveLength(2)
    for (const [, src, alt] of fotos) {
      expect(src!.startsWith(`${BASE}/emails/`)).toBe(true)
      expect(alt!.length).toBeGreaterThan(15)
      const arquivo = path.join(process.cwd(), 'public', src!.slice(BASE.length))
      expect(statSync(arquivo).size).toBeLessThan(200 * 1024)
    }
  })

  it('tem o link de sair e o assunto de amanhã, menos o último', () => {
    expect(com.html).toContain(`href="${BASE}/emails/sair?t=abc.def"`)
    if (numero === 7) expect(semTags(com.html)).not.toContain('Amanhã:')
    else expect(semTags(com.html)).toContain('Amanhã:')
  })

  it('tem a versão em texto, com o link do botão e o de sair', () => {
    expect(com.texto).toContain('Oi, Helena.')
    expect(com.texto).toContain(link(destino))
    expect(com.texto).toContain(`${BASE}/emails/sair?t=abc.def`)
    expect(com.texto).not.toMatch(/<[a-z]/)
  })

  it('diz que não recebe resposta', () => {
    for (const s of [semTags(com.html), com.texto]) {
      expect(s).toContain('Este e-mail é automático e não recebe respostas.')
      expect(s).not.toContain('responder este e-mail')
    }
  })

  it('não usa travessão nem fala rede', () => {
    for (const e of [com, sem]) {
      expect(semTags(e.html) + e.texto + e.assunto).not.toMatch(/[—–]/)
      expect(semTags(e.html)).not.toMatch(/\brede\b/i)
    }
  })
})

describe('a saudação', () => {
  it.each(['', 'helena@x.test', '123'])('sem nome de gente (%j): só "Oi!"', nome => {
    const { html } = montarEmail(1, dados({ nome }))
    expect(semTags(html)).toContain('Oi! ')
    expect(semTags(html)).not.toContain('Oi,')
  })
  it('o tratamento não é nome', () => {
    expect(semTags(montarEmail(1, dados({ nome: 'Dra. Lívia Ramos' })).html)).toContain('Oi, Lívia.')
  })
  // O cadastro é aberto: o nome não leva link nem marcação à caixa de ninguém.
  it.each(['<b>Ana</b>', 'golpe.com/pix', 'https://golpe.com Ana', 'A'.repeat(60)])('só letras entram: %s', nome => {
    const { html, texto } = montarEmail(1, dados({ nome }))
    expect(semTags(html)).toContain('Oi! ')
    expect(html + texto).not.toContain(nome.split(' ')[0])
  })
})

describe('o fim do teste, no último', () => {
  const fim = (agora: string) => semTags(montarEmail(7, dados({ agora: new Date(agora) })).html)
  it('diz os dias e a data de Brasília', () => {
    expect(fim('2027-01-01T12:00:00Z')).toContain('Seu teste termina em 2 dias, em 03/01/2027.')
    expect(fim('2027-01-02T12:00:00Z')).toContain('Seu teste termina amanhã, 03/01/2027.')
    expect(fim('2027-01-03T12:00:00Z')).toContain('Seu teste termina hoje, 03/01/2027.')
  })
  it('diz como o Copilot segue depois do teste', () => {
    expect(fim('2027-01-02T12:00:00Z')).toContain('num plano que o inclua')
  })
})
