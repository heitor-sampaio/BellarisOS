'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { AlertCircle, ExternalLink, RefreshCw } from 'lucide-react'
import { conferirSaudeAgora, type SaudeNaTela } from '@/actions/integrations'
import { ROTULO_DA_QUALIDADE, ROTULO_DA_SITUACAO, type Lugar, type Situacao } from '@/lib/whatsapp/saude-regras'
import { TABELA_DA_META, ROTULO_DA_CATEGORIA, type CobrancaDoNumero } from '@/lib/whatsapp/cobranca'
import { formatBRL } from '@estetica-os/utils'
import { useFuso } from '@/components/shared/fuso'
import { Dica } from '@/components/shared/dica'

const CHIP: Record<Situacao, string> = { ok: 'chip-success', atencao: 'chip-warning', parado: 'chip-danger', nao_conferido: 'chip-muted' }
const RESOLVER: Record<Lugar, string> = { pagamento: 'Cadastrar na Meta', qualidade: 'Ver a qualidade na Meta', conta: 'Abrir a conta na Meta' }
const inteiro = (n: number) => n.toLocaleString('pt-BR')
const quando = (iso: string, fuso: string) => new Date(iso).toLocaleString('pt-BR', { timeZone: fuso, day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function Linha({ rotulo, dica, ancora, children }: { rotulo: string; dica?: string; ancora?: string; children: React.ReactNode }) {
  return (
    <div className="saude-linha" data-saude={ancora}>
      <dt><span>{rotulo}</span>{dica && <Dica rotulo={`Sobre: ${rotulo}`}>{dica}</Dica>}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/** O mês deste número: o que a Meta marcou como cobrado, em reais pela tabela dela. */
function Mes({ cobranca }: { cobranca: CobrancaDoNumero | null }) {
  const c = cobranca?.porCategoria
  const partes = (['marketing', 'utility', 'authentication', 'service'] as const)
    .filter(k => (c?.[k].cobradas ?? 0) > 0).map(k => `${inteiro(c![k].cobradas)} ${k === 'service' ? '' : 'de '}${ROTULO_DA_CATEGORIA[k]}`)
  return (
    <span data-cobranca-do-mes>
      {partes.length ? <><strong>≈ {formatBRL(cobranca!.estimativa)}</strong> · {partes.join(' · ')}</> : 'Nada cobrado ainda'}
      <span className="saude-nota">{inteiro(c?.service.entregues ?? 0)} de {inteiro(TABELA_DA_META.respostasGratisPorMes)} respostas grátis no mês</span>
    </span>
  )
}

/** A saúde de um número oficial na Meta (o Heitor, 28/12/2026). */
export function SaudeDoNumero({ numeroId, ativo, saude, cobranca }: { numeroId: string; ativo: boolean; saude: SaudeNaTela; cobranca: CobrancaDoNumero | null }) {
  const router = useRouter()
  const fuso = useFuso()
  const [erro, setErro] = useState<string | null>(null)
  const [conferindo, comecar] = useTransition()

  const conferir = () => comecar(async () => {
    setErro(null)
    try {
      const r = await conferirSaudeAgora(numeroId)
      if (r.ok) router.refresh(); else setErro(r.error)
    } catch { setErro('Não consegui conferir agora. Tente de novo.') }
  })
  const recusado = saude.motivos.some(m => m.tipo === 'pagamento_recusado')
  const pagamento = recusado ? 'Recusado pela Meta' : saude.pagamento === null ? 'Não conferido' : saude.pagamento ? 'Cadastrado' : 'Não cadastrado'

  return (
    <div className="saude-do-numero">
      {ativo && (
        <div className="saude-topo">
          <span className={`chip ${CHIP[saude.situacao]}`} data-situacao={saude.situacao}>{ROTULO_DA_SITUACAO[saude.situacao]}</span>
          {saude.lidaEm && <span className="saude-nota">Conferido em {quando(saude.lidaEm, fuso)}</span>}
          <button type="button" className="btn-ghost saude-conferir" onClick={conferir} disabled={conferindo}>
            <RefreshCw size={13} className={conferindo ? 'animate-spin' : undefined} /> Conferir agora
          </button>
        </div>
      )}
      {erro && <p role="alert" className="saude-erro">{erro}</p>}

      {saude.motivos.map(m => (
        <div key={m.tipo} className="saude-motivo" data-motivo={m.tipo} {...(m.tipo === 'pagamento_recusado' ? { 'data-pagamento-recusado': '' } : {})}
          data-tom={['limitado', 'qualidade_media', 'qualidade_baixa'].includes(m.tipo) ? 'atencao' : 'parado'}>
          <AlertCircle size={14} />
          <span>
            {m.texto}
            {m.endereco && m.lugar && <>{' '}<a href={m.endereco} target="_blank" rel="noopener noreferrer">{RESOLVER[m.lugar]} <ExternalLink size={11} /></a></>}
          </span>
        </div>
      ))}

      <dl className="saude-dados">
        {ativo && <>
          <Linha rotulo="Qualidade" ancora="qualidade" dica="A nota que a Meta dá ao número, pelo que as clientes bloqueiam ou denunciam.">
            {saude.qualidade ? ROTULO_DA_QUALIDADE[saude.qualidade] : 'Não conferido'}
          </Linha>
          <Linha rotulo="Limite por dia" ancora="limite" dica="Quantas pessoas a Meta deixa abordar com template a cada 24 horas. O uso conta só o que saiu por este sistema.">
            {!saude.limite ? 'Não conferido' : saude.limite.total < 0 ? `${inteiro(saude.limite.usadas)} pessoas, sem limite`
              : `${inteiro(saude.limite.usadas)} de ${inteiro(saude.limite.total)} pessoas`}
          </Linha>
          <Linha rotulo="Pagamento" ancora="pagamento" dica="Se a conta do WhatsApp da rede tem forma de pagamento na Meta. Sem ela, os templates não saem.">{pagamento}</Linha>
        </>}
        <Linha rotulo="Este mês" ancora="mes" dica="Valores estimados pela tabela da Meta; a fatura sai na conta do WhatsApp da rede."><Mes cobranca={cobranca} /></Linha>
      </dl>
    </div>
  )
}
