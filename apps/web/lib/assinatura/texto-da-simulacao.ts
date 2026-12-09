import type { SimulacaoDoPedido } from '@estetica-os/types'
import type { AssinaturaLida } from '@estetica-os/nucleo/lib/redes/assinatura'
import { reaisDe } from '@estetica-os/nucleo/lib/redes/valor'

/**
 * O que a aba Assinatura escreve antes de confirmar um pedido e, depois, sobre
 * o que ficou agendado (desenho de 2026-12-09). Os números vêm todos da
 * simulação do banco (`assinatura_rede_simular`) ou do que ele gravou: aqui só
 * se escreve (princípio 3). Puro, para a tela do servidor e a do navegador.
 */

type Agendado = NonNullable<NonNullable<AssinaturaLida['assinatura']>['agendado']>

/** dd/mm de um dia (AAAA-MM-DD), sem passar por `new Date` (meia-noite UTC seria a véspera em Brasília). */
function ddmmDoDia(ymd: string): string {
  const [, m, d] = ymd.slice(0, 10).split('-')
  return `${d}/${m}`
}

/** dd/mm, em Brasília, de um instante (o fim do teste, o início do próximo ciclo). */
function ddmmEmBrasilia(iso: string): string {
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))
}

/** dd/mm de quando a mudança vale (null = já: hoje). */
export const quando = (valeEm: string | null) => ddmmEmBrasilia(valeEm ?? new Date().toISOString())

/**
 * A linha da simulação. `nomes.novo` é o plano pedido (null quando o pedido é
 * de adicional ou de cancelar); `nomes.atual`, o de agora. Recusa e "nada a
 * mudar" não têm linha: a recusa aparece à parte.
 */
export function linhaDaSimulacao(s: SimulacaoDoPedido, nomes: { atual: string | null; novo: string | null }): string | null {
  if (s.recusa) return null
  switch (s.tipo) {
    case 'escolha':
      return nomes.novo ? `Plano ${nomes.novo} a partir de ${quando(s.valeEm)}: ${reaisDe(s.totalNovo)}/mês.` : null
    case 'sobe': {
      const hoje = s.proporcionalCentavos > 0 && s.dias
        ? `Hoje: ${reaisDe(s.proporcionalCentavos)} (proporcional de ${s.dias} ${s.dias === 1 ? 'dia' : 'dias'}).`
        : `Hoje: ${reaisDe(0)}.`
      return s.cicloFim ? `${hoje} A partir de ${ddmmDoDia(s.cicloFim)}: ${reaisDe(s.totalNovo)}/mês.` : hoje
    }
    case 'desce':
      return nomes.novo
        ? `Plano ${nomes.novo} a partir de ${quando(s.valeEm)}.${nomes.atual ? ` Até lá, segue o ${nomes.atual}.` : ''}`
        : `A partir de ${quando(s.valeEm)}: ${reaisDe(s.totalNovo)}/mês.`
    case 'cancela':
      return `Sua assinatura termina em ${quando(s.valeEm)}.`
    default:
      return null
  }
}

/** A linha do que a rede agendou: a escolha do teste, a descida, o cancelamento ou os adicionais a menos. */
export function linhaDoAgendado(ag: Agendado, planoAtual: string | null, valorProximoCentavos: number): string {
  const d = ddmmEmBrasilia(ag.valeEm)
  if (ag.cancelar) return `Sua assinatura termina em ${d}.`
  if (ag.planoNome && ag.escolha) return `Plano ${ag.planoNome} a partir de ${d}`
  if (ag.planoNome) return `Plano ${ag.planoNome} a partir de ${d}.${planoAtual ? ` Até lá, segue o ${planoAtual}.` : ''}`
  return `A partir de ${d}: ${reaisDe(valorProximoCentavos)}/mês.`
}
