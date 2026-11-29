import { fusoValido } from '@/lib/unidades/fuso'
import { relogioSeOutro } from '@/lib/unidades/hora-da-unidade'

/**
 * Os textos do cadastro da cliente — puros, para a tela e o teste dizerem o
 * mesmo (2026-10-30).
 */

/**
 * O aviso depois de criar o acesso ao app (J-22). O login NOVO tem a senha
 * inicial = o CPF; a conta que ela já tinha (outra clínica, o mesmo e-mail e
 * CPF — `login_de_cliente_para_ligar`) ganha a ficha desta clínica, e a senha
 * continua a que ela já usa (CLAUDE.md §5). O aviso dizia sempre o primeiro.
 */
export function avisoDoAcessoCriado({ contaLigada, email, documento, emailParaCriarSenha }: {
  contaLigada: boolean; email: string
  /**
   * O documento que virou a senha inicial (decisão 1 do Heitor, 2026-11-05):
   * sem CPF, o número do passaporte ou do RNE da ficha. Sem ele, o CPF.
   */
  documento?: { tipo: 'CPF' | 'PASSAPORTE' | 'RNE'; numero: string } | null
  /**
   * O documento foi recusado como senha pelo sistema de login (decisão do
   * Heitor, 24/11, R1 da 27ª — "E-mail para criar a senha"): a cliente cria a
   * senha pelo e-mail, e o aviso diz isso — sem senha nenhuma.
   */
  emailParaCriarSenha?: 'enviado' | 'falhou'
}): { titulo: string; descricao: string } {
  const login = email.trim() ? ` (${email.trim().toLowerCase()})` : ''
  if (!contaLigada && emailParaCriarSenha) {
    const doc = !documento || documento.tipo === 'CPF' ? 'o CPF' : `o número do ${documento.tipo === 'RNE' ? 'RNE' : 'passaporte'}`
    const porque = `O sistema de login não aceitou ${doc} como senha (curto ou fácil de adivinhar)`
    return {
      titulo: 'Acesso ao app criado',
      descricao: emailParaCriarSenha === 'enviado'
        ? `O login é o e-mail${login}. ${porque}: enviamos para esse e-mail o link para criar a senha.`
        : `O login é o e-mail${login}. ${porque}, e o e-mail para criar a senha não saiu agora: na entrada do app, “Esqueci a senha”, com esse e-mail, manda o link de novo.`,
    }
  }
  // O passaporte e o RNE se digitam como estão na ficha, em maiúsculas: a
  // senha diferencia, e a recepção dita o número.
  const senha = documento && documento.tipo !== 'CPF'
    ? `o número do ${documento.tipo === 'RNE' ? 'RNE' : 'passaporte'}, ${documento.numero} (em maiúsculas)`
    : 'o CPF'
  // Neutro (A20 da 6ª simulação: dizia "a cliente" e "Ela" para o Bruno): o
  // que a CLÍNICA diz não decide pelo sexo da ficha.
  return contaLigada
    ? {
        titulo: 'Ficha ligada à conta que já existe',
        descricao: `Este e-mail já usa o app em outra rede: o login continua o e-mail${login}, e a senha continua a mesma. Esta rede passa a aparecer no app.`,
      }
    : {
        titulo: 'Acesso ao app criado',
        descricao: `O login é o e-mail${login} e a senha inicial é ${senha}, trocada no primeiro acesso.`,
      }
}

/** Por que a ficha "já existe" — a pergunta da tela e o rodapé dizem o mesmo (D5 da 14ª). */
export const POR_QUE_JA_EXISTE = {
  CPF: 'com este CPF', TELEFONE: 'com este telefone', NOME_E_NASCIMENTO: 'com este nome e esta data de nascimento',
} as const

/**
 * Onde a pergunta aparece no formulário (D5 da 14ª): a do telefone, logo
 * abaixo do telefone e do e-mail; a do CPF e a do nome com o nascimento, logo
 * abaixo do documento e do nascimento — junto do campo que a causou.
 */
export function perguntaJuntoDoDocumento(motivo: keyof typeof POR_QUE_JA_EXISTE | undefined): boolean {
  return motivo === 'CPF' || motivo === 'NOME_E_NASCIMENTO'
}
const ONDE = 'logo abaixo do telefone e do e-mail'
const ONDE_DO_MOTIVO = { CPF: 'logo abaixo do CPF', NOME_E_NASCIMENTO: 'logo abaixo da data de nascimento', TELEFONE: ONDE } as const

/**
 * "Cadastrar" com uma pergunta do telefone sem resposta (A22 da 7ª simulação,
 * 2026-11-05): o clique não fazia nada nem dizia por quê. A frase vai junto do
 * botão e diz qual pergunta responder e onde ela está.
 *
 * Repete a pergunta da TELA (D5 da 14ª, F73; princípio 3): os botões com o
 * nome que eles têm, e só os que aparecem — pelo CPF não há "Cadastrar mesmo
 * assim" (o CPF é único na clínica), e o rodapé mandava clicar nele.
 */
export function oQueFaltaResponder(p: {
  tipo: 'lead' | 'jaExiste' | 'arquivada'; nome: string; ehLead?: boolean
  motivo?: keyof typeof POR_QUE_JA_EXISTE; podeCadastrarMesmoAssim?: boolean
}): string {
  if (p.tipo === 'lead') {
    return `Responda antes de cadastrar: é a mesma pessoa do contato ${p.nome}? (“Sim, é a mesma pessoa” ou “Não, é outra pessoa”, ${ONDE})`
  }
  if (p.tipo === 'jaExiste') {
    const porQue = p.motivo ? ` ${POR_QUE_JA_EXISTE[p.motivo]}` : ''
    const onde = p.motivo ? ONDE_DO_MOTIVO[p.motivo] : ONDE
    const unificar = `“Unificar com a ficha de ${p.nome}”`
    return p.podeCadastrarMesmoAssim === false
      ? `Responda antes de cadastrar: já existe a ficha de ${p.nome}${porQue}, e o CPF é único na rede — ${unificar}, ${onde}, ou corrija o CPF.`
      : `Responda antes de cadastrar: já existe a ficha de ${p.nome}${porQue} — é outra pessoa (“Cadastrar mesmo assim”) ou é ela (${unificar})? A pergunta está ${onde}.`
  }
  return `Responda antes de cadastrar: o telefone é da ficha arquivada de ${p.nome} — é ela (“Reativar a ficha de ${p.nome}”) ou “É outra pessoa”? A pergunta está ${ONDE}.`
}

/**
 * A11 da 45ª (princípio 7): a ficha que já existe se perguntava três vezes — a
 * caixa, os botões e o rodapé repetindo a pergunta inteira. A pergunta fica
 * UMA, na caixa, com os dois botões; o rodapé do "Cadastrar" só aponta onde
 * ela está.
 */
export function ondeEstaAPerguntaDaFicha(nome: string, motivo?: keyof typeof POR_QUE_JA_EXISTE): string {
  return `Responda antes de cadastrar: a pergunta sobre a ficha de ${nome} está ${motivo ? ONDE_DO_MOTIVO[motivo] : ONDE}.`
}

/**
 * O aviso no topo do cadastro (J-24). A cliente é da REDE (H5; H16 e CL3 do
 * Bloco Tags, 2026-11-14): a lista de Clientes de toda unidade a mostra, e
 * qualquer unidade a atende. O cadastro não pergunta nem mostra unidade
 * nenhuma (auditoria das regras, 18/11). Numa rede de uma unidade só não há
 * outra (D-19): nada a dizer.
 */
export function avisoDaFichaDaRede(variasUnidades: boolean): string | null {
  return variasUnidades
    ? 'A cliente é da rede: aparece na lista de Clientes de todas as unidades, e qualquer uma a atende.'
    : null
}

/**
 * O que arquivar diz dos agendamentos que ela ainda tem (A19 da 5ª
 * simulação): arquivar não os cancela, e a confirmação não os citava — o
 * horário continuava "Agendado" na agenda. Só os MARCADOS (agendado ou
 * confirmado) daqui para a frente; o próximo com dia e hora em Brasília.
 */
export function avisoDosAgendamentosAoArquivar(
  agendamentos: { scheduledAt: string; status: string; fuso?: string | null }[], agora: Date = new Date(), fuso = 'America/Sao_Paulo',
): string | null {
  const marcados = agendamentos
    .filter(a => (a.status === 'SCHEDULED' || a.status === 'CONFIRMED') && new Date(a.scheduledAt) >= agora)
    .sort((a, b) => a.scheduledAt.localeCompare(b.scheduledAt))
  if (!marcados.length) return null
  // D3 da 30ª (FU-02): no relógio da unidade do agendamento, e o relógio quando não é o da tela.
  const doAgendamento = marcados[0]!.fuso ? fusoValido(marcados[0]!.fuso) : fuso
  const relogio = relogioSeOutro(doAgendamento, fuso)
  const quando = new Intl.DateTimeFormat('pt-BR', {
    timeZone: doAgendamento, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
  }).format(new Date(marcados[0]!.scheduledAt)).replace(', ', ' às ') + (relogio ? `, ${relogio}` : '')
  const n = marcados.length
  return n === 1
    ? `Ela tem 1 agendamento marcado (${quando}), que continua na agenda: arquivar não o cancela. Se ela não vem mais, cancele na agenda.`
    : `Ela tem ${n} agendamentos marcados (o próximo em ${quando}), que continuam na agenda: arquivar não os cancela. Se ela não vem mais, cancele na agenda.`
}

const semCaixaNemAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim().toLowerCase()

/**
 * O que o "Sim, é a mesma pessoa" faz com o CONTATO do CRM (A15 da 17ª
 * simulação; princípio 3): ele passa a ter o nome da ficha (A25 da 15ª) e o
 * e-mail dela, quando ela tem — e a pergunta diz antes. Nulo quando nada muda.
 */
export function textoDoSimDaPessoa(p: { contato: string; nome: string; email: string }): string | null {
  const nome = p.nome.replace(/\s+/g, ' ').trim()
  const email = p.email.trim()
  const trocaONome = !!nome && semCaixaNemAcento(nome) !== semCaixaNemAcento(p.contato)
  if (trocaONome) return `O contato ${p.contato} passa a se chamar ${nome}${email ? `, com o e-mail ${email}` : ''}.`
  return email ? `O contato ${p.contato} passa a ter o e-mail ${email}.` : null
}
