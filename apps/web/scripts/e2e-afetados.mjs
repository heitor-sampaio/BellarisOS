#!/usr/bin/env node
/**
 * Roda só os testes da área que mudou — o E2E de cada etapa de trabalho.
 *
 * A suíte inteira passa de 290 testes e, com um worker só (eles dividem o
 * banco), leva de 15 a 30 minutos. Rodá-la a cada alteração tornava o
 * desenvolvimento lento demais (Heitor, 2026-09-28). A completa agora roda no
 * GitHub Actions a cada push na main (`.github/workflows/e2e.yml`) e, à mão,
 * por `pnpm test:e2e:completa`.
 *
 * O que muda entra por `git`: o que está alterado e ainda não foi commitado
 * (inclusive arquivo novo), ou, com `--desde <ref>`, tudo desde aquele commit.
 * Cada arquivo alterado casa com ÁREAS (lista abaixo), e cada área diz quais
 * specs a cobrem. Spec alterado roda sempre.
 *
 * Arquivo COMPARTILHADO (auth, banco, layouts, proxy, apoio do E2E…) afeta
 * tudo: aí o script avisa e não escolhe — use a completa.
 *
 *   pnpm test:e2e:afetados               # o que não foi commitado
 *   pnpm test:e2e:afetados --desde HEAD~3
 *   pnpm test:e2e:afetados --listar      # só mostra o que rodaria
 */
import { execSync, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const WEB  = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RAIZ = path.resolve(WEB, '..', '..')

// ─── Áreas: o que no caminho do arquivo liga a área, e os specs dela ────────
// Ao criar um spec, ele precisa cair em alguma área (ou ter no nome uma
// palavra do arquivo que testa) — senão só a completa o roda. O script avisa
// no fim quais specs nenhuma área cobre.
const AREAS = [
  // O uso das funcionalidades (29/12): o registro no app da rede e a aba Uso do sistema.
  { nome: 'uso das funcionalidades',
    chaves: ['lib/uso/', 'registro-de-uso', 'api/uso', 'uso-retencao', 'uso_do_sistema', 'redes/uso', 'rede-interna'],
    specs: /^(uso-registro|sistema-uso|api-sem)/ },
  // Os e-mails do teste grátis (o Heitor, 27/12): o envio, a saída da lista e o destino pelo login.
  { nome: 'e-mails do teste',
    chaves: ['emails-do-teste', 'emails_do_teste', 'emails/sair', 'destino-pedido', 'resend'],
    specs: /^(emails-do-teste|rls-emails-do-teste|sistema-em-teste|autenticacao|api-sem)/ },
  // O envio que não limpa o formulário na recusa (Conferência 2, etapa 3).
  { nome: 'envio dos formulários',
    chaves: ['enviar-sem-limpar'],
    specs: /^(formularios-recusa|equipe-recusa)/ },
  // A limpeza do E2E (F25): a passada no servidor, a limpeza adiada da completa.
  { nome: 'limpeza do E2E',
    chaves: ['e2e/apoio/limpeza', 'e2e/apoio/outra-rede', 'e2e/apoio/sessao', 'e2e-limpeza/', 'playwright.limpeza', 'e2e_apagar_rede'],
    specs: /^(limpeza-rede-de-teste|listas-sem-corte-limpeza)/ },
  // O CSP da clínica e o que vem de fora (o SDK da Meta, só na tela que o usa).
  { nome: 'CSP e scripts de fora',
    chaves: ['seguranca/csp', 'csp-relatorio', 'app/layout.tsx', 'conectar-whatsapp-meta', 'sdk-da-meta'],
    specs: /^(csp-app-da-rede|sdk-da-meta)/ },
  // As listas que o PostgREST cortava em 1000 linhas (a varredura de
  // 2026-10-22): a prova de cada uma mora num spec só.
  { nome: 'listas longas (sem o corte de 1000)',
    chaves: ['cached-queries', 'lerTodas', 'notification-campaigns', 'disparo-de-campanha', 'automacoes/tempo', 'atividade-da-pessoa', 'reports-bi-section', 'lista-de-checkout', 'injectable-map', 'oportunidades/page', 'inbox/page', 'admin/agenda/page', 'financeiro/page', 'comissoes/leitura', 'metrics/queries'],
    specs: /^(listas-sem-corte|agenda-mais-de-mil|campanha-data-anual)/ },
  // O fuso da unidade (F62): as datas, a agenda, o Fechamento, o cron e os documentos no fuso dela.
  { nome: 'fuso da unidade',
    chaves: ['fuso', 'datetime', 'metrics/period'],
    specs: /^(fuso-da-unidade)/ },
  { nome: 'Copilot',
    chaves: ['copilot', 'openai'],
    specs: /^(copilot|api-sem-credencial)/ },
  { nome: 'inbox e WhatsApp',
    chaves: ['inbox', 'conversa', 'conversation', 'mensag', 'message', 'whatsapp', 'uazapi', 'contato', 'contact', 'templat', 'messaging', 'webhook'],
    specs: /^(inbox|contato|mensagens|whatsapp|templates|oportunidade-da-pessoa|eventos-webhook|crm-alcance)/ },
  { nome: 'CRM',
    chaves: ['crm', 'lead', 'oportunidade', 'funil', 'funnel', 'quadro'],
    specs: /^(crm|lead|oportunidade|quadro|inbox-visibilidade|contato-propaga|indicadores-uma-conta-so)/ },
  { nome: 'agenda e atendimento',
    chaves: ['agenda', 'appointment', 'agendamento', 'atendimento', 'sessao-de', 'pacote', 'package'],
    specs: /^(agenda|agendamento|agendar|atendimento|vistas-pessoais|conclusao|fase2|pacote|abrangencia|portal-cliente|plano|pre-pago)/ },
  { nome: 'financeiro',
    chaves: ['financ', 'cashier', 'transac', 'pagamento', 'payment', 'credito', 'credit', 'estorno', 'checkout', 'plano', 'plan', 'fechamento', 'a-receber', 'maquininha', 'pdv', 'comanda', 'receber-atendimento', 'formas-de-pagamento'],
    specs: /^(financeiro|fechamento|credito|fase1|checkout|plano|indicadores|relatorios|comissoes|vendas|pre-pago|maquininhas|pdv)/ },
  { nome: 'comissões',
    chaves: ['comiss', 'commission'],
    specs: /^(comissoes|atendimento-fechamento|conclusao|indicadores|relatorios)/ },
  { nome: 'fidelidade',
    chaves: ['fidelidade', 'loyalty', 'voucher', 'recompensa', 'reward', 'pontos'],
    specs: /^(fidelidade|credito|financeiro-estorno|portal-cliente|lgpd|plano-tratamento-leva-2)/ },
  { nome: 'procedimentos',
    chaves: ['procedure', 'procedimento'],
    specs: /^(procedimento|categorias-de-procedimento|eventos-cadastro|ficha-unica|documentos)/ },
  { nome: 'termos e contratos',
    chaves: ['documento', 'document', 'termo', 'consent', 'contrato', 'assinatura', 'assinar', 'signature', 'pdf'],
    specs: /^(documentos|checkout|permissoes-acoes|rls|plano-tratamento-leva-2)/ },
  { nome: 'estoque',
    chaves: ['estoque', 'stock', 'lote', 'batch', 'produto', 'product', 'insumo', 'injetav'],
    specs: /^(estoque|lotes|fase3|injetaveis|conclusao)/ },
  { nome: 'indicadores',
    chaves: ['metric', 'relatorio', 'report', 'dashboard', 'indicador'],
    specs: /^(indicadores|relatorio|fase1)/ },
  { nome: 'automações e eventos',
    chaves: ['automac', 'evento', 'events', 'domain_event'],
    specs: /^(automacoes|eventos|campanha|mensagens-saida|configuracoes-grupos)/ },
  { nome: 'campanhas e notificações',
    chaves: ['notific', 'campanha', 'campaign', 'push', 'publicos'],
    specs: /^(campanha|notificacoes|funcionalidades|publicos)/ },
  { nome: 'clientes, prontuário e LGPD',
    chaves: ['client', 'prontuario', 'medical', 'record', 'lgpd', 'ficha', 'anamnes', 'forms', 'planejamento', 'importac', 'tags'],
    specs: /^(prontuario|ficha|clientes|lgpd|portal-cliente|fase5|planejamentos|permissoes-acoes|clinico|importacao|tags)/ },
  { nome: 'autorização e equipe',
    chaves: ['permiss', 'cargo', 'role', 'team', 'equipe', 'membro', 'login', 'register', 'password', 'senha', 'abrangencia', 'actions/conta.ts', 'lib/conta/', 'excluir-conta'],
    specs: /^(autenticacao|sessao-httponly|plataforma-hosts|permissoes|vistas-pessoais|fase4|membro|equipe|portais|abrangencia|rls|api-sem|privacidade|acoes-entre-redes|rotas-com-sessao|conta-exclusao)/ },
  { nome: 'a entrada da clínica (o /)',
    chaves: ['apps/web/app/page.tsx', 'auth-redirect', 'app/auth/redirect', 'not-found', '[...rota]'],
    specs: /^(raiz-do-app-da-rede|sessao-httponly|privacidade|autenticacao|nao-encontrada|rotas-)/ },
  // O tour do sistema (14/12): o componente, as paradas do menu, as marcas nas telas e o fim do setup.
  { nome: 'tour do sistema',
    chaves: ['lib/tour/', 'components/shared/tour/', 'actions/tour.ts', 'lib/menu.ts', 'public/tour/', 'setup-wizard', 'ajuda.tsx', 'versao', 'novidades'],
    specs: /^(tour|setup-retoma)/ },
  { nome: 'configurações e rede',
    chaves: ['settings', 'configurac', 'branch', 'unidade', 'tenant', 'rede', 'integrac', 'integration', 'lotes', 'historico', 'setup'],
    specs: /^(configuracoes|estrutura|equipe|anuncios|abrangencia|credenciais|acoes-entre-redes|acoes-em-lote|setup|rede-de-uma-unidade)/ },
  // A unidade desativada (F72): as telas de leitura × as de criação (lib/unidades/da-tela).
  { nome: 'unidade desativada',
    chaves: ['unidades/da-tela', 'unidades/o-que-fica', 'unidades/desativar', 'desativar-unidade', 'unidade-desativada', 'settings-branches'],
    specs: /^(unidade-desativada|indicadores-f68-telas|financeiro-a-receber-todos-os-vencimentos|rede-de-uma-unidade|permissoes-f70)/ },
  { nome: 'suporte e plataforma',
    chaves: ['suporte', 'plataforma', 'chamado', 'ajuda', 'lib/supabase/middleware'],
    specs: /^(suporte|clinico|chamados)/ },
  { nome: 'administração do sistema e cobrança',
    chaves: ['sistema', 'custos-railway', 'scripts/infra', 'asaas', 'assinatura', 'lib/redes', 'conta-suspensa', 'primeiro-admin', 'plataforma', 'visita-do-cadastro', 'lib/cadastro/'],
    specs: /^(sistema|assinaturas|plataforma-primeiro)/ },
  { nome: 'anúncios',
    chaves: ['ads', 'anuncio', 'capi', 'oauth'],
    specs: /^(anuncios|mensagens-meta)/ },
  // A auditoria (CF3 do Bloco Configurações, 2026-11-16): o registro, a permissão, a tela e o CSV.
  { nome: 'auditoria',
    chaves: ['auditoria', 'audit', 'marca-do-suporte', 'supabase/admin', 'via-da-escrita', 'prontuario/acessos'],
    specs: /^(auditoria|configuracoes-grupos|prontuario-acessos|api-sem|copilot-auditoria)/ },
  { nome: 'rotas de API',
    chaves: ['app/api/'],
    specs: /^(api-sem-credencial)/ },
  { nome: 'menu lateral',
    chaves: ['sidebar', 'secao-do-menu', 'nav-item', 'lib/menu'],
    specs: /^(menu|busca-universal)/ },
  { nome: 'busca universal',
    chaves: ['busca', 'topbar', 'lib/configuracoes/', 'inbox/pagina', 'clients-sidebar', 'buscar_clientes'],
    specs: /^(busca-universal|busca-acoes|busca-vender|busca-de-cliente|inbox-paginado|inbox-nome-da-pessoa)/ },
  { nome: 'plataforma (sistema e suporte)',
    chaves: ['apps/sistema/', 'apps/suporte/', 'nucleo/src/lib/plataforma/', 'nucleo/src/lib/suporte/', 'nucleo/src/lib/redes/', '/auth/suporte-', 'api/interno/'],
    specs: /^(plataforma-hosts|plataforma-gerente|plataforma-primeiro-admin|plataforma-recuperar-senha|planos-recursos|planos-adicionais|planos-comparativo|suporte-|sistema-|chamados|assinaturas-asaas|assinatura-pela-rede|api-sem)/ },
  // A explicação na dica (2026-11-16): o componente e os specs de cada área.
  { nome: 'dicas',
    chaves: ['components/shared/dica', 'nucleo/src/components/dica'],
    specs: /^(dicas-|financeiro-dicas)/ },
  { nome: 'visual',
    chaves: ['globals.css', 'components/ui/', 'seg-select', 'seletor'],
    specs: /^(seletores|render-limpo|smoke|celular-)/ },
]

// Mexer nestes muda o chão de todas as telas: nenhuma área basta.
const COMPARTILHADOS = [
  /apps\/web\/lib\/auth\.ts$/, /apps\/web\/lib\/db\.ts$/, /apps\/web\/lib\/supabase\//,
  /apps\/web\/proxy\.ts$/, /apps\/web\/middleware\.ts$/,
  /apps\/web\/app\/layout\.tsx$/, /apps\/web\/app\/admin\/layout\.tsx$/, /apps\/web\/app\/\[slug\]\/layout\.tsx$/,
  /apps\/web\/lib\/permissions\.ts$/, /apps\/web\/lib\/rotas\.ts$/,
  /apps\/web\/package\.json$/, /pnpm-lock\.yaml$/, /apps\/web\/next\.config\./,
  /apps\/web\/playwright(\.build)?\.config\.ts$/, /apps\/web\/e2e\/global-setup\.ts$/, /apps\/web\/e2e\/apoio\//,
  // O NÚCLEO (2026-10-06): db, supabase, sessão, redes, suporte e plataforma
  // agora moram lá — os caminhos do apps/web são só shims.
  /packages\/nucleo\/src\/lib\/(db|interno)\.ts$/, /packages\/nucleo\/src\/lib\/supabase\//,
  /packages\/nucleo\/src\/lib\/plataforma\/(proxy|porta|destino|contexto|acesso)\.ts$/,
  /packages\/nucleo\/src\/estilos\//, /packages\/nucleo\/package\.json$/,
  /apps\/(sistema|suporte)\/proxy\.ts$/, /apps\/(sistema|suporte)\/package\.json$/, /^Dockerfile$/,
]

// O que não é código do app não pede teste nenhum.
// O site (apps/site) e a câmera das telas dele têm configuração própria, fora
// da suíte: playwright.site.config.ts e playwright.capturas.config.ts.
const IGNORADOS = [/^apps\/site\//, /apps\/web\/e2e-(site|capturas)\//, /apps\/web\/playwright\.(site|capturas)\.config\.ts$/, /\.md$/,/^\.github\//, /apps\/web\/scripts\/e2e-afetados\.mjs$/, /apps\/native\//, /\.claude\//]

// ─── Argumentos ─────────────────────────────────────────────────────────────
const args   = process.argv.slice(2)
const listar = args.includes('--listar')
const iDesde = args.indexOf('--desde')
const desde  = iDesde >= 0 ? args[iDesde + 1] : null

function git(cmd) {
  return execSync(`git ${cmd}`, { cwd: RAIZ, encoding: 'utf8' }).split('\n').map(l => l.trim()).filter(Boolean)
}

const alterados = [...new Set(desde
  ? git(`diff --name-only ${desde}`)
  : [...git('diff --name-only HEAD'), ...git('ls-files --others --exclude-standard')],
)].filter(a => !IGNORADOS.some(r => r.test(a)))

if (alterados.length === 0) {
  console.log('Nada alterado — nenhum teste a rodar.')
  process.exit(0)
}

const compartilhados = alterados.filter(a => COMPARTILHADOS.some(r => r.test(a)))
if (compartilhados.length > 0) {
  console.log('Arquivo compartilhado alterado — ele afeta todas as telas:')
  for (const a of compartilhados) console.log(`  ${a}`)
  console.log('\nRode a completa: pnpm test:e2e:completa')
  process.exit(listar ? 0 : 2)
}

// ─── Casamento ──────────────────────────────────────────────────────────────
const specs = fs.readdirSync(path.join(WEB, 'e2e'))
  .filter(f => f.endsWith('.spec.ts')).map(f => f.replace(/\.spec\.ts$/, ''))

const escolhidos = new Set()
const semArea = []

// Palavras do nome do arquivo (5+ letras), para o spec que leva o nome do que
// testa (`lotes-baixa` ↔ `..._lotes_por_unidade.sql`).
const palavras = a => path.basename(a).toLowerCase().replace(/\.[a-z]+$/, '')
  .split(/[^a-z]+/).filter(p => p.length >= 5)

for (const a of alterados) {
  const caminho = a.toLowerCase()
  const spec = caminho.match(/apps\/web\/e2e\/(.+)\.spec\.ts$/)
  if (spec) { escolhidos.add(spec[1]); continue }

  let casou = false
  for (const area of AREAS) {
    if (!area.chaves.some(c => caminho.includes(c))) continue
    for (const s of specs) if (area.specs.test(s)) escolhidos.add(s)
    casou = true
  }
  for (const p of palavras(a)) {
    for (const s of specs) if (s.split('-').some(t => t.length >= 5 && (t.startsWith(p) || p.startsWith(t)))) {
      escolhidos.add(s); casou = true
    }
  }
  if (!casou) semArea.push(a)
}

// Os testes de unidade da área, pelo grafo de imports do Vitest.
// Os do núcleo também: os testes do apps/web os importam pelo pacote.
const fontes = alterados.filter(a => /^(apps\/web|packages\/nucleo)\/.+\.(ts|tsx)$/.test(a) && !a.includes('/e2e/'))
  .map(a => path.relative(WEB, path.join(RAIZ, a)))

const lista = [...escolhidos].sort()
console.log(`Alterados (${alterados.length}):`)
for (const a of alterados) console.log(`  ${a}`)
console.log(`\nE2E (${lista.length}): ${lista.join(', ') || '—'}`)
if (semArea.length) {
  console.log('\n⚠ Sem área conhecida (só a completa os cobre):')
  for (const a of semArea) console.log(`  ${a}`)
}
if (listar) {
  const orfaos = specs.filter(s => !AREAS.some(ar => ar.specs.test(s)))
  if (orfaos.length) console.log(`\nSpecs que nenhuma área cobre: ${orfaos.join(', ')}`)
  process.exit(0)
}

let falhou = false
if (fontes.length) {
  console.log('\n— Vitest (relacionados) —')
  const v = spawnSync('pnpm', ['exec', 'vitest', 'related', '--run', '--passWithNoTests', ...fontes], { cwd: WEB, stdio: 'inherit', shell: true })
  falhou ||= v.status !== 0
}
if (lista.length) {
  console.log('\n— Playwright —')
  const p = spawnSync('pnpm', ['exec', 'playwright', 'test', ...lista.map(s => `e2e/${s}.spec.ts`)], { cwd: WEB, stdio: 'inherit', shell: true })
  falhou ||= p.status !== 0
}
process.exit(falhou ? 1 : 0)
