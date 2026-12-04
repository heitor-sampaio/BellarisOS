/**
 * O funil padrão da rede (crm-inbox OP-12: "A rede nova nasce com um funil").
 *
 * Mora no núcleo porque a rede nasce aqui (`semearRede`, o cadastro público e o
 * "Nova rede" do sistema); o app da rede o reexporta de `lib/crm.ts`. Só dado:
 * componentes do navegador importam `lib/crm.ts`. Quem grava é a função do
 * banco `crm_funil_padrao`, chamada pelo servidor (`semearRede` e
 * `seedDefaultFunnel`), sempre como "O sistema" (`comoOSistema`, D2 da 69ª).
 */
export const DEFAULT_FUNNEL_NAME = 'Funil de vendas'

/**
 * Etapas que a rede recebe com o funil padrão. Nenhuma move o card sozinha
 * (crm-05, 2026-11-03): o movimento é da automação que a rede monta.
 */
export const DEFAULT_STAGES: { name: string; color: string; outcome: 'OPEN' | 'WON' | 'LOST' }[] = [
  { name: 'Novo',       color: '#c34d6b', outcome: 'OPEN' },
  { name: 'Em contato', color: '#7c4ddb', outcome: 'OPEN' },
  { name: 'Avaliação',  color: '#c98a1e', outcome: 'OPEN' },
  { name: 'Em negociação', color: '#b0568f', outcome: 'OPEN' },
  { name: 'Agendado',   color: '#2563b0', outcome: 'OPEN' },
  { name: 'Fechado',    color: '#3f9b6f', outcome: 'WON'  },
  { name: 'Perdido',    color: '#9e9e9e', outcome: 'LOST' },
]
