import { rotuloDoQueFalta } from '@/lib/documentos/evento-da-trilha'

/**
 * A data de nascimento que a cliente completa pelo app (o Heitor, 17/12, fora
 * da lista: "Corrigir" — o termo que a pedia ficava em "faltam dados" até a
 * equipe completar, e no app ela só via "Em preparação pela equipe"). Só a que
 * FALTA, e só para o documento que a pede: a data que já está no cadastro
 * continua sendo da equipe. Puro: a tela, a action e o teste usam o mesmo.
 */

const FALTA_O_NASCIMENTO = rotuloDoQueFalta('cliente.nascimento')

/** O documento dela espera a data de nascimento ("faltam dados", com ela na lista). */
export function pedeONascimentoNoApp(d: { status: string; faltando: readonly string[] }): boolean {
  return d.status === 'INCOMPLETO' && d.faltando.includes(FALTA_O_NASCIMENTO)
}

/** O documento espera algo além da data de nascimento (o que só a equipe completa). */
export function faltaMaisQueONascimento(d: { faltando: readonly string[] }): boolean {
  return d.faltando.some(f => f !== FALTA_O_NASCIMENTO)
}

/** A data digitada (AAAA-MM-DD, a do campo de data): um dia que existe, de 1900 até hoje. */
export function nascimentoDigitado(valor: string, hoje: Date = new Date()): { data: string } | { error: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor.trim())
  if (!m) return { error: 'Informe a data de nascimento.' }
  const [ano, mes, dia] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const d = new Date(Date.UTC(ano, mes - 1, dia))
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return { error: 'Data de nascimento inválida.' }
  const hojeEmBrasilia = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(hoje)
  if (ano < 1900 || valor.trim() > hojeEmBrasilia) return { error: 'Data de nascimento inválida.' }
  return { data: valor.trim() }
}
