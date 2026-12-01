'use client'

import { useEffect, useState } from 'react'
import { saldoDoCreditoDaCliente } from '@/actions/credito-na-tela'
import { textoDoSaldoDoCredito, creditoDesligaOBotao } from '@/lib/creditos/saldo-na-tela'

/**
 * A leitura do saldo do crédito interno da cliente: `carregando` até a
 * resposta da cliente pedida chegar; `saldo` nulo enquanto não chega, sem a
 * cliente, ou se a leitura falhou (A6 da 54ª: a falha termina o carregando).
 */
function useLeituraDoSaldo(clienteId: string | undefined): { carregando: boolean; saldo: number | null } {
  const [lido, setLido] = useState<{ clienteId: string; saldo: number | null } | null>(null)
  useEffect(() => {
    if (!clienteId) return
    let vivo = true
    saldoDoCreditoDaCliente(clienteId)
      .then(r => { if (vivo) setLido({ clienteId, saldo: typeof r.saldo === 'number' ? r.saldo : null }) })
      .catch(() => { if (vivo) setLido({ clienteId, saldo: null }) })
    return () => { vivo = false }
  }, [clienteId])
  if (!clienteId) return { carregando: false, saldo: null }
  return lido && lido.clienteId === clienteId ? { carregando: false, saldo: lido.saldo } : { carregando: true, saldo: null }
}

/**
 * O saldo do crédito interno da cliente, lido do banco (nulo enquanto não
 * chega, ou sem a cliente).
 */
export function useSaldoDoCredito(clienteId: string | undefined): number | null {
  return useLeituraDoSaldo(clienteId).saldo
}

/**
 * O crédito da cliente não cobre o que vai nele (R68, o Heitor, 30/11: "Botão
 * desligado, frase 'Crédito insuficiente'"): o botão de receber se desliga com
 * isto. Só lê o saldo quando há algo no crédito. Enquanto o saldo carrega, o
 * botão também fica desligado (A6 da 54ª), sem frase nova.
 */
export function useCreditoInsuficiente(clienteId: string | undefined, noCredito: number): boolean {
  const leitura = useLeituraDoSaldo(noCredito > 0 ? clienteId : undefined)
  return creditoDesligaOBotao(leitura, noCredito)
}

/**
 * "Crédito na clínica: R$ 450,00 · depois deste pagamento: R$ 360,00" (A36 da
 * 8ª simulação): junto da forma "Crédito interno" em toda tela de cobrança. O
 * saldo é o do banco; sem saldo que cubra, "Crédito insuficiente" (R68), com o
 * botão de receber desligado.
 */
export function SaldoDoCredito({ clienteId, valor }: { clienteId: string; valor: number }) {
  const saldo = useSaldoDoCredito(clienteId)
  if (saldo === null) return null
  const t = textoDoSaldoDoCredito(saldo, valor)
  return (
    <p data-saldo-do-credito style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 600, color: t.cobre ? 'var(--text-muted)' : 'var(--danger)' }}>
      {t.texto}
    </p>
  )
}
