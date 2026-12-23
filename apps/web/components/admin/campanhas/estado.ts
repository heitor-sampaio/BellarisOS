import { padroesDoWhatsapp, recusaDaConfig } from '@/lib/campanhas/recusas'
import type { ConfigDoWhatsapp, ModeloDaCampanha } from '@/lib/campanhas/tipos'
import type { OpcoesDoWhatsapp, TemplateParaEscolher } from '@/lib/campanhas/opcoes'

/** O WhatsApp da campanha como a tela o edita: os números são texto até salvar. */
export interface EstadoDoWhatsapp {
  numeroId: string
  tipo: 'texto' | 'modelo'
  texto: string; imagem: string | null
  modelo: ModeloDaCampanha
  /** O template de quem está fora da janela; nulo = não enviar. */
  fora: ModeloDaCampanha | null
  variavel: boolean; min: string; max: string; fixo: string
  horaInicio: string; horaFim: string; maxPorDia: string
  quemRecebe: ConfigDoWhatsapp['quemRecebe']
  /** O que a pessoa mudou: trocar de número não desfaz. */
  tocados: readonly ('ritmo' | 'maximo')[]
}
const VAZIO: ModeloDaCampanha = { templateId: '', valores: {}, imagem: null }

/** O ritmo e o máximo que combinam com a conexão do número. */
function padroes(oficial: boolean): Pick<EstadoDoWhatsapp, 'variavel' | 'min' | 'max' | 'fixo' | 'maxPorDia'> {
  const p = padroesDoWhatsapp(oficial)
  return { variavel: !oficial, min: '30', max: '60', fixo: oficial ? '5' : '45', maxPorDia: p.maxPorDia === null ? '' : String(p.maxPorDia) }
}

export function estadoInicial(o: OpcoesDoWhatsapp, c?: ConfigDoWhatsapp | null): EstadoDoWhatsapp {
  const numero = o.numeros.find(n => n.id === c?.numeroId) ?? (c ? undefined : o.numeros.find(n => n.padrao) ?? o.numeros[0])
  const base = padroes(!!numero?.oficial)
  const p = padroesDoWhatsapp(!!numero?.oficial)
  const novo: EstadoDoWhatsapp = { ...base, numeroId: numero?.id ?? '', tipo: 'texto', texto: '', imagem: null, modelo: VAZIO, fora: null,
    horaInicio: p.horaInicio, horaFim: p.horaFim, quemRecebe: 'nao_saiu', tocados: [] }
  if (!c) return novo
  const variavel = c.intervaloMin !== c.intervaloMax
  return { ...novo,
    ...(c.mensagem.tipo === 'texto'
      ? { tipo: 'texto' as const, texto: c.mensagem.texto, imagem: c.mensagem.imagem, fora: c.mensagem.foraDaJanela }
      : { tipo: 'modelo' as const, modelo: c.mensagem.modelo }),
    variavel, ...(variavel ? { min: String(c.intervaloMin), max: String(c.intervaloMax) } : { fixo: String(c.intervaloMin) }),
    horaInicio: c.horaInicio, horaFim: c.horaFim, maxPorDia: c.maxPorDia === null ? '' : String(c.maxPorDia),
    quemRecebe: c.quemRecebe, tocados: ['ritmo', 'maximo'] }
}

/** Trocar de número traz os padrões da conexão, menos no que a pessoa mexeu; o template que não sai por ele cai. */
export function trocarNumero(e: EstadoDoWhatsapp, o: OpcoesDoWhatsapp, numeroId: string): EstadoDoWhatsapp {
  const oficial = !!o.numeros.find(n => n.id === numeroId)?.oficial
  const p = padroes(oficial)
  const sai = (m: ModeloDaCampanha) => templatesDoNumero(o, numeroId).some(t => t.id === m.templateId) ? m : VAZIO
  return { ...e, numeroId, modelo: sai(e.modelo), fora: e.fora && oficial ? sai(e.fora) : null,
    ...(!e.tocados.includes('ritmo') && { variavel: p.variavel, min: p.min, max: p.max, fixo: p.fixo }),
    ...(!e.tocados.includes('maximo') && { maxPorDia: p.maxPorDia }) }
}

export function templatesDoNumero(o: OpcoesDoWhatsapp, numeroId: string): TemplateParaEscolher[] {
  const oficial = !!o.numeros.find(n => n.id === numeroId)?.oficial
  return oficial ? o.templates.filter(t => t.numeros.includes(numeroId)) : o.templates
}

const inteiro = (v: string) => /^\d+$/.test(v.trim()) ? Number(v) : NaN

export function paraConfig(e: EstadoDoWhatsapp): ConfigDoWhatsapp {
  return {
    numeroId: e.numeroId,
    mensagem: e.tipo === 'texto' ? { tipo: 'texto', texto: e.texto, imagem: e.imagem, foraDaJanela: e.fora } : { tipo: 'modelo', modelo: e.modelo },
    intervaloMin: inteiro(e.variavel ? e.min : e.fixo), intervaloMax: inteiro(e.variavel ? e.max : e.fixo),
    horaInicio: e.horaInicio, horaFim: e.horaFim, maxPorDia: e.maxPorDia.trim() ? inteiro(e.maxPorDia) : null, quemRecebe: e.quemRecebe,
  }
}

/** O que falta para seguir; o servidor confere de novo ao salvar. */
export function faltaNoWhatsapp(e: EstadoDoWhatsapp, o: OpcoesDoWhatsapp): string | null {
  const c = paraConfig(e)
  const oficial = !!o.numeros.find(n => n.id === e.numeroId)?.oficial
  const falta = recusaDaConfig(c, oficial)
  if (falta) return falta
  const m = e.tipo === 'modelo' ? e.modelo : oficial ? e.fora : null
  if (!m) return null
  const t = o.templates.find(x => x.id === m.templateId)
  if (!t) return 'Escolha o template.'
  if (t.temImagem && !m.imagem && !t.imagemUrl) return 'Escolha a imagem deste template.'
  const vazias = t.variaveis.filter(v => !m.valores[v]?.trim())
  return vazias.length ? `Preencha: ${vazias.map(v => `{{${v}}}`).join(', ')}` : null
}
