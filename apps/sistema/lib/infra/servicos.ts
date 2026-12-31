/** O que o monitoramento confere. As chaves são as de `scripts/infra.mjs`; `tarefas` quem confere é o Sistema. */
export const SERVICOS = [
  { chave: 'app', nome: 'App da rede', nosso: true },
  { chave: 'sistema', nome: 'Sistema', nosso: true },
  { chave: 'suporte', nome: 'Suporte', nosso: true },
  { chave: 'site', nome: 'Site', nosso: true },
  { chave: 'tarefas', nome: 'Tarefas agendadas', nosso: true },
  { chave: 'banco', nome: 'Banco de dados', nosso: false },
  { chave: 'login', nome: 'Login', nosso: false },
  { chave: 'arquivos', nome: 'Arquivos e fotos', nosso: false },
  { chave: 'tempo-real', nome: 'Tempo real', nosso: false },
  { chave: 'uazapi', nome: 'WhatsApp Web', nosso: false },
  { chave: 'meta', nome: 'Meta', nosso: false },
  { chave: 'asaas', nome: 'Asaas', nosso: false },
  { chave: 'openai', nome: 'OpenAI', nosso: false },
  { chave: 'resend', nome: 'Resend', nosso: false },
]

export const nomeDoServico = (chave: string) =>
  chave === 'conferencia' ? 'Conferência' : SERVICOS.find(s => s.chave === chave)?.nome ?? chave

const CINCO_EM_CINCO = 20
const DE_HORA_EM_HORA = 135
const UMA_VEZ_POR_DIA = 27 * 60

/** `limite`: quantos minutos sem dar certo até a tarefa estar atrasada. */
export const TAREFAS = [
  { chave: 'automacoes', nome: 'Automações', limite: CINCO_EM_CINCO },
  { chave: 'webhooks', nome: 'Webhooks', limite: CINCO_EM_CINCO },
  { chave: 'notification-campaigns', nome: 'Campanhas', limite: DE_HORA_EM_HORA },
  { chave: 'lgpd-exports', nome: 'Exportações da LGPD', limite: DE_HORA_EM_HORA },
  { chave: 'meta-capi', nome: 'Conversões da Meta', limite: DE_HORA_EM_HORA },
  { chave: 'eventos-expirados', nome: 'Eventos expirados', limite: DE_HORA_EM_HORA },
  { chave: 'estoque-minimo', nome: 'Estoque mínimo', limite: DE_HORA_EM_HORA },
  { chave: 'fidelidade', nome: 'Fidelidade', limite: DE_HORA_EM_HORA },
  { chave: 'documentos-pdf', nome: 'PDF dos documentos', limite: DE_HORA_EM_HORA },
  { chave: 'suporte-sessoes', nome: 'Sessões de suporte', limite: DE_HORA_EM_HORA },
  { chave: 'copilot-retencao', nome: 'Limpeza do Copilot', limite: DE_HORA_EM_HORA },
  { chave: 'uso-retencao', nome: 'Limpeza do uso', limite: DE_HORA_EM_HORA },
  { chave: 'importacoes', nome: 'Importações', limite: DE_HORA_EM_HORA },
  { chave: 'crm-lembretes', nome: 'Lembretes do CRM', limite: DE_HORA_EM_HORA },
  { chave: 'emails-do-teste', nome: 'E-mails do teste', limite: DE_HORA_EM_HORA },
  { chave: 'whatsapp-saude', nome: 'Saúde do WhatsApp', limite: DE_HORA_EM_HORA },
  { chave: 'assinaturas', nome: 'Assinaturas', limite: DE_HORA_EM_HORA },
  { chave: 'custos-railway', nome: 'Custos da Railway', limite: UMA_VEZ_POR_DIA },
]
