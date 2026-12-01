/**
 * O prazo do teste grátis é o do SISTEMA (o Heitor, 01/12: "não só o preço,
 * mas o tempo de periodo de teste também"): `platform_settings.dias_de_teste`,
 * o número que a administração grava em Configurações e com que a rede nova
 * nasce (`fimDoTesteParaHoje`). O site lê por `teste_do_site()` (migration
 * 20270105100001) com a chave pública, com o mesmo cache dos planos.
 * Sem o número, a página diz "teste grátis" sem prazo: nunca um chutado.
 */

/** "7 dias", "1 dia"; `null` sem o número ou com zero (não há prazo a dizer). */
export function prazoDoTeste(dias: number | null | undefined): string | null {
  if (dias == null || !Number.isFinite(dias) || dias <= 0) return null
  return dias === 1 ? '1 dia' : `${dias} dias`
}

// O último valor bom, no processo (como em lib/planos.ts).
let ultimoBom: number | null = null

/** Só para os testes. */
export function _esquecerUltimoBom() { ultimoBom = null }

/** Os dias de teste do sistema, com cache de uma hora (o mesmo dos planos). */
export async function lerDiasDeTeste(): Promise<number | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const chave = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !chave) return ultimoBom
  try {
    const res = await fetch(`${url.replace(/\/$/, '')}/rest/v1/rpc/teste_do_site`, {
      headers: { apikey: chave, Authorization: `Bearer ${chave}` },
      cache: 'force-cache',
      next: { revalidate: 3600, tags: ['teste-do-site'] },
    } as RequestInit)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const dias = await res.json()
    if (typeof dias !== 'number' || !Number.isInteger(dias) || dias < 0) throw new Error('resposta sem o número de dias')
    ultimoBom = dias
    return dias
  } catch (e) {
    console.error('[site] teste_do_site:', e instanceof Error ? e.message : e)
    return ultimoBom
  }
}
