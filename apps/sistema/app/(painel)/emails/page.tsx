import Link from 'next/link'
import { getPlatformContext } from '@estetica-os/nucleo/lib/plataforma/contexto'
import { createAdminClient } from '@estetica-os/nucleo/lib/supabase/admin'
import { ler } from '@estetica-os/nucleo/lib/db'
import { lerModelosDosEmails } from '@/lib/redes/emails-do-teste-modelos'
import { ChaveDosEmails } from '@/components/sistema/chave-dos-emails'

const dia = (iso: string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(iso))

/** Os sete e-mails do teste grátis (o Heitor, 27/12/2026). O ADMIN edita e liga; o GERENTE vê. */
export default async function EmailsPage() {
  const ctx = await getPlatformContext({ verSistema: true })
  const [{ modelos, editados }, cfg] = await Promise.all([
    lerModelosDosEmails(),
    ler(createAdminClient().from('platform_settings').select('emails_do_teste_ligados').eq('id', 1)
      .single<{ emails_do_teste_ligados: boolean }>(), 'ler se os e-mails estão ligados'),
  ])
  return (
    <div className="suporte-pilha-larga">
      <div className="suporte-cabecalho">
        <h1 className="suporte-titulo">E-mails do teste grátis</h1>
        <fieldset className="sistema-leitura" disabled={!ctx.podeEditar}>
          <ChaveDosEmails ligados={cfg?.emails_do_teste_ligados === true} />
        </fieldset>
      </div>
      <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
        <table className="cards-mobile suporte-tabela" aria-label="E-mails do teste grátis">
          <thead><tr><th>Dia</th><th>Assunto</th><th>Texto</th></tr></thead>
          <tbody>
            {Object.entries(modelos).map(([n, m]) => (
              <tr key={n}>
                <td data-label="Dia" data-par>{n}</td>
                <td data-label="Assunto"><Link className="suporte-link-forte" href={`/emails/${n}`}>{m.assunto}</Link></td>
                <td data-label="Texto" data-par>{editados[Number(n)] ? `Editado em ${dia(editados[Number(n)]!)}` : 'Original'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
