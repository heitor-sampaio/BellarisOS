import { diaNoFuso, diasDoTeste, textoDoFimDoTeste } from '@estetica-os/nucleo/lib/redes/dias-do-teste'

/**
 * Os motivos de cada rede no Início (o Heitor, 28/12/2026); `lib/inicio/atencao.ts` os agrupa: o contato combinado,
 * o teste acabando, o atraso, a suspensa, a desligada e o WhatsApp oficial parado, com o motivo em cada linha.
 */
export interface RedeDaLista {
  id: string; name: string; is_active: boolean; plan_status: string | null
  trial_ends_at: string | null; em_atraso_desde: string | null
}
export interface ContatoCombinado { tenant_id: string; proximo_contato: string | null; created_at: string }
/** Um número oficial que não está enviando (`whatsapp_saude`, que o app da rede grava). */
export interface WhatsappParado { tenant_id: string; motivos: { curto: string }[] }
/** Uma fatura que não foi removida: sem nenhuma, a rede em atraso é só o teste que acabou. */
export interface FaturaDaRede { tenant_id: string; situacao: string }
export type TipoDoMotivo = 'contato' | 'teste-acabando' | 'teste-acabou' | 'fatura' | 'atraso' | 'desligada' | 'whatsapp'
export type TomDoMotivo = 'perigo' | 'aviso' | 'neutro'
export interface LinhaDeTrabalho { id: string; nome: string; motivos: { tipo: TipoDoMotivo; dia: string; texto: string; tom: TomDoMotivo }[] }

const DIAS_DE_AVISO = 7
const diaBR = (dia: string) => dia.slice(0, 10).split('-').reverse().join('/')

/** `ordem` = [o tipo do motivo, o dia dentro dele]: menor primeiro. */
type Motivo = { tipo: TipoDoMotivo; ordem: [number, string]; texto: string; tom: TomDoMotivo }

function motivosDe(r: RedeDaLista, contato: string | null, parado: string | undefined, faturas: string[], agora: Date): Motivo[] {
  const hoje = diaNoFuso(agora)
  const motivos: Motivo[] = []
  if (contato && contato <= hoje) motivos.push({
    tipo: 'contato', ordem: [0, contato], tom: contato < hoje ? 'perigo' : 'aviso',
    texto: contato < hoje ? `Contato atrasado, era para ${diaBR(contato)}` : 'Contato combinado para hoje',
  })
  const desde = r.em_atraso_desde ? `m atraso desde ${diaBR(r.em_atraso_desde)}` : null
  const cobranca = faturas.includes('OVERDUE') ? 'fatura' : 'atraso'
  if (!r.is_active) motivos.push({ tipo: 'desligada', ordem: [4, ''], tom: 'neutro', texto: 'Desligada à mão' })
  else if (r.plan_status === 'trial' && r.trial_ends_at) {
    const fim = diaNoFuso(r.trial_ends_at)
    const faltam = diasDoTeste(r.trial_ends_at, agora)
    if (faltam === null || faltam <= DIAS_DE_AVISO) motivos.push({
      tipo: faltam === null ? 'teste-acabou' : 'teste-acabando', ordem: [1, fim], tom: faltam === null ? 'perigo' : 'aviso',
      texto: faltam === null ? `Teste terminou em ${diaBR(fim)}` : `Teste ${textoDoFimDoTeste(faltam)}`,
    })
  } else if ((r.plan_status === 'past_due' || r.plan_status === 'suspended') && r.trial_ends_at && faturas.length === 0) {
    const fim = diaNoFuso(r.trial_ends_at)
    motivos.push({
      tipo: 'teste-acabou', ordem: [1, fim], tom: 'perigo',
      texto: `Teste terminou em ${diaBR(fim)}${r.plan_status === 'suspended' ? ', suspensa' : ''}`,
    })
  } else if (r.plan_status === 'past_due') motivos.push({
    tipo: cobranca, ordem: [2, r.em_atraso_desde ?? ''], tom: 'perigo', texto: desde ? `E${desde}` : 'Em atraso',
  })
  else if (r.plan_status === 'suspended') motivos.push({
    tipo: cobranca, ordem: [3, r.em_atraso_desde ?? ''], tom: 'perigo', texto: desde ? `Suspensa, e${desde}` : 'Suspensa',
  })
  if (parado !== undefined && r.is_active && r.plan_status !== 'suspended' && r.plan_status !== 'canceled') motivos.push({
    tipo: 'whatsapp', ordem: [5, ''], tom: 'aviso', texto: `WhatsApp oficial parado${parado && `: ${parado}`}`,
  })
  return motivos
}

export function listaDeTrabalho(redes: RedeDaLista[], contatos: ContatoCombinado[], agora: Date, parados: WhatsappParado[] = [], faturas: FaturaDaRede[] = []): LinhaDeTrabalho[] {
  // Vale o próximo contato da anotação mais nova (a regra da aba Em teste).
  const maisNova = new Map<string, ContatoCombinado>()
  for (const c of contatos) {
    const antes = maisNova.get(c.tenant_id)
    if (!antes || c.created_at > antes.created_at) maisNova.set(c.tenant_id, c)
  }
  const faturasDe = new Map<string, string[]>()
  for (const f of faturas) faturasDe.set(f.tenant_id, [...(faturasDe.get(f.tenant_id) ?? []), f.situacao])
  const daRede = (id: string) => {
    const dela = parados.filter(p => p.tenant_id === id)
    return dela.length ? [...new Set(dela.flatMap(p => p.motivos.map(m => m.curto)))].join(', ') : undefined
  }
  return redes
    .map(r => ({ r, motivos: motivosDe(r, maisNova.get(r.id)?.proximo_contato ?? null, daRede(r.id), faturasDe.get(r.id) ?? [], agora) }))
    .filter(l => l.motivos.length > 0)
    .sort((a, b) => {
      const [ta, da] = a.motivos[0]!.ordem
      const [tb, db] = b.motivos[0]!.ordem
      return ta - tb || da.localeCompare(db) || a.r.name.localeCompare(b.r.name, 'pt-BR')
    })
    .map(({ r, motivos }) => ({ id: r.id, nome: r.name, motivos: motivos.map(({ tipo, ordem, texto, tom }) => ({ tipo, dia: ordem[1], texto, tom })) }))
}
