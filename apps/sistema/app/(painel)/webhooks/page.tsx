import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler } from '@estetica-os/nucleo/lib/db'
import { Dica } from '@estetica-os/nucleo/components/dica'
import { NovoWebhook, WebhooksDoSistema, type EnvioDaTela, type WebhookDaTela } from '@/components/sistema/webhooks-do-sistema'

const ENVIOS_NA_TELA = 50

type EnvioDoBanco = {
  id: string; webhook_id: string | null; webhook_nome: string; tenant_id: string; situacao: EnvioDaTela['situacao']
  tentativas: number; ultimo_status: number | null; ultimo_erro: string | null; enviado_em: string | null; created_at: string
  tenants: { name: string } | null
}

/**
 * Os webhooks do sistema (desenho de 2026-12-09): para onde avisar quando uma
 * rede assina, e os 50 envios mais recentes. O ADMIN cadastra, edita, testa,
 * apaga e reenvia o que falhou; o GERENTE vê.
 */
export default async function WebhooksPage() {
  const ctx = await getPlatformContext({ verSistema: true })
  const admin = createAdminClient()
  const [webhooks, envios] = await Promise.all([
    ler(admin.from('platform_webhooks').select('id, nome, url, ativo').order('created_at').order('id'), 'carregar os webhooks'),
    ler(admin.from('platform_webhook_envios')
      .select('id, webhook_id, webhook_nome, tenant_id, situacao, tentativas, ultimo_status, ultimo_erro, enviado_em, created_at, tenants(name)')
      .order('created_at', { ascending: false }).order('id').limit(ENVIOS_NA_TELA), 'carregar os envios'),
  ])
  const lista = (webhooks ?? []) as { id: string; nome: string; url: string; ativo: boolean }[]
  // O último envio de cada webhook (poucos webhooks: uma leitura curta por um).
  const ultimos = await Promise.all(lista.map(w => ler(admin.from('platform_webhook_envios')
    .select('situacao, enviado_em, created_at').eq('webhook_id', w.id)
    .order('created_at', { ascending: false }).limit(1)
    .maybeSingle<{ situacao: string; enviado_em: string | null; created_at: string }>(), 'carregar o último envio')))

  const daTela: WebhookDaTela[] = lista.map((w, i) => {
    const u = ultimos[i]
    return { ...w, ultimo: u ? { quando: u.enviado_em ?? u.created_at, situacao: u.situacao } : null }
  })
  const enviosDaTela: EnvioDaTela[] = ((envios ?? []) as unknown as EnvioDoBanco[]).map(e => ({
    id: e.id, rede: e.tenants?.name ?? '—', tenantId: e.tenant_id, webhookNome: e.webhook_nome, webhookApagado: e.webhook_id == null,
    quando: e.enviado_em ?? e.created_at, situacao: e.situacao, tentativas: e.tentativas,
    ultimoStatus: e.ultimo_status, ultimoErro: e.ultimo_erro,
  }))

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          {/* A apresentação mora na dica (2026-11-16); fora do h1, o título não muda de nome. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <h1 className="suporte-titulo">Webhooks</h1>
            <Dica rotulo="Sobre os webhooks">
              Quando uma rede paga a primeira fatura, cada webhook ligado recebe os dados dela. O envio que falha tenta de novo
              sozinho; depois da sexta vez, fica aqui para reenviar.
            </Dica>
          </div>
        </div>
        {/* Na linha do título, à direita. O Gerente vê travado. */}
        <fieldset className="sistema-leitura" disabled={!ctx.podeEditar}>
          <NovoWebhook />
        </fieldset>
      </div>
      <fieldset className="sistema-leitura" disabled={!ctx.podeEditar}>
        <WebhooksDoSistema webhooks={daTela} envios={enviosDaTela} />
      </fieldset>
    </div>
  )
}
