import { diaNoFuso, diasEntreDias, textoDoFimDoTeste } from '../redes/dias-do-teste'
import { TOTAL_DE_EMAILS } from '../redes/emails-do-teste'
import { nomeParaSaudar } from '../nome-para-saudar'
import { paginaDoEmail } from './html'
import { emTexto, preencher, type Valores } from './marcacoes'

/**
 * Os sete e-mails do teste grátis (o Heitor, 27/12/2026: "Cada dia explicando e
 * mostrando em detalhes uma das principais funcionalidades"). Quem lê é a
 * clínica: aqui se fala "clínica", como no site. As telas são da clínica de
 * demonstração (`public/emails/`).
 */
export type DadosDoEmail = {
  nome: string | null
  temUnidade: boolean
  fimDoTeste: string
  agora: Date
  /** A origem do app (`CLINICA_URL`), sem barra no fim. */
  base: string
  /** O link de sair da lista, já assinado. */
  sair: string
}
export type EmailPronto = { assunto: string; html: string; texto: string }

type Foto = { arquivo: string; alt: string }
/** O que se edita no Sistema: o assunto e o HTML inteiro, com as marcações. */
export type ModeloDoEmail = { assunto: string; html: string }

export type ConteudoDoEmail = {
  assunto: string
  abertura: string
  tela: Foto
  passos: { titulo: string; lista: [string, string][] }
  detalhe: { titulo: string; texto: string; foto: Foto }
  /** Com a unidade criada: o convite, o botão e a tela que ele abre. */
  convite: string
  botao: string
  destino: string
  /** Sem a unidade: o que falta para a tela do dia abrir. */
  falta: string
}

const ORIGINAIS: Record<number, ConteudoDoEmail> = {
  1: {
    assunto: 'O dia da clínica numa tela só',
    abertura: 'Na agenda, cada profissional tem a sua coluna, e cada horário mostra a cliente, o procedimento e a sala.',
    tela: { arquivo: '1-agenda.jpg', alt: 'A agenda do dia, com uma coluna para cada profissional' },
    passos: { titulo: 'Como marcar um horário', lista: [
      ['Clique em Agendar', 'Escolha a cliente. Se for a primeira vez dela, o cadastro se faz ali mesmo.'],
      ['Escolha o procedimento e quem atende', 'A sala entra junto, se a clínica usar.'],
      ['Marque o dia e a hora', 'O horário aparece na coluna de quem vai atender.'],
    ] },
    detalhe: { titulo: 'A cor diz em que pé está', texto: 'Verde já confirmou, rosé está em atendimento e cinza terminou. O contorno tracejado é de quem ainda falta confirmar.',
      foto: { arquivo: '1-cores.jpg', alt: 'Horários confirmados, em atendimento e concluídos' } },
    convite: 'Para o primeiro horário, cadastre um procedimento e marque quem atende, na Equipe. Depois é só clicar em Agendar.',
    botao: 'Abrir a agenda', destino: '/admin/agenda',
    falta: 'Para a agenda abrir, falta criar a unidade da clínica: o nome e o horário de funcionamento.',
  },
  2: {
    assunto: 'O WhatsApp da equipe num lugar só',
    abertura: 'No Inbox, todo mundo responde pelo mesmo número da clínica, cada um com o seu acesso. Ele conta quem está sem resposta e mostra há quanto tempo cada pessoa espera.',
    tela: { arquivo: '2-conversas.jpg', alt: 'O Inbox, com a lista de conversas e uma conversa aberta' },
    passos: { titulo: 'Como conectar o seu número', lista: [
      ['Abra Integrações', 'Fica em Configurações. Escolha o WhatsApp Web.'],
      ['Leia o QR code com o celular da clínica', 'É o mesmo gesto do WhatsApp Web, e o celular continua funcionando.'],
      ['Responda pelo Inbox', 'As mensagens passam a aparecer ali, e cada resposta mostra quem da equipe escreveu.'],
    ] },
    detalhe: { titulo: 'Da conversa para a agenda', texto: 'Ao lado da conversa ficam os dados da cliente e os botões Vender e Agendar. O horário se marca sem trocar de tela.',
      foto: { arquivo: '2-contato.jpg', alt: 'Os dados da cliente ao lado da conversa, com Ver cliente, Vender e Agendar' } },
    convite: 'Conecte o número da clínica e responda a próxima mensagem pelo sistema.',
    botao: 'Conectar meu WhatsApp', destino: '/admin/settings?tab=integrations',
    falta: 'Antes de conectar o WhatsApp, falta criar a unidade da clínica.',
  },
  3: {
    assunto: 'Do atendimento ao prontuário, sem papel',
    abertura: 'O que se faz na sala fica registrado na hora: a ficha de saúde, a evolução, as fotos e, nos injetáveis, cada ponto com a dose.',
    tela: { arquivo: '3-injetaveis.jpg', alt: 'O mapa de injetáveis, com os pontos marcados no rosto e a dose de cada um' },
    passos: { titulo: 'Como atender pelo sistema', lista: [
      ['Abra o horário e inicie', 'No dia do horário, clique nele na agenda e em Check-in e iniciar.'],
      ['Registre enquanto atende', 'Escreva a evolução, anexe as fotos e marque os pontos no mapa.'],
      ['Clique em Finalizar atendimento', 'O registro vai para o prontuário da cliente, com a data e quem atendeu.'],
    ] },
    detalhe: { titulo: 'Tudo da cliente numa ficha só', texto: 'O histórico, o prontuário, os documentos e o financeiro ficam lado a lado. Na próxima visita, ninguém precisa perguntar o que foi feito.',
      foto: { arquivo: '3-ficha.jpg', alt: 'A ficha da cliente, com as abas de histórico, prontuário, financeiro e documentos' } },
    convite: 'Marque um horário para hoje e faça um atendimento de teste do começo ao fim.',
    botao: 'Abrir um atendimento', destino: '/admin/agenda',
    falta: 'O atendimento começa pela agenda, e para ela abrir falta criar a unidade da clínica.',
  },
  4: {
    assunto: 'Vendeu, recebeu, está no caixa',
    abertura: 'O PDV junta o que foi atendido e o que foi vendido. O que você recebe ali entra no financeiro sozinho.',
    tela: { arquivo: '4-pdv.jpg', alt: 'O PDV, com as comandas abertas e o valor de cada uma' },
    passos: { titulo: 'Como fazer uma venda', lista: [
      ['Clique em Nova venda', 'Escolha a cliente e o que ela leva: procedimento, pacote de sessões ou produto.'],
      ['Receba', 'Em dinheiro, Pix ou cartão, de uma vez ou em parcelas.'],
      ['Feche o dia', 'Confira o que entrou em cada forma de pagamento com o que está no caixa.'],
    ] },
    detalhe: { titulo: 'O caixa confere sem planilha', texto: 'O sistema mostra o total de cada forma de pagamento, você digita o que contou e ele aponta a diferença. A comissão de cada profissional também sai calculada, pela regra que você definir.',
      foto: { arquivo: '4-caixa.jpg', alt: 'O fechamento do dia, com o registrado e o conferido em cada forma de pagamento' } },
    convite: 'Faça uma venda de teste e veja o valor aparecer no fechamento do dia.',
    botao: 'Fazer uma venda', destino: '/admin/pdv?nova=1',
    falta: 'Para o PDV abrir, falta criar a unidade da clínica.',
  },
  5: {
    assunto: 'A mensagem certa, para o público certo',
    abertura: 'Você monta o grupo com as suas regras: quem fez um procedimento, quem faz aniversário no mês, quem não volta há um tempo.',
    tela: { arquivo: '5-publico.jpg', alt: 'Um público montado com regras de sexo e de procedimento já feito' },
    passos: { titulo: 'Do público à campanha', lista: [
      ['Crie o público', 'Dê um nome e escolha as regras. Dá para combinar quantas quiser.'],
      ['Escreva a campanha', 'A mensagem sai por WhatsApp, por aviso no celular ou pelos dois.'],
      ['Escolha quando enviar', 'Na hora ou numa data. A lista se refaz a cada envio, com quem atende às regras naquele dia.'],
    ] },
    detalhe: { titulo: 'Quem recebeu, quem leu, quem respondeu', texto: 'Cada campanha mostra o resultado e abre a conversa de quem respondeu. Para o que se repete, como a mensagem depois do atendimento, há automações prontas, que só funcionam quando você liga.',
      foto: { arquivo: '5-campanha.jpg', alt: 'O resultado de uma campanha, com enviadas, entregues, lidas e respondidas' } },
    convite: 'Comece por um grupo simples, como as aniversariantes do mês. Nada é enviado ao criar o público.',
    botao: 'Criar meu primeiro público', destino: '/admin/notificacoes/publicos/novo',
    falta: 'Antes de montar o primeiro público, falta criar a unidade da clínica.',
  },
  6: {
    assunto: 'O app da sua cliente',
    abertura: 'Sua cliente marca o horário, responde a ficha de saúde, assina documentos e vê o histórico e os pontos pelo celular.',
    tela: { arquivo: '6-app.jpg', alt: 'O app da cliente, com a tela inicial e a escolha do horário' },
    passos: { titulo: 'Como dar o acesso', lista: [
      ['Abra a ficha da cliente', 'Confira se o e-mail e o CPF dela estão preenchidos.'],
      ['Clique em Dar acesso ao app', 'Ela entra com o e-mail, e a primeira senha é o CPF. O app pede a troca no primeiro acesso.'],
      ['Escolha o que ela marca sozinha', 'No cadastro de cada procedimento, a opção é Permitir auto agendamento.'],
    ] },
    detalhe: { titulo: 'Pontos que trazem de volta', texto: 'Se a clínica usar a fidelidade, cada pagamento vira pontos, e a cliente troca pelo que você definir: um desconto ou um procedimento.',
      foto: { arquivo: '6-pontos.jpg', alt: 'Os pontos da cliente e as trocas disponíveis' } },
    convite: 'Comece com um cadastro seu, para ver o app como a cliente vê.',
    botao: 'Dar acesso a uma cliente', destino: '/admin/clients',
    falta: 'Para a cliente marcar horário, falta criar a unidade da clínica.',
  },
  7: {
    assunto: 'Peça ao Copilot',
    abertura: 'O Copilot é o assistente do BellarisOS. Você escreve o que precisa, e ele consulta a agenda, os números e as clientes por você.',
    tela: { arquivo: '7-na-tela.jpg', alt: 'O Copilot aberto ao lado da agenda' },
    passos: { titulo: 'Três pedidos para testar', lista: [
      ['“Quais são os horários livres amanhã?”', 'Ele olha a agenda e responde com os horários.'],
      ['“Agende a Mariana amanhã às 10h”', 'Ele mostra o que vai marcar e só grava depois que você confirma.'],
      ['“Quanto faturamos este mês?”', 'Ele responde com os números do seu relatório.'],
    ] },
    detalhe: { titulo: 'Fica no canto da tela', texto: 'Clique no botão Copilot e escreva como falaria com alguém da equipe. No teste ele já está liberado; depois, vem num plano que o inclua.',
      foto: { arquivo: '7-copilot.jpg', alt: 'Uma pergunta sobre horários livres e a resposta do Copilot' } },
    convite: 'Escolha um plano para continuar com o que já está cadastrado.',
    botao: 'Escolher meu plano', destino: '/admin/settings?tab=assinatura',
    falta: 'Ainda dá tempo de criar a unidade da clínica e testar. Depois dela, você escolhe o plano em Configurações.',
  },
}

/** Só palavra de letras: o cadastro é aberto, e um nome com link iria à caixa de outra pessoa. */
function nomeDeGente(nome: string | null): string {
  const primeiro = nomeParaSaudar(nome)
  return /^[\p{L}\p{M}'’-]{2,30}$/u.test(primeiro) ? primeiro : ''
}

/** "termina amanhã, 03/01/2027": o dia de Brasília, o mesmo da tela de Assinatura. */
function fimDoTeste(fim: string, agora: Date): string {
  const ultimo = diaNoFuso(fim)
  const dias = Math.max(0, diasEntreDias(diaNoFuso(agora), ultimo))
  const [a, m, d] = ultimo.split('-')
  return `${textoDoFimDoTeste(dias)},${dias > 1 ? ' em' : ''} ${d}/${m}/${a}`
}

/** O original de um e-mail, já em HTML. `base`: o endereço do app da rede, onde moram as imagens. */
export function modeloOriginal(numero: number, base: string): ModeloDoEmail {
  const c = ORIGINAIS[numero]
  if (!c) throw new Error(`E-mail do teste ${numero} não existe`)
  const ultimo = numero === TOTAL_DE_EMAILS
  return { assunto: c.assunto, html: paginaDoEmail({
    assunto: c.assunto,
    dia: `E-mail ${numero} de ${TOTAL_DE_EMAILS}`,
    abertura: `{{saudacao}} ${c.abertura}`,
    tela: { url: `${base}/emails/${c.tela.arquivo}`, alt: c.tela.alt },
    passos: c.passos,
    detalhe: { ...c.detalhe, foto: { url: `${base}/emails/${c.detalhe.foto.arquivo}`, alt: c.detalhe.foto.alt } },
    antes: ultimo ? 'Seu teste {{fim_do_teste}}. ' : '',
    com: { convite: c.convite, botao: c.botao },
    // Sem a unidade, nenhuma tela do /admin abre (nem a do plano): o botão é o de criá-la.
    sem: { convite: c.falta, botao: 'Criar minha unidade' },
    amanha: ultimo ? null : 'Amanhã: {{assunto_de_amanha}}.',
  }) }
}

/** `modelos`: os que estão em vigor (`modelosEmVigor`); o que faltar é o original. */
export function montarEmail(numero: number, dados: DadosDoEmail, modelos: Record<number, ModeloDoEmail> = {}): EmailPronto {
  const m = modelos[numero] ?? modeloOriginal(numero, dados.base)
  const nome = nomeDeGente(dados.nome)
  const valores: Valores = {
    nome,
    saudacao: nome ? `Oi, ${nome}.` : 'Oi!',
    fim_do_teste: fimDoTeste(dados.fimDoTeste, dados.agora),
    link_do_botao: `${dados.base}/login?para=${encodeURIComponent(dados.temUnidade ? ORIGINAIS[numero]!.destino : '/setup')}`,
    link_sair: dados.sair,
    assunto_de_amanha: '',
  }
  if (numero < TOTAL_DE_EMAILS) {
    const proximo = preencher((modelos[numero + 1] ?? modeloOriginal(numero + 1, dados.base)).assunto, valores, dados.temUnidade, false).trim()
    valores.assunto_de_amanha = proximo.charAt(0).toLowerCase() + proximo.slice(1)
  }
  const html = preencher(m.html, valores, dados.temUnidade)
  return { assunto: preencher(m.assunto, valores, dados.temUnidade, false).replace(/\s+/g, ' ').trim(), html, texto: emTexto(html) }
}
