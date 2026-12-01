'use client'

import { useEffect, useState } from 'react'
import { saldoDoCreditoDaCliente } from '@/actions/credito-na-tela'
import { textoDoSaldoDoCredito, creditoInsuficiente } from '@/lib/creditos/saldo-na-tela'

/**
 * O saldo do crédito interno da cliente, lido do banco (nulo enquanto não
 * chega, ou sem a cliente).
 */
export function useSaldoDoCredito(clienteId: string | undefined): number | null {
  const [lido, setLido] = useState<{ clienteId: string; saldo: number } | null>(null)
  useEffect(() => {
    if (!clienteId) return
    let vivo = true
    saldoDoCreditoDaCliente(clienteId).then(r => { if (vivo && typeof r.saldo === 'number') setLido({ clienteId, saldo: r.saldo }) })
    return () => { vivo = false }
  }, [clienteId])
  return lido && lido.clienteId === clienteId ? lido.saldo : null
}

/**
 * O crédito da cliente não cobre o que vai nele (R68, o Heitor, 30/11: "Botão
 * desligado, frase 'Crédito insuficiente'"): o botão de receber se desliga com
 * isto. Só lê o saldo quando há algo no crédito.
 */
export function useCreditoInsuficiente(clienteId: string | undefined, noCredito: number): boolean {
  const saldo = useSaldoDoCredito(noCredito > 0 ? clienteId : undefined)
  return creditoInsuficiente(saldo, noCredito)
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
