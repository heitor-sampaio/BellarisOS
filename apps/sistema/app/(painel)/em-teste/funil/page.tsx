import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler, lerTodas } from '@estetica-os/nucleo/lib/db'
import { fatosDoCadastro, type RedeEmTesteDoBanco } from '@/lib/redes/em-teste'
import { DIAS_DO_FUNIL, funilDoCadastro, inicioDoFunil } from '@/lib/redes/funil-do-cadastro'
import { apareceNaLista } from '@/lib/redes/simulacao'

/**
 * Do cadastro à assinatura, nos últimos 30 dias (o Heitor, 24/12/2026). As redes
 * de simulação nunca contam; as do E2E, só com `?teste=1`.
 */
export default async function FunilPage({ searchParams }: { searchParams: Promise<{ teste?: string }> }) {
  await getPlatformContext({ verSistema: true })
  const { teste } = await searchParams
  const admin = createAdminClient()
  const agora = new Date()
  const [redes, abandonaram] = await Promise.all([
    lerTodas<RedeEmTesteDoBanco>((de, ate) => admin.rpc('plataforma_redes_em_teste')
      .order('entrou_em', { ascending: false }).order('id').range(de, ate), 'carregar as redes em teste'),
    ler(admin.rpc('plataforma_cadastros_abandonados', { p_desde: inicioDoFunil(agora).toISOString() }),
      'contar quem abriu o cadastro e não enviou') as Promise<number | null>,
  ])
  const funil = funilDoCadastro(redes.filter(r => apareceNaLista(r.nome, { teste })).map(fatosDoCadastro), abandonaram ?? 0, agora)

  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <div>
          <h1 className="suporte-titulo">Do cadastro à assinatura</h1>
          <p className="suporte-sub">últimos {DIAS_DO_FUNIL} dias</p>
        </div>
      </div>
      <section className="card funil-cadastro" aria-label="Do cadastro à assinatura">
        <ol>
          {funil.map(e => (
            <li key={e.chave} data-etapa-do-funil={e.chave} data-maior-perda={e.maiorPerda || undefined}>
              <span className="funil-cadastro-nome">{e.nome}</span>
              <span className="funil-cadastro-trilho" aria-hidden="true"><span style={{ width: `${e.parte * 100}%` }} /></span>
              <span className="funil-cadastro-numero" data-chegaram>{e.chegaram}</span>
              <span className="funil-cadastro-perda" data-pararam>{e.textoDosQuePararam}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}
