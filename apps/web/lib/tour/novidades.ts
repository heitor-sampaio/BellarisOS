import type { EstadoDoTour } from './estado'
import type { ParadaDoTour } from './paradas'

/**
 * As novidades do sistema, para quem já concluiu ou pulou o tour (o Heitor,
 * 23/12: "seria bom"). Uma por entrega que muda o que a pessoa faz; correção
 * pequena não entra (decisão do Claude, aprovada no desenho). `tela` é uma
 * chave de `PARADAS`: dela vêm o nome e o endereço. A foto é
 * própria (`public/novidades/<tela>.png`, `capturar-tour.mjs --novidades`) e
 * mostra a novidade em uso. `texto` diz só o
 * que há de NOVO na tela. Em ordem de data, uma por dia
 * (`tests/novidades-do-tour.test.ts` trava).
 */
export const NOVIDADES: readonly {
  data: string
  titulo: string
  itens: readonly { tela: string; texto: string }[]
}[] = [
  {
    data: '2026-12-23',
    titulo: 'Campanhas por WhatsApp e públicos',
    itens: [
      { tela: 'notificacoes', texto: 'Envie a campanha por WhatsApp, por aviso no celular ou pelos dois.' },
      { tela: 'publicos',     texto: 'Monte grupos de clientes com as suas regras e use em várias campanhas.' },
      { tela: 'templates',    texto: 'Crie modelos do WhatsApp oficial com imagem no topo.' },
    ],
  },
]

export const ultimaNovidade = (): string => NOVIDADES[NOVIDADES.length - 1]!.data

export type ItemDeNovidade = { chave: string; titulo: string; texto: string; href: string | null; imagem: string }
export type NovidadesDaPessoa = { titulo: string; itens: ItemDeNovidade[] }

/**
 * O que a pessoa ainda não viu, da mais nova para a mais antiga, só com as
 * telas do menu dela (`paradas`, as mesmas do tour). Nulo quando não há o que
 * mostrar. `desde` ausente = a leitura do estado falhou: não mostra.
 */
export function novidadesDaPessoa(
  paradas: readonly ParadaDoTour[],
  desde: string | undefined,
  estado: EstadoDoTour,
): NovidadesDaPessoa | null {
  if (!desde || (estado !== 'concluido' && estado !== 'pulado')) return null
  const itens = new Map<string, ItemDeNovidade>()
  let titulo = ''
  for (const n of [...NOVIDADES].reverse()) {
    if (n.data <= desde) continue
    for (const i of n.itens) {
      const p = paradas.find(x => x.chave === i.tela)
      if (!p || itens.has(i.tela)) continue
      titulo ||= n.titulo
      itens.set(i.tela, { chave: p.chave, titulo: p.titulo, texto: i.texto, href: p.href, imagem: `/novidades/${p.chave}.png` })
    }
  }
  return itens.size ? { titulo, itens: [...itens.values()] } : null
}
