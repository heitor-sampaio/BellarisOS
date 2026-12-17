import { formatBRL, formatDate, formatTime, maskCPF, maskCNPJ, maskPhone } from '@estetica-os/utils'
import { ehMenorDeIdade } from '@/lib/clients/menor'

/**
 * Os dados do banco → o valor de cada variável do documento, já formatado.
 *
 * Puro de propósito: é aqui que CPF ganha pontos, telefone ganha parênteses e
 * a data sai por extenso — e é o que o teste de unidade prende. Buscar os
 * dados é de `contexto.ts`.
 *
 * Dado que falta vira null, nunca "" nem "—": é o null que faz o documento
 * ficar INCOMPLETO em vez de sair assinado com um buraco.
 */

const FUSO = 'America/Sao_Paulo'

export interface DadosDoDocumento {
  agora:   Date
  /** O fuso da unidade do documento (F62): a data de hoje e a hora do agendamento saem nele. Sem ele, o de Brasília. */
  fuso?:   string
  cliente: {
    name: string | null; document: string | null; birth_date: string | null
    phone: string | null; email: string | null
    zip_code: string | null; address: string | null; address_number: string | null
    address_complement: string | null; neighborhood: string | null
    city: string | null; state: string | null
    /** Quem não tem CPF: PASSAPORTE ou RNE, e o número (D-11; cli-09 no documento). */
    documento_tipo?: string | null; documento_numero?: string | null
    /** O sexo da ficha (F, M, O ou vazio): a concordância do texto do modelo (A50). */
    gender?: string | null
    /** O responsável legal da menor (decisão 2 do Heitor, 2026-11-05). */
    responsavel_nome?: string | null; responsavel_cpf?: string | null
    responsavel_parentesco?: string | null; responsavel_telefone?: string | null
  }
  rede:     { name: string | null; document: string | null; phone: string | null; email: string | null }
  unidade:  { name: string | null; document: string | null; address: string | null; city: string | null; state: string | null; phone: string | null } | null
  procedimento: { name: string | null } | null
  agendamento:  { scheduled_at: string | null; price: number | null; profissional: string | null } | null
  /** A profissional que atende: a do agendamento ou, no termo do plano, a do plano (A5 da 11ª). */
  profissional?: string | null
  /** O registro no conselho dela (A13 da 12ª), do cadastro da Equipe. */
  profissionalRegistro?: string | null
  /** Documento do fechamento do plano. */
  plano?:       { itens: { nome: string; sessoes: number; valor: number }[]; total: number; sessoes: number } | null
  /**
   * Documento da venda de um pacote (PC2, Bloco Documentos leva 2): o pacote
   * VENDIDO — o nome, os procedimentos com as sessões de cada um, o total de
   * sessões, a validade já por extenso (`validadeDoPacote`) e o valor.
   */
  pacote?:      { nome: string; itens: { nome: string; sessoes: number }[]; sessoes: number; validade: string; total: number } | null
  /** Termo do plano: os procedimentos do plano que usam este termo. */
  procedimentosDoTermo?: string[] | null
  /** As variáveis `pagamento.*`, já montadas (lib/checkout/pagamento.ts). */
  pagamento?:   Record<string, string | null> | null
}

const vazio = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null)
const digitos = (s: string | null | undefined) => (s ?? '').replace(/\D/g, '')

export function formatarDocumento(doc: string | null | undefined): string | null {
  const d = digitos(doc)
  if (d.length === 11) return maskCPF(d)
  if (d.length === 14) return maskCNPJ(d)
  return vazio(doc)
}

const ROTULO_DO_DOCUMENTO: Record<string, string> = { PASSAPORTE: 'Passaporte', RNE: 'RNE' }

/**
 * O documento de quem não tem CPF, com o tipo na frente: "Passaporte
 * AB123456" (cli-09, revisão do Heitor de 2026-11-02: o contrato saía sem
 * documento da cliente estrangeira).
 */
export function documentoSemCpf(tipo: string | null | undefined, numero: string | null | undefined): string | null {
  const n = vazio(numero)
  return n && tipo && ROTULO_DO_DOCUMENTO[tipo] ? `${ROTULO_DO_DOCUMENTO[tipo]} ${n}` : null
}

/** O telefone guardado com DDI (55…) ou sem — sai sempre no formato nacional. */
export function formatarTelefone(tel: string | null | undefined): string | null {
  let d = digitos(tel)
  if (!d) return null
  if ((d.length === 12 || d.length === 13) && d.startsWith('55')) d = d.slice(2)
  return d.length === 10 || d.length === 11 ? maskPhone(d) : vazio(tel)
}

export function formatarCep(cep: string | null | undefined): string | null {
  const d = digitos(cep)
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : vazio(cep)
}

/** `2026-03-14` → `14/03/1990`, sem passar por Date (que puxaria o fuso). */
export function formatarDataCivil(data: string | null | undefined): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(data ?? '')
  return m ? `${m[3]}/${m[2]}/${m[1]}` : null
}

export function dataPorExtenso(d: Date, fuso: string = FUSO): string {
  return new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: fuso }).format(d)
}

/** A linha do endereço: rua, número e bairro. Sem a rua não há endereço. */
export function linhaDoEndereco(c: DadosDoDocumento['cliente']): string | null {
  const rua = vazio(c.address)
  if (!rua) return null
  const numero = vazio(c.address_number)
  const bairro = vazio(c.neighborhood)
  return `${rua}${numero ? `, ${numero}` : ''}${bairro ? ` — ${bairro}` : ''}`
}

/**
 * A validade do pacote vendido: "180 dias, até 13/05/2027" — o último dia no
 * fuso da unidade. Nunca vazia (a lição do D6 da 12ª, "Validade: ."): o
 * pacote sem validade (PC3) diz "sem prazo de validade".
 */
export function validadeDoPacote(dias: number | null, expiraEm: string | null, fuso: string = FUSO): string {
  if (!dias || !expiraEm) return 'sem prazo de validade'
  return `${dias} ${dias === 1 ? 'dia' : 'dias'}, até ${formatDate(expiraEm, fuso)}`
}

/**
 * O documento da cliente no termo e no contrato: `cliente.cpf` e
 * `cliente.documento`. Da menor com o responsável e o CPF dele no cadastro, o
 * CPF do RESPONSÁVEL (o Heitor, 17/12, fora da lista: "Corrigir" — o termo da
 * menor travava até a ficha ter o CPF dela, mesmo com o do responsável; quem
 * assina é ele, `quemAssina`). Senão, o dela: o CPF ou, sem CPF, o passaporte
 * (ou o RNE) com o tipo (cli-09). Nulo: nenhum.
 */
export function documentoDaCliente(
  c: Pick<DadosDoDocumento['cliente'], 'document' | 'documento_tipo' | 'documento_numero' | 'birth_date' | 'responsavel_nome' | 'responsavel_cpf'>,
  agora: Date,
): { cpf: string | null; comOTipo: string | null } {
  const doResponsavel = vazio(c.responsavel_nome) && ehMenorDeIdade(c.birth_date, agora) ? formatarDocumento(c.responsavel_cpf) : null
  const cpf = doResponsavel ?? formatarDocumento(c.document)
  const estrangeiro = documentoSemCpf(c.documento_tipo, c.documento_numero)
  return { cpf: cpf ?? estrangeiro, comOTipo: cpf ? `CPF ${cpf}` : estrangeiro }
}

const sessoesPorExtenso = (n: number) => `${n} ${n === 1 ? 'sessão' : 'sessões'}`

export function valoresDoDocumento(d: DadosDoDocumento): Record<string, string | null> {
  const c = d.cliente
  const a = d.agendamento
  const documento = documentoDaCliente(c, d.agora)
  return {
    'data.hoje':           dataPorExtenso(d.agora, d.fuso),
    'data.hoje_curta':     formatDate(d.agora, d.fuso),

    'cliente.nome':        vazio(c.name),
    // Sem CPF, o passaporte (ou o RNE), com o tipo: o contrato não sai sem
    // documento da cliente (cli-09). `cliente.documento` diz sempre o tipo.
    // Da menor com responsável, o CPF dele (o Heitor, 17/12, fora da lista).
    'cliente.cpf':         documento.cpf,
    'cliente.documento':   documento.comOTipo,
    'cliente.nascimento':  formatarDataCivil(c.birth_date),
    'cliente.telefone':    formatarTelefone(c.phone),
    'cliente.email':       vazio(c.email),
    'cliente.endereco':    linhaDoEndereco(c),
    'cliente.complemento': vazio(c.address_complement),
    'cliente.cidade':      vazio(c.city),
    'cliente.uf':          vazio(c.state)?.toUpperCase() ?? null,
    'cliente.cep':         formatarCep(c.zip_code),

    'responsavel.nome':       vazio(c.responsavel_nome),
    'responsavel.cpf':        formatarDocumento(c.responsavel_cpf),
    'responsavel.parentesco': vazio(c.responsavel_parentesco),
    'responsavel.telefone':   formatarTelefone(c.responsavel_telefone),

    'rede.nome':           vazio(d.rede.name),
    'rede.documento':      formatarDocumento(d.rede.document),
    'rede.telefone':       formatarTelefone(d.rede.phone),
    'rede.email':          vazio(d.rede.email),

    'unidade.nome':        vazio(d.unidade?.name),
    'unidade.cnpj':        formatarDocumento(d.unidade?.document),
    'unidade.endereco':    vazio(d.unidade?.address),
    'unidade.cidade':      vazio(d.unidade?.city),
    'unidade.uf':          vazio(d.unidade?.state)?.toUpperCase() ?? null,
    'unidade.telefone':    formatarTelefone(d.unidade?.phone),

    'procedimento.nome':   d.procedimentosDoTermo?.length ? d.procedimentosDoTermo.join(', ') : vazio(d.procedimento?.name),
    'procedimento.valor':  a?.price != null ? formatBRL(Number(a.price)) : null,
    'agendamento.data':    a?.scheduled_at ? formatDate(a.scheduled_at, d.fuso) : null,
    'agendamento.hora':    a?.scheduled_at ? formatTime(a.scheduled_at, d.fuso) : null,
    'profissional.nome':   vazio(a?.profissional ?? d.profissional),
    'profissional.registro': vazio(d.profissionalRegistro),

    'procedimentos.lista': d.plano?.itens.length
      ? d.plano.itens.map(i => `${i.nome} — ${i.sessoes} ${i.sessoes === 1 ? 'sessão' : 'sessões'} — ${formatBRL(i.valor)}`).join('\n')
      : null,
    'plano.total':         d.plano ? formatBRL(d.plano.total) : null,
    'plano.sessoes':       d.plano ? String(d.plano.sessoes) : null,

    'pacote.nome':          vazio(d.pacote?.nome),
    'pacote.procedimentos': d.pacote?.itens.length
      ? d.pacote.itens.map(i => `${i.nome} — ${sessoesPorExtenso(i.sessoes)}`).join('; ')
      : null,
    'pacote.sessoes':       d.pacote ? String(d.pacote.sessoes) : null,
    'pacote.validade':      d.pacote?.validade ?? null,
    'pacote.total':         d.pacote ? formatBRL(d.pacote.total) : null,
    ...(d.pagamento ?? {}),
  }
}
