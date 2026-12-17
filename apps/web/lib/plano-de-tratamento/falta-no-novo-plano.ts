import { textoDoQueFalta } from '@/lib/o-que-falta'

/** O que falta para o "Criar" do "Novo plano" (o Heitor, 17/12, fora da lista): o nome e a unidade. */
export function faltaNoNovoPlano(nome: string, unidade: string): string | null {
  return textoDoQueFalta([
    ...(nome.trim() ? [] : ['o nome do plano']),
    ...(unidade ? [] : ['a unidade']),
  ])
}
