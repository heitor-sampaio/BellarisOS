/**
 * Quantos dias faltam para o fim do teste grátis (A30 da 25ª — o Heitor:
 * "Mostra"). Puro: a aba Assinatura, o aviso do topo e o acompanhamento das
 * redes em teste do sistema dividem (mora no núcleo desde 02/12/2026; o app da
 * rede reexporta em `lib/redes/dias-do-teste.ts`).
 *
 * O teste vale até o FIM do último dia em Brasília: o banco grava
 * `trial_ends_at` às 23:59:59 de São Paulo, o cron (`assinaturas_aplicar_regras`)
 * vence por esse instante, e a tela diz a data nesse relógio ("até 18/12/2026").
 * A conta usa o MESMO relógio (princípio 3: a data na tela e a conta não podem
 * divergir — no fuso de outra unidade, o dia mudaria e a data, não):
 *  - dias de CALENDÁRIO entre hoje e o último dia, ambos em Brasília — a hora
 *    do dia não muda o número;
 *  - no último dia, 0 ("termina hoje"), até 23:59:59;
 *  - passado o instante do fim, `null` (o teste acabou); sem data, `null`.
 * Era `Math.ceil` do instante no aviso do topo: no último dia, "termina em 1 dia".
 */
export const FUSO_DO_TESTE = 'America/Sao_Paulo'

const formatadores = new Map<string, Intl.DateTimeFormat>()

/** 'AAAA-MM-DD' do instante no fuso (o mesmo de `dayKeyTZ` do app da rede). */
export function diaNoFuso(data: Date | string, fuso: string = FUSO_DO_TESTE): string {
  let f = formatadores.get(fuso)
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' })
    formatadores.set(fuso, f)
  }
  return f.format(typeof data === 'string' ? new Date(data) : data)
}

/** Dias de calendário de `de` até `ate` ('AAAA-MM-DD'), positivo se `ate` vem depois. */
export function diasEntreDias(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86_400_000)
}

export function diasDoTeste(fim: string | null | undefined, agora: Date, fuso: string = FUSO_DO_TESTE): number | null {
  if (!fim) return null
  const instante = Date.parse(fim)
  if (Number.isNaN(instante) || agora.getTime() > instante) return null
  return diasEntreDias(diaNoFuso(agora, fuso), diaNoFuso(new Date(instante), fuso))
}

/** "termina hoje", "termina amanhã", "termina em 30 dias". */
export function textoDoFimDoTeste(dias: number): string {
  if (dias <= 0) return 'termina hoje'
  if (dias === 1) return 'termina amanhã'
  return `termina em ${dias} dias`
}

/**
 * O primeiro vencimento que o sistema sugere ao ligar a cobrança: o último dia
 * do teste, se ainda não passou; senão, daqui a 3 dias. Em Brasília: cortar o
 * instante em UTC dava o dia seguinte (16/12/2026).
 */
export function vencimentoSugerido(fim: string | null, agora: Date): string {
  return fim && Date.parse(fim) > agora.getTime() ? diaNoFuso(fim) : diaNoFuso(new Date(agora.getTime() + 3 * 86_400_000))
}
