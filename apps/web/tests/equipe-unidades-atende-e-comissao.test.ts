import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import path from 'node:path'

const raiz = path.join(__dirname, '..')
const fonte = (f: string) => readFileSync(path.join(raiz, f), 'utf8')

/**
 * EQ-06 / LO-03 do catálogo de Plataforma: o login abre na ÚLTIMA unidade usada
 * (PO1, aprovado na revisão — `lib/unidades/de-entrada.ts`); a principal só
 * quando não há uma. A Equipe dizia "Principal: X — o login abre nela."
 */
describe('a principal na Equipe', () => {
  it('não diz que o login abre sempre nela', () => {
    const c = fonte('components/shared/unidades-do-membro.tsx')
    expect(c).not.toMatch(/o login abre nela\./)
    expect(c).toMatch(/última unidade/)
  })
})

/**
 * UN-11/UN-12: "Mudar a equipe de unidade" (a janela de desativar a unidade).
 * - O "Atende" só vale nas unidades da pessoa (o Heitor, 2026-11-23: "uma
 *   pessoa só pode atender nas unidades que faz parte, isso é obvio"): a marca
 *   na unidade que sai vai para a unidade que entra (decisão do Claude,
 *   catálogo de 24/11, princípio 3 — o que ela fazia na que sai, faz na nova).
 * - Cada passo, um módulo; nenhuma ação pede dois (23/11): é da Equipe.
 */
describe('mudar a equipe de unidade', () => {
  it('a marca do "Atende" na unidade que sai vai para a que entra', async () => {
    const { atendeAoMudarDeUnidade } = await import('@/lib/equipe/atende')
    expect(atendeAoMudarDeUnidade(['sai', 'b'], 'sai', 'entra')).toEqual(['b', 'entra'].sort())
    expect(atendeAoMudarDeUnidade(['sai'], 'sai', 'entra')).toEqual(['entra'])
    expect(atendeAoMudarDeUnidade(['sai', 'entra'], 'sai', 'entra')).toEqual(['entra'])
    // Sem a unidade que sai, nada muda (nulo: a action não regrava o "Atende").
    expect(atendeAoMudarDeUnidade(['b'], 'sai', 'entra')).toBeNull()
    expect(atendeAoMudarDeUnidade([], 'sai', 'entra')).toBeNull()
  })

  it('pede só a Equipe em Gerenciar e grava o "Atende" junto com a unidade', () => {
    const c = fonte('actions/branches.ts')
    const ini = c.indexOf('export async function moverEquipeDaUnidade(')
    const corpo = c.slice(ini, c.indexOf('\n}\n', ini))
    expect(corpo).toMatch(/assertPermission\(ctx, 'team', 'MANAGE'\)/)
    expect(corpo).not.toMatch(/assertPermission\(ctx, 'settings'/)
    expect(corpo).toMatch(/atendeAoMudarDeUnidade\(/)
  })
})

/**
 * UN-10/UN-11: quem é "só desta unidade" ao desativar (o Heitor, 28/11, à R51:
 * "Só quem tem só ela vai junto; quem tem outra fica, e a próxima vira a
 * principal (a proposta)"). Na 44ª, a Dra. Celoí era de Xaxim (a principal) e
 * de Concórdia: a janela a dizia "só de Xaxim", e o botão a levou a Xanxerê.
 * "Outra" é outra unidade ATIVA (decisão do Claude, 28/11: só com desativadas,
 * ela fica sem onde entrar — UN-15).
 */
describe('desativar a unidade: quem é só dela', () => {
  const ativas = new Set(['xaxim', 'concordia', 'xanxere'])

  it('só desta unidade é quem não tem outra unidade ativa', async () => {
    const { soDestaUnidade } = await import('@/lib/unidades/o-que-fica')
    expect(soDestaUnidade({ branch_id: 'xaxim', outras_unidades: [] }, 'xaxim', ativas)).toBe(true)
    // A Celoí: a principal que fecha e mais Concórdia — fica.
    expect(soDestaUnidade({ branch_id: 'xaxim', outras_unidades: ['concordia'] }, 'xaxim', ativas)).toBe(false)
    // A que fecha entre as outras, com a principal ativa — fica.
    expect(soDestaUnidade({ branch_id: 'concordia', outras_unidades: ['xaxim'] }, 'xaxim', ativas)).toBe(false)
    // A outra dela já está desativada: com esta fora do ar, fica sem onde entrar.
    expect(soDestaUnidade({ branch_id: 'xaxim', outras_unidades: ['pampulha'] }, 'xaxim', ativas)).toBe(true)
    // "A rede inteira" e quem não tem a unidade, nunca.
    expect(soDestaUnidade({ branch_id: null, outras_unidades: [] }, 'xaxim', ativas)).toBe(false)
    expect(soDestaUnidade({ branch_id: 'concordia', outras_unidades: [] }, 'xaxim', ativas)).toBe(false)
  })

  it('ao desativar, a próxima unidade ativa vira a principal, e a desativada continua dela', async () => {
    const { principalAoDesativar } = await import('@/lib/unidades/o-que-fica')
    const semXaxim = new Set(['concordia', 'xanxere'])
    expect(principalAoDesativar({ branch_id: 'xaxim', outras_unidades: ['concordia'] }, 'xaxim', semXaxim))
      .toEqual({ branch_id: 'concordia', outras_unidades: ['xaxim'] })
    // A próxima é a primeira ATIVA das outras, na ordem gravada.
    expect(principalAoDesativar({ branch_id: 'xaxim', outras_unidades: ['pampulha', 'xanxere', 'concordia'] }, 'xaxim', semXaxim))
      .toEqual({ branch_id: 'xanxere', outras_unidades: ['pampulha', 'concordia', 'xaxim'] })
    // Nada muda: a principal é outra, só tem ela, ou só tem desativadas.
    expect(principalAoDesativar({ branch_id: 'concordia', outras_unidades: ['xaxim'] }, 'xaxim', semXaxim)).toBeNull()
    expect(principalAoDesativar({ branch_id: 'xaxim', outras_unidades: [] }, 'xaxim', semXaxim)).toBeNull()
    expect(principalAoDesativar({ branch_id: 'xaxim', outras_unidades: ['pampulha'] }, 'xaxim', semXaxim)).toBeNull()
    expect(principalAoDesativar({ branch_id: null, outras_unidades: [] }, 'xaxim', semXaxim)).toBeNull()
  })

  it('mudar de unidade leva a pessoa à de destino, sem a que sai, e mantém as desativadas dela', async () => {
    const { unidadesAoMudar } = await import('@/lib/unidades/o-que-fica')
    expect(unidadesAoMudar({ branch_id: 'xaxim', outras_unidades: [] }, 'xaxim', 'xanxere'))
      .toEqual({ branch_id: 'xanxere', outras_unidades: [] })
    expect(unidadesAoMudar({ branch_id: 'xaxim', outras_unidades: ['pampulha'] }, 'xaxim', 'xanxere'))
      .toEqual({ branch_id: 'xanxere', outras_unidades: ['pampulha'] })
    // A que fecha entre as outras, com a principal já desativada.
    expect(unidadesAoMudar({ branch_id: 'pampulha', outras_unidades: ['xaxim'] }, 'xaxim', 'xanxere'))
      .toEqual({ branch_id: 'xanxere', outras_unidades: ['pampulha'] })
  })

  it('a janela, o "Mudar a equipe de unidade" e o desativar usam a mesma regra', () => {
    const leitura = fonte('lib/unidades/desativar.ts')
    expect(leitura).toMatch(/soDestaUnidade\(/)
    const c = fonte('actions/branches.ts')
    const mover = c.slice(c.indexOf('export async function moverEquipeDaUnidade('))
    expect(mover.slice(0, mover.indexOf('\n}\n'))).toMatch(/soDestaUnidade\(/)
    expect(mover.slice(0, mover.indexOf('\n}\n'))).toMatch(/unidadesAoMudar\(/)
    // O desativar mora num núcleo só, que a escolha do plano menor também usa
    // (R122-2, o Heitor, 17/12: os efeitos do desativar vão para onde o cron alcança, sem duplicar).
    const desativar = c.slice(c.indexOf('export async function toggleBranchStatus('))
    expect(desativar.slice(0, desativar.indexOf('\n}\n'))).toMatch(/desativarUnidade\(/)
    const nucleo = fonte('lib/unidades/desativar-unidade.ts')
    const desativarUnidade = nucleo.slice(nucleo.indexOf('export async function desativarUnidade('))
    expect(desativarUnidade.slice(0, desativarUnidade.indexOf('\n}\n'))).toMatch(/passarAPrincipalAdiante\(/)
    const adiante = nucleo.slice(nucleo.indexOf('async function passarAPrincipalAdiante('))
    expect(adiante.slice(0, adiante.indexOf('\n}\n'))).toMatch(/principalAoDesativar\(/)
    expect(adiante.slice(0, adiante.indexOf('\n}\n'))).toMatch(/revalidateTag\(`user:\$\{m\.auth_id\}`, \{ expire: 0 \}\)/)
  })
})

/**
 * O resumo da comissão no cadastro (princípio 3; o mesmo que a A6 da 24ª
 * corrigiu no chip): sem a comissão de venda dela, vale a do pacote, a do
 * produto e a da rede — "Comissão: nenhuma." escondia as três.
 */
describe('o resumo da comissão de quem não atende', () => {
  it('sem a de venda dela, diz que vale a do pacote, do produto ou da rede', async () => {
    const { resumoDaComissaoDoMembro } = await import('@/lib/equipe/textos-do-cadastro')
    expect(resumoDaComissaoDoMembro({ tipo: 'NENHUMA', valor: '', venda: '', atende: false }))
      .toBe('Comissão: a de venda do pacote, do produto ou da rede.')
    expect(resumoDaComissaoDoMembro({ tipo: 'NENHUMA', valor: '', venda: '10', atende: false })).toBe('Comissão: 10% de cada venda.')
  })
})
