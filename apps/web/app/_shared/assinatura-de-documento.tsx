import { notFound } from 'next/navigation'
import { getTenantContext, alcancaUnidade, can } from '@/lib/auth'
import { quemCompletaOCadastro } from '@/lib/equipe/quem-desfaz'
import { assertColheOsDocumentos, veOsDocumentos } from '@/lib/documentos/acesso'
import { documentoParaExibir } from '@/lib/documentos/leitura'
import { TelaDeAssinatura } from '@/components/shared/tela-de-assinatura'
import { createAdminClient } from '@/lib/supabase/admin'
import { ler } from '@/lib/db'
import { caminhoInterno } from '@/lib/origem'
import { documentosDoMomento, abertosNaTela } from '@/lib/documentos/momento'
import type { JuntosNaAssinatura } from '@/components/shared/tela-de-assinatura'

/**
 * Corpo da tela de um termo ou contrato do cliente — nos dois portais.
 *
 * Quem chega ao documento colhe (o Heitor, 2026-11-16: colher não pede o
 * módulo Documentos, que é o dos modelos). O documento é montado de novo ao
 * abrir: o cliente assina com os dados de agora.
 *
 * `base` é o portal onde a pessoa está (`/admin` ou `/<slug>`), não a unidade
 * do documento — é para onde os links levam.
 */
export async function AssinaturaDeDocumento({ id, base, voltar }: {
  id:     string
  base:   string
  voltar: string | undefined
}) {
  const ctx = await getTenantContext()
  assertColheOsDocumentos(ctx)

  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()
  const doc = await documentoParaExibir(ctx.tenantId!, id, { montarDeNovo: true })
  // Fora da rede ou da unidade que a pessoa alcança: como se não existisse.
  if (!doc || !alcancaUnidade(ctx, doc.branchId)) notFound()

  const rotaDoCliente = `${base}/clients/${doc.clienteId}`
  // Só caminho interno: um `?voltar=https://…` levaria para fora do sistema,
  // e o navegador lê `//x` e `/\x` como outro domínio.
  const destino = caminhoInterno(voltar ?? null, `${rotaDoCliente}?aba=documentos`)

  // DC3 (leva 2): quem vai colher entrega o aparelho com TODOS os abertos do
  // momento (o agendamento, o pacote, o plano) — e vê os que ficam de fora.
  let juntos: JuntosNaAssinatura | undefined
  if (doc.resumo.status === 'PENDENTE') {
    const ancora = await ler(createAdminClient().from('issued_documents')
      .select('id, client_id, appointment_id, treatment_plan_id, client_package_id, service_package_id')
      .eq('id', id).eq('tenant_id', ctx.tenantId!).maybeSingle(), 'buscar o momento do documento') as
      { id: string; client_id: string; appointment_id: string | null; treatment_plan_id: string | null; client_package_id: string | null; service_package_id: string | null } | null
    if (ancora) {
      const momento = await documentosDoMomento(ctx.tenantId!, ancora)
      juntos = {
        documentos: await abertosNaTela(ctx.tenantId!, momento.abertos.map(d => d.id).filter(x => x !== id)),
        fora: momento.fora,
      }
    }
  }

  return (
    <TelaDeAssinatura
      podeColher
      voltar={destino}
      rotaDoCliente={rotaDoCliente}
      // A10 da 20ª: completar o cadastro é de quem edita os Clientes; os outros leem quem completa.
      podeCompletar={can(ctx, 'clients', 'MANAGE')}
      quemCompleta={!can(ctx, 'clients', 'MANAGE') && doc.resumo.status === 'INCOMPLETO' ? await quemCompletaOCadastro(ctx.tenantId!, doc.branchId) : null}
      juntos={juntos}
      doc={{
        id:         doc.resumo.id,
        titulo:     doc.resumo.titulo,
        tipo:       doc.resumo.tipo,
        status:     doc.resumo.status,
        faltando:   doc.resumo.faltando,
        codigo:     doc.resumo.codigo,
        // O motivo da dispensa, só a quem vê os documentos da cliente (o Heitor, 17/12, fora da lista).
        motivo:     veOsDocumentos(ctx) ? doc.resumo.motivo : null,
        cliente:    { nome: doc.cliente.nome, assinante: doc.cliente.assinante },
        conteudo:   doc.conteudo,
        pdfUrl:     doc.pdfUrl,
        imagens:    doc.imagens,
        assinatura: doc.assinatura,
        // D4 da 43ª (DG-01): o contrato que espera o pagamento combinado o define aqui.
        pagamento:  doc.resumo.pedePagamento
          ? { pede: true, valor: doc.resumo.pagamento?.valor ?? null, desconto: doc.resumo.pagamento?.desconto ?? 0, total: doc.resumo.valorDoAtendimento }
          : null,
      }}
    />
  )
}
