'use client'

import { cloneElement, useActionState, useEffect, useId, useState } from 'react'
import { enviarSemLimpar } from '@/lib/enviar-sem-limpar'
import { Dica } from '@/components/shared/dica'
import { Check, Loader2 } from 'lucide-react'
import { maskCPFouCNPJDigitando, maskTelefoneDigitando, temDigitosDeMais } from '@estetica-os/utils'
import { AvisoDosDigitosAMais } from '@/components/shared/aviso-dos-digitos-a-mais'
import { atualizarDadosDaRede, type DadosDaRede } from '@/actions/rede'
import { rotuloDaSituacao } from '@/lib/redes/situacao'
import { nomeDoPlanoNaTela } from '@/lib/redes/texto-do-plano'
import { useFala } from '@/components/shared/uma-unidade'
import { useNoApp } from '@/lib/app-nativo/no-app'
import { O_QUE_A_CLIENTE_AVALIA, ROTULO_DO_QUE_AVALIA, TEXTO_DA_NOTA_DO_PROCEDIMENTO } from '@/lib/avaliacao/notas'
import { useFuso } from '@/components/shared/fuso'
import { avisoDoPrazoDaRede } from '@/lib/configuracoes/prazos-da-rede'

/**
 * Configurações → Geral: os dados da própria rede.
 *
 * A aba existia dizendo "em breve" desde que a tela nasceu, e o dado que ela
 * deveria mostrar já estava no banco — o nome, o documento e o contato da rede
 * só podiam ser mudados por SQL. Pedido do Heitor em 2026-09-25.
 *
 * O que NÃO se edita aqui está na tela, em cinza, e não escondido:
 *
 * - **o endereço do app da cliente** — o da UNIDADE (`/<unidade>/cliente`),
 *   inteiro (A4 da 6ª simulação: aqui aparecia o identificador da rede,
 *   `tenants.slug`, que não abre tela nenhuma, e a dona não sabia qual dar à
 *   cliente);
 * - **o plano**, que quem define é a assinatura.
 */
export function SettingsGeral({ rede, podeEditar, naRede = true, daAdmin = false, appDaCliente = [], noApp = false }: {
  rede: DadosDaRede; podeEditar: boolean; /** A aba Assinatura só existe no portal da rede. */ naRede?: boolean
  /** AS-15: a assinatura é só da Admin da rede (o cargo de sistema gravado) — só ela é mandada à aba. */
  daAdmin?: boolean
  /** O endereço do app da cliente, por unidade ativa (A4) — inteiro, para mandar. */
  appDaCliente?: { unidade: string; url: string }[]
  /** O servidor viu a marca do app no pedido (`pedidoVemDoApp`). */
  noApp?: boolean
}) {
  const fuso = useFuso()
  // No app, os links de pagar somem e a dica não fala em pagamento (o Heitor, 2026-12-03).
  const naCasca = useNoApp(noApp)
  const [estado, enviar, enviando] = useActionState(atualizarDadosDaRede, undefined)
  const [salvo, setSalvo] = useState(false)

  // O "salvo" é um aviso, não um estado: ele some sozinho, senão fica na tela
  // dizendo que algo acabou de acontecer muito depois de ter acontecido.
  // Acender o aviso é no render, quando chega um resultado novo; o efeito só
  // cuida de apagá-lo (e recomeça a contagem a cada salvamento).
  const [estadoVisto, setEstadoVisto] = useState(estado)
  if (estadoVisto !== estado) {
    setEstadoVisto(estado)
    if (estado && 'success' in estado) setSalvo(true)
  }
  useEffect(() => {
    if (!salvo) return
    const id = setTimeout(() => setSalvo(false), 4000)
    return () => clearTimeout(id)
  }, [salvo, estado])

  const erro = estado && 'error' in estado ? estado.error : null

  // O documento e o telefone com a máscara ENQUANTO se digita (J-2): eram
  // crus ("11222333000181", "5548999990000"). O servidor grava o documento só
  // com os dígitos e o telefone no formato que aparece aqui — salvar não o muda.
  const [documento, setDocumento] = useState(maskCPFouCNPJDigitando(rede.document ?? ''))
  const [telefone, setTelefone] = useState(maskTelefoneDigitando(rede.phone ?? ''))
  // A2 da 64ª (A16 da 18ª): a máscara corta em 11 dígitos; o campo diz o que ficou.
  const [digitosAMais, setDigitosAMais] = useState(false)
  // A clínica de uma unidade não fala "rede" (F8).
  const fala = useFala()
  // Os prazos acima do comum AVISAM e salvam (o Heitor, 25/11: "Se não for
  // impossível, ainda que improvável, pode ser feito."): o campo guarda o que
  // se digita para o aviso aparecer ao lado, antes do Salvar.
  const [prazoPortal, setPrazoPortal] = useState(String(rede.prazoPortalHoras))
  const [validadePlano, setValidadePlano] = useState(String(rede.validadeDoPlanoDias))

  return (
    // Três cartões e um Salvar (A1 da 34ª simulação, princípio 7): os dados da
    // rede, o que vale no app da cliente e as regras do pacote — cada assunto
    // no seu cartão, com o nome dele. O "Dados da rede" misturava os três.
    <form action={enviar} onSubmit={enviarSemLimpar(enviar)} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <section className="card" data-cartao-da-geral="rede" style={cartao}>
        {/* As explicações da aba moram na dica (2026-11-16 — eram parágrafos fixos). */}
        <div style={linhaDoTitulo}>
          <h2 style={tituloDoCartao}>{fala('Dados da rede')}</h2>
          <Dica rotulo="Sobre estes dados">
            Aparecem nos documentos e nas mensagens que a rede manda.
          </Dica>
        </div>

        {/* Quem não edita (a gerente de unidade fixa, quem só vê) lê o texto, não um campo
            apagado que parece editável e não tem Salvar (A2 da 13ª, F70; princípio 7). */}
        {!podeEditar && (
          <div className="grade-de-campos" data-geral-so-leitura>
            <SoLeitura rotulo={fala('Nome da rede')} valor={rede.name} />
            <SoLeitura rotulo="CNPJ ou CPF" valor={documento || '—'} />
            <SoLeitura rotulo="E-mail" valor={rede.email || '—'} />
            <SoLeitura rotulo="Telefone" valor={telefone || '—'} />
            <SoLeitura rotulo="Site" valor={rede.website || '—'} />
          </div>
        )}

        {podeEditar && (
          <div className="grade-de-campos">
            <Campo rotulo={fala('Nome da rede')} obrigatorio>
              <input name="name" className="field" defaultValue={rede.name} disabled={!podeEditar} required />
            </Campo>

            <Campo rotulo="CNPJ ou CPF">
              <input name="document" className="field" value={documento} disabled={!podeEditar}
                onChange={e => setDocumento(maskCPFouCNPJDigitando(e.target.value))}
                inputMode="numeric" placeholder="00.000.000/0000-00" />
            </Campo>

            <Campo rotulo="E-mail">
              <input name="email" type="email" className="field" defaultValue={rede.email ?? ''} disabled={!podeEditar} />
            </Campo>

            <Campo rotulo="Telefone" depois={digitosAMais ? <AvisoDosDigitosAMais ficou={telefone} /> : null}>
              <input name="phone" className="field" value={telefone} disabled={!podeEditar}
                onChange={e => { setDigitosAMais(temDigitosDeMais(e.target.value)); setTelefone(maskTelefoneDigitando(e.target.value)) }}
                inputMode="tel" placeholder="(00) 00000-0000" />
            </Campo>

            <Campo rotulo="Site">
              <input name="website" className="field" defaultValue={rede.website ?? ''} disabled={!podeEditar}
                placeholder="bellaris.com.br" />
            </Campo>
          </div>
        )}

        {/* O que não se edita, à vista. */}
        <div style={{
          display: 'flex', flexWrap: 'wrap', gap: 20,
          borderTop: '1px solid var(--hairline)', paddingTop: 14,
        }}>
          {/* A situação é estado: fica à vista; o "onde se vê / quem cuida" vai para a dica. */}
          <SoLeitura rotulo="Plano" valor={nomeDoPlanoNaTela(rede.planName, rede.planStatus)}
            estado={`${rotuloDaSituacao(rede.planStatus)}.`}
            porque={naRede && daAdmin ? (naCasca ? 'Veja as faturas na aba Assinatura.' : 'Veja faturas e pagamento na aba Assinatura.') : fala('A assinatura fica com quem administra a rede.')} />
          <SoLeitura rotulo={fala('Rede criada em')}
            valor={new Date(rede.criadaEm).toLocaleDateString('pt-BR', { timeZone: fuso })} />
        </div>
      </section>

      <section className="card" data-cartao-da-geral="app" style={cartao}>
        {/* A4 da 6ª simulação: era o identificador da rede ("/{rede.slug}"), que
            não abre tela nenhuma, e a dona não sabia qual endereço dar à cliente. */}
        <div data-app-da-cliente style={{ maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={linhaDoTitulo}>
            <h2 style={tituloDoCartao}>App da cliente</h2>
            <Dica rotulo="Sobre o app da cliente">
              É o endereço que se dá à cliente: ela entra com o e-mail (a senha inicial é o CPF ou, sem ele, o passaporte ou o RNE), e o acesso se cria na ficha dela.
              {appDaCliente.length > 1 ? ' Qualquer unidade abre a mesma ficha.' : ''}
            </Dica>
          </div>
          {appDaCliente.map(a => (
            <p key={a.url} style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)', overflowWrap: 'anywhere' }}>
              {appDaCliente.length > 1 && <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>{a.unidade}: </span>}
              {a.url}
            </p>
          ))}
        </div>

        {!podeEditar && (
          <div className="grade-de-campos">
            <SoLeitura rotulo="Prazo do portal" valor={`${rede.prazoPortalHoras} ${rede.prazoPortalHoras === 1 ? 'hora' : 'horas'}`}
              porque="É o prazo para a cliente remarcar ou cancelar o agendamento pelo app: até quantas horas antes do horário." />
            <SoLeitura rotulo="O que a cliente avalia" valor={ROTULO_DO_QUE_AVALIA[rede.oQueAClienteAvalia]} />
            <SoLeitura rotulo="Validade do plano proposto" valor={`${rede.validadeDoPlanoDias} ${rede.validadeDoPlanoDias === 1 ? 'dia' : 'dias'}`} />
          </div>
        )}

        {podeEditar && (
          <div className="grade-de-campos">
            <Campo rotulo="Prazo do portal (horas)" dica="É o prazo para a cliente remarcar ou cancelar o agendamento pelo app: até quantas horas antes do horário. Depois, só falando com a equipe. Não é a validade do plano proposto, que é em dias."
              nome="portal_prazo_alteracao_horas" aviso={avisoDoPrazoDaRede('portal_prazo_alteracao_horas', numeroOuNada(prazoPortal))}>
              <input name="portal_prazo_alteracao_horas" type="number" min={0} step={1} className="field"
                value={prazoPortal} onChange={e => setPrazoPortal(e.target.value)} disabled={!podeEditar} inputMode="numeric" />
            </Campo>

            <Campo rotulo="O que a cliente avalia" dica={`Ao confirmar o atendimento pelo app. A nota do atendimento vale para quem atendeu. ${TEXTO_DA_NOTA_DO_PROCEDIMENTO}`}>
              <select name="avaliacao_o_que" className="field" defaultValue={rede.oQueAClienteAvalia} disabled={!podeEditar}>
                {O_QUE_A_CLIENTE_AVALIA.map(o => <option key={o} value={o}>{ROTULO_DO_QUE_AVALIA[o]}</option>)}
              </select>
            </Campo>

            <Campo rotulo="Validade do plano proposto (dias)" dica="O app da cliente mostra o plano proposto com “Válido até”, contando desde quando foi proposto."
              nome="plano_validade_dias" aviso={avisoDoPrazoDaRede('plano_validade_dias', numeroOuNada(validadePlano))}>
              <input name="plano_validade_dias" type="number" min={1} step={1} className="field"
                value={validadePlano} onChange={e => setValidadePlano(e.target.value)} disabled={!podeEditar} inputMode="numeric" />
            </Campo>
          </div>
        )}
      </section>

      <section className="card" data-cartao-da-geral="pacotes" style={cartao}>
        <h2 style={tituloDoCartao}>Pacotes</h2>

        {!podeEditar && (
          <div className="grade-de-campos">
            <SoLeitura rotulo="Pacote com valor em aberto" valor={TEXTO_DO_CREDIARIO[rede.regrasDoPacote.crediarioLibera ? 'sim' : 'nao']} />
            <SoLeitura rotulo="Pacote vencido" valor={TEXTO_DO_VENCIDO[rede.regrasDoPacote.vencidoCancela ? 'sim' : 'nao']} />
          </div>
        )}

        {/* Itens 8 e 9 da auditoria (decisões do Claude pelo princípio 1, 2026-11-18): duas
            regras do pacote que são da rede, com o padrão de antes (lib/pacotes/regras.ts). */}
        {podeEditar && (
          <div className="grade-de-campos">
            <Campo rotulo="Pacote com valor em aberto" dica="O pacote vendido no crediário (ou a receber) ainda não pago. Liberando, a cliente agenda as sessões e a ficha avisa o que falta; sem liberar, as sessões esperam o pagamento, e a tela diz o porquê.">
              <select name="pacote_crediario_libera" className="field" defaultValue={rede.regrasDoPacote.crediarioLibera ? 'sim' : 'nao'} disabled={!podeEditar}>
                <option value="sim">{TEXTO_DO_CREDIARIO.sim}</option>
                <option value="nao">{TEXTO_DO_CREDIARIO.nao}</option>
              </select>
            </Campo>

            <Campo rotulo="Pacote vencido" dica="Cancelando, o pacote vencido com sessões que sobraram se cancela na ficha pela mesma conta do cancelamento de sempre: as sessões que sobraram e o que volta à cliente.">
              <select name="pacote_vencido_cancela" className="field" defaultValue={rede.regrasDoPacote.vencidoCancela ? 'sim' : 'nao'} disabled={!podeEditar}>
                <option value="nao">{TEXTO_DO_VENCIDO.nao}</option>
                <option value="sim">{TEXTO_DO_VENCIDO.sim}</option>
              </select>
            </Campo>
          </div>
        )}
      </section>

      {erro && (
        <p style={{
          fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--danger)',
          background: 'var(--danger-soft)', border: '1px solid var(--danger-border)',
          borderRadius: 8, padding: '8px 12px',
        }}>
          {erro}
        </p>
      )}

      {podeEditar && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <button type="submit" className="btn-primary" disabled={enviando}>
            {enviando ? <><Loader2 size={14} className="animate-spin" /> Salvando…</> : 'Salvar'}
          </button>
          {salvo && (
            <span style={{
              display: 'inline-flex', alignItems: 'center', gap: 4,
              fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--success)',
            }}>
              <Check size={14} /> Salvo
            </span>
          )}
        </div>
      )}
    </form>
  )
}

/** Cada cartão da aba e o título dele (A1 da 34ª). */
const cartao = { display: 'flex', flexDirection: 'column', gap: 18 } as const
const linhaDoTitulo = { display: 'flex', alignItems: 'center', gap: 6 } as const
const tituloDoCartao = { fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' } as const

/** As opções das regras do pacote (itens 8 e 9 da auditoria), na tela e na leitura. */
const TEXTO_DO_CREDIARIO = { sim: 'Libera as sessões e avisa o que falta', nao: 'Libera as sessões só depois de pago' } as const
const TEXTO_DO_VENCIDO   = { nao: 'Não se cancela', sim: 'Pode ser cancelado, com a devolução' } as const

/** O valor digitado para o aviso de "acima do comum"; vazio ou ilegível, NaN (sem aviso). */
const numeroOuNada = (v: string) => (v.trim() ? Number(v) : Number.NaN)

/**
 * O campo com o rótulo ligado (htmlFor/id). A `dica` (o que o campo faz) mora no
 * "i" ao lado do rótulo (2026-11-16 — era uma linha embaixo do campo), FORA do
 * <label>: dentro dele, o botão da dica seria o primeiro controle e levaria o rótulo.
 */
function Campo({ rotulo, dica, obrigatorio, nome, aviso, depois, children }: {
  rotulo: string
  dica?: string
  obrigatorio?: boolean
  /** O nome do campo, na marca do aviso (`data-acima-do-comum`). */
  nome?: string
  /** Princípio 2: o valor acima do comum — avisa ao lado do campo, e salva como está. */
  aviso?: string | null
  /** O que vem embaixo do campo (o telefone com dígitos a mais — A2 da 64ª). */
  depois?: React.ReactNode
  children: React.ReactElement<{ id?: string }>
}) {
  const id = useId()
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
        <label htmlFor={id} style={{
          fontSize: 'var(--text-xs-sz)', fontWeight: 'var(--weight-bold)',
          color: 'var(--text-muted)', letterSpacing: '0.04em',
        }}>
          {rotulo}{obrigatorio && <span style={{ color: 'var(--brand)' }}> *</span>}
        </label>
        {dica && <Dica rotulo={`Sobre: ${rotulo}`}>{dica}</Dica>}
      </span>
      {cloneElement(children, { id })}
      {depois}
      {aviso && (
        <span role="status" data-acima-do-comum={nome} style={{ fontSize: 'var(--text-2xs)', color: 'var(--warning)', fontWeight: 'var(--weight-semibold)' }}>
          {aviso}
        </span>
      )}
    </div>
  )
}

/** O dado só para ler. `estado` (a situação) fica à vista; o `porque` mora na dica ao lado do rótulo (2026-11-16). */
function SoLeitura({ rotulo, valor, estado, porque }: { rotulo: string; valor: string; estado?: string; porque?: string }) {
  return (
    <div style={{ minWidth: 150 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 2 }}>
        <p className="overline">{rotulo}</p>
        {porque && <Dica rotulo={`Sobre: ${rotulo}`}>{porque}</Dica>}
      </div>
      <p style={{ fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text)' }}>{valor}</p>
      {estado && (
        <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 2, maxWidth: 260 }}>
          {estado}
        </p>
      )}
    </div>
  )
}
