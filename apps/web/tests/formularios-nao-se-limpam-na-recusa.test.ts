import { describe, it, expect } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Conferência 2, etapa 3 (15/12/2026): o React 19 limpa o `<form action={fn}>`
 * depois de todo envio, também na recusa. Formulário novo manda por
 * `enviarSemLimpar` (lib/enviar-sem-limpar.ts) ou entra aqui com o motivo.
 * As provas na tela: e2e/formularios-recusa-guarda-o-digitado.spec.ts e
 * e2e/equipe-recusa-guarda-o-digitado.spec.ts.
 */
const RAIZ = join(__dirname, '..')
const PODEM: Record<string, string> = {
  'app/_shared/auditoria.tsx': 'o filtro vai por GET, no endereço: não é action',
  'components/admin/sidebar.tsx': 'sair: sem campo',
  'components/branch/sidebar.tsx': 'sair: sem campo',
  'app/auth/unidade-desativada/page.tsx': 'sair: sem campo',
  'app/conta-suspensa/page.tsx': 'sair: sem campo',
  'app/escolha-do-plano/page.tsx': 'sair: sem campo',
  'app/emails/sair/page.tsx': 'parar de receber: sem campo',
  'app/admin/notificacoes/[id]/page.tsx': 'ligar, pausar e arquivar: sem campo',
  'components/admin/settings-lgpd.tsx': 'só o botão: sem campo da pessoa',
  'components/branch/crm-stage-settings.tsx': 'a linha de criar funil e etapa: limpar depois de criar é o que se quer',
  'app/(auth)/login/formulario-de-login.tsx': 'a senha se digita de novo',
  'app/(auth)/register/page.tsx': 'a senha se digita de novo',
  'app/(auth)/reset-password/page.tsx': 'um campo só, e a resposta é a mesma',
  'app/(auth)/update-password/nova-senha.tsx': 'a senha se digita de novo',
}

/** Num arquivo com outros formulários, só este: o "Novo cargo" tem um campo (o nome), e o id vai ao endereço no envio (D5). */
const SO_ESTE = (f: { arquivo: string; abertura: string }) =>
  f.arquivo === 'components/admin/roles-editor.tsx' && f.abertura.startsWith('<form\n          action={createAction}')

const arquivos = (pasta: string): string[] => readdirSync(pasta).flatMap(n => {
  const c = join(pasta, n)
  return statSync(c).isDirectory() ? arquivos(c) : c.endsWith('.tsx') ? [c] : []
})

const comAction = ['components', 'app'].flatMap(p => arquivos(join(RAIZ, p))).flatMap(c => {
  const s = readFileSync(c, 'utf8').replace(/\r\n/g, '\n')
  return [...s.matchAll(/<form\b[^>]*?\baction=\{/g)].map(m => ({
    arquivo: relative(RAIZ, c).replace(/\\/g, '/'),
    // Até a tag do formulário acabar, com folga para o onSubmit de várias linhas.
    abertura: s.slice(m.index, m.index + 700),
  }))
})

describe('a recusa do servidor não limpa o formulário', () => {
  it('acha os formulários', () => { expect(comAction.length).toBeGreaterThan(15) })

  it('todo <form action> com campo envia por enviarSemLimpar', () => {
    const faltam = comAction.filter(f => !PODEM[f.arquivo] && !SO_ESTE(f) && !f.abertura.includes('onSubmit={enviarSemLimpar(')).map(f => f.arquivo)
    expect(faltam).toEqual([])
  })
})
