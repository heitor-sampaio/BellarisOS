/**
 * Para onde vai quem excluiu a conta: a página pública diz o que aconteceu.
 *
 * Vale para o aparelho em que ela excluiu (`excluirMinhaConta`) e para a
 * sessão que já estava aberta em outro (D1 da 68ª: o contexto a manda para cá
 * quando o login não tem mais ficha nem membro ativo, `buildContext`).
 */
export const DEPOIS_DE_EXCLUIR = '/excluir-conta?feito=1'
