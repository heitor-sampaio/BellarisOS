'use client'

import { useState } from 'react'
import { useRouter, usePathname, useSearchParams } from 'next/navigation'
import { PlanejamentoTratamento } from '@/components/branch/planejamento-tratamento'
import { PlanejamentoInjetaveis } from '@/components/branch/planejamento-injetaveis'
import type { TreatmentProcedure, AvailableProduct } from '@/components/branch/treatment-plan-editor'
import { rotaComParams } from '@/lib/query-params'
import { SegSelect } from '@/components/shared/seg-select'

type Aba = 'tratamento' | 'injetaveis'

/**
 * Os planejamentos do cliente, lado a lado.
 *
 * São duas coisas irmãs e de naturezas diferentes — o plano de tratamento é
 * comercial (vira venda no checkout), o mapa de injetáveis é clínico (vira
 * registro no prontuário) — mas ambas são do CLIENTE e se abrem de qualquer
 * atendimento. Daí a mesma casa, com abas.
 *
 * Na ficha do cliente (`navegarPorUrl`), a aba e o que está aberto moram na
 * URL: o voltar do aparelho anda um passo de cada vez — plano → lista de
 * planos → aba anterior → lista de clientes — em vez de sair da ficha inteira.
 * Dentro de um atendimento não: ali a URL é a do atendimento, e empurrar
 * histórico atrapalharia quem está no meio de uma sessão.
 */
export function PainelPlanejamento({
  clientId, branchId, slug, appointmentId = null,
  procedures, availableProducts = [],
  podeEditarInjetaveis, podeMontarPlano, podeAnotarNoPlano = true, podeVerInjetaveis, podeVerPlanos = true, podeReceber = false, navegarPorUrl = false, planoNaTela = false,
  abaInicial = 'tratamento', onIrAoTratamento, faltamAsDores = false, unidadesDoPlano = [], onAbrirInjetavel,
}: {
  clientId:       string
  branchId:       string
  slug:           string
  appointmentId?: string | null
  procedures:     TreatmentProcedure[]
  availableProducts?: AvailableProduct[]
  /**
   * Cria, edita e registra a aplicação no mapa de injetáveis: quem realiza o
   * atendimento — o Atendimento em Gerenciar (o Heitor, 2026-11-23: "o mapa de
   * injetaveis é pra quem realiza atendimento"). Ver é do Prontuário em Ver
   * (`podeVerInjetaveis`).
   */
  podeEditarInjetaveis: boolean
  /**
   * Monta o plano de tratamento: o Atendimento em Gerenciar com a unidade do
   * plano ao alcance (`montaPlano`, UM3).
   */
  podeMontarPlano:  boolean
  /** A anotação clínica do plano: o Prontuário em Gerenciar (PT2). */
  podeAnotarNoPlano?: boolean
  /**
   * O mapa de injetáveis é PRONTUÁRIO (§9.4): sem `medical_records: VIEW` a
   * sub-aba nem aparece. É a decisão
   * clínica da tela que monta o painel (`canViewRecords`). Sem isto, a
   * recepção abria a sub-aba e ficava em "Carregando…" (D7, 2026-10-29).
   */
  podeVerInjetaveis: boolean
  /**
   * Os planos de tratamento (Agenda em Ver — `getPlanosDoCliente`). Sem eles, o
   * painel é só o de injetáveis: o cargo sem Agenda ficava em "Carregando
   * planos…" para sempre, com 500 na rede (D6 da 5ª simulação, 2026-11-01).
   */
  podeVerPlanos?: boolean
  podeReceber?:   boolean
  /** Guarda a aba e o item aberto na URL, em vez de em estado local. */
  navegarPorUrl?: boolean
  /** A avaliação já tem o editor do plano na tela: aqui não se abre outro (A29). */
  planoNaTela?:   boolean
  /** A aba em que abre (A10 da 9ª: o "Mapa de injetáveis" da sessão abre direto nos injetáveis). */
  abaInicial?:    Aba
  /** A14 da 21ª: o "Ir ao Tratamento" do plano na tela (fecha a janela e leva ao cartão). */
  onIrAoTratamento?: () => void
  /** A21 da 23ª: as "Queixas e dores" em branco (a janela diz o passo delas). */
  faltamAsDores?: boolean
  /** A ficha da rede com duas ou mais unidades: o plano novo pergunta a unidade (`PlanejamentoTratamento`). */
  unidadesDoPlano?: { id: string; name: string }[]
  /**
   * D1 da 73ª (PT-17): o planejamento de injetáveis aberto aqui, dentro do
   * atendimento, é o escolhido para ele — a janela do Finalizar pergunta se ele
   * não tem ponto (o criado e salvo vazio passava calado).
   */
  onAbrirInjetavel?: (id: string) => void
}) {
  const router   = useRouter()
  const pathname = usePathname()
  const params   = useSearchParams()

  const [abaLocal,    setAbaLocal]    = useState<Aba>(abaInicial)
  const [abertoLocal, setAbertoLocal] = useState<string | null>(null)

  const abaDaUrl = params.get('planejamento')
  const abaPedida: Aba = navegarPorUrl
    ? (abaDaUrl === 'injetaveis' ? 'injetaveis' : 'tratamento')
    : abaLocal
  // Sem o prontuário, nem pela URL: fica no plano de tratamento. Sem os planos
  // (a Agenda), só os injetáveis.
  const aba: Aba = !podeVerPlanos && podeVerInjetaveis ? 'injetaveis' : podeVerInjetaveis ? abaPedida : 'tratamento'
  const aberto = navegarPorUrl ? params.get('aberto') : abertoLocal

  function trocarAba(k: Aba) {
    if (!navegarPorUrl) { setAbaLocal(k); setAbertoLocal(null); return }
    // O item aberto é de uma aba só: mantê-lo ao trocar abriria um mapa com o
    // id de um plano.
    router.push(rotaComParams(pathname, params, {
      planejamento: k === 'tratamento' ? null : k,
      aberto: null,
    }), { scroll: false })
  }

  function abrir(id: string | null) {
    if (id && aba === 'injetaveis') onAbrirInjetavel?.(id)
    if (!navegarPorUrl) { setAbertoLocal(id); return }
    router.push(rotaComParams(pathname, params, { aberto: id }), { scroll: false })
  }

  // Os produtos do mapa são os do estoque: é o que a clínica de fato aplica, e a
  // dose do ponto é na medida de consumo deles (o Heitor, 27/11).
  const produtosInjetaveis = availableProducts.map(p => ({ name: p.name, unit: p.unit }))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {podeVerInjetaveis && podeVerPlanos && (
      <div style={{ display: 'flex', gap: 6 }}>
        <SegSelect
          options={[
            { key: 'tratamento', label: 'Plano de tratamento' },
            { key: 'injetaveis', label: 'Injetáveis' },
          ]}
          value={aba}
          onSelect={k => trocarAba(k as Aba)}
          ariaLabel="Seção do planejamento"
        />
      </div>
      )}

      {aba === 'tratamento' ? (
        <PlanejamentoTratamento
          clientId={clientId}
          branchId={branchId}
          slug={slug}
          appointmentId={appointmentId}
          procedures={procedures}
          availableProducts={availableProducts}
          podeEditar={podeMontarPlano}
          podeAnotar={podeAnotarNoPlano}
          podeReceber={podeReceber}
          abertoId={aberto}
          onAbrir={abrir}
          planoNaTela={planoNaTela}
          onIrAoTratamento={onIrAoTratamento}
          faltamAsDores={faltamAsDores}
          unidadesDoPlano={unidadesDoPlano}
        />
      ) : (
        <PlanejamentoInjetaveis
          clientId={clientId}
          branchId={branchId}
          slug={slug}
          appointmentId={appointmentId}
          produtos={produtosInjetaveis}
          podeEditar={podeEditarInjetaveis}
          abertoId={aberto}
          onAbrir={abrir}
        />
      )}
    </div>
  )
}
