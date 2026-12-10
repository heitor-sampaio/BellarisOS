import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import { emAbertoDaComanda, recebidaAgoraEmTexto, type ComandaDoPdv } from '@/lib/pdv/situacoes'

/**
 * A comanda mista (o atendimento e um produto) fechada no Crediário, com desconto (Conferência 1, 10/12):
 *
 * PV-15 ("O desconto da comanda paga é o que foi dado, contado uma vez: na comanda mista (o atendimento e os
 * produtos), a soma do desconto repartido entre as partes, a mesma dos lançamentos"): Massagem R$ 200 + Sérum
 * R$ 120, desconto de R$ 20, entrada no Pix e 2 parcelas. A comanda dizia "Desconto −R$ 12,50": o `pdv_comandas`
 * somava o desconto só dos lançamentos PAGOS dos produtos, e a parte do produto (R$ 7,50) estava na parcela 2/2,
 * em aberto. Os lançamentos somam R$ 20,00; a tela, 200 + 120 − 12,50 ≠ 300.
 *
 * PV-16 ("Recebido R$ 50,00 de entrada (Pix). Ficou R$ 200,00 em aberto (2 parcelas, a 1ª em 31/12)."): a venda
 * de 2 parcelas dizia "(3 parcelas…)". A 2/2 tem dois lançamentos (o do atendimento e o do produto), e o
 * `pdv_comandas` somava os lançamentos em aberto do atendimento e os dos produtos. O número é o de parcelas.
 */
const MIGRATIONS = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')

function ultimaMigrationQueMexeEm(funcao: string): string {
  const com = readdirSync(MIGRATIONS).filter(f => f.endsWith('.sql')).sort()
    .map(f => readFileSync(path.join(MIGRATIONS, f), 'utf8').replace(/\r/g, ''))
    .filter(s => s.includes(`public.${funcao}(`))
  return com[com.length - 1] ?? ''
}

describe('PV-15 e PV-16: a comanda mista no crediário', () => {
  const sql = ultimaMigrationQueMexeEm('pdv_comandas')

  it('PV-15: o desconto dos produtos conta também o do lançamento em aberto', () => {
    // O desconto soma todos os lançamentos vivos da comanda; as formas e o voucher seguem só os pagos.
    expect(sql).toMatch(/array_agg\(x\.id\) filter \(where x\.pago\) as ids, sum\(x\.desconto\) as desconto/)
    expect(sql).toMatch(/and t\.type::text = 'INCOME' and t\.estorno_de is null and not t\.is_paid/)
  })

  it('PV-16: as parcelas em aberto contam o número da parcela, não o lançamento', () => {
    expect(sql).toMatch(/count\(distinct n\)::integer from unnest\(coalesce\(s\.f_nums, '\{\}'::text\[\]\) \|\| coalesce\(s\.it_nums, '\{\}'::text\[\]\)\) as u\(n\)\)/)
    expect(sql).toMatch(/array_agg\(coalesce\(f\.parcela_numero::text, f\.id::text\)\)/)
    expect(sql).toMatch(/array_agg\(coalesce\(t\.parcela_numero::text, t\.id::text\)\)/)
  })

  it('troca de trecho no corpo vivo, conferida, e termina recarregando o esquema', () => {
    expect(sql).toContain('create or replace function pg_temp.trocar_no_corpo')
    expect(sql).toContain("'public.pdv_comandas(uuid,uuid,text,timestamptz,timestamptz)'::regprocedure")
    expect(sql.trim().endsWith("notify pgrst, 'reload schema';")).toBe(true)
  })

  it('a mensagem diz as parcelas que o banco dá', () => {
    const c = {
      id: 'c', numero: 16, origem: 'ATENDIMENTO', abertaEm: '2026-12-10T22:00:00Z', canceladaEm: null, canceladaMotivo: null,
      clienteId: 'k', cliente: 'Ivone', agendamentoId: 'a', procedimento: 'Massagem', profissional: null, agendadoPara: null,
      atendimento: 'COMPLETED', valor: 280, paga: true, pagaEm: '2026-12-10T22:25:00Z', recebido: 60, forma: 'CREDIARIO',
      estornada: false, planoId: null, emAberto: 200, parcelasEmAberto: 2, proximaParcela: '2026-12-31T15:00:00Z',
      produtos: 1, jaPago: 0, formas: [{ forma: 'PIX', vezes: 1, valor: 60 }], desconto: 20, fidelidade: 0, voucher: null,
      estornoAnterior: null,
    } satisfies ComandaDoPdv
    expect(emAbertoDaComanda(c, 'America/Sao_Paulo')).toBe('R$ 200,00 em aberto (2 parcelas, a 1ª em 31/12)')
    expect(recebidaAgoraEmTexto(c)?.replace(/ /g, ' '))
      .toBe('Recebido R$ 60,00 de entrada (Pix). Ficou R$ 200,00 em aberto (2 parcelas, a 1ª em 31/12). A comanda saiu das abertas e está em “Fechadas hoje”.')
  })
})
