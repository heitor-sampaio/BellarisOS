import { describe, it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

/**
 * A conversa encerrada não aguarda resposta, e a cliente que escreve de novo
 * a reabre (o Heitor, 01/12, R74: "Sai do aguardando; reabre"). Achado 1 da
 * montagem da rede de demonstração: o gatilho da mensagem marcava aguardando
 * em toda recebida e só a resposta aceita desmarcava; encerrar não mexia, e a
 * faixa "N aguardando resposta" (IN-10) contava conversas que a tela nem deixa
 * responder ("Conversa encerrada · Altere o status para reabrir").
 *
 * A regra mora no BANCO, para valer em todo caminho que encerra (a action, o
 * que vier depois) e em todo canal que recebe (o gatilho da mensagem é um só):
 *  - um gatilho em `conversations` tira o aguardando de toda conversa que
 *    está (ou fica) encerrada;
 *  - `on_new_message` reabre a encerrada quando chega mensagem (a importada é
 *    histórico, não reabre);
 *  - os dados de antes saem do aguardando, e uma restrição prova o invariante.
 */

const MIGRATIONS = resolve(__dirname, '../../../supabase/migrations')
const ARQUIVO = '20270106300001_conversa_encerrada_nao_aguarda.sql'
const sql = existsSync(join(MIGRATIONS, ARQUIVO)) ? readFileSync(join(MIGRATIONS, ARQUIVO), 'utf8') : ''
/** O SQL sem os comentários. */
const codigo = sql.replace(/--[^\n]*/g, '')

describe('a conversa encerrada não aguarda; a mensagem nova a reabre (R74)', () => {
  it('a migration existe', () => {
    expect(sql, `supabase/migrations/${ARQUIVO}`).not.toBe('')
  })

  it('encerrar tira o aguardando em TODO caminho: gatilho antes de gravar a conversa', () => {
    expect(codigo).toMatch(/create or replace function public\.conversa_encerrada_nao_aguarda\(\)/)
    expect(codigo).toMatch(/if new\.status = 'closed' then\s+new\.awaiting_since := null;/)
    expect(codigo).toMatch(
      /create trigger trg_conversa_encerrada_nao_aguarda\s+before insert or update on public\.conversations\s+for each row\s+execute function public\.conversa_encerrada_nao_aguarda\(\)/,
    )
  })

  it('a função do gatilho não fica aberta à sessão', () => {
    expect(codigo).toMatch(/revoke all on function public\.conversa_encerrada_nao_aguarda\(\) from public, anon, authenticated/)
  })

  it('a mensagem recebida reabre a encerrada (no corpo VIVO de on_new_message, com a conferência da contagem)', () => {
    expect(codigo).toMatch(/create or replace function pg_temp\.trocar_no_corpo/)
    expect(codigo).toMatch(/'public\.on_new_message\(\)'::regprocedure/)
    expect(codigo).toMatch(/raise exception/)
    expect(codigo).toMatch(/status\s+= case when new\.direction = 'inbound' and c\.status = 'closed' then 'open' else c\.status end/)
  })

  it('os dados de antes saem do aguardando, e a restrição prova o invariante', () => {
    expect(codigo).toMatch(/update public\.conversations\s+set awaiting_since = null\s+where status = 'closed' and awaiting_since is not null/)
    expect(codigo).toMatch(/add constraint conversations_encerrada_nao_aguarda check \(status <> 'closed' or awaiting_since is null\) not valid/)
  })

  it('termina recarregando o esquema e sem política nova', () => {
    expect(codigo).toMatch(/notify pgrst, 'reload schema';\s*$/)
    expect(codigo).not.toMatch(/create policy/i)
  })
})

describe('a tela acompanha na hora', () => {
  const inbox = readFileSync(join(__dirname, '..', 'components', 'admin', 'crm-inbox.tsx'), 'utf8')
  it('encerrar pela tela tira o "aguardando" da linha antes da volta do servidor', () => {
    expect(inbox).toMatch(/s === 'closed' \? \{ \.\.\.c, status: s, awaiting_since: null \}/)
  })
})

describe('a regra está escrita', () => {
  const regras = readFileSync(resolve(__dirname, '../../../docs/regras/crm-inbox.md'), 'utf8')
  const catalogo = readFileSync(resolve(__dirname, '../../../docs/catalogo/crm-inbox.md'), 'utf8')
  it('em docs/regras e no catálogo, com a fala do Heitor', () => {
    expect(regras).toMatch(/o Heitor, 01\/12, R74: "Sai do aguardando; reabre"/)
    expect(catalogo).toMatch(/o Heitor, 01\/12, R74: "Sai do aguardando; reabre"/)
  })
})

/**
 * Reabrir à mão (decisão do Claude, 01/12, pela IN-18: "aguardando" é a
 * mensagem da cliente ainda sem resposta aceita; a R74 só o tira enquanto a
 * conversa está encerrada). A conversa encerrada que alguém reabre volta a
 * aguardar desde a primeira mensagem recebida depois da última resposta
 * aceita — a mesma conta dos dados de antes da 20261210100001. A reaberta
 * pela mensagem nova segue como na R74 (aguarda desde ela).
 */
describe('reabrir à mão recalcula o aguardando (IN-18)', () => {
  const ARQ2 = '20270106300002_reabrir_volta_a_aguardar.sql'
  const sql2 = existsSync(join(MIGRATIONS, ARQ2)) ? readFileSync(join(MIGRATIONS, ARQ2), 'utf8') : ''
  const cod2 = sql2.replace(/--[^\n]*/g, '')

  it('a migration existe', () => {
    expect(sql2, `supabase/migrations/${ARQ2}`).not.toBe('')
  })
  it('o gatilho, ao sair de encerrada sem aguardando, recalcula pela régua da IN-18', () => {
    expect(cod2).toMatch(/create or replace function public\.conversa_encerrada_nao_aguarda\(\)/)
    expect(cod2).toMatch(/tg_op = 'UPDATE' and old\.status = 'closed' and new\.status <> 'closed' and new\.awaiting_since is null/)
    // A última resposta aceita (a importada não entra)…
    expect(cod2).toMatch(/m\.direction = 'outbound' and not m\.importada\s+and m\.status in \('sent', 'delivered', 'read'\)/)
    // …e a primeira recebida depois dela.
    expect(cod2).toMatch(/select min\(m\.created_at\)[\s\S]*m\.direction = 'inbound' and not m\.importada\s+and \(v_ultima_aceita is null or m\.created_at > v_ultima_aceita\)/)
    // A encerrada continua sem aguardar.
    expect(cod2).toMatch(/if new\.status = 'closed' then\s+new\.awaiting_since := null;/)
  })
  it('sem política nova, e termina recarregando o esquema', () => {
    expect(cod2).not.toMatch(/create policy/i)
    expect(cod2).toMatch(/notify pgrst, 'reload schema';\s*$/)
  })
  it('a regra diz que a decisão é do Claude', () => {
    const regras = readFileSync(resolve(__dirname, '../../../docs/regras/crm-inbox.md'), 'utf8')
    expect(regras).toMatch(/decisão do Claude, 01\/12, pela IN-18/)
  })
})

describe('a tela, quando o status não grava', () => {
  const inbox = readFileSync(join(__dirname, '..', 'components', 'admin', 'crm-inbox.tsx'), 'utf8')
  it('volta só o status: o aguardando fica com o que o servidor trouxer (não o do clique)', () => {
    expect(inbox).toMatch(/c\.id === selectedConv\.id \? \{ \.\.\.c, status: antes \} : c/)
    expect(inbox).not.toMatch(/aguardavaDesde/)
  })
})
