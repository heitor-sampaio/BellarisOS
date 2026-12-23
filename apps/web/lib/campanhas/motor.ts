import 'server-only'
import { randomUUID } from 'node:crypto'
import { after } from 'next/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { gravar, ler } from '@/lib/db'
import { addDaysTZ, dayKeyTZ, instanteNoFuso, startOfDayTZ } from '@/lib/datetime'
import { getNumero } from '@/lib/whatsapp/factory'
import type { NumeroDeWhatsApp } from '@/lib/whatsapp/types'
import { resolverCanal } from '@/lib/channels/factory'
import type { WhatsAppProvider } from '@/lib/whatsapp/types'
import { fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { redeEstaBloqueada } from '@/lib/redes/bloqueio'
import { redeTemRecurso } from '@estetica-os/nucleo/lib/planos/da-rede'
import { mandarParaACliente } from './mensagem'
import { ESPERA_DO_EXCESSO_MS, FALHAS_SEGUIDAS_QUE_PAUSAM, falhaEhDaCliente } from './falhas'
import { gravarPreferencia } from './preferencia'
import { limiteDoNumero } from '@/lib/whatsapp/limite'
import { proximaAbertura, sortearIntervalo } from './ritmo'
import { pausarSozinha, type MotivoDaEspera, type Rodada } from './rodada'
import type { Classificada } from './tipos'

/**
 * O motor da campanha por WhatsApp (o Heitor, 23/12): um remetente por número,
 * uma mensagem por vez, no ritmo. O banco reserva o número e a cliente
 * (`campanha_pegar_numero`, `campanha_proxima`); aqui só se espera e se envia.
 *
 * Roda em `after()`, depois da resposta. Se o servidor cair, o cron das
 * automações (cinco em cinco minutos) retoma pelo que está gravado.
 */

const FATIA_MS = 30_000        // renova a reserva (90 s) bem antes de vencer
const CADA_QUANTAS_CONFERE = 20

type Admin = ReturnType<typeof createAdminClient>
const dormir = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

async function rpc<T>(admin: Admin, funcao: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await admin.rpc(funcao, args)
  if (error) throw new Error(`${funcao}: ${error.message}`)
  return data as T
}

/** Um remetente por número com envio devido. Responde sem esperar o envio. */
export async function retomarCampanhas(): Promise<number> {
  const admin = createAdminClient()
  const agora = new Date()
  const linhas = await ler(admin.from('campanha_rodadas').select('numero_id, whatsapp_numbers!inner(campanha_dono, campanha_dono_ate)')
    .in('situacao', ['NA_FILA', 'ENVIANDO']).or(`espera_ate.is.null,espera_ate.lte.${agora.toISOString()}`).order('criada_em').limit(1000),
    'procurar os envios parados') as unknown as { numero_id: string; whatsapp_numbers: { campanha_dono: string | null; campanha_dono_ate: string | null } }[] | null
  const numeros = new Set((linhas ?? [])
    .filter(({ whatsapp_numbers: n }) => !n.campanha_dono || !n.campanha_dono_ate || new Date(n.campanha_dono_ate) < agora)
    .map(l => l.numero_id))
  for (const id of numeros) after(() => rodarNumero(id))
  return numeros.size
}

export async function rodarNumero(numeroId: string): Promise<void> {
  const admin = createAdminClient()
  const dono = randomUUID()
  const pegar = () => rpc<boolean>(admin, 'campanha_pegar_numero', { p_numero: numeroId, p_dono: dono, p_agora: new Date().toISOString() })
  let enviosDesdeAConferencia = CADA_QUANTAS_CONFERE
  try {
    while (await pegar()) {
      const rodadaId = await rpc<string | null>(admin, 'campanha_rodada_da_vez', { p_numero: numeroId })
      if (!rodadaId) return
      const rodada = await ler(admin.from('campanha_rodadas').select('*, notification_campaigns(name)').eq('id', rodadaId).single(), 'ler o envio') as
        Rodada & { notification_campaigns: { name: string } | null }

      const numero = await getNumero(numeroId)
      if (!numero || numero.removido || !numero.isActive) {
        await pausarSozinha(rodada.id, 'O número da campanha não está mais ativo.')
        continue
      }
      const espera = await motivoDeEspera(admin, rodada)
      if (espera) {
        await gravar(admin.from('campanha_rodadas').update({ espera_ate: espera.ate.toISOString(), espera_motivo: espera.motivo }).eq('id', rodada.id), 'marcar a espera')
        return // o cron volta na hora
      }
      if (rodada.espera_ate) await gravar(admin.from('campanha_rodadas').update({ espera_ate: null, espera_motivo: null }).eq('id', rodada.id), 'tirar a espera')

      if (numero.provider === 'uazapi' && enviosDesdeAConferencia >= CADA_QUANTAS_CONFERE) {
        enviosDesdeAConferencia = 0
        if (await podeAbrirConversas(numero) === false) {
          await pausarSozinha(rodada.id, 'O WhatsApp não está deixando este número abrir conversas novas.')
          continue
        }
      }

      // Só o template gasta o limite da Meta, e só com quem está fora da janela.
      const m = rodada.config.mensagem
      const limite = numero.provider === 'official' && (m.tipo === 'modelo' || m.foraDaJanela) ? await limiteDoNumero(numeroId) : null
      const noLimite = !!limite && limite.limite >= 0 && limite.usadas >= limite.limite

      const vez = await rpc<{ id?: string; client_id?: string; fim?: boolean; limite?: boolean; aguarde?: boolean; esperar_ate?: string } | null>(admin, 'campanha_proxima', {
        p_rodada: rodada.id, p_dono: dono, p_agora: new Date().toISOString(),
        p_intervalo: sortearIntervalo(rodada.config.intervaloMin, rodada.config.intervaloMax),
        p_so_janela: noLimite,
      })
      if (vez?.limite) {
        const motivo: MotivoDaEspera = 'limite_da_meta'
        const ate = Math.max(limite?.abreEm?.getTime() ?? 0, Date.now() + 60_000)
        await gravar(admin.from('campanha_rodadas').update({ espera_ate: new Date(ate).toISOString(), espera_motivo: motivo }).eq('id', rodada.id), 'marcar a espera')
        return
      }
      if (vez?.esperar_ate) { await dormir(Math.max(50, Math.min(FATIA_MS, new Date(vez.esperar_ate).getTime() - Date.now()))); continue }
      if (vez?.fim) continue
      // Pausada nesse instante, ou alguém ainda no meio de um envio interrompido.
      if (!vez?.id || !vez.client_id) { await dormir(vez?.aguarde ? 5_000 : 500); continue }

      enviosDesdeAConferencia += 1
      const depois = await enviarUma(admin, rodada, numero, vez.id, vez.client_id)
      if (depois === 'esperar') return
    }
  } catch (e) {
    // A cliente da vez fica reservada, e o banco a resolve pela mensagem gravada
    // (`campanha_proxima`); o cron retoma.
    console.error('[campanha] envio interrompido:', (e as Error).message)
  } finally {
    await rpc(admin, 'campanha_soltar_numero', { p_numero: numeroId, p_dono: dono }).catch(e => console.error('[campanha] soltar o número:', (e as Error).message))
  }
}

/** Uma cliente: confere de novo se ela recebe, manda e grava o que aconteceu. */
async function enviarUma(
  admin: Admin, rodada: Rodada & { notification_campaigns: { name: string } | null }, numero: NumeroDeWhatsApp, destinatarioId: string, clientId: string,
): Promise<'seguir' | 'esperar'> {
  const concluir = (situacao: string, d: { motivo?: string | null; erro?: number | null; conversa?: string | null; conta?: boolean } = {}) =>
    rpc<number>(admin, 'campanha_concluir_envio', { p_destinatario: destinatarioId, p_situacao: situacao,
      p_motivo: d.motivo ?? null, p_erro: d.erro ?? null, p_conversa: d.conversa ?? null, p_conta: d.conta ?? true })
  // Quem é pulada não gasta o intervalo: nada saiu.
  const pular = async (motivo: string) => {
    await concluir('PULADA', { motivo })
    await gravar(admin.from('whatsapp_numbers').update({ campanha_proximo_em: new Date().toISOString() }).eq('id', numero.id), 'liberar o próximo envio')
    return 'seguir' as const
  }

  const [agora] = await rpc<Classificada[]>(admin, 'campanha_classificar', {
    p_tenant: rodada.tenant_id, p_numero: numero.id, p_clientes: [clientId], p_quem: rodada.config.quemRecebe,
  })
  if (!agora) return pular('inativa')
  if (agora.motivo) return pular(agora.motivo)
  // Trocou de telefone depois do disparo: vale o de agora, ainda um envio por celular.
  const { error: repetido } = await admin.from('campanha_destinatarios').update({ telefone: agora.telefone, telefone_chave: agora.chave }).eq('id', destinatarioId)
  if (repetido?.code === '23505') return pular('celular_repetido')
  if (repetido) throw new Error(repetido.message)

  const cliente = await ler(admin.from('clients').select('name').eq('id', clientId).single(), 'ler a cliente') as { name: string }
  const r = await mandarParaACliente({
    tenantId: rodada.tenant_id, clientId, nome: cliente.name, telefone: agora.telefone, destinatarioId,
    numero, config: rodada.config, campanha: rodada.notification_campaigns?.name ?? '',
  })

  if (r.situacao === 'ENVIADA') { await concluir('ENVIADA', { conversa: r.conversaId }); return 'seguir' }
  if (r.situacao === 'PULADA') return pular(r.motivo)
  if (r.efeito === 'saiu') {
    // Parou o marketing pelo próprio WhatsApp: vale para o celular, na rede toda.
    await gravarPreferencia({ tenantId: rodada.tenant_id, telefone: agora.telefone!, situacao: 'SAIU', origem: 'meta', clientId })
    return pular('saiu')
  }
  if (r.efeito === 'pausar') {
    await concluir('FILA', { conversa: r.conversaId })
    await pausarSozinha(rodada.id, r.texto)
    return 'seguir'
  }
  if (r.efeito === 'esperar') {
    await concluir('FILA', { conversa: r.conversaId })
    const motivo: MotivoDaEspera = 'velocidade'
    await gravar(admin.from('campanha_rodadas').update({ espera_ate: new Date(Date.now() + ESPERA_DO_EXCESSO_MS).toISOString(), espera_motivo: motivo }).eq('id', rodada.id), 'marcar a espera')
    return 'esperar'
  }
  const seguidas = await concluir(r.situacao, { motivo: r.texto, erro: r.codigo, conversa: r.conversaId, conta: !falhaEhDaCliente(r.codigo) })
  if (seguidas >= FALHAS_SEGUIDAS_QUE_PAUSAM) {
    // Cinco clientes diferentes: o problema é do número. As que certamente não receberam voltam.
    await pausarSozinha(rodada.id, `Cinco envios seguidos falharam. ${r.texto}`)
    const ultimas = await ler(admin.from('campanha_destinatarios').select('id, situacao').eq('rodada_id', rodada.id).in('situacao', ['FALHOU', 'INCERTA'])
      .order('concluida_em', { ascending: false }).limit(FALHAS_SEGUIDAS_QUE_PAUSAM), 'listar as últimas falhas') as { id: string; situacao: string }[] | null
    await rpc(admin, 'campanha_devolver', { p_ids: (ultimas ?? []).filter(u => u.situacao === 'FALHOU').map(u => u.id) })
  }
  return 'seguir'
}

async function podeAbrirConversas(numero: NumeroDeWhatsApp): Promise<boolean | null> {
  const canal = await resolverCanal(numero.tenantId, 'whatsapp', { tipo: 'conversa', numeroId: numero.id, userId: null })
  return await (canal?.provider as WhatsAppProvider | undefined)?.podeAbrirConversas?.() ?? null
}

/** O que segura o envio agora, e até quando. */
async function motivoDeEspera(admin: Admin, rodada: Rodada): Promise<{ motivo: MotivoDaEspera; ate: Date } | null> {
  const agora = new Date()
  if (rodada.espera_motivo === 'velocidade' && rodada.espera_ate && new Date(rodada.espera_ate) > agora) return { motivo: 'velocidade', ate: new Date(rodada.espera_ate) }
  if (await redeEstaBloqueada(rodada.tenant_id) || !(await redeTemRecurso(rodada.tenant_id, 'campanhas'))) {
    return { motivo: 'rede_bloqueada', ate: new Date(agora.getTime() + 3_600_000) }
  }
  const { horaInicio, horaFim, maxPorDia } = rodada.config
  const fuso = await fusoDaRede(rodada.tenant_id)
  const abre = proximaAbertura(agora, horaInicio, horaFim, fuso)
  if (abre) return { motivo: 'horario', ate: abre }
  if (maxPorDia !== null && await enviadasHoje(admin, rodada.numero_id, agora, fuso) >= maxPorDia) {
    return { motivo: 'maximo_do_dia', ate: instanteNoFuso(dayKeyTZ(addDaysTZ(agora, 1, fuso), fuso), horaInicio, fuso) }
  }
  return null
}

/** O que as campanhas mandaram hoje por este número, somadas. */
export async function enviadasHoje(admin: Admin, numeroId: string, agora: Date, fuso: string): Promise<number> {
  const { count, error } = await admin.from('messages').select('id', { count: 'exact', head: true })
    .eq('whatsapp_number_id', numeroId).not('campanha_destinatario_id', 'is', null).neq('status', 'failed')
    .gte('created_at', startOfDayTZ(agora, fuso).toISOString())
  if (error) throw new Error(`contar as de hoje: ${error.message}`)
  return count ?? 0
}
