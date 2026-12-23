import { assertPermission, assertRecurso, can } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { adminsAtivasDaRede } from '@/lib/equipe/quem-desfaz'
import { catalogoDoPublico, alcanceDoPublico, listarPublicos, nomesDasRegras } from '@/lib/publicos/ler'
import { fraseDoPublico, juntarFrases } from '@/lib/publicos/frase'
import { ListaDePublicos, type PublicoNaLista } from '@/components/admin/publicos/lista'
import { Dica } from '@/components/shared/dica'

export const dynamic = 'force-dynamic'

export default async function PublicosPage() {
  const ctx = await portalDaRede()
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts), a mesma das campanhas.
  assertRecurso(ctx, 'campanhas')
  assertPermission(ctx, 'marketing', 'VIEW')
  const tenantId = ctx.tenantId!

  const [publicos, catalogo] = await Promise.all([listarPublicos(tenantId), catalogoDoPublico()])
  const nomes = await nomesDasRegras(tenantId, publicos.flatMap(p => p.regras))
  // Em turmas de 6: cada conta é uma consulta, e a rede pode ter muitos públicos.
  const contas: ({ count: number; comAparelho: number } | null)[] = []
  for (let i = 0; i < publicos.length; i += 6) {
    contas.push(...await Promise.all(publicos.slice(i, i + 6).map(p =>
      alcanceDoPublico(tenantId, { juncao: p.juncao, regras: p.regras }).catch((e: unknown) => {
        console.error('[publicos] contar', p.id, e)
        return null
      }))))
  }
  const linhas: PublicoNaLista[] = publicos.map((p, i) => ({
    id: p.id, nome: p.nome, arquivado: p.arquivado_em !== null,
    regras: juntarFrases(fraseDoPublico(p, catalogo, nomes), p.juncao),
    clientes: contas[i]?.count ?? null, recebem: contas[i]?.comAparelho ?? 0, campanhas: p.campanhas.length,
  }))
  const mexe = can(ctx, 'marketing', 'MANAGE') && mexeNaConfigDaRede(ctx)

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 24 }}>
        <h1 style={{ fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)', letterSpacing: 'var(--tracking-tight)', color: 'var(--text)' }}>
          Públicos
        </h1>
        <Dica rotulo="Sobre os públicos">Grupos de clientes para usar nas campanhas. A cada envio, entra quem atende às regras naquele dia.</Dica>
      </div>
      <ListaDePublicos publicos={linhas} quemMuda={mexe ? null : await adminsAtivasDaRede(tenantId)} />
    </div>
  )
}
