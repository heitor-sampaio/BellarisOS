/**
 * Os dois grupos da suíte completa (2026-09-30): o que pode rodar EM PARALELO e
 * o que roda um por vez.
 *
 * A suíte roda contra o banco da produção, isolada pelo prefixo [e2e]. Um spec
 * só é ISOLADO — e roda ao lado de outros — quando cumpre as quatro regras
 * (conferidas em `tests/e2e-grupos.test.ts`, para a lista não mentir):
 *
 * 1. cria a própria rede (`criarOutraRede`);
 * 2. não lê nem mexe na rede REAL (`tenantId()`, `unidadeQueAtende()`,
 *    `unidadesAtivas()`);
 * 3. não usa a sessão padrão (o `page` do fixture é o admin da rede real) —
 *    entra com membros que ele mesmo cria;
 * 4. não chama cron nem função que passa por TODAS as redes.
 *
 * O resto é COMPARTILHADO: dois deles ao mesmo tempo na rede real (a mesma
 * agenda, o mesmo cadastro) se atropelariam. Migrar um compartilhado para rede
 * própria e trazê-lo para cá é o jeito de a suíte ficar mais curta.
 *
 * No CI os dois grupos rodam JUNTOS (desde 2026-09-30): a varredura de sobras
 * (global-setup) só leva o [e2e] com mais de uma hora, então a de um grupo não
 * apaga os dados do outro no meio do teste. Um isolado continua não podendo
 * depender de a rede real estar quieta, nem de nenhum cron passar — o
 * compartilhado ao lado chama `/api/cron/*`, e o cron de produção também
 * roda neste banco (DEVLOG, "O cron de produção e o banco do E2E").
 */
export const ISOLADOS = [
  // A saúde do WhatsApp oficial (o Heitor, 28/12), no banco.
  'whatsapp-saude-banco.spec.ts',
  // A campanha por WhatsApp (o Heitor, 23/12). O envio, o limite e as exceções chamam o cron: ficam nos compartilhados.
  'campanha-whatsapp-descadastro.spec.ts',
  'campanha-whatsapp-fila.spec.ts',
  'campanha-whatsapp-formulario.spec.ts',
  'campanha-whatsapp-inbox.spec.ts',
  'campanha-whatsapp-lista.spec.ts',
  'campanha-whatsapp-resultado.spec.ts',
  'templates-com-imagem.spec.ts',
  // O pré-pago recusa 100% de desconto (R127, o Heitor, 18/12).
  'pre-pago-sem-100-de-desconto.spec.ts',
  // As dores na tela do plano (R114-4 + R124, o Heitor, 18/12).
  'plano-dores-na-tela-do-plano.spec.ts',
  // O plano menor: a Admin da rede escolhe o que fica (R120 e R122, o Heitor, 17/12).
  'assinatura-pela-rede-plano-menor.spec.ts',
  // Vendas, Financeiro, o plano e o Incluído do agendar (17/12, fora da lista da Conferência 2, etapa 4).
  'vendas-fora-da-lista.spec.ts',
  'plano-trocar-procedimento-avisa.spec.ts',
  'agendar-incluido-pergunta-qual.spec.ts',
  // Atendimento, Agenda, Estoque e o app da cliente (17/12, fora da lista).
  'plano-crediario-sem-pagamento-falta-pagar.spec.ts',
  'estoque-motivo-renomeado-diz-o-nome-novo.spec.ts',
  'portal-cliente-observacao-ao-agendar.spec.ts',
  'portal-cliente-pre-pago-com-desconto.spec.ts',
  // Duas pessoas no mesmo telefone: a mensagem cai na da ficha (17/12, fora da lista).
  'contato-mesmo-telefone-cai-na-ficha.spec.ts',
  // A busca e o "Responder agora" (fora da lista da Conferência 2, 17/12).
  'busca-universal-agenda-sem-clientes.spec.ts',
  'atendimento-responder-agora-leva-ao-campo.spec.ts',
  // O pacote é compra no primeiro pagamento (17/12).
  'crm-pacote-comprou-no-pagamento.spec.ts',
  'crm-pre-pago-comprou-no-pagamento.spec.ts',
  // A conferência das regras sem teste (17/12).
  'vendas-conferencia-sem-teste.spec.ts',
  'financeiro-conferencia-sem-teste.spec.ts',
  'agenda-conferencia-sem-teste.spec.ts',
  'atendimento-conferencia-sem-teste.spec.ts',
  'prontuario-conferencia-sem-teste.spec.ts',
  'procedimento-conferencia-sem-teste.spec.ts',
  'abrangencia-aviso-ao-redirecionar.spec.ts',
  'agenda-abertos-de-antes-relogio-e-agenda-da-71.spec.ts',
  'auditoria-sessao-do-plano-no-filtro-da-unidade-da-72.spec.ts',
  'auditoria-aba-de-relatorio-do-cargo-da-77.spec.ts',
  'painel-da-unidade-sem-cargo-da-78.spec.ts',
  'agenda-abertos-de-dias-anteriores.spec.ts',
  'agenda-atritos-da-7.spec.ts',
  // A F33 (os defeitos da agenda e da unidade da 8ª simulação, 2026-11-06).
  'agenda-defeitos-da-8.spec.ts',
  // A F58 (os defeitos fora do dinheiro da 12ª simulação, 2026-11-11).
  'agenda-defeitos-da-12.spec.ts',
  'documentos-defeitos-da-12.spec.ts',
  // A F69 (documentos, automações, campanhas, WhatsApp e push — o levantamento das regras).
  'automacoes-defeitos-do-levantamento.spec.ts',
  'campanha-defeitos-do-levantamento.spec.ts',
  'documentos-pedir-no-portal-sem-plano.spec.ts',
  'inbox-respostas-de-cada-pessoa.spec.ts',
  // A F71 (automações e comunicação — a 14ª simulação).
  'automacoes-antes-de-ligar-push.spec.ts',
  'inbox-minhas-respostas-rapidas.spec.ts',
  'automacoes-campanhas-atritos-da-14.spec.ts',
  // A F74 (configurações, menu, equipe e estoque — a 14ª simulação).
  'configuracoes-atritos-da-14.spec.ts',
  'estoque-atritos-da-14.spec.ts',
  // O Bloco Estoque do plano de adaptação (2026-11-14): marcas, fornecedores, Insumo e Venda direta.
  'estoque-marcas-e-fornecedores.spec.ts',
  // E11/E13 do Bloco Estoque e o EQ1d do Bloco Equipe (2026-11-15): o produto e o estoque inicial pelas unidades da pessoa.
  'estoque-produto-por-unidades.spec.ts',
  // O Bloco Configurações do plano de adaptação (2026-11-16): as abas em grupos, os Eventos nas Automações e a auditoria.
  'configuracoes-grupos-e-eventos.spec.ts',
  'auditoria.spec.ts',
  // BU1 do Bloco Busca (2026-11-16): o "Vender" da busca leva ao PDV, e o PDV confere o id da URL.
  'busca-vender-no-pdv.spec.ts',
  'estoque-defeitos-da-12.spec.ts',
  'estoque-atritos-da-12.spec.ts',
  'fidelidade-atritos-da-12.spec.ts',
  'portal-cliente-atritos-da-12.spec.ts',
  'financeiro-atritos-da-12.spec.ts',
  // O Bloco Financeiro do plano de adaptação (2026-11-14): as cinco abas (FI1–FI8).
  'financeiro-abas.spec.ts',
  // As Tags nas listas do Financeiro (CLAUDE.md §1; 18/11, noite).
  'financeiro-filtro-de-tags.spec.ts',
  // O Bloco Prontuário do plano de adaptação (2026-11-14): fotos e anexos clínicos
  // no Prontuário (PR1), anotações e versões do registro (PR2).
  'prontuario-fotos-e-anexos.spec.ts',
  'prontuario-anotacoes-e-versoes.spec.ts',
  'plano-defeitos-da-12.spec.ts',
  'campanha-defeitos-da-12.spec.ts',
  // A F62 (o fuso da clínica: a unidade de Manaus).
  'fuso-da-unidade.spec.ts',
  // A F59 (o dinheiro da 12ª: o estorno no dia em que o dinheiro sai).
  'financeiro-dinheiro-da-12.spec.ts',
  // A F60 (os atritos de setup, termos, comercial e agenda da 12ª).
  'configuracoes-atritos-da-12.spec.ts',
  'documentos-atritos-da-12.spec.ts',
  'vendas-atritos-da-12.spec.ts',
  'agenda-atritos-da-12.spec.ts',
  'vendas-unidade-da-venda.spec.ts',
  // A F35 (a migração: o pacote de fora, as colunas da importação, as aniversariantes).
  'pacote-de-fora.spec.ts',
  'importacao-migracao.spec.ts',
  'clientes-aniversariantes.spec.ts',
  // A F36 (o "atende" por unidade e os atritos de setup, equipe e unidades).
  'equipe-atende-por-unidade.spec.ts',
  'equipe-atritos-da-8.spec.ts',
  'configuracoes-atritos-da-8.spec.ts',
  'busca-configuracoes.spec.ts',
  // A F37 (os atritos da agenda e do atendimento da 8ª simulação).
  'agenda-atritos-da-8.spec.ts',
  'agenda-atritos-da-9.spec.ts',
  'atendimento-atritos-da-8.spec.ts',
  'atendimento-atritos-da-7.spec.ts',
  'estoque-atritos-da-7.spec.ts',
  'financeiro-atritos-da-7.spec.ts',
  'importacao-antes-da-hidratacao.spec.ts',
  'lgpd-responsavel-legal.spec.ts',
  'agenda-bloqueio.spec.ts',
  'abrangencia-unidade.spec.ts',
  'autenticacao-login-antes-da-hidratacao.spec.ts',
  'agenda-encaixe-avisa.spec.ts',
  'agenda-grade-madrugada.spec.ts',
  'agenda-dona-chega-e-inicia.spec.ts',
  'agenda-janela-termo.spec.ts',
  'agenda-rede-unidade-fechada.spec.ts',
  'agenda-minha-agenda-data-e-rotulos.spec.ts',
  'agenda-minha-ocupacao.spec.ts',
  'agenda-modal-erro-mantem-campos.spec.ts',
  'agenda-nomes-de-outra-unidade.spec.ts',
  'agenda-profissional-da-rede.spec.ts',
  'agenda-salas.spec.ts',
  // Os filtros da agenda (profissional, sala e tag — o Heitor, 18/11).
  'agenda-filtros.spec.ts',
  'agenda-passos-pelo-id.spec.ts',
  'agendar-com-credito.spec.ts',
  'anuncios-integracao.spec.ts',
  'autenticacao.spec.ts',
  'automacoes-ensaio.spec.ts',
  'automacoes-quadro-encaixe.spec.ts',
  'automacoes-modelos.spec.ts',
  'campanha-aviso-no-celular.spec.ts',
  'campanha-cada-filtro-chega.spec.ts',
  // Os públicos das campanhas (o Heitor, 18/12): o motor no banco, em rede própria.
  'publicos-motor.spec.ts',
  'publicos-migracao.spec.ts',
  'publicos-permissoes.spec.ts',
  'publicos-tela.spec.ts',
  'busca-universal.spec.ts',
  'busca-universal-contato.spec.ts',
  'busca-universal-membro-de-duas-unidades.spec.ts',
  'busca-de-cliente-uma-regra.spec.ts',
  'copilot-fora-do-plano.spec.ts',
  'checkout-de-plano.spec.ts',
  'clinico-so-com-prontuario.spec.ts',
  'comissoes-calculo.spec.ts',
  'comissoes-configuracao.spec.ts',
  'comissoes-fechamento.spec.ts',
  'comissoes-minhas-no-menu.spec.ts',
  'comissoes-pacote.spec.ts',
  'comissoes-pagamento-integral.spec.ts',
  'comissoes-periodo-fuso-e-plano.spec.ts',
  'comissoes-recusa-da-admin-e-desativar.spec.ts',
  'comissoes-taxa-do-pagamento.spec.ts',
  'pdv-nova-venda-pergunta-a-unidade.spec.ts',
  'configuracoes-textos-e-estados-vazios.spec.ts',
  'credito-conceder-rotulos.spec.ts',
  'configuracoes-unidade-horario-e-cep.spec.ts',
  'configuracoes-unidade-cnpj.spec.ts',
  'configuracoes-endereco-do-app.spec.ts',
  'configuracoes-atritos-da-7.spec.ts',
  'crm-atritos-da-7.spec.ts',
  'crm-atritos-da-9.spec.ts',
  'clientes-arquivar.spec.ts',
  'clientes-ficha-proximos-depois-de-agendar.spec.ts',
  'clientes-ficha-aba-oportunidades.spec.ts',
  'clientes-telefone-de-outro-pais.spec.ts',
  'ficha-de-outra-unidade.spec.ts',
  'conclusao-atomica.spec.ts',
  'telefone-formatado.spec.ts',
  'crm-agendar-liga-oportunidade.spec.ts',
  'contato-propaga.spec.ts',
  'credenciais-fora-da-sessao.spec.ts',
  'documentos-atendimento.spec.ts',
  'documentos-passaporte.spec.ts',
  'financeiro-estorno-evento.spec.ts',
  'financeiro-estorno-atritos.spec.ts',
  'fechamento-do-dia-atritos.spec.ts',
  'vendas-resumo-do-pagamento.spec.ts',
  'plano-fechar-checkout-na-pagina.spec.ts',
  'agenda-inicio-adiantado.spec.ts',
  'plano-e-avulso.spec.ts',
  'documentos-contrato-pagamento.spec.ts',
  'documentos-editor-rico.spec.ts',
  'documentos-link-conversa.spec.ts',
  'documentos-link-publico.spec.ts',
  'documentos-modelos.spec.ts',
  'documentos-portal.spec.ts',
  // Documentos (o Heitor, 17/12, fora da lista).
  'documentos-fora-da-lista.spec.ts',
  'documentos-de-todas-as-clientes.spec.ts',
  'documentos-verificacao.spec.ts',
  'equipe-comissao-ao-criar.spec.ts',
  'equipe-desativar-repassa.spec.ts',
  // A exclusão de conta pelo app (R85 e R86, 2026-12-03).
  'conta-exclusao.spec.ts',
  'equipe-dona-que-atende.spec.ts',
  'equipe-formulario-limpo.spec.ts',
  'equipe-recusa-guarda-o-digitado.spec.ts',
  'formularios-recusa-guarda-o-digitado.spec.ts',
  'equipe-horario-parte-da-unidade.spec.ts',
  // EQ1a-c e PO1 (Bloco Equipe e Portais, 2026-11-14): o membro de várias unidades.
  'equipe-varias-unidades.spec.ts',
  'estoque-chip-da-unidade.spec.ts',
  'estoque-custo-de-consumo.spec.ts',
  'estoque-transferencia-com-nomes.spec.ts',
  'relatorio-vendas-plano-de-quem-vendeu.spec.ts',
  // V2/EQ1 (2026-11-16): a exportação das vendas de quem tem várias unidades.
  'relatorio-vendas-varias-unidades.spec.ts',
  'indicadores-reativar-sem-visita.spec.ts',
  'estoque-negativo-e-sem-saldo.spec.ts',
  'estoque-vazio.spec.ts',
  'estoque-nunca-gera-despesa.spec.ts',
  'estoque-perda.spec.ts',
  'estoque-tela-consumo-e-lotes.spec.ts',
  'estoque-uso-do-produto.spec.ts',
  'estrutura-endereco-da-unidade.spec.ts',
  'fechamento-do-dia-avisos.spec.ts',
  'fechamento-escopo-proprio.spec.ts',
  // O PDV, fase 4 (CX4–CX6): o Fechamento do dia no PDV, numa rede própria.
  'pdv-fechar-o-dia.spec.ts',
  // O PDV, fase 5a (PDV8 e CX1): o crediário como forma e a parcela no PDV.
  'pdv-crediario-e-parcela.spec.ts',
  // O PDV, fase 5b (PDV2 e FD2): o produto na comanda do atendimento e os pontos.
  'pdv-comanda-varios-itens-e-pontos.spec.ts',
  'pdv-venda-paga-toda-com-fidelidade.spec.ts',
  'contrato-do-pacote-diz-a-fidelidade.spec.ts',
  // Os atritos da 15ª simulação, cada um na sua rede.
  'pdv-atritos-da-15.spec.ts',
  'configuracoes-atritos-da-15.spec.ts',
  'auditoria-atritos-da-15.spec.ts',
  // Os defeitos da 16ª simulação, na rede própria.
  'auditoria-defeitos-da-16.spec.ts',
  // Os atritos da 16ª simulação, cada um na sua rede.
  'pdv-atritos-da-16.spec.ts',
  'crm-atritos-da-16.spec.ts',
  'ficha-acesso-sem-cpf.spec.ts',
  'ficha-cadastro-atritos-da-7.spec.ts',
  'ficha-cadastro-documento.spec.ts',
  'ficha-cadastro-ja-existe.spec.ts',
  'ficha-cadastro-mesma-pessoa-do-lead.spec.ts',
  'ficha-cadastro-telefone-ja-cadastrado.spec.ts',
  'ficha-cadastro-uma-vez.spec.ts',
  'ficha-cadastro-validacao.spec.ts',
  'ficha-menor-de-idade.spec.ts',
  'ficha-pre-atendimento.spec.ts',
  'ficha-pre-atendimento-envio-manual.spec.ts',
  'ficha-pre-atendimento-obrigatoria.spec.ts',
  'financeiro-a-pagar-vencimento.spec.ts',
  'financeiro-a-receber-concluido.spec.ts',
  'financeiro-cartao-a-receber-da-operadora.spec.ts',
  'financeiro-credito-em-vezes.spec.ts',
  'financeiro-despesa-sem-desconto.spec.ts',
  'financeiro-lista-total-com-sinal.spec.ts',
  'financeiro-estorno-motivo.spec.ts',
  'financeiro-estorno-reabre.spec.ts',
  'financeiro-historico-forma-em-portugues.spec.ts',
  'financeiro-parcelas.spec.ts',
  'financeiro-parcelas-no-credito.spec.ts',
  'rede-de-uma-unidade.spec.ts',
  'fidelidade-desconto-no-pagamento.spec.ts',
  'fidelidade-ganho.spec.ts',
  'fidelidade-painel-atualiza.spec.ts',
  'fidelidade-vouchers.spec.ts',
  'fidelidade-saldo-da-rede.spec.ts',
  'inbox-paginado.spec.ts',
  'indicadores-avaliacao-com-uma-nota.spec.ts',
  'indicadores-lucro-desconta-taxas-e-comissoes.spec.ts',
  'indicadores-dashboard-dinheiro-so-com-financeiro.spec.ts',
  'indicadores-ticket-medio.spec.ts',
  'indicadores-credito-interno.spec.ts',
  'indicadores-reativar-clientes-da-rede.spec.ts',
  'indicadores-venda-de-produto-de-quem-vendeu.spec.ts',
  'indicadores-pacote-de-quem-vendeu-e-de-quem-atendeu.spec.ts',
  'comissoes-produto-por-produto.spec.ts',
  'comissoes-venda-do-plano.spec.ts',
  'financeiro-fluxo-de-caixa.spec.ts',
  'indicadores-receita-paga-por-procedimento.spec.ts',
  'relatorios-profissionais-ativos.spec.ts',
  'relatorios-procedimentos-agenda-dela.spec.ts',
  'relatorios-taxa-sem-denominador.spec.ts',
  'relatorios-unidade-na-url.spec.ts',
  'relatorios-conversao-funis-ativos.spec.ts',
  'indicadores-retencao-rede-inteira.spec.ts',
  'indicadores-custo-um-nome-so.spec.ts',
  'comissoes-sem-quem-atende.spec.ts',
  // O Bloco Tags do plano de adaptação (2026-11-14): sem tag de unidade.
  'tags-sem-unidade.spec.ts',
  'indicadores-dashboard-da-rede-so-os-meus.spec.ts',
  'notificacoes-so-os-meus.spec.ts',
  'lead-nao-se-apaga.spec.ts',
  'lotes-baixa.spec.ts',
  'limpeza-rede-de-teste.spec.ts',
  'pacote-abater-avulso.spec.ts',
  'pacote-agendar.spec.ts',
  'pacote-cancelar.spec.ts',
  'pacote-sessao-agendar.spec.ts',
  'pacotes-venda.spec.ts',
  'portal-cliente-tratamento.spec.ts',
  'portal-cliente-varias-redes.spec.ts',
  'pre-pago.spec.ts',
  'pre-pago-cancelar-unidade.spec.ts',
  'pre-pago-agendados.spec.ts',
  'checkout-entrada-no-cartao.spec.ts',
  'fidelidade-produto-nao-pontua.spec.ts',
  'vendas-forma-nasce-vazia.spec.ts',
  'portal-cliente-pacote-cancelado.spec.ts',
  'quadro-tempo-real.spec.ts',
  'rls-realtime-sem-sessao.spec.ts',
  // A sessão só lê o prontuário, os procedimentos, os produtos e as automações (18/11).
  'rls-sessao-so-le-prontuario-e-automacoes.spec.ts',
  // A sessão nunca grava (o Heitor, 19/11): a trava das políticas e as 17 tabelas.
  'rls-sessao-nunca-grava.spec.ts',
  'rls-sessao-so-le-sinais.spec.ts',
  'sessao-httponly.spec.ts',
  'suporte-entrada.spec.ts',
  'suporte-impersonar.spec.ts',
  'chamados.spec.ts',
  'sistema-redes.spec.ts',
  // O acompanhamento das redes em teste grátis (02/12/2026).
  'sistema-em-teste.spec.ts',
  'suporte-clinico.spec.ts',
  'suporte-credenciais.spec.ts',
  'suporte-plataforma.spec.ts',
  'planos-recursos.spec.ts',
  'planos-adicionais.spec.ts',
  'plataforma-gerente.spec.ts',
  'planos-comparativo.spec.ts',
  'vendas-desconto.spec.ts',
  'vendas-envio-unico.spec.ts',
  'plano-recebimento-concorrente.spec.ts',
  'plano-sessao-com-dois-procedimentos.spec.ts',
  'vendas-entrada-acima-do-total.spec.ts',
  'financeiro-motivo-do-desconto.spec.ts',
  'vendas-produto-varios.spec.ts',
  'vendas-produto-devolver-parte.spec.ts',
  'portal-cliente-atritos-da-8.spec.ts',
  'lgpd-atritos-da-8.spec.ts',
  'lgpd-atritos-da-9.spec.ts',
  'financeiro-atritos-da-8.spec.ts',
  'procedimentos-atritos-da-8.spec.ts',
  'procedimentos-por-permissao.spec.ts',
  'caixa-atritos-da-8.spec.ts',
  'relatorios-atritos-da-8.spec.ts',
  // F40 (a 2ª unidade da 9ª simulação), cada um na sua rede [e2e].
  'procedimento-preco-da-unidade.spec.ts',
  'equipe-unidade-da-9.spec.ts',
  'estoque-unidade-da-9.spec.ts',
  'agenda-unidade-da-9.spec.ts',
  'portal-cliente-unidade-da-9.spec.ts',
  // F41 (o plano e o pacote da 9ª simulação), cada um na sua rede [e2e].
  'plano-cancelar.spec.ts',
  'plano-atritos-da-9.spec.ts',
  'comissoes-pacote-responsavel.spec.ts',
  'vendas-quem-vendeu.spec.ts',
  // F42 (os injetáveis e o atendimento da 9ª simulação), cada um na sua rede [e2e].
  'estoque-lotes-da-9.spec.ts',
  'injetaveis-da-9.spec.ts',
  'documentos-inicio-da-9.spec.ts',
  'atendimento-atritos-da-9.spec.ts',
  // F44 (o dinheiro da 9ª simulação), cada um na sua rede [e2e].
  'vendas-credito-interno.spec.ts',
  'financeiro-vencidas-da-9.spec.ts',
  'financeiro-atritos-da-9.spec.ts',
  'financeiro-ficha-e-app-da-9.spec.ts',
  'indicadores-margem-da-unidade.spec.ts',
  'estoque-perda-unidade-de-consumo.spec.ts',
  'fechamento-do-dia-fundo-de-troco.spec.ts',
  'financeiro-recibo.spec.ts',
  'vendas-produto.spec.ts',
  // F49 (os defeitos da 10ª simulação), cada um na sua rede [e2e].
  'atendimento-atritos-da-10.spec.ts',
  'ficha-atritos-da-10.spec.ts',
  'vendas-pergunta-no-celular.spec.ts',
  'financeiro-atritos-da-10.spec.ts',
  'comissoes-atritos-da-10.spec.ts',
  'estoque-atritos-da-10.spec.ts',
  // F51 (os atritos da 10ª: caixa, financeiro, comissões, estoque).
  'estoque-uso-da-10.spec.ts',
  'financeiro-uso-da-10.spec.ts',
  'comissoes-uso-da-10.spec.ts',
  'ficha-uso-da-10.spec.ts',
  // F50 (os atritos da 10ª: a clínica de uma opção só, setup, importação, agenda e atendimento).
  'agenda-rede-de-uma-opcao.spec.ts',
  'atendimento-uso-da-10.spec.ts',
  'configuracoes-atritos-da-10.spec.ts',
  'portal-cliente-historico-da-10.spec.ts',
  // F54 (os defeitos da 11ª simulação), cada um na sua rede [e2e].
  'crm-defeitos-da-11.spec.ts',
  'agenda-defeitos-da-11.spec.ts',
  'estoque-defeitos-da-11.spec.ts',
  'comissoes-defeitos-da-11.spec.ts',
  'campanha-defeitos-da-11.spec.ts',
  'atendimento-sobras-da-11.spec.ts',
  // F52 (as decisões do Heitor sobre a 10ª: a indicação que premia e o pagamento parcial da comissão).
  'comissoes-pagamento-parcial.spec.ts',
  'fidelidade-indicacao.spec.ts',
  // F55 (os atritos da 11ª: CRM, termos, setup, agenda e prontuário), cada um na sua rede [e2e].
  'crm-atritos-da-11.spec.ts',
  'documentos-atritos-da-11.spec.ts',
  'configuracoes-atritos-da-11.spec.ts',
  'automacoes-atritos-da-11.spec.ts',
  'injetaveis-atritos-da-11.spec.ts',
  'atendimento-atritos-da-11.spec.ts',
  'agenda-atritos-da-11.spec.ts',
  'prontuario-atritos-da-11.spec.ts',
  // F56 (os atritos da 11ª: caixa, financeiro, comissões, estoque e portal), cada um na sua rede [e2e].
  'financeiro-atritos-da-11.spec.ts',
  'vendas-credito-bonus.spec.ts',
  'comissoes-atritos-da-11.spec.ts',
  'vendas-atritos-da-11.spec.ts',
  'relatorios-atritos-da-11.spec.ts',
  'estoque-atritos-da-11.spec.ts',
  'portal-cliente-atritos-da-11.spec.ts',
  // A frente do portal da cliente (2026-10-30): cada um na sua rede [e2e].
  'portal-cliente-documento-enviado.spec.ts',
  'portal-cliente-sem-preferencia.spec.ts',
  'portal-cliente-outra-unidade.spec.ts',
  'procedimento-quem-realiza.spec.ts',
  'portal-cliente-remarcar-sem-preferencia.spec.ts',
  'agenda-remarcar-avisa.spec.ts',
  'agenda-pago-antes.spec.ts',
  'portal-cliente-pagamentos.spec.ts',
  'agenda-conflito-atritos.spec.ts',
  'agenda-minha-agenda-horario.spec.ts',
  'agenda-janela-detalhes.spec.ts',
  'portal-cliente-agendar-horarios.spec.ts',
  'portal-cliente-confirmar-ja-pago.spec.ts',
  'portal-cliente-credito-interno.spec.ts',
  'portal-cliente-plano-proposto.spec.ts',
  'portal-cliente-plano-fechado.spec.ts',
  'portal-cliente-a-unidade.spec.ts',
  'portal-cliente-prazo-na-tela.spec.ts',
  'portal-cliente-documentos-do-agendamento.spec.ts',
  'documentos-assinar-sem-passo-extra.spec.ts',
  'lgpd-exportacao-pela-equipe.spec.ts',
  'lgpd-insumos-do-atendimento.spec.ts',
  'estoque-zerados-uma-conta.spec.ts',
  'lgpd-portal-pacote-legivel.spec.ts',
  'rotas-com-sessao-levam-ao-destino.spec.ts',
  'crm-responsavel.spec.ts',
  'templates-por-numero.spec.ts',
  'tour.spec.ts',
  'tour-novidades-e-versao.spec.ts',
  'whatsapp-modo-oficial.spec.ts',
  'sdk-da-meta-so-onde-usa.spec.ts',
  'listas-sem-corte.spec.ts',
  'listas-sem-corte-limpeza.spec.ts',
  'crm-funil-padrao.spec.ts',
  'crm-funis-pede-configuracoes.spec.ts',
  'prontuario-acessos.spec.ts',
  'indicadores-dashboard-e-agenda.spec.ts',
  'indicadores-uma-conta-so.spec.ts',
  'indicadores-cada-numero-no-seu-modulo.spec.ts',
  'indicadores-retencao-da-rede.spec.ts',
  'indicadores-lucro-desconta-insumo.spec.ts',
  'financeiro-a-receber-todos-os-vencimentos.spec.ts',
  'financeiro-vence-no-periodo-sem-vencimento.spec.ts',
  'prontuario-evolucao.spec.ts',
  'agenda-chegar-e-iniciar.spec.ts',
  'agenda-concluido-hora-real.spec.ts',
  'plano-dica-do-pacote.spec.ts',
  'plano-unidade-de-consumo.spec.ts',
  'ficha-documentos-um-cancelar.spec.ts',
  'atendimento-concluido-mostra-a-baixa.spec.ts',
  'atendimento-foto-clinica.spec.ts',
  'atendimento-plano-gerado-mantem-a-sessao.spec.ts',
  'atendimento-rascunho.spec.ts',
  'atendimento-alergia-sim-nao.spec.ts',
  'atendimento-campos-da-tela.spec.ts',
  'atendimento-finalizar-grava-tudo.spec.ts',
  'atendimento-ficha-do-procedimento.spec.ts',
  'atendimento-ficha-planejador-injetaveis.spec.ts',
  'atendimento-obrigatorias-barram.spec.ts',
  'atendimento-salvar-ficha-obrigatoria-no-servidor.spec.ts',
  'estoque-filtro-sem-estoque-igual-ao-cartao.spec.ts',
  'equipe-repasse-do-atende-diz-o-motivo.spec.ts',
  'atendimento-rascunho-da-ficha.spec.ts',
  'atendimento-ficha-e-plano-juntos.spec.ts',
  'atendimento-plano-da-avaliacao-concluida.spec.ts',
  'injetaveis-confirmar-so-no-atendimento.spec.ts',
  'injetaveis-de-todas-as-clientes.spec.ts',
  'planejamentos-de-todas-as-clientes.spec.ts',
  'planejamentos-quem-monta.spec.ts',
  'permissoes-clientes-sem-acesso.spec.ts',
  'permissoes-escopo-sem-modulo.spec.ts',
  // F4 da 5ª simulação (2026-11-01): o botão só para quem pode, e quem tem só uma unidade só mexe nela.
  'permissoes-config-de-quem-tem-uma-unidade.spec.ts',
  'permissoes-gerente-modelo.spec.ts',
  'permissoes-quem-so-ve.spec.ts',
  'comissoes-procedimento-da-admin.spec.ts',
  'injetaveis-sem-prontuario.spec.ts',
  'whatsapp-nome-do-numero.spec.ts',
  'whatsapp-historico-uazapi.spec.ts',
  'whatsapp-cobranca.spec.ts',
  'whatsapp-remover-numero.spec.ts',
  'whatsapp-responder-por-outro-numero.spec.ts',
  'financeiro-cartao-por-bandeira.spec.ts',
  'whatsapp-conectar-pela-meta-falha.spec.ts',
  'whatsapp-credencial-manual.spec.ts',
  'acoes-em-lote.spec.ts',
  'importacao-contatos.spec.ts',
  'importacao-previa-cruzamento.spec.ts',
  // Os ajustes de tela J (1ª rodada, 2026-10-30): cada um na sua rede [e2e].
  'configuracoes-geral-mascaras.spec.ts',
  'crm-modal-do-lead.spec.ts',
  'campanha-seletor-de-tags.spec.ts',
  'ficha-historico-autor-e-avaliacao.spec.ts',
  // A 2ª rodada (atendimento, plano, dashboard e relatórios).
  'atendimento-textos-do-fechamento.spec.ts',
  'injetaveis-ponto-novo.spec.ts',
  'injetaveis-produto-do-estoque.spec.ts',
  'plano-novo-com-cliente.spec.ts',
  'plano-tela-mostra-o-pago.spec.ts',
  'indicadores-unidade-na-url.spec.ts',
  'indicadores-dicas-das-taxas.spec.ts',
  'relatorios-status-com-os-abertos.spec.ts',
  'relatorios-mais-realizado-empate.spec.ts',
  'portal-cliente-avaliacao-por-procedimento.spec.ts',
  // Bloco Documentos, leva 1 (2026-11-14): os cinco tipos e "nasce ao agendar".
  'documentos-tipos-e-nascimento.spec.ts',
  // Leva 2 (2026-11-14): o link único, uma assinatura para todos e o pacote.
  'documentos-link-unico-e-pacote.spec.ts',
  // Bloco CRM (CR1, CR2) e RL2 (2026-11-14): "Contato" e "Oportunidade" na tela.
  'crm-contato-e-oportunidade.spec.ts',
  // Bloco Plano de tratamento, leva 1 (2026-11-14): quem atende monta, os passos e o agendar.
  'plano-tratamento-leva-1.spec.ts',
  // Leva 2 (2026-11-14): o aceite pelo app, o contrato no PDV, os documentos puxados, tudo no app e os pontos.
  'plano-tratamento-leva-2.spec.ts',
  // A1a da 25ª (o Heitor, 18/11: "sim"): o "Cancelar plano" do proposto e do rascunho, sem dinheiro.
  'plano-cancelar-proposto.spec.ts',
  // MK1, AU1 e RL1 (2026-11-14): a campanha Imediata ou Agendada, os modelos
  // que vieram da campanha automática e as comandas na aba Vendas.
  'campanha-imediata-ou-agendada.spec.ts',
  'automacoes-modelos-da-campanha.spec.ts',
  'relatorio-vendas-comandas.spec.ts',
  // A explicação na dica do portal da cliente (2026-11-16): a cliente da própria rede.
  'dicas-portal-da-cliente.spec.ts',
  // A varredura de 18/11 (vendas e financeiro): as taxas, o abater com produto, o plano_receber e o usado.
  'financeiro-varredura-18-taxas.spec.ts',
  // A varredura de 18/11 (fidelidade e CRM), conferida na 25ª: FID-01, CRM-03 e CRM-10.
  'crm-alcance-varredura-da-25.spec.ts',
  // D6 (o Heitor, 18/11: "nao pago nao conta na venda"): toda venda no primeiro recebimento pago.
  'relatorio-vendas-so-o-pago.spec.ts',
  // O filtro de Tags nos Relatórios (18/11): as funções com p_tags, a tela e o CSV.
  'relatorios-filtro-de-tags.spec.ts',
  // A tag é da pessoa (o Heitor, 18/11): a ficha e o contato iguais, e a conversa que liga sozinha à ficha.
  'tags-da-pessoa.spec.ts',
  'vistas-pessoais-e-cada-passo.spec.ts',
  // D1 da 66ª (CG-17): os Cargos e as Fichas em Ver abrem a aba só para ler.
  'configuracoes-cargos-e-fichas-em-ver-da-66.spec.ts',
  // D2 da 66ª (DD-02): o caminho do "faltam dados" na ficha e na tela Documentos.
  'documentos-faltam-dados-o-caminho-da-66.spec.ts',
]

/** As quatro regras sobre o texto de um spec. `null` = isolado; senão, o motivo. */
export function motivoDeNaoSerIsolado(texto: string): string | null {
  if (!/criarOutraRede\(/.test(texto)) return 'não cria a própria rede'
  if (/\b(tenantId|unidadeQueAtende|unidadesAtivas)\(/.test(texto)) return 'lê a rede real'
  if (/async \(\{[^}]*\bpage\b[^}]*\}\)/.test(texto) && !/test\.use\(\{\s*storageState/.test(texto)) {
    return 'usa a sessão padrão (admin da rede real)'
  }
  if (/api\/cron|expirar_pontos|fidelidade_bonus_aniversario|avisos_de_vencimento|varrerSobras|retomarPendentes|dispararAgendas/.test(texto)) {
    return 'chama cron ou função de todas as redes'
  }
  // O app do E2E fala com o Asaas falso numa porta só (ASAAS_BASE_URL_TESTE,
  // playwright.build.config.ts), e os compartilhados também o sobem nela: no CI
  // as duas metades rodam juntas, e o segundo a subir dá EADDRINUSE (completa
  // de 17/12, o Heitor: "pode passar o assinaturas-asaas para os compartilhados").
  if (/subirAsaasFalso\(\s*[^)\s]/.test(texto)) return 'sobe o Asaas falso na porta fixa do app'
  return null
}
