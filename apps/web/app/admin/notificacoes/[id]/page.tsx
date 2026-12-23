import Link from 'next/link'
import { Fragment } from 'react'
import { idOu404 } from '@/lib/id-da-rota'
import { notFound } from 'next/navigation'
import { ChevronLeft, Zap, Clock, Users, Send, BookOpen, Pencil } from 'lucide-react'
import { assertPermission, assertRecurso, can } from '@/lib/auth'
import { portalDaRede } from '@/lib/abrangencia-do-portal'
import { AlcanceDaCampanha, AudiencePreview } from '@/components/admin/audience-preview'
import { getCampaign, activateCampaign, pauseCampaign, archiveCampaign, deleteCampaign } from '@/actions/notification-campaigns'
import type { CampaignStatus, CampaignType } from '@/actions/notification-campaigns'
import { RealtimeRefresher } from '@/components/shared/realtime-refresher'
import { DeleteCampaignButton } from '@/components/admin/delete-campaign-button'
import { canaisDaCampanha, contasPorCanal, NOME_DO_CANAL, nomeDosCanais, taxaDeLeitura } from '@/lib/campanhas/canais'
import { quandoDispara } from '@/lib/notifications/quando-dispara'
import { quemReceberiaHoje } from '@/lib/notifications/gatilho-de-hoje'
import { fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { FUSO_PADRAO, nomeDoFuso } from '@/lib/unidades/fuso'
import { formatarNoFuso } from '@/lib/formatar-no-fuso'
import { catalogoDoPublico, nomesDasRegras, publicoDaCampanha } from '@/lib/publicos/ler'
import { fraseDoPublico } from '@/lib/publicos/frase'
import { RegrasPorExtenso } from '@/components/admin/publicos/regras-por-extenso'
import { mexeNaConfigDaRede } from '@/lib/configuracao-da-rede'
import { adminsAtivasDaRede } from '@/lib/equipe/quem-desfaz'
import { AvisoDaConfigDaRede } from '@/components/shared/aviso-da-config-da-rede'
import { Dica } from '@/components/shared/dica'
import { DICA_DOS_ENVIOS } from '@/lib/notifications/dica-dos-envios'
import { SinoOuCelular } from '@/components/shared/sino-ou-celular'
import { NotaDoFuso } from '@/components/shared/fuso'
import { EnvioDoWhatsapp } from '@/components/admin/campanhas/envio-do-whatsapp'
import { BotaoDaCampanha } from '@/components/admin/campanhas/botao-da-campanha'
import { lerRodadasDaCampanha } from '@/lib/campanhas/rodada'
import { lerDestinatarios } from '@/lib/campanhas/destinatarios'
import { falhasParaReenviar } from '@/lib/campanhas/reenvio'
import { opcoesDoWhatsapp } from '@/lib/campanhas/opcoes'
import { enviadasPorWhatsapp, resultadoDaRodada } from '@/lib/metrics/campanhas'
import { campanhaSeArquiva } from '@/lib/notifications/acoes-da-campanha'

export const dynamic = 'force-dynamic'

const STATUS_CFG: Record<CampaignStatus, { label: string; color: string }> = {
  DRAFT:     { label: 'Rascunho',  color: 'var(--text-muted)' },
  ACTIVE:    { label: 'Ativa',     color: 'var(--success)' },
  PAUSED:    { label: 'Pausada',   color: 'var(--warning)' },
  COMPLETED: { label: 'Concluída', color: 'var(--info)' },
  ARCHIVED:  { label: 'Arquivada', color: 'var(--text-faint)' },
}

const TYPE_ICON: Record<CampaignType, React.ElementType> = {
  IMMEDIATE: Zap,
  SCHEDULED: Clock,
}

export default async function CampanhaDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  // O id vai a uma coluna uuid: o que não é uuid é 404, não 22P02 (D15).
  idOu404(id)
  const ctx = await portalDaRede()
  // A funcionalidade é do PLANO da rede (lib/planos/recursos.ts).
  assertRecurso(ctx, 'campanhas')
  assertPermission(ctx, 'marketing', 'VIEW')

  let campaign, dispatches
  try {
    const res = await getCampaign(id)
    campaign   = res.campaign
    dispatches = res.dispatches
  } catch {
    notFound()
  }

  // A campanha é da rede: as horas no relógio comum das unidades (F64, D4).
  const fuso = await fusoDaRede(ctx.tenantId)
  // O público de agora e o do último envio: editar o público não muda o que já saiu (18/12).
  const [doPublico, catalogo] = await Promise.all([publicoDaCampanha(campaign), catalogoDoPublico()])
  const enviado = campaign.publico_enviado
  const nomes = await nomesDasRegras(ctx.tenantId!, [...doPublico.publico.regras, ...(enviado?.regras ?? [])])
  // A que ainda pode sair mostra as regras de agora; a que já terminou, só as do envio.
  const aindaSai = !['ARCHIVED', 'COMPLETED'].includes(campaign.status)
  const statusCfg = STATUS_CFG[campaign.status] ?? STATUS_CFG.DRAFT
  // D10 da 12ª: na de todo ano, "Quem receberia hoje" é a DATA de hoje (a
  // escolha do cron) — o público inteiro fica numa linha à parte.
  const mostraQuemReceberia = can(ctx, 'marketing', 'VIEW') && !['ARCHIVED', 'COMPLETED'].includes(campaign.status)
  // Editar, ativar, pausar, arquivar e excluir: só a Admin da rede (a campanha é
  // configuração da rede toda — o Heitor, 18/11).
  const podeEditar = can(ctx, 'marketing', 'MANAGE') && mexeNaConfigDaRede(ctx)
  const rodadas = await lerRodadasDaCampanha(ctx.tenantId!, id)
  const deHoje = mostraQuemReceberia ? await quemReceberiaHoje(campaign) : null
  // A1 da 72ª (CU-03): a quem não muda, o mesmo aviso da lista (a frase e quem muda).
  const quemMuda = mexeNaConfigDaRede(ctx) ? null : await adminsAtivasDaRede(ctx.tenantId!)
  const canais = canaisDaCampanha(campaign.channels)
  // O que ela manda no WhatsApp: o texto, ou o do template escolhido.
  const doModelo = campaign.whatsapp?.mensagem.tipo === 'modelo' ? campaign.whatsapp.mensagem.modelo.templateId : null
  const textoDoWhatsapp = !canais.whatsapp || !campaign.whatsapp ? null
    : campaign.whatsapp.mensagem.tipo === 'texto' ? campaign.whatsapp.mensagem.texto || 'Só a imagem'
    : (await opcoesDoWhatsapp(ctx.tenantId!)).templates.find(t => t.id === doModelo)?.texto ?? 'Template excluído'
  const TypeIcon  = TYPE_ICON[campaign.type] ?? Zap
  // Cada canal com a sua conta, como na lista.
  const contas = contasPorCanal(campaign.channels, { enviadas: campaign.total_sent, lidas: campaign.total_read }, (await enviadasPorWhatsapp(ctx.tenantId!)).get(id))
  const envios = await Promise.all(rodadas.map(async r => {
    const [resultado, primeira, falhas, opcoes] = await Promise.all([
      resultadoDaRodada(r, fuso),
      lerDestinatarios(ctx, r, 'todas', 0),
      podeEditar && r.situacao === 'CONCLUIDA' ? falhasParaReenviar(r) : null,
      podeEditar && r.situacao === 'PAUSADA' ? opcoesDoWhatsapp(ctx.tenantId!, r.config) : null,
    ])
    return { rodada: r, resultado, primeira, opcoes, reenvio: falhas && { quantas: falhas.ids.length, ficam: falhas.ficam } }
  }))
  // Com o envio aberto nada se edita nem se arquiva; a de todo ano ainda se desliga.
  const envioAberto = rodadas.some(r => ['NA_FILA', 'ENVIANDO', 'PAUSADA'].includes(r.situacao))
  const mexe = podeEditar && !envioAberto
  const ligaEDesliga = podeEditar && (!envioAberto || !!campaign.trigger_type)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      <RealtimeRefresher topicos={['campanhas']} />

      {/* Back */}
      <Link
        href="/admin/notificacoes"
        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)', fontWeight: 600, textDecoration: 'none' }}
      >
        <ChevronLeft size={14} />
        Notificações
      </Link>

      {quemMuda && <AvisoDaConfigDaRede quemMuda={quemMuda} />}

      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
            <h1 style={{
              fontSize: 'var(--text-title)', fontWeight: 'var(--weight-extrabold)',
              letterSpacing: 'var(--tracking-tight)', color: 'var(--text)',
            }}>
              {campaign.name}
            </h1>
            <span style={{
              padding: '3px 10px', borderRadius: 99, fontSize: 'var(--text-sm-sz)', fontWeight: 700,
              color: statusCfg.color, background: `${statusCfg.color}18`,
            }}>
              {statusCfg.label}
            </span>
          </div>
          {campaign.description && (
            <p style={{ color: 'var(--text-muted)', fontSize: 'var(--text-base-sz)' }}>{campaign.description}</p>
          )}
        </div>

        {/* Actions */}
        <div style={{ display: 'flex', gap: 8, flexShrink: 0, flexWrap: 'wrap' }}>
          {/* Os mesmos estados em que o servidor aceita a edição. */}
          {mexe && ['DRAFT', 'PAUSED'].includes(campaign.status) && (
            <Link href={`/admin/notificacoes/${id}/editar`} className="btn-secondary" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Pencil size={14} /> Editar
            </Link>
          )}
          {ligaEDesliga && ['DRAFT', 'PAUSED'].includes(campaign.status) && (
            <BotaoDaCampanha acao={activateCampaign.bind(null, id)} className="btn-primary">
              <Send size={14} />
              {campaign.type === 'IMMEDIATE' ? 'Enviar agora' : 'Ativar'}
            </BotaoDaCampanha>
          )}
          {ligaEDesliga && campaign.status === 'ACTIVE' && (
            <BotaoDaCampanha acao={pauseCampaign.bind(null, id)} className="btn-secondary">{envioAberto ? 'Pausar campanha' : 'Pausar'}</BotaoDaCampanha>
          )}
          {mexe && campanhaSeArquiva(campaign.status) && (
            <BotaoDaCampanha acao={archiveCampaign.bind(null, id)} className="btn-ghost">Arquivar</BotaoDaCampanha>
          )}
          {mexe && ['DRAFT', 'ARCHIVED'].includes(campaign.status) && (
            <DeleteCampaignButton action={deleteCampaign.bind(null, id)} />
          )}
        </div>
      </div>

      {envios.map(e => <EnvioDoWhatsapp key={e.rodada.id} {...e} podeMexer={podeEditar} />)}

      {/* Stats row */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
        {contas.map(c => (
          <Fragment key={c.canal}>
            <StatCard icon={<Send size={16} />} label={`Enviadas · ${NOME_DO_CANAL[c.canal]}`} value={c.enviadas.toLocaleString('pt-BR')} />
            <StatCard icon={<BookOpen size={16} />} label={`Lidas · ${NOME_DO_CANAL[c.canal]}`} value={taxaDeLeitura(c)} />
          </Fragment>
        ))}
        <StatCard icon={<Users size={16} />} label="Último disparo"
          value={campaign.last_run_at ? new Date(campaign.last_run_at).toLocaleDateString('pt-BR', { timeZone: fuso }) : '—'} />
      </div>

      {/* Campaign info */}
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'flex-start' }}>

        {/* Content */}
        <div className="card" style={{ flex: '1 1 300px', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <TypeIcon size={16} color="var(--brand)" />
            <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)' }}>Conteúdo</h2>
          </div>
          <InfoRow label="Tipo"  value={{ IMMEDIATE: 'Imediata', SCHEDULED: 'Agendada' }[campaign.type] ?? campaign.type} />
          {campaign.type === 'SCHEDULED' && campaign.scheduled_at && (
            <InfoRow label="Agendada para" value={`${formatarNoFuso(campaign.scheduled_at, "dd/MM/yyyy 'às' HH:mm", fuso)}${fuso === FUSO_PADRAO ? '' : ` (${nomeDoFuso(fuso)})`}`} />
          )}
          {/* D8 da 11ª: quando a de todo ano sai, com a hora — a mesma regra do cron. */}
          {campaign.trigger_type === 'ANNUAL_DATE' && (
            <div data-quando-dispara>
              <InfoRow label="Dispara" value={quandoDispara('ANNUAL_DATE', campaign.trigger_config as { month?: number; day?: number } | null, fuso)} />
            </div>
          )}
          {/* A25 da 30ª: um nome só para cada canal (CP-04). */}
          <InfoRow label="Canal"    value={nomeDosCanais(campaign.channels)} />
          {canais.celular && <InfoRow label="Título"   value={campaign.title} />}
          {canais.celular && <InfoRow label="Mensagem" value={campaign.body} />}
          {textoDoWhatsapp && <InfoRow label="Mensagem do WhatsApp" value={textoDoWhatsapp} />}
        </div>

        {/* Audience */}
        <div className="card" style={{ flex: '1 1 260px', padding: '20px 24px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', marginBottom: 4 }}>Público</h2>
          <div data-publico-da-campanha style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {(aindaSai || !enviado) && (
              <PublicoPorExtenso nome={doPublico.nome} href={campaign.publico_id ? `/admin/notificacoes/publicos/${campaign.publico_id}` : null}
                frases={fraseDoPublico(doPublico.publico, catalogo, nomes)} juncao={doPublico.publico.juncao} />
            )}
            {enviado && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <p className="overline">{`No envio de ${formatarNoFuso(enviado.enviado_em, 'dd/MM/yyyy', fuso)}`}</p>
                <PublicoPorExtenso nome={enviado.nome} href={null} frases={fraseDoPublico(enviado, catalogo, nomes)} juncao={enviado.juncao} />
              </div>
            )}
          </div>
          {/* A21 da 11ª: quem receberia HOJE, também fora do assistente (o
              rascunho não dizia) — a mesma conta do disparo. */}
          {mostraQuemReceberia && (
            <div data-quem-receberia-hoje style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              <p className="overline">Quem receberia hoje</p>
              {deHoje && (
                <p data-receberiam-hoje style={{
                  fontSize: 'var(--text-base-sz)', fontWeight: 'var(--weight-bold)',
                  color: deHoje.hoje > 0 ? 'var(--brand)' : 'var(--text-muted)',
                }}>
                  {deHoje.texto}
                </p>
              )}
              {deHoje && <p className="overline" style={{ marginTop: 6 }}>Público da campanha</p>}
              {doPublico.soDaCampanha ? <AlcanceDaCampanha campanhaId={campaign.id} semCelular={!canais.celular} /> : <AudiencePreview publicoId={campaign.publico_id} semCelular={!canais.celular} />}
            </div>
          )}
        </div>
      </div>

      {/* Dispatch history */}
      {dispatches.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--hairline)' }}>
            <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 800, color: 'var(--text)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              Últimos envios
              {/* D9 da 28ª (NC-06): a cliente sem aparelho não conta como enviada. */}
              <Dica rotulo="Sobre os envios">{DICA_DOS_ENVIOS}</Dica>
            </h2>
          </div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border)', background: 'var(--surface-raised, var(--bg-app))' }}>
                {['Cliente', 'Data/hora', 'Status'].map(h => (
                  <th key={h} style={{ padding: '9px 16px', fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'left' }}>
                    {h}
                    {/* A1 da 63ª (FU-04): a hora do envio diz o relógio da rede fora de Brasília. */}
                    {h === 'Data/hora' && <span style={{ textTransform: 'none', letterSpacing: 0 }}><NotaDoFuso fuso={fuso} prefixo=" · " /></span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dispatches.map((d, i) => (
                <tr key={i} style={{ borderTop: '1px solid var(--hairline)' }}>
                  <td style={{ padding: '11px 16px', fontSize: 'var(--text-base-sz)', fontWeight: 500, color: 'var(--text)' }}>{d.client_name}</td>
                  <td style={{ padding: '11px 16px', fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
                    {formatarNoFuso(d.sent_at, "dd/MM/yyyy, HH:mm", fuso)}
                  </td>
                  <td style={{ padding: '11px 16px' }}>
                    {(() => {
                      // R66 (o Heitor, 30/11): o guardado no sino e o recebido no celular são
                      // os ícones que acendem, como no passo a passo da automação.
                      if (d.status === 'GUARDADA') return <SinoOuCelular onde="sino" />
                      if (d.status === 'SENT') return <SinoOuCelular onde="celular" />
                      const cfg =
                        d.status === 'READ'   ? { label: 'Lida',    color: 'var(--info)' } :
                                                { label: 'Falhou',  color: 'var(--danger)' }
                      return (
                        <span style={{
                          padding: '2px 8px', borderRadius: 99, fontSize: 'var(--text-xs-sz)', fontWeight: 700,
                          color: cfg.color, background: `${cfg.color}18`,
                        }}>
                          {cfg.label}
                        </span>
                      )
                    })()}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

// -- Sub-components -----------------------------------------------------

function StatCard({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div data-indicador={label} className="card" style={{ flex: '1 1 140px', padding: '16px 20px', display: 'flex', alignItems: 'center', gap: 12 }}>
      <div style={{ color: 'var(--brand)' }}>{icon}</div>
      <div>
        <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>{label}</p>
        <p style={{ fontSize: 'var(--text-name)', fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em' }}>{value}</p>
      </div>
    </div>
  )
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p style={{ fontSize: 'var(--text-overline)', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 3 }}>{label}</p>
      <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{value}</p>
    </div>
  )
}

function PublicoPorExtenso({ nome, href, frases, juncao }: { nome: string | null; href: string | null; frases: string[]; juncao: 'e' | 'ou' }) {
  const estilo = { fontSize: 'var(--text-base-sz)', fontWeight: 'var(--weight-bold)', textDecoration: 'none' } as const
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {nome && (href
        ? <Link href={href} style={{ ...estilo, color: 'var(--brand)' }}>{nome}</Link>
        : <p style={{ ...estilo, color: 'var(--text)' }}>{nome}</p>)}
      <RegrasPorExtenso frases={frases} juncao={juncao} />
    </div>
  )
}
