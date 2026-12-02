import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'
import {
  montarRelatorio, porcentagem, rotuloDoMes,
  type RelatorioDoBanco, type MesDoBanco,
} from '@/lib/relatorios/comercial'

/**
 * Os relatórios comerciais do sistema (o Heitor, 02/12/2026: "quero saber MMR,
 * LTV e todas as informações de controle comercial do sistema em relação a
 * assinantes e tudo mais"). O banco agrega (`plataforma_relatorio_comercial`);
 * as contas derivadas (ARR, ticket médio, churn, LTV, conversão) moram em
 * `lib/relatorios/comercial.ts`, uma só.
 */

function mes(p: Partial<MesDoBanco> & { mes: string }): MesDoBanco {
  return {
    fechado: true, mrr_fim: 0, pagantes_inicio: 0, pagantes_fim: 0,
    novo: 0, reativado: 0, expansao: 0, contracao: 0, perdido: 0, perdidas: 0,
    testes_iniciados: 0, convertidas: 0, recebido: 0,
    copilot_tokens: 0, copilot_usd: null, copilot_redes: 0,
    ...p,
  }
}

function dados(p: Partial<RelatorioDoBanco> = {}): RelatorioDoBanco {
  return {
    agora: {
      mrr: 100_000, pagantes: 4, em_atraso: 1, mrr_em_atraso: 25_000, vencido: 25_000,
      cortesia: 2, sem_cobranca: 1, valor_sem_cobranca: 19_900, em_teste: 10,
      testes_encerrados_12m: 8, convertidas_12m: 2,
      ...p.agora,
    },
    por_plano: p.por_plano ?? [
      { plano: 'Essencial', pagantes: 3, mrr: 60_000 },
      { plano: null, pagantes: 1, mrr: 40_000 },
    ],
    meses: p.meses ?? [],
  }
}

describe('os números de agora', () => {
  it('ARR é o MRR de doze meses, e o ticket médio é o MRR por assinante pagante', () => {
    const r = montarRelatorio(dados())
    expect(r.mrr).toBe(100_000)
    expect(r.arr).toBe(1_200_000)
    expect(r.ticketMedio).toBe(25_000)
  })

  it('sem assinante pagante não há ticket médio (não é zero, é sem dado)', () => {
    const r = montarRelatorio(dados({ agora: { mrr: 0, pagantes: 0 } as RelatorioDoBanco['agora'] }))
    expect(r.ticketMedio).toBeNull()
    expect(r.ltv).toBeNull()
  })

  it('a conversão do teste é quem pagou entre as redes cujo teste acabou nos últimos 12 meses', () => {
    expect(montarRelatorio(dados()).conversao).toBeCloseTo(0.25)
    const semTeste = montarRelatorio(dados({ agora: { testes_encerrados_12m: 0, convertidas_12m: 0 } as RelatorioDoBanco['agora'] }))
    expect(semTeste.conversao).toBeNull()
  })
})

describe('churn e LTV', () => {
  // dez/2026 é o mês corrente (aberto); os seis fechados são jun a nov.
  const meses = [
    mes({ mes: '2026-12', fechado: false, pagantes_inicio: 50, perdidas: 20 }),
    mes({ mes: '2026-11', pagantes_inicio: 20, perdidas: 1 }),
    mes({ mes: '2026-10', pagantes_inicio: 20, perdidas: 1 }),
    mes({ mes: '2026-09', pagantes_inicio: 20, perdidas: 0 }),
    mes({ mes: '2026-08', pagantes_inicio: 20, perdidas: 0 }),
    mes({ mes: '2026-07', pagantes_inicio: 10, perdidas: 0 }),
    mes({ mes: '2026-06', pagantes_inicio: 10, perdidas: 0 }),
    mes({ mes: '2026-05', pagantes_inicio: 10, perdidas: 9 }),
  ]

  it('o churn mensal é das redes pagantes que deixaram de pagar nos 6 meses fechados, sem o mês corrente', () => {
    const r = montarRelatorio(dados({ meses }))
    // 2 perdidas sobre 100 meses-rede pagantes (20+20+20+20+10+10).
    expect(r.churnMensal).toBeCloseTo(0.02)
  })

  it('o LTV é o ticket médio dividido pelo churn mensal', () => {
    const r = montarRelatorio(dados({ meses }))
    // R$ 250,00 ÷ 2% = R$ 12.500,00.
    expect(r.ltv).toBe(1_250_000)
  })

  it('sem nenhuma pagante no começo dos meses fechados, o churn é sem dado; sem perda, o LTV é sem dado', () => {
    expect(montarRelatorio(dados({ meses: [mes({ mes: '2026-12', fechado: false })] })).churnMensal).toBeNull()
    const semPerda = montarRelatorio(dados({ meses: [mes({ mes: '2026-11', pagantes_inicio: 5 })] }))
    expect(semPerda.churnMensal).toBe(0)
    expect(semPerda.ltv).toBeNull()
  })
})

describe('mês a mês', () => {
  it('do mais recente para o mais antigo, com o saldo do MRR e o nome do mês', () => {
    const r = montarRelatorio(dados({ meses: [
      mes({ mes: '2026-11', novo: 10_000, reativado: 1_000, expansao: 2_000, contracao: 500, perdido: 3_000 }),
      mes({ mes: '2026-12', fechado: false, novo: 5_000 }),
    ] }))
    expect(r.meses.map(m => m.rotulo)).toEqual(['dez/2026', 'nov/2026'])
    expect(r.meses[1]?.saldo).toBe(9_500)
    expect(r.meses[0]?.aberto).toBe(true)
  })

  it('o nome do mês', () => {
    expect(rotuloDoMes('2026-01')).toBe('jan/2026')
    expect(rotuloDoMes('2027-03')).toBe('mar/2027')
  })
})

describe('o gasto com tokens do Copilot', () => {
  // O Heitor, 02/12: "inclui nos relatorios, gasto e custo médio de tokens por rede".
  it('o custo médio é o gasto do mês dividido pelas redes que usaram', () => {
    const r = montarRelatorio(dados({ meses: [
      mes({ mes: '2026-12', fechado: false, copilot_tokens: 900_000, copilot_usd: 4.5, copilot_redes: 3 }),
      mes({ mes: '2026-11', copilot_tokens: 0, copilot_usd: null, copilot_redes: 0 }),
    ] }))
    expect(r.meses[0]?.copilotMedioUsd).toBeCloseTo(1.5)
    expect(r.meses[0]?.copilotTokensMedio).toBe(300_000)
    // Sem rede que usou, sem média (não é zero).
    expect(r.meses[1]?.copilotMedioUsd).toBeNull()
    expect(r.meses[1]?.copilotTokensMedio).toBeNull()
    // O topo mostra o mês corrente.
    expect(r.copilot).toEqual({ usd: 4.5, tokens: 900_000, redes: 3, medioUsd: 1.5 })
  })

  it('custo sem registro (o modelo fora da tabela de preços) fica sem dado, nunca zero', () => {
    const r = montarRelatorio(dados({ meses: [
      mes({ mes: '2026-12', fechado: false, copilot_tokens: 1_000, copilot_usd: null, copilot_redes: 1 }),
    ] }))
    expect(r.copilot.usd).toBeNull()
    expect(r.copilot.medioUsd).toBeNull()
    expect(r.meses[0]?.copilotTokensMedio).toBe(1_000)
  })
})

describe('por plano', () => {
  it('cada plano com a parte do MRR; sem plano tem nome', () => {
    const r = montarRelatorio(dados())
    expect(r.porPlano).toEqual([
      { plano: 'Essencial', pagantes: 3, mrr: 60_000, parte: 0.6, ticketMedio: 20_000 },
      { plano: 'Sem plano', pagantes: 1, mrr: 40_000, parte: 0.4, ticketMedio: 40_000 },
    ])
  })
})

describe('a porcentagem na tela', () => {
  it('uma casa, vírgula; sem dado é traço', () => {
    expect(porcentagem(0.0425)).toBe('4,3%')
    expect(porcentagem(0.25)).toBe('25,0%')
    expect(porcentagem(null)).toBe('—')
  })
})

describe('a migration do relatório comercial', () => {
  const dir = path.resolve(__dirname, '../../../supabase/migrations')
  const arquivo = readdirSync(dir).find(f => f.endsWith('_relatorio_comercial.sql'))
  const sql = arquivo ? readFileSync(path.join(dir, arquivo), 'utf8') : ''

  it('existe', () => expect(arquivo).toBeTruthy())

  it('o MRR de uma rede é a mesma regra do Painel (rede ligada, em dia ou em atraso, cobrança ligada)', () => {
    expect(sql).toMatch(/p_ativa and p_situacao in \('active', 'past_due'\) and p_cobranca = 'ativa'/)
  })

  it('o histórico do MRR é só do servidor: RLS ligada, sem política de leitura, as restritivas do suporte', () => {
    expect(sql).toMatch(/alter table public\.platform_mrr_historico enable row level security/)
    expect(sql).toMatch(/revoke all on table public\.platform_mrr_historico from anon, authenticated/)
    expect(sql).not.toMatch(/create policy \w+ on public\.platform_mrr_historico for/)
    for (const p of ['suporte_sem_escrita_ins', 'suporte_sem_escrita_upd', 'suporte_sem_escrita_del']) {
      expect(sql).toMatch(new RegExp(`create policy ${p} on public\\.platform_mrr_historico as restrictive`))
    }
  })

  it('o gasto com tokens sai de copilot_uso_mensal, das redes do relatório', () => {
    expect(sql).toMatch(/from public.copilot_uso_mensal/)
    expect(sql).toMatch(/'copilot_usd'/)
  })

  it('a função do relatório fica fechada à sessão e o PostgREST recarrega', () => {
    expect(sql).toMatch(/revoke execute on function public\.plataforma_relatorio_comercial\(boolean\) from public, anon, authenticated/)
    expect(sql).toMatch(/grant execute on function public\.plataforma_relatorio_comercial\(boolean\) to service_role/)
    expect(sql).toMatch(/notify pgrst, 'reload schema'/)
  })
})

describe('a migration que tira as redes [sim] do relatório e do Painel', () => {
  // O Heitor, 02/12: "sim, tira as [sim] do relatório e do painel".
  const dir = path.resolve(__dirname, '../../../supabase/migrations')
  const arquivo = readdirSync(dir).find(f => f.endsWith('_relatorio_sem_simulacao.sql'))
  const sql = arquivo ? readFileSync(path.join(dir, arquivo), 'utf8') : ''

  it('existe', () => expect(arquivo).toBeTruthy())

  it('o relatório e o Painel deixam de fora as [e2e] e as [sim]; o modo de teste conta só as [e2e] do grupo', () => {
    for (const f of ['plataforma_relatorio_comercial', 'plataforma_indicadores']) {
      const corpo = sql.slice(sql.indexOf(`create or replace function public.${f}(`))
      expect(corpo, f).toMatch(/private\.rede_do_relatorio\(t\.name, p_somente_teste, p_grupo\)/)
    }
    expect(sql).toMatch(/not p_somente_teste and p_nome not like '\[e2e\]%' and p_nome not like '\[sim\]%'/)
    expect(sql).toMatch(/p_somente_teste and p_nome like '\[e2e\]%'/)
  })

  it('as funções velhas saem e as novas ficam fechadas à sessão', () => {
    for (const f of ['plataforma_relatorio_comercial', 'plataforma_indicadores']) {
      expect(sql).toContain(`drop function if exists public.${f}(boolean);`)
      expect(sql).toContain(`revoke execute on function public.${f}(boolean, text) from public, anon, authenticated`)
      expect(sql).toContain(`grant execute on function public.${f}(boolean, text) to service_role`)
    }
    expect(sql).toMatch(/notify pgrst, 'reload schema'/)
  })
})
