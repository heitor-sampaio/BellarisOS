import type { Catalogo } from '@/lib/publicos/tipos'

/** Um recorte do catálogo do banco (`publico_catalogo`): um campo de cada tipo e as comparações deles. */
export const CATALOGO: Catalogo = {
  campos: [
    { chave: 'cliente.id', registro: null, assunto: 'Cliente', rotulo: 'Cliente', tipo: 'escolha', fonte: 'clientes' },
    { chave: 'cliente.cidade', registro: null, assunto: 'Cliente', rotulo: 'Cidade', tipo: 'texto', fonte: null },
    { chave: 'cliente.nascimento', registro: null, assunto: 'Cliente', rotulo: 'Data de nascimento', tipo: 'data', fonte: null },
    { chave: 'cliente.tags', registro: null, assunto: 'Cliente', rotulo: 'Tags', tipo: 'lista', fonte: 'tags' },
    { chave: 'cliente.tem_app', registro: null, assunto: 'Cliente', rotulo: 'Tem acesso ao app', tipo: 'sim_nao', fonte: null },
    { chave: 'visitas.numero', registro: null, assunto: 'Visitas', rotulo: 'Número de visitas', tipo: 'numero', fonte: null },
    { chave: 'dinheiro.total_pago', registro: null, assunto: 'Dinheiro', rotulo: 'Total pago', tipo: 'dinheiro', fonte: null },
    { chave: 'atendimento.procedimento', registro: 'atendimento', assunto: 'Atendimento', rotulo: 'Procedimento', tipo: 'escolha', fonte: 'procedimentos' },
    { chave: 'atendimento.situacao', registro: 'atendimento', assunto: 'Atendimento', rotulo: 'Situação', tipo: 'escolha', fonte: 'situacoes_atendimento' },
    { chave: 'atendimento.data', registro: 'atendimento', assunto: 'Atendimento', rotulo: 'Data', tipo: 'data', fonte: null },
  ],
  operadores: [
    { tipo: 'texto', operador: 'contem', rotulo: 'contém', valor: 'texto' },
    { tipo: 'texto', operador: 'vazio', rotulo: 'está vazio', valor: 'nenhum' },
    { tipo: 'numero', operador: 'maior', rotulo: 'é maior que', valor: 'numero' },
    { tipo: 'numero', operador: 'entre', rotulo: 'está entre', valor: 'faixa' },
    { tipo: 'dinheiro', operador: 'maior', rotulo: 'é maior que', valor: 'numero' },
    { tipo: 'dinheiro', operador: 'entre', rotulo: 'está entre', valor: 'faixa' },
    { tipo: 'sim_nao', operador: 'sim', rotulo: 'sim', valor: 'nenhum' },
    { tipo: 'escolha', operador: 'em', rotulo: 'é', valor: 'lista' },
    { tipo: 'escolha', operador: 'nao_em', rotulo: 'não é', valor: 'lista' },
    { tipo: 'lista', operador: 'tem_todas', rotulo: 'tem todas', valor: 'lista' },
    { tipo: 'lista', operador: 'tem_alguma', rotulo: 'tem alguma', valor: 'lista' },
    { tipo: 'data', operador: 'mes_do_disparo', rotulo: 'mês igual ao do disparo', valor: 'nenhum' },
    { tipo: 'data', operador: 'ha_mais_de_n_dias', rotulo: 'há mais de', valor: 'dias' },
    { tipo: 'data', operador: 'mes_daqui_n_meses', rotulo: 'mês daqui a', valor: 'meses' },
    { tipo: 'data', operador: 'dia_mes_igual', rotulo: 'dia e mês iguais a', valor: 'dia_mes' },
    { tipo: 'data', operador: 'mes_igual', rotulo: 'mês igual a', valor: 'mes' },
    { tipo: 'data', operador: 'dia_do_mes_igual', rotulo: 'dia do mês igual a', valor: 'dia' },
    { tipo: 'data', operador: 'antes_de', rotulo: 'antes de', valor: 'data' },
    { tipo: 'data', operador: 'entre', rotulo: 'entre', valor: 'faixa_de_datas' },
  ],
  registros: [
    { chave: 'atendimento', rotulo: 'atendimento', plural: 'atendimentos', genero: 'm' },
    { chave: 'venda_produto', rotulo: 'venda de produto', plural: 'vendas de produto', genero: 'f' },
  ],
  fontes_fixas: { situacoes_atendimento: [{ valor: 'COMPLETED', rotulo: 'Concluído' }, { valor: 'NO_SHOW', rotulo: 'Não compareceu' }] },
}
