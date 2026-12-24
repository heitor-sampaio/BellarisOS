import { connection } from 'next/server'
import { headers } from 'next/headers'
import { buscaParaOCadastro } from '@estetica-os/nucleo/lib/cadastro/origem'
import { Movimento } from '@/components/movimento'
import { TermosNaTela } from '@/components/termos-na-tela'
import { Topo, Hero, Faixa, Troca, UmSistema, DiaDaClinica, Facil, AppDaCliente, Destaques, EAinda, EmBreve, Seguranca, Perguntas, Final, Rodape } from '@/components/conteudo'
import { Precos } from '@/components/precos'
import { lerPlanos } from '@/lib/planos'
import { lerDiasDeTeste, prazoDoTeste } from '@/lib/teste-gratis'
import { linksDaClinica, enderecoDoSite } from '@/lib/links'
import { perguntasDoSite } from '@/lib/perguntas'
import { dadosEstruturados, jsonLd } from '@/lib/dados-estruturados'

/**
 * A página do BellarisOS (bellarisos.com, 2026-10-17). Renderizada a cada
 * pedido — os links da clínica e os planos vêm do ambiente e do banco, que o
 * build do Docker não tem —, com os planos e o prazo do teste (os do sistema)
 * em cache de uma hora.
 */
export default async function Inicio({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await connection()
  const links = linksDaClinica(buscaParaOCadastro(await searchParams, (await headers()).get('referer')))
  const [planos, diasDeTeste] = await Promise.all([lerPlanos(), lerDiasDeTeste()])
  const prazo = prazoDoTeste(diasDeTeste)

  const perguntas = perguntasDoSite(planos, diasDeTeste)

  return (
    <div className="site">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(dadosEstruturados(enderecoDoSite(), planos, perguntas)) }} />
      <Topo links={links} />
      <main>
        <Hero links={links} prazo={prazo} />
        <Faixa />
        <Troca />
        <UmSistema />
        <DiaDaClinica />
        <Facil />
        <AppDaCliente />
        <Destaques />
        <EAinda />
        <EmBreve />
        <Seguranca />
        <Precos planos={planos} comecar={links.comecar} prazo={prazo} />
        <Perguntas perguntas={perguntas} />
        <Final links={links} prazo={prazo} />
      </main>
      <Rodape links={links} />
      <Movimento />
      <TermosNaTela />
    </div>
  )
}
