import { notFound } from 'next/navigation'
import { idOu404 } from '@/lib/id-da-rota'
import { getTenantContext, assertClient } from '@/lib/auth'
import { documentoDoClienteParaExibir } from '@/lib/documentos/leitura'
import { TelaDeAssinatura } from '@/components/shared/tela-de-assinatura'
import { pedeONascimentoNoApp, faltaMaisQueONascimento } from '@/lib/clientes/nascimento-no-app'

/**
 * Portal do cliente → um documento: ler e assinar (ou rever o assinado e
 * baixar o PDF). Só o do próprio cliente — o de outro é "não encontrado".
 */
export default async function DocumentoDoClientePage({ params }: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(id)
  const ctx = await getTenantContext()
  assertClient(ctx)

  const d = await documentoDoClienteParaExibir(ctx.clientId!, id)
  if (!d) notFound()

  return (
    <TelaDeAssinatura
      canal="PORTAL"
      // Os botões da equipe (gerar de novo, colher no papel) não são do cliente.
      podeColher={false}
      // O Heitor, 17/12, fora da lista: a data de nascimento que falta, ela completa aqui.
      nascimentoNoApp={pedeONascimentoNoApp(d.resumo) ? { maisQueEle: faltaMaisQueONascimento(d.resumo) } : null}
      voltar={`/${slug}/cliente/documentos`}
      doc={{
        id: d.resumo.id, titulo: d.resumo.titulo, tipo: d.resumo.tipo, status: d.resumo.status,
        faltando: d.resumo.faltando, codigo: d.resumo.codigo, motivo: d.resumo.motivo,
        cliente: { nome: d.cliente.nome, assinante: d.cliente.assinante }, conteudo: d.conteudo, pdfUrl: d.pdfUrl, imagens: d.imagens, assinatura: d.assinatura,
      }}
    />
  )
}
