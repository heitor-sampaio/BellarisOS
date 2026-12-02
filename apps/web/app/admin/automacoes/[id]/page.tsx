import { notFound } from 'next/navigation'
import { idOu404 } from '@/lib/id-da-rota'
import { assertPermission, can } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { getAutomacao } from '@/actions/automacoes'
import { EditorDeAutomacao } from '@/components/admin/automacoes/editor'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { unidadesParaCriar } from '@/lib/unidades/da-tela'
import { relogioDoSilencio } from '@/lib/automacoes/relogio-do-silencio'

export default async function AutomacaoPage({
  params,
}: { params: Promise<{ id: string }> }) {
  const ctx = await portalDaRede()
  assertPermission(ctx, 'automations', 'VIEW')

  const { id } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(id)
  const { automacao, error } = await getAutomacao(id)

  // Automação de outra rede e automação inexistente dão o mesmo 404, de
  // propósito: a diferença entre as duas respostas contaria que o id existe.
  if (error || !automacao) notFound()

  // Mexer na automação é configuração da rede toda: só a Admin da rede (18/11,
  // "só pela conta admin"). Na sessão de suporte o editor só lê, e a automação
  // ligada mostra "Desligar": o suporte só pausa (auditoria das regras, 18/11).
  // O ensaio continua (não grava nem manda nada — docs/regras/automacoes.md).
  const gerencia = can(ctx, 'automations', 'MANAGE') && mexeNaConfigDaRede(ctx)
  // D4 da 52ª (EV-04, EV-06): o silêncio diz de que relógio é — o fuso das
  // unidades ativas ("horário de Manaus"; fusos diferentes, o de cada unidade).
  const unidades = await unidadesParaCriar<{ fuso: string | null }>(ctx.tenantId!, 'fuso')
  return (
    <EditorDeAutomacao
      automacao={automacao}
      podeEditar={gerencia && !ctx.suporte}
      soPausa={gerencia && !!ctx.suporte}
      podeEnsaiar={gerencia}
      relogioDoSilencio={relogioDoSilencio(unidades.map(u => u.fuso))}
    />
  )
}
