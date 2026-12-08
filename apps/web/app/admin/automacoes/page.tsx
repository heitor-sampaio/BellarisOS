import { assertPermission, can, temRecurso } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { listarAutomacoes } from '@/actions/automacoes'
import { redeTemWhatsapp } from '@/lib/automacoes/canal-da-rede'
import { ListaDeAutomacoes } from '@/components/admin/automacoes/lista'
import { CONFIG_DA_REDE, mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import { adminsAtivasDaRede } from '@/lib/equipe/quem-desfaz'
import { configDaRede } from '@/lib/fidelidade/leitura'

/**
 * Automações — só no portal da REDE.
 *
 * O motor reage a fatos de todas as unidades, e uma versão por unidade
 * prometeria um recorte que ele não faz. Mesmo raciocínio de procedimentos e
 * integrações (CLAUDE.md §6).
 */
export default async function AutomacoesPage() {
  const ctx = await portalDaRede()
  // A page confere por si, mesmo com o layout já conferindo: o layout protege
  // a navegação, não a URL.
  assertPermission(ctx, 'automations', 'VIEW')

  const [{ automacoes, error }, whatsappConectado, quemMuda, fidelidadeLigada] = await Promise.all([
    listarAutomacoes(),
    redeTemWhatsapp(ctx.tenantId!),
    mexeNaConfigDaRede(ctx) ? Promise.resolve([] as string[]) : adminsAtivasDaRede(ctx.tenantId!),
    // A6 da 73ª: o modelo de pontos só com o programa ligado (PG-02 da Fidelidade).
    temRecurso(ctx, 'fidelidade') ? configDaRede(ctx.tenantId!).then(c => c.enabled) : Promise.resolve(false),
  ])

  return (
    <>
      {/* A contagem de execuções muda sozinha enquanto a tela está aberta —
          é o sinal de que a automação está de fato rodando. Assina o SINAL
          da rede, não `automation_runs` (a linha ia inteira pelo websocket):
          a tela recarrega pelo servidor (AUT-01, 18/11). */}
      <RealtimeRefresher tables={['automacoes_sinais']} filter={`tenant_id=eq.${ctx.tenantId}`} debounceMs={2000} />
      <ListaDeAutomacoes
        automacoes={automacoes}
        // Só a Admin da rede (18/11), e nunca na sessão de suporte (ela só pausa, no editor).
        podeEditar={can(ctx, 'automations', 'MANAGE') && mexeNaConfigDaRede(ctx) && !ctx.suporte}
        // A-CONF3 da 25ª (princípio 3): quem não é a Admin da rede lê por que não cria, e quem muda —
        // como nas abas da rede toda (D5 da 55ª, CU-01 e CU-03: o aviso pedia as Automações em
        // Gerenciar, que o módulo não tem desde 24/11, e não aparecia a ninguém).
        avisoDaRede={!mexeNaConfigDaRede(ctx) ? CONFIG_DA_REDE : null}
        quemMuda={quemMuda}
        erro={error}
        whatsappConectado={whatsappConectado}
        veCampanhas={temRecurso(ctx, 'campanhas') && can(ctx, 'marketing', 'VIEW')}
        fidelidadeLigada={fidelidadeLigada}
      />
    </>
  )
}
