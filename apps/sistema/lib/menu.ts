/**
 * O menu do Sistema: sete entradas, e o resto em abas dentro delas (o Heitor,
 * 28/12/2026; a Infra no menu principal, 31/12/2026; as Conversas, 01/01/2027). Tela nova entra aqui: `tests/menu.test.ts` recusa a que ficar de fora.
 */
export type AbaDoMenu = { href: string; rotulo: string }
export type SecaoDoMenu = AbaDoMenu & { abas: AbaDoMenu[] }

export const MENU: SecaoDoMenu[] = [
  { href: '/', rotulo: 'Início', abas: [] },
  { href: '/em-teste', rotulo: 'Em teste', abas: [
    { href: '/em-teste', rotulo: 'Acompanhamento' },
    { href: '/em-teste/funil', rotulo: 'Funil' },
    { href: '/emails', rotulo: 'E-mails' },
  ] },
  { href: '/redes', rotulo: 'Redes', abas: [
    { href: '/redes', rotulo: 'Redes' },
    { href: '/redes/uso', rotulo: 'Uso' },
  ] },
  { href: '/conversas', rotulo: 'Conversas', abas: [] },
  { href: '/relatorios', rotulo: 'Financeiro', abas: [
    { href: '/relatorios', rotulo: 'Receita' },
    { href: '/custos', rotulo: 'Custos' },
    { href: '/copilot', rotulo: 'Copilot' },
  ] },
  { href: '/infra', rotulo: 'Infra', abas: [] },
  { href: '/configuracoes', rotulo: 'Configurações', abas: [
    { href: '/configuracoes', rotulo: 'Geral' },
    { href: '/planos', rotulo: 'Planos' },
    { href: '/equipe', rotulo: 'Equipe' },
    { href: '/webhooks', rotulo: 'Webhooks' },
    { href: '/auditoria', rotulo: 'Auditoria' },
  ] },
]

const dentro = (rota: string, href: string) => rota === href || (href !== '/' && rota.startsWith(`${href}/`))

/** A entrada e a aba do endereço: a de caminho mais longo, porque `/em-teste/funil` também está em `/em-teste`. */
export function lugarNoMenu(rota: string): { secao: SecaoDoMenu; aba: AbaDoMenu | null } | null {
  const achados = MENU.flatMap(secao => (secao.abas.length ? secao.abas : [null])
    .map(aba => ({ secao, aba, href: (aba ?? secao).href })))
    .filter(l => dentro(rota, l.href))
    .sort((a, b) => b.href.length - a.href.length)
  return achados[0] ? { secao: achados[0].secao, aba: achados[0].aba } : null
}
