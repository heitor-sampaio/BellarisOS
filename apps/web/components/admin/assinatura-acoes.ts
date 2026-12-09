import {
  assinarPlano, cancelarAssinaturaPelaRede, desfazerAgendado, simularPedido, trocarPlano,
} from '@/actions/assinatura'

/**
 * As actions da assinatura pela rede (2026-12-09), reunidas num lugar só que o
 * navegador importa. O Next só registra no manifesto as actions que um
 * componente de cliente referencia, e o e2e (`permissoes-acoes`, que chama a
 * action pelo id) precisa achar as cinco. As telas da Tarefa 7 (assinar, trocar,
 * cancelar, desfazer) passam a importar daqui ou direto de `@/actions/assinatura`;
 * quando o fizerem, este arquivo e a referência em `adicionais-da-rede.tsx` saem.
 */
export const ACOES_DA_ASSINATURA = { simularPedido, assinarPlano, trocarPlano, cancelarAssinaturaPelaRede, desfazerAgendado } as const
