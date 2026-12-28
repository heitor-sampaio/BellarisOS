'use client'

import { useState, useTransition, useSyncExternalStore } from 'react'
import { useRouter } from 'next/navigation'
import {
  Phone, CheckCircle2, AlertCircle, Loader2, ChevronDown, ExternalLink, Megaphone,
  Instagram, Mail, AlertTriangle,
} from 'lucide-react'
import {
  salvarNumeroWhatsApp, testWhatsAppConnection,
  saveAdsConfig, testAdsConnection,
  confirmMetaAdsSelection, disconnectMetaAds, fetchMetaAdAccounts,
  confirmMetaPageSelection, disconnectMetaMessaging,
} from '@/actions/integrations'
import type { IntegrationConfig, NumeroNaTela, OpcoesDeVinculo } from '@/actions/integrations'
import { GastoDoWhatsapp, type GastoNaTela } from '@/components/admin/gasto-do-whatsapp'
import { ListaDeNumeros, UsoDasConexoes } from '@/components/admin/lista-de-numeros'
import { nomeDoProvedor } from '@/lib/whatsapp/nome-do-provedor'
import type { WhatsAppConfig } from '@/lib/whatsapp/types'
import { UazapiConnect } from '@/components/admin/uazapi-connect'
import { SegSelect } from '@/components/shared/seg-select'
import { MODOS_OFICIAIS, modoDaConfig, type ModoOficial } from '@/lib/whatsapp/modo-oficial'
import { navegarInteira } from '@/lib/navegacao-inteira'
import { ConectarWhatsAppPelaMeta } from '@/components/admin/conectar-whatsapp-meta'
import { AVISO_DE_COBRANCA } from '@/lib/whatsapp/cobranca'
import { Dica } from '@/components/shared/dica'

/**
 * Origem do site, resolvida só depois de montar.
 *
 * `window.location.origin` não existe no servidor, e o fallback literal fazia
 * o texto renderizado divergir do hidratado — o React descartava a árvore da
 * tela de integrações inteira. Vazio no primeiro render, real logo depois.
 */
function useOrigem(): string {
  // `useSyncExternalStore` com o valor do servidor vazio: é o jeito do React de
  // ler algo do navegador sem divergir na hidratação (nem setState em efeito).
  return useSyncExternalStore(semAssinatura, () => window.location.origin, () => '')
}
const semAssinatura = () => () => {}
type ProviderType = WhatsAppConfig['provider']

function Field({
  label, name, value, onChange, type = 'text', placeholder, hint,
}: {
  label: string; name: string; value: string; onChange: (v: string) => void
  type?: string; placeholder?: string; hint?: string
}) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      {/* O `hint` mora na dica ao lado do rótulo (2026-11-16 — era uma linha embaixo do campo). */}
      <span style={linhaComDica}>
        <label style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
          {label}
        </label>
        {hint && <Dica rotulo={`Sobre o campo ${label}`}>{hint}</Dica>}
      </span>
      <input
        name={name}
        type={type}
        value={value}
        onChange={e => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete="off"
        className="field"
        style={{ fontSize: 'var(--text-base-sz)' }}
      />
    </div>
  )
}

/** O rótulo (ou título) com a dica ao lado — a explicação mora na dica (docs/regras/design.md). */
const linhaComDica = { display: 'inline-flex', alignItems: 'center', gap: 6 } as const

function ConnectionStatus({ ok, detail }: { ok: boolean; detail?: string }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 7,
      padding: '8px 12px', borderRadius: 8,
      background: ok ? 'var(--success-bg)' : 'var(--danger-soft)',
      border: `1px solid ${ok ? 'color-mix(in srgb, var(--success) 20%, transparent)' : 'color-mix(in srgb, var(--danger) 20%, transparent)'}`,
      fontSize: 'var(--text-sm-sz)', fontWeight: 600,
      color: ok ? 'var(--success)' : 'var(--danger)',
    }}>
      {ok
        ? <CheckCircle2 size={14} />
        : <AlertCircle size={14} />
      }
      {ok
        ? `Conectado${detail ? ` · ${detail}` : ''}`
        : `Falha de conexão${detail ? ` · ${detail}` : ''}`
      }
    </div>
  )
}

/**
 * O que o salvar devolveu além do "salvo": o erro e os avisos (a inscrição da
 * conta nos webhooks, os templates). Os formulários manuais descartavam os
 * dois — o número "conectava" e nada dizia que nenhuma mensagem chegaria.
 */
function RetornoDoSalvar({ erro, avisos }: { erro: string | null; avisos: string[] }) {
  if (!erro && avisos.length === 0) return null
  return (
    <div role="alert" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {erro && (
        <p style={{ display: 'flex', alignItems: 'flex-start', gap: 6, fontSize: 'var(--text-sm-sz)', color: 'var(--danger)' }}>
          <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} /> {erro}
        </p>
      )}
      {avisos.map(a => (
        <p key={a} data-aviso-do-salvar style={{
          display: 'flex', alignItems: 'flex-start', gap: 7, margin: 0,
          padding: '9px 11px', borderRadius: 8, lineHeight: 'var(--leading-normal)',
          background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
          fontSize: 'var(--text-sm-sz)', color: 'var(--warning)',
        }}>
          <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} /> <span>{a}</span>
        </p>
      ))}
    </div>
  )
}

// --- uazapi: conta própria (formulário manual) --------------------------------------------------------

function UazapiForm({ numero, nomeDoNumero }: { numero?: NumeroNaTela; nomeDoNumero?: string }) {
  const origem = useOrigem()
  const existing = (numero?.config ?? {}) as Record<string, string>
  const [token,      setToken]      = useState(existing.token ?? '')
  const [baseUrl,    setBaseUrl]    = useState(existing.baseUrl ?? '')
  const [isActive,   setIsActive]   = useState(numero?.isActive ?? false)
  const [testResult, setTestResult] = useState<{ ok: boolean; detail?: string } | null>(null)
  const [isPending,  startTransition] = useTransition()
  const [isTesting,  startTest]       = useTransition()
  const [saved,      setSaved]        = useState(false)

  // O número que ESTE formulário grava (senão cada "Testar" criava uma caixa nova).
  const [idSalvo,    setIdSalvo]    = useState<string | null>(numero?.id ?? null)
  const [retorno,    setRetorno]    = useState<{ erro: string | null; avisos: string[] }>({ erro: null, avisos: [] })

  async function gravar() {
    const res = await salvarNumeroWhatsApp(idSalvo, 'uazapi', { token, baseUrl }, isActive, nomeDoNumero ? { rotulo: nomeDoNumero } : undefined)
    if (res.numeroId) setIdSalvo(res.numeroId)
    setRetorno({ erro: res.ok ? null : (res.error ?? 'Não consegui salvar.'), avisos: res.avisos ?? [] })
    return res
  }

  function handleSave() {
    setSaved(false)
    startTransition(async () => {
      const res = await gravar()
      if (res.ok) setSaved(true)
    })
  }

  // Salva e testa o número DESTE formulário, não o padrão da rede (F7c).
  function handleTest() {
    setTestResult(null)
    startTest(async () => {
      const res = await gravar()
      if (!res.ok || !res.numeroId) return
      setTestResult(await testWhatsAppConnection('uazapi', res.numeroId))
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>

      <Field
        label="Token"
        name="token"
        value={token}
        onChange={setToken}
        type="password"
        placeholder="Token da instância"
      />
      <Field
        label="Servidor (URL base)"
        name="baseUrl"
        value={baseUrl}
        onChange={setBaseUrl}
        placeholder="https://servidor.da.sua.conta"
        hint="O endereço do servidor da sua conta. Sem ele, usa o servidor padrão do BellarisOS."
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4 }}>
        <input
          id="uazapi-active"
          type="checkbox"
          checked={isActive}
          onChange={e => setIsActive(e.target.checked)}
          style={{ width: 16, height: 16, cursor: 'pointer' }}
        />
        <label htmlFor="uazapi-active" style={{ fontSize: 'var(--text-base-sz)', cursor: 'pointer', color: 'var(--text)' }}>
          Ativar esta conexão
        </label>
      </div>

      {testResult && <ConnectionStatus ok={testResult.ok} detail={testResult.detail} />}
      <RetornoDoSalvar erro={retorno.erro} avisos={retorno.avisos} />

      {saved && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-base-sz)', color: 'var(--success)', fontWeight: 700 }}>
          <CheckCircle2 size={14} /> Configuração salva.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={handleTest}
          disabled={!token || isTesting}
          className="btn-secondary"
        >
          {isTesting ? <Loader2 size={14} className="animate-spin" /> : <Phone size={14} />}
          Testar conexão
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!token || isPending}
          className="btn-primary"
        >
          {isPending ? <Loader2 size={14} className="animate-spin" /> : null}
          Salvar
        </button>
      </div>

      <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)' }}>
        URL do webhook:{' '}
        <code style={{ background: 'var(--bg-app)', padding: '2px 6px', borderRadius: 4, fontSize: 'var(--text-2xs)' }}>
          {origem}/api/webhooks/whatsapp-web
        </code>
      </p>
    </div>
  )
}

// --- WhatsApp Oficial form ----------------------------------------------------

/**
 * A escolha de como o número chega à API oficial.
 *
 * O texto é a parte que importa: quem lê é quem opera a clínica, e a decisão
 * tem uma consequência que não dá para desfazer sozinho — no modo Cloud API o
 * aplicativo do celular deixa de atender por aquele número. Por isso o
 * "atenção" de cada modo fica em destaque, e não escondido num link.
 */
function EscolhaDoModoOficial({ modo, onEscolher }: {
  modo: ModoOficial
  onEscolher: (m: ModoOficial) => void
}) {
  const escolhido = MODOS_OFICIAIS[modo]
  const ehMigracao = modo === 'cloud_api'

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div>
        {/* A apresentação mora na dica; o "atenção" de cada modo continua à vista, abaixo. */}
        <p style={{
          ...linhaComDica,
          fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)',
          letterSpacing: '0.04em', marginBottom: 10,
        }}>
          <span>COMO CONECTAR O NÚMERO</span>
          <Dica rotulo="Sobre os dois modos da API oficial">
            Os dois usam a API oficial da Meta. O que muda é o que acontece com o
            aplicativo que está no celular hoje.
          </Dica>
        </p>
        <SegSelect
          options={Object.values(MODOS_OFICIAIS).map(m => ({ key: m.chave, label: m.rotulo }))}
          value={modo}
          onSelect={m => onEscolher(m as ModoOficial)}
          ariaLabel="Como conectar o número à API oficial"
        />
      </div>

      <div className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
          {escolhido.resumo}
        </p>

        <ListaDoModo titulo="Como fica o atendimento" itens={escolhido.comoFica} />
        <ListaDoModo titulo="O que precisa ter antes" itens={escolhido.exige} />

        <p style={{
          display: 'flex', gap: 8, alignItems: 'flex-start',
          fontSize: 'var(--text-sm-sz)', lineHeight: 'var(--leading-normal)',
          fontWeight: ehMigracao ? 600 : 400,
          color: ehMigracao ? 'var(--danger)' : 'var(--text-muted)',
          background: ehMigracao ? 'var(--danger-soft)' : 'transparent',
          border: ehMigracao ? '1px solid var(--danger-border)' : 'none',
          borderRadius: 8,
          padding: ehMigracao ? '9px 11px' : 0,
        }}>
          {ehMigracao && <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />}
          <span>{escolhido.atencao}</span>
        </p>
      </div>
    </div>
  )
}

function ListaDoModo({ titulo, itens }: { titulo: string; itens: readonly string[] }) {
  return (
    <div>
      <p className="overline" style={{ marginBottom: 5 }}>{titulo}</p>
      <ul style={{ margin: 0, padding: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 5 }}>
        {itens.map(t => (
          <li key={t} style={{
            display: 'flex', gap: 8, alignItems: 'flex-start',
            fontSize: 'var(--text-sm-sz)', color: 'var(--text-soft)',
            lineHeight: 'var(--leading-snug)',
          }}>
            <span aria-hidden style={{
              flexShrink: 0, width: 4, height: 4, borderRadius: '50%',
              background: 'var(--brand)', marginTop: 7,
            }} />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Os campos da credencial colada à mão. Com o cadastro pela Meta disponível,
 * eles descem para um "avançado" recolhido: servem à clínica que tem um app
 * PRÓPRIO na Meta; a que não tem conecta pelo botão.
 */
function CredencialManual({ recolhida, children }: { recolhida: boolean; children: React.ReactNode }) {
  if (!recolhida) return <>{children}</>
  return (
    <details className="card" style={{ padding: '12px 16px' }}>
      <summary style={{ cursor: 'pointer', fontSize: 'var(--text-sm-sz)', fontWeight: 700, color: 'var(--text-muted)' }}>
        Conectar com as credenciais de um app próprio da Meta (avançado)
      </summary>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginTop: 14 }}>{children}</div>
    </details>
  )
}

/**
 * A caixa conectada pelo cadastro incorporado: não tem credencial para editar
 * (o token fica no servidor). Liga, desliga e reconecta.
 */
function CaixaDoCadastro({ numero, configId, appId }: { numero: NumeroNaTela; configId: string | null; appId: string | null }) {
  const modo = modoDaConfig(numero.config as Record<string, string>)
  const [isActive, setIsActive] = useState(numero.isActive)
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)

  function alternar(ativo: boolean) {
    setIsActive(ativo)
    setErro(null)
    iniciar(async () => {
      const r = await salvarNumeroWhatsApp(numero.id, 'official', {}, ativo)
      if (!r.ok) { setErro(r.error ?? 'Não consegui salvar.'); setIsActive(!ativo) }
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
        <p style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
          <CheckCircle2 size={14} color="var(--success)" /> <span>Conectado pela Meta</span>
          <Dica rotulo="Como trocar de número ou de conta">
            Para trocar de número ou de conta, conecte de novo pela Meta.
          </Dica>
        </p>
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
          {MODOS_OFICIAIS[modo].rotulo} · {numero.label}
        </p>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input id="official-active" type="checkbox" checked={isActive} disabled={pendente}
          onChange={e => alternar(e.target.checked)} style={{ width: 16, height: 16, cursor: 'pointer' }} />
        <label htmlFor="official-active" style={{ fontSize: 'var(--text-base-sz)', cursor: 'pointer', color: 'var(--text)' }}>
          Ativar WhatsApp Oficial
        </label>
      </div>
      {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)' }}>{erro}</p>}

      {configId && <ConectarWhatsAppPelaMeta configId={configId} appId={appId} modo={modo} rotulo="Reconectar pela Meta" />}
    </div>
  )
}

function OfficialForm({ numero, configIdDoCadastro, appIdDaMeta, nomeDoNumero }: {
  numero?: NumeroNaTela; configIdDoCadastro: string | null; appIdDaMeta: string | null; nomeDoNumero?: string
}) {
  const origem = useOrigem()
  const existing = (numero?.config ?? {}) as Record<string, string>
  const [phoneNumberId, setPhoneNumberId] = useState(existing.phoneNumberId ?? '')
  const [accessToken,   setAccessToken]   = useState(existing.accessToken ?? '')
  const [verifyToken,   setVerifyToken]   = useState(existing.verifyToken ?? '')
  const [appSecret,     setAppSecret]     = useState(existing.appSecret ?? '')
  const [wabaId,        setWabaId]        = useState(existing.wabaId ?? '')
  // Como o número chega à API: com o aplicativo continuando a funcionar
  // (coexistência) ou migrando de vez (Cloud API). Ver `lib/whatsapp/modo-oficial`.
  const [modo,          setModo]          = useState<ModoOficial>(modoDaConfig(existing))
  const [isActive,      setIsActive]      = useState(numero?.isActive ?? false)
  const [testResult,    setTestResult]    = useState<{ ok: boolean; detail?: string } | null>(null)
  const [isPending,     startTransition]  = useTransition()
  const [isTesting,     startTest]        = useTransition()
  const [saved,         setSaved]         = useState(false)

  // O número que ESTE formulário grava: o da lista, ou o criado no primeiro
  // salvar/testar — senão cada "Testar" criava uma caixa nova.
  const [idSalvo,       setIdSalvo]       = useState<string | null>(numero?.id ?? null)
  const [retorno,       setRetorno]       = useState<{ erro: string | null; avisos: string[] }>({ erro: null, avisos: [] })

  if (numero && (numero.config as Record<string, unknown>)?.conexao === 'cadastro_incorporado') {
    return <CaixaDoCadastro numero={numero} configId={configIdDoCadastro} appId={appIdDaMeta} />
  }

  async function gravar() {
    const res = await salvarNumeroWhatsApp(idSalvo, 'official', { phoneNumberId, accessToken, verifyToken, appSecret, wabaId, modo }, isActive, nomeDoNumero ? { rotulo: nomeDoNumero } : undefined)
    if (res.numeroId) setIdSalvo(res.numeroId)
    setRetorno({ erro: res.ok ? null : (res.error ?? 'Não consegui salvar.'), avisos: res.avisos ?? [] })
    return res
  }

  function handleSave() {
    setSaved(false)
    startTransition(async () => {
      const res = await gravar()
      if (res.ok) setSaved(true)
    })
  }

  // Testa o número DESTE formulário (não o padrão da rede), e não o liga
  // sozinho: o que vale é a caixa "Ativar" (F7c, 2026-11-02).
  function handleTest() {
    setTestResult(null)
    startTest(async () => {
      const res = await gravar()
      if (!res.ok || !res.numeroId) return
      setTestResult(await testWhatsAppConnection('official', res.numeroId))
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* A escolha vem antes dos campos porque ela decide o que acontece com o
          aplicativo que está no celular da clínica hoje — e isso precisa ser
          sabido antes de alguém começar a colar credencial. */}
      <EscolhaDoModoOficial modo={modo} onEscolher={setModo} />

      {/* Quem paga a Meta é a clínica, na conta dela — dito ANTES de conectar,
          para o primeiro template recusado não ser surpresa (2026-10-15). */}
      <p data-aviso-de-cobranca style={{
        display: 'flex', alignItems: 'flex-start', gap: 7, margin: 0,
        padding: '10px 12px', borderRadius: 8, lineHeight: 'var(--leading-normal)',
        background: 'var(--warning-soft)', border: '1px solid var(--warning-border)',
        fontSize: 'var(--text-sm-sz)', color: 'var(--warning)',
      }}>
        <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
        <span>{AVISO_DE_COBRANCA}</span>
      </p>

      {/* O caminho normal: o cadastro da Meta numa janela, sem colar token. */}
      {configIdDoCadastro && !numero && (
        <div className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <p style={{ ...linhaComDica, fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
            <span>Conectar pela Meta</span>
            <Dica rotulo="Sobre a janela da Meta">
              Abre uma janela da Meta: você entra com o Facebook da rede, escolhe a conta do
              WhatsApp e o número, e volta com tudo pronto — sem copiar token nenhum.
            </Dica>
          </p>
          <ConectarWhatsAppPelaMeta configId={configIdDoCadastro} appId={appIdDaMeta} modo={modo} nomeDoNumero={nomeDoNumero} />
        </div>
      )}

      <CredencialManual recolhida={!!configIdDoCadastro && !numero}>
      <Field
        label="WhatsApp Business Account ID (WABA)"
        name="wabaId"
        value={wabaId}
        onChange={setWabaId}
        placeholder="Ex: 987654321098765"
        hint="Diferente do Phone Number ID. É por ele que os templates são criados e aprovados — sem ele a tela de Templates não envia nada à Meta."
      />
      <Field
        label="Phone Number ID"
        name="phoneNumberId"
        value={phoneNumberId}
        onChange={setPhoneNumberId}
        placeholder="Ex: 123456789012345"
        hint="Encontrado no painel Meta for Developers → WhatsApp → Getting Started"
      />
      <Field
        label="Access Token (System User)"
        name="accessToken"
        value={accessToken}
        onChange={setAccessToken}
        type="password"
        placeholder="EAAxxxxxxxxxxxxx"
      />
      <Field
        label="Verify Token (webhook)"
        name="verifyToken"
        value={verifyToken}
        onChange={setVerifyToken}
        placeholder="Uma string aleatória definida por você"
        hint="Use o mesmo valor que você colocar no campo Verify Token no painel da Meta"
      />
      <Field
        label="App Secret"
        name="appSecret"
        value={appSecret}
        onChange={setAppSecret}
        type="password"
        placeholder="App Secret do seu app na Meta"
        hint="Usado para validar a assinatura HMAC dos webhooks"
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4 }}>
        <input
          id="official-active"
          type="checkbox"
          checked={isActive}
          onChange={e => setIsActive(e.target.checked)}
          style={{ width: 16, height: 16, cursor: 'pointer' }}
        />
        <label htmlFor="official-active" style={{ fontSize: 'var(--text-base-sz)', cursor: 'pointer', color: 'var(--text)' }}>
          Ativar WhatsApp Oficial
        </label>
      </div>

      {testResult && <ConnectionStatus ok={testResult.ok} detail={testResult.detail} />}
      <RetornoDoSalvar erro={retorno.erro} avisos={retorno.avisos} />

      {saved && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-base-sz)', color: 'var(--success)', fontWeight: 700 }}>
          <CheckCircle2 size={14} /> Configuração salva.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={handleTest}
          disabled={!phoneNumberId || !accessToken || isTesting}
          className="btn-secondary"
        >
          {isTesting ? <Loader2 size={14} className="animate-spin" /> : <Phone size={14} />}
          Testar conexão
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!phoneNumberId || !accessToken || !verifyToken || !appSecret || isPending}
          className="btn-primary"
        >
          {isPending ? <Loader2 size={14} className="animate-spin" /> : null}
          Salvar
        </button>
      </div>

      <div style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-faint)', display: 'flex', flexDirection: 'column', gap: 3 }}>
        {/* A URL e os campos são o que a pessoa copia agora (à vista); o porquê, na dica. */}
        <p style={linhaComDica}>
          <span>URL do webhook para configurar no painel Meta:</span>
          <Dica rotulo="Sobre o webhook da Meta">
            Ao salvar com o número ligado, o BellarisOS inscreve a conta (WABA) nos webhooks do seu app com o token
            informado. A URL e o Verify Token acima ficam no painel do seu app na Meta.
          </Dica>
        </p>
        <code style={{ background: 'var(--bg-app)', padding: '4px 8px', borderRadius: 4, fontSize: 'var(--text-2xs)' }}>
          {origem}/api/webhooks/whatsapp
        </code>
        <p style={{ marginTop: 4 }}>Campos obrigatórios: <strong>messages</strong>, <strong>message_status_updates</strong></p>
      </div>
      </CredencialManual>
    </div>
  )
}

// --- Meta Ads — OAuth Connect -------------------------------------------------

function MetaAdsConnect({
  initial, metaError, metaErrorReason,
}: {
  initial?:          IntegrationConfig
  metaStep?:         string
  metaError?:        boolean
  metaErrorReason?:  string
}) {
  const router = useRouter()
  const config      = (initial?.config ?? {}) as Record<string, unknown>
  const hasToken    = !!config.access_token
  const adAccounts  = (config.ad_accounts ?? []) as Array<{ id: string; name: string }>
  const pixels      = (config.pixels      ?? []) as Array<{ id: string; name: string }>

  const isActive     = !!initial?.is_active && !!config.adAccountId
  const isSelectStep = !isActive && hasToken && adAccounts.length > 0

  const [selectedAccount, setSelectedAccount] = useState((config.adAccountId as string) || '')
  const [selectedPixel,   setSelectedPixel]   = useState((config.pixelId as string)    || '')
  const [confirmError,    setConfirmError]     = useState<string | null>(null)
  const [isPending,       startTransition]     = useTransition()
  const [isDisconnecting, startDisconnect]     = useTransition()
  const [isChanging,      setIsChanging]       = useState(false)
  const [liveAccounts,    setLiveAccounts]     = useState<Array<{ id: string; name: string }>>([])
  const [livePixels,      setLivePixels]       = useState<Array<{ id: string; name: string }>>([])
  const [isFetching,      setIsFetching]       = useState(false)
  const [fetchError,      setFetchError]       = useState<string | null>(null)

  function handleConnect() {
    // Navegação de VERDADE: é uma rota de API que redireciona para o Facebook.
    navegarInteira('/api/oauth/meta')
  }

  async function handleOpenChange() {
    setIsChanging(true)
    setFetchError(null)
    setIsFetching(true)
    const res = await fetchMetaAdAccounts()
    setIsFetching(false)
    if (!res.ok) {
      setFetchError(res.error ?? 'Erro ao buscar contas')
      return
    }
    setLiveAccounts(res.adAccounts ?? [])
    setLivePixels(res.pixels ?? [])
    const currentAccountId = config.adAccountId as string | undefined
    setSelectedAccount(currentAccountId || res.adAccounts?.[0]?.id || '')
    setSelectedPixel((config.pixelId as string) || res.pixels?.[0]?.id || '')
  }

  function handleConfirm() {
    if (!selectedAccount) return
    setConfirmError(null)
    const accountName = liveAccounts.find(a => a.id === selectedAccount)?.name ?? adAccounts.find(a => a.id === selectedAccount)?.name
    const pixName     = livePixels.find(p => p.id === selectedPixel)?.name    ?? pixels.find(p => p.id === selectedPixel)?.name
    startTransition(async () => {
      const res = await confirmMetaAdsSelection(selectedAccount, selectedPixel, accountName, pixName)
      if (res.ok) {
        router.refresh()
      } else {
        setConfirmError(res.error ?? 'Erro ao salvar')
      }
    })
  }

  function handleDisconnect() {
    startDisconnect(async () => {
      await disconnectMetaAds()
      router.refresh()
    })
  }

  // Estado 3 — Conectado e ativo
  if (isActive) {
    if (isChanging) {
      return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{
            display: 'flex', alignItems: 'center', gap: 7,
            padding: '10px 14px', borderRadius: 8,
            background: '#1877F210', border: '1px solid #1877F230',
            fontSize: 'var(--text-base-sz)', fontWeight: 600, color: '#1877F2',
          }}>
            <CheckCircle2 size={15} />
            Conectado como <strong>{(config.meta_user_name as string) || 'Usuário Facebook'}</strong>
          </div>

          {isFetching ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' }}>
              <Loader2 size={14} className="animate-spin" />
              Buscando contas de anúncios...
            </div>
          ) : fetchError ? (
            <div style={{
              display: 'flex', alignItems: 'center', gap: 7,
              padding: '8px 12px', borderRadius: 8,
              background: 'var(--danger-soft)', border: '1px solid color-mix(in srgb, var(--danger) 20%, transparent)',
              fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--danger)',
            }}>
              <AlertCircle size={14} /> {fetchError}
            </div>
          ) : (
            <>
              {liveAccounts.length > 0 ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <label style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                    CONTA DE ANÚNCIOS
                  </label>
                  <select
                    value={selectedAccount}
                    onChange={e => setSelectedAccount(e.target.value)}
                    className="field"
                    style={{ fontSize: 'var(--text-base-sz)' }}
                  >
                    {liveAccounts.map(a => (
                      <option key={a.id} value={a.id}>act_{a.id} — {a.name}</option>
                    ))}
                  </select>
                </div>
              ) : (
                <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
                  Nenhuma conta de anúncios encontrada. Certifique-se de ter acesso a uma conta no Meta Business Manager.
                </p>
              )}

              {livePixels.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <label style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                    PIXEL (OPCIONAL)
                  </label>
                  <select
                    value={selectedPixel}
                    onChange={e => setSelectedPixel(e.target.value)}
                    className="field"
                    style={{ fontSize: 'var(--text-base-sz)' }}
                  >
                    <option value="">Sem pixel</option>
                    {livePixels.map(p => (
                      <option key={p.id} value={p.id}>{p.name} ({p.id})</option>
                    ))}
                  </select>
                </div>
              )}

              {confirmError && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 7,
                  padding: '8px 12px', borderRadius: 8,
                  background: 'var(--danger-soft)', border: '1px solid color-mix(in srgb, var(--danger) 20%, transparent)',
                  fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--danger)',
                }}>
                  <AlertCircle size={14} /> {confirmError}
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={!selectedAccount || isPending}
                  className="btn-primary"
                >
                  {isPending && <Loader2 size={14} className="animate-spin" />}
                  Salvar alteração
                </button>
                <button
                  type="button"
                  onClick={() => { setIsChanging(false); setConfirmError(null) }}
                  className="btn-secondary"
                >
                  Cancelar
                </button>
              </div>
            </>
          )}
        </div>
      )
    }

    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 7,
          padding: '10px 14px', borderRadius: 8,
          background: 'var(--success-bg)', border: '1px solid color-mix(in srgb, var(--success) 20%, transparent)',
          fontSize: 'var(--text-base-sz)', fontWeight: 600, color: 'var(--success)',
        }}>
          <CheckCircle2 size={15} />
          Conectado como <strong>{(config.meta_user_name as string) || 'Usuário Facebook'}</strong>
        </div>
        <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 0 }}>
          Conta: <strong>{(config.adAccountName as string) || `act_${config.adAccountId as string}`}</strong>
          {!!config.pixelId && <> · Pixel: <strong>{(config.pixelName as string) || (config.pixelId as string)}</strong></>}
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={handleOpenChange}
            className="btn-secondary"
            style={{ alignSelf: 'flex-start' }}
          >
            Alterar conta
          </button>
          <button
            type="button"
            onClick={handleDisconnect}
            disabled={isDisconnecting}
            className="btn-secondary"
            style={{ alignSelf: 'flex-start' }}
          >
            {isDisconnecting && <Loader2 size={14} className="animate-spin" />}
            Desconectar
          </button>
        </div>
      </div>
    )
  }

  // Estado 2 — OAuth feito, aguardando seleção de conta
  if (isSelectStep) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 7,
          padding: '10px 14px', borderRadius: 8,
          background: '#1877F210', border: '1px solid #1877F230',
          fontSize: 'var(--text-base-sz)', fontWeight: 600, color: '#1877F2',
        }}>
          <CheckCircle2 size={15} />
          Facebook conectado como <strong>{(config.meta_user_name as string) || 'Usuário Facebook'}</strong>
        </div>

        {adAccounts.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
              CONTA DE ANÚNCIOS
            </label>
            <select
              value={selectedAccount}
              onChange={e => setSelectedAccount(e.target.value)}
              className="field"
              style={{ fontSize: 'var(--text-base-sz)' }}
            >
              {adAccounts.map(a => (
                <option key={a.id} value={a.id}>act_{a.id} — {a.name}</option>
              ))}
            </select>
          </div>
        ) : (
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>
            Nenhuma conta de anúncios encontrada neste perfil. Certifique-se de ter acesso a uma conta no Meta Business Manager.
          </p>
        )}

        {pixels.length > 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            {/* Deixou de ser "opcional": sem pixel a API de Conversões não tem
                para onde mandar, e agendamento e venda nunca voltam para a
                campanha. Com um só na conta, ele já vem escolhido. */}
            <label style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
              PIXEL
            </label>
            <select
              value={selectedPixel}
              onChange={e => setSelectedPixel(e.target.value)}
              className="field"
              style={{ fontSize: 'var(--text-base-sz)' }}
            >
              <option value="">Sem pixel</option>
              {pixels.map(p => (
                <option key={p.id} value={p.id}>{p.name} ({p.id})</option>
              ))}
            </select>
            {!selectedPixel && (
              <p style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--warning)', fontWeight: 600 }}>
                Sem pixel, os relatórios de campanha funcionam, mas agendamentos
                e vendas não voltam para a Meta.
              </p>
            )}
          </div>
        ) : (
          // Silêncio aqui era o pior caso: conectava, parecia certo, e a
          // atribuição simplesmente não acontecia.
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--warning)', fontWeight: 600 }}>
            Nenhum pixel encontrado neste perfil nem nas contas de anúncios.
            Os relatórios de campanha vão funcionar, mas agendamentos e vendas
            não voltam para a Meta — crie um pixel no Gerenciador de Eventos e
            clique em atualizar.
          </p>
        )}

        {confirmError && (
          <div style={{
            display: 'flex', alignItems: 'center', gap: 7,
            padding: '8px 12px', borderRadius: 8,
            background: 'var(--danger-soft)', border: '1px solid color-mix(in srgb, var(--danger) 20%, transparent)',
            fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--danger)',
          }}>
            <AlertCircle size={14} /> {confirmError}
          </div>
        )}

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!selectedAccount || isPending}
            className="btn-primary"
          >
            {isPending && <Loader2 size={14} className="animate-spin" />}
            Confirmar integração
          </button>
          <button
            type="button"
            onClick={handleDisconnect}
            disabled={isDisconnecting}
            className="btn-secondary"
          >
            Desconectar
          </button>
        </div>
      </div>
    )
  }

  // Estado 1 — Não conectado
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {metaError && (
        <div style={{
          display: 'flex', flexDirection: 'column', gap: 4,
          padding: '10px 14px', borderRadius: 8,
          background: 'var(--danger-soft)', border: '1px solid color-mix(in srgb, var(--danger) 20%, transparent)',
          fontSize: 'var(--text-base-sz)', fontWeight: 600, color: 'var(--danger)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
            <AlertCircle size={15} />
            Falha ao conectar com o Facebook. Verifique as permissões do app e tente novamente.
          </div>
          {metaErrorReason && (
            <span style={{ fontSize: 'var(--text-2xs)', fontWeight: 400, opacity: 0.8, paddingLeft: 22 }}>
              Motivo: {metaErrorReason}
            </span>
          )}
        </div>
      )}

      {/* O que o botão faz mora na dica ao lado dele (2026-11-16 — eram duas linhas fixas). */}
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, alignSelf: 'flex-start' }}>
      <button
        type="button"
        onClick={handleConnect}
        style={{
          display: 'inline-flex', alignItems: 'center', gap: 9,
          padding: '10px 20px', borderRadius: 10, cursor: 'pointer',
          background: '#1877F2', border: 'none', color: 'var(--surface)',
          fontWeight: 700, fontSize: 'var(--text-base-sz)', fontFamily: 'inherit',
          alignSelf: 'flex-start', transition: 'opacity 120ms',
        }}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="white" xmlns="http://www.w3.org/2000/svg">
          <path d="M24 12.073C24 5.405 18.627 0 12 0S0 5.405 0 12.073C0 18.1 4.388 23.094 10.125 24v-8.437H7.078v-3.49h3.047V9.41c0-3.026 1.791-4.697 4.533-4.697 1.313 0 2.686.236 2.686.236v2.97h-1.513c-1.491 0-1.956.93-1.956 1.886v2.27h3.328l-.532 3.49H13.875V24C19.612 23.094 24 18.1 24 12.073z" />
        </svg>
        Continuar com Facebook
      </button>
      <Dica rotulo="Sobre a conexão com o Facebook">
        Conecte sua conta do Facebook para importar automaticamente suas contas de anúncios e pixels. Nenhuma configuração manual necessária.
        {' '}Você será redirecionado para o Facebook para autorizar o acesso às suas contas de anúncios.
      </Dica>
      </span>
    </div>
  )
}

// --- Google Ads form ----------------------------------------------------------

function GoogleAdsForm({ initial }: { initial?: IntegrationConfig }) {
  const existing = (initial?.config ?? {}) as Record<string, string>
  const [customerId,     setCustomerId]     = useState(existing.customerId ?? '')
  const [developerToken, setDeveloperToken] = useState(existing.developerToken ?? '')
  const [clientId,       setClientId]       = useState(existing.clientId ?? '')
  const [clientSecret,   setClientSecret]   = useState(existing.clientSecret ?? '')
  const [refreshToken,   setRefreshToken]   = useState(existing.refreshToken ?? '')
  const [isActive,       setIsActive]       = useState(initial?.is_active ?? false)
  const [testResult,     setTestResult]     = useState<{ ok: boolean; detail?: string } | null>(null)
  const [isPending,      startTransition]   = useTransition()
  const [isTesting,      startTest]         = useTransition()
  const [saved,          setSaved]          = useState(false)

  function handleSave() {
    setSaved(false)
    startTransition(async () => {
      const res = await saveAdsConfig('google_ads', {
        customerId, developerToken, clientId, clientSecret, refreshToken,
      }, isActive)
      if (res.ok) setSaved(true)
    })
  }

  function handleTest() {
    setTestResult(null)
    startTest(async () => {
      await saveAdsConfig('google_ads', {
        customerId, developerToken, clientId, clientSecret, refreshToken,
      }, true)
      const res = await testAdsConnection('google_ads')
      setTestResult(res)
    })
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* O "atenção" fixo (o token aprovado à mão, o projeto OAuth2) foi para a dica
          dos campos a que ele se refere (2026-11-16). */}
      <Field
        label="Customer ID"
        name="customerId"
        value={customerId}
        onChange={setCustomerId}
        placeholder="Ex: 123-456-7890 ou 1234567890"
        hint="Número de 10 dígitos encontrado no canto superior da sua conta Google Ads"
      />
      <Field
        label="Developer Token"
        name="developerToken"
        value={developerToken}
        onChange={setDeveloperToken}
        type="password"
        placeholder="Seu Developer Token"
        hint="Solicitado em Google Ads API → Centro de API → Developer token. A Google Ads API requer um Developer Token com aprovação manual da Google (processo pode levar dias)."
      />
      <Field
        label="Client ID (OAuth2)"
        name="clientId"
        value={clientId}
        onChange={setClientId}
        placeholder="xxxxxxxxxx.apps.googleusercontent.com"
        hint="Criado no Google Cloud Console → Credenciais → ID do cliente OAuth2. É necessário configurar um projeto OAuth2 no Google Cloud Console."
      />
      <Field
        label="Client Secret (OAuth2)"
        name="clientSecret"
        value={clientSecret}
        onChange={setClientSecret}
        type="password"
        placeholder="GOCSPX-xxxxxxxxxx"
      />
      <Field
        label="Refresh Token"
        name="refreshToken"
        value={refreshToken}
        onChange={setRefreshToken}
        type="password"
        placeholder="1//xxxxxxxxxxxxxxxxxxxxxxxxx"
        hint="Gerado pelo OAuth2 Playground ou sua aplicação após autorização do usuário"
      />

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, paddingTop: 4 }}>
        <input
          id="google-active"
          type="checkbox"
          checked={isActive}
          onChange={e => setIsActive(e.target.checked)}
          style={{ width: 16, height: 16, cursor: 'pointer' }}
        />
        <label htmlFor="google-active" style={{ fontSize: 'var(--text-base-sz)', cursor: 'pointer', color: 'var(--text)' }}>
          Ativar integração Google Ads
        </label>
      </div>

      {testResult && <ConnectionStatus ok={testResult.ok} detail={testResult.detail} />}
      {saved && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 'var(--text-base-sz)', color: 'var(--success)', fontWeight: 700 }}>
          <CheckCircle2 size={14} /> Configuração salva.
        </div>
      )}

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={handleTest}
          disabled={!customerId || !developerToken || !refreshToken || isTesting}
          className="btn-secondary"
        >
          {isTesting ? <Loader2 size={14} className="animate-spin" /> : null}
          Testar conexão
        </button>
        <button
          type="button"
          onClick={handleSave}
          disabled={!customerId || !developerToken || !clientId || !clientSecret || !refreshToken || isPending}
          className="btn-primary"
        >
          {isPending ? <Loader2 size={14} className="animate-spin" /> : null}
          Salvar
        </button>
      </div>

      <a
        href="https://developers.google.com/google-ads/api/docs/get-started/make-first-call"
        target="_blank"
        rel="noopener noreferrer"
        style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--brand)', display: 'flex', alignItems: 'center', gap: 4, textDecoration: 'none' }}
      >
        <ExternalLink size={12} />
        Guia de configuração da Google Ads API →
      </a>
    </div>
  )
}

// --- Meta Messaging (Instagram Direct + Messenger) ---------------------------

function MetaMessagingConnect({
  initial, metaStep, metaError, metaErrorReason,
}: {
  initial?:         IntegrationConfig
  metaStep?:        string
  metaError?:       boolean
  metaErrorReason?: string
}) {
  const router = useRouter()
  const config = (initial?.config ?? {}) as Record<string, unknown>

  const pages = (config.pages ?? []) as Array<{
    pageId: string; pageName: string; igUserId?: string | null; igUsername?: string | null
  }>
  const hasToken     = !!config.access_token
  const activePageId = (config.activePageId as string) || ''
  const isActive     = !!initial?.is_active && !!activePageId
  const activePage   = pages.find(p => p.pageId === activePageId)

  const [selected,   setSelected]   = useState(activePageId || pages[0]?.pageId || '')
  const [erro,       setErro]       = useState<string | null>(null)
  const [isPending,  startTransition] = useTransition()
  const [isDisconnecting, startDisconnect] = useTransition()
  const [trocando,   setTrocando]   = useState(false)

  function handleConnect() {
    navegarInteira('/api/oauth/meta?produto=mensagens')
  }

  function handleConfirm() {
    if (!selected) return
    setErro(null)
    startTransition(async () => {
      const res = await confirmMetaPageSelection(selected)
      if (res.ok) { setTrocando(false); router.refresh() }
      else setErro(res.error ?? 'Erro ao salvar')
    })
  }

  function handleDisconnect() {
    startDisconnect(async () => {
      await disconnectMetaMessaging()
      router.refresh()
    })
  }

  const erroOAuth = metaError && (metaStep === 'select_page' || !isActive) ? metaErrorReason : null

  // Estado 1 — nunca conectou
  if (!hasToken) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {erroOAuth && <ErroBox texto={erroOAuth} />}
        {/* O que o botão faz mora na dica ao lado dele (2026-11-16 — era um parágrafo fixo). */}
        <span style={{ ...linhaComDica, gap: 8, alignSelf: 'flex-start' }}>
          <button type="button" onClick={handleConnect} className="btn-primary">
            Conectar com o Facebook
          </button>
          <Dica rotulo="Sobre o Instagram e o Messenger no Inbox">
            Conecte a página do Facebook da rede para receber e responder Messenger e
            Instagram Direct dentro do Inbox. O Instagram precisa ser uma conta profissional
            ligada a essa página.
          </Dica>
        </span>
      </div>
    )
  }

  // Estado 2 — conectado, falta escolher a página (ou trocando)
  if (!isActive || trocando) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{
          display: 'flex', alignItems: 'center', gap: 7,
          padding: '10px 14px', borderRadius: 8,
          background: '#1877F210', border: '1px solid #1877F230',
          fontSize: 'var(--text-base-sz)', fontWeight: 600, color: '#1877F2',
        }}>
          <CheckCircle2 size={15} />
          Conectado como <strong>{(config.meta_user_name as string) || 'Usuário Facebook'}</strong>
        </div>

        {erroOAuth && <ErroBox texto={erroOAuth} />}

        {pages.length === 0 ? (
          <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)', margin: 0 }}>
            Nenhuma página encontrada nesta conta. Você precisa ser administrador de ao menos
            uma página do Facebook.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
              PÁGINA
            </label>
            <select
              value={selected}
              onChange={e => setSelected(e.target.value)}
              className="field"
              style={{ fontSize: 'var(--text-base-sz)' }}
            >
              {pages.map(p => (
                <option key={p.pageId} value={p.pageId}>
                  {p.pageName}{p.igUsername ? ` · @${p.igUsername}` : ''}
                </option>
              ))}
            </select>
            <p style={{ fontSize: 'var(--text-2xs)', color: 'var(--text-faint)', marginTop: 1 }}>
              {pages.find(p => p.pageId === selected)?.igUserId
                ? 'Messenger e Instagram Direct serão recebidos no Inbox.'
                : 'Sem conta profissional do Instagram ligada — só o Messenger será recebido.'}
            </p>
          </div>
        )}

        {erro && <ErroBox texto={erro} />}

        <div style={{ display: 'flex', gap: 8 }}>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={!selected || isPending}
            className="btn-primary"
          >
            {isPending ? 'Salvando…' : 'Usar esta página'}
          </button>
          {trocando && (
            <button type="button" onClick={() => setTrocando(false)} className="btn-ghost">
              Cancelar
            </button>
          )}
        </div>
      </div>
    )
  }

  // Estado 3 — ativo
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{
        display: 'flex', alignItems: 'center', gap: 7,
        padding: '10px 14px', borderRadius: 8,
        background: 'var(--success-bg)', border: '1px solid color-mix(in srgb, var(--success) 20%, transparent)',
        fontSize: 'var(--text-base-sz)', fontWeight: 600, color: 'var(--success)',
      }}>
        <CheckCircle2 size={15} />
        <span>
          <strong>{activePage?.pageName}</strong>
          {activePage?.igUsername ? ` · @${activePage.igUsername}` : ' · só Messenger'}
        </span>
        {/* A regra das 24 horas mora na dica (2026-11-16); o Inbox avisa quando bloqueia. */}
        <Dica rotulo="Sobre o prazo de resposta">
          Nestes canais só é possível responder até 24 horas depois da última mensagem do
          contato — regra da Meta. Passado esse prazo o Inbox bloqueia o envio.
        </Dica>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" onClick={() => setTrocando(true)} className="btn-ghost">
          Trocar página
        </button>
        <button
          type="button"
          onClick={handleDisconnect}
          disabled={isDisconnecting}
          className="btn-ghost"
          style={{ color: 'var(--danger)' }}
        >
          {isDisconnecting ? 'Desconectando…' : 'Desconectar'}
        </button>
      </div>
    </div>
  )
}

function ErroBox({ texto }: { texto: string }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 7,
      padding: '8px 12px', borderRadius: 8,
      background: 'var(--danger-soft)', border: '1px solid color-mix(in srgb, var(--danger) 20%, transparent)',
      fontSize: 'var(--text-sm-sz)', fontWeight: 600, color: 'var(--danger)',
    }}>
      <AlertCircle size={14} /> {texto}
    </div>
  )
}

// --- Main export -------------------------------------------------------------

interface SettingsIntegrationsProps {
  initialConfigs:   IntegrationConfig[]
  /** Os Anúncios no plano e no ar (`temRecurso(ctx, 'anuncios')`): sem eles, o Meta Ads e o Google Ads somem. */
  comAnuncios?:     boolean
  /** As caixas de WhatsApp — vêm de `whatsapp_numbers`, não de `integration_configs`. */
  numeros:          NumeroNaTela[]
  /** Conexões de WhatsApp em uso (ativas) e o limite do plano (null = sem limite). */
  usoDoWhatsapp:    { emUso: number; limite: number | null }
  /** O gasto com o WhatsApp oficial; nulo sem número oficial. */
  gastoDoWhatsapp?:  GastoNaTela | null
  /** Unidades e pessoas, para os vínculos de cada caixa. */
  opcoesDeVinculo:  OpcoesDeVinculo
  metaStep?:        string
  metaError?:       boolean
  metaErrorReason?: string
  /**
   * `config_id` do cadastro incorporado da Meta (`META_ES_CONFIG_ID`, lido no
   * servidor). Sem ele, a caixa oficial só se conecta com credencial colada.
   */
  configIdDoCadastro?: string | null
  /** O app da Meta do SDK (`NEXT_PUBLIC_META_APP_ID`, lido no servidor). */
  appIdDaMeta?: string | null
}

type Section = 'whatsapp' | 'meta_messaging' | 'meta_ads' | 'google_ads' | null

/**
 * Seção sanfona da tela. No módulo, e não dentro de `SettingsIntegrations`:
 * declarada lá, virava um componente NOVO a cada render do pai, e o formulário
 * aberto dentro dela remontava — perdendo o que estava digitado.
 */
function SectionCard({
  id, section, setSection, icon, iconBg, iconColor, title, subtitle, isActive, children,
}: {
  id: Section; section: Section; setSection: (s: Section) => void
  icon: React.ReactNode; iconBg: string; iconColor: string
  title: string; subtitle: string; isActive: boolean; children: React.ReactNode
}) {
  const open = section === id
  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <button
        type="button"
        onClick={() => setSection(open ? null : id)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between',
          padding: '16px 20px', border: 'none', cursor: 'pointer',
          background: 'transparent', textAlign: 'left',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{
            width: 38, height: 38, borderRadius: 10,
            background: iconBg, border: `1.5px solid ${iconColor}33`,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
          }}>
            {icon}
          </div>
          <div>
            <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 800, color: 'var(--text)', margin: 0 }}>{title}</p>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', margin: 0, marginTop: 2 }}>{subtitle}</p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {isActive && (
            <span style={{
              fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '2px 8px', borderRadius: 99,
              background: 'var(--success-bg)', color: 'var(--success)', border: '1px solid color-mix(in srgb, var(--success) 20%, transparent)',
            }}>
              Ativo
            </span>
          )}
          <ChevronDown
            size={16} color="var(--text-faint)"
            style={{ transform: open ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }}
          />
        </div>
      </button>
      {open && (
        <div style={{ borderTop: '1px solid var(--hairline)', padding: '20px 24px' }}>
          {children}
        </div>
      )}
    </div>
  )
}

export function SettingsIntegrations({ initialConfigs, comAnuncios = false, numeros, usoDoWhatsapp, gastoDoWhatsapp = null, opcoesDeVinculo, metaStep, metaError, metaErrorReason, configIdDoCadastro = null, appIdDaMeta = null }: SettingsIntegrationsProps) {
  const [section,    setSection]    = useState<Section>(
    // Volta do OAuth: abre a seção que pede a escolha. O de anúncios volta com
    // `select`, e caía na seção do WhatsApp com a conta a escolher escondida.
    metaStep === 'select_page' ? 'meta_messaging' : metaStep === 'select' ? 'meta_ads' : 'whatsapp',
  )
  // Quem já configurou à mão cai direto na aba do formulário; quem não tem
  // nada vê primeiro o caminho fácil.
  const [uazapiModo, setUazapiModo] = useState<'gerenciada' | 'propria'>(() => {
    const uazapi = numeros.find(n => n.provider === 'uazapi')
    if (!uazapi) return 'gerenciada'
    // `managed` virou COLUNA. Ler do jsonb aqui continuaria funcionando por
    // enquanto, e pararia de funcionar em silêncio na primeira caixa criada
    // pela ordem nova, que grava a coluna antes da credencial.
    return uazapi.managed ? 'gerenciada' : 'propria'
  })
  const [wpProvider, setWpProvider] = useState<ProviderType>(
    () => (numeros[0]?.provider as ProviderType) ?? 'uazapi',
  )
  // Qual caixa o formulário de conexão está editando.
  //
  // `null`     = fechado (a rede vê só a lista)
  // `'novo'`   = criando uma caixa
  // `<id>`     = mexendo na credencial daquela
  //
  // A distinção entre 'novo' e um id não é detalhe: sem ela, "adicionar número"
  // reabriria o formulário da primeira caixa já preenchido, e salvar
  // sobrescreveria ela em vez de criar a segunda.
  const [emEdicao, setEmEdicao] = useState<string | null>(
    () => (numeros.length === 0 ? 'novo' : null),
  )
  const adicionando = emEdicao === 'novo'
  /** O nome do número NOVO, escolhido antes do provedor — vale nos quatro caminhos. */
  const [nomeNovo, setNomeNovo] = useState('')
  const caixaEmEdicao = adicionando ? undefined : numeros.find(n => n.id === emEdicao)

  function configurar(numeroId: string) {
    const alvo = numeros.find(n => n.id === numeroId)
    // O formulário é por provedor: abrir o da uazapi para uma caixa oficial
    // mostraria campos que não existem nela.
    if (alvo) {
      setWpProvider(alvo.provider as ProviderType)
      setUazapiModo(alvo.managed ? 'gerenciada' : 'propria')
    }
    setEmEdicao(numeroId)
  }

  // Uma caixa por provedor enquanto a tela é esta. A lista de números (com
  // vários por provedor) é a próxima fase; aqui o que importa é a tela ler e
  // gravar na MESMA tabela — antes ela lia de `integration_configs` e, depois
  // do salvamento, reabria mostrando o valor antigo.
  const uazapiNumero   = numeros.find(n => n.provider === 'uazapi')
  const officialNumero = numeros.find(n => n.provider === 'official')
  const metaAdsConfig  = initialConfigs.find(c => c.provider === 'meta_ads')
  const metaMsgConfig  = initialConfigs.find(c => c.provider === 'meta_messaging')
  const googleAdsConfig = initialConfigs.find(c => c.provider === 'google_ads')

  const hasWhatsApp  = uazapiNumero?.isActive || officialNumero?.isActive
  const hasMetaAds   = metaAdsConfig?.is_active
  const hasMetaMsg   = metaMsgConfig?.is_active
  const hasGoogleAds = googleAdsConfig?.is_active

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 640 }}>
      {/* -- Seção: Comunicação ---------------------------------------------- */}
      <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
        Comunicação
      </p>

      <SectionCard
        id="whatsapp" section={section} setSection={setSection}
        icon={<Phone size={18} color="#25D366" />}
        iconBg="#25D36615" iconColor="#25D366"
        title="WhatsApp"
        subtitle={hasWhatsApp ? `Conectado via ${nomeDoProvedor(uazapiNumero?.isActive ? 'uazapi' : 'official')}` : 'Não configurado'}
        isActive={!!hasWhatsApp}
      >
        {/*
          A LISTA vem antes do formulário. Enquanto a rede tinha um número, o
          cartão podia ser só o formulário; com dois, ele não conseguia nem
          dizer qual conexão estava no ar.
        */}
        <UsoDasConexoes {...usoDoWhatsapp} />
        {gastoDoWhatsapp && <GastoDoWhatsapp gasto={gastoDoWhatsapp} />}

        {numeros.length > 0 && (
          <ListaDeNumeros
            numeros={numeros}
            opcoes={opcoesDeVinculo}
            onAdicionar={() => {
              // Número novo começa pelo caminho fácil, não pelo da caixa aberta antes.
              setWpProvider('uazapi'); setUazapiModo('gerenciada'); setEmEdicao('novo'); setNomeNovo('')
            }}
            onConfigurar={configurar}
          />
        )}

        {/* O formulário aparece para quem ainda não tem nada, ou para quem
            clicou em "adicionar número". Fora isso, ele só polui a lista. */}
        {emEdicao !== null && (
        <>
        {numeros.length > 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            gap: 8, marginBottom: 14, paddingBottom: 10,
            borderBottom: '1px solid var(--border)',
          }}>
            <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)' }}>
              {adicionando ? 'Novo número' : `Conexão · ${caixaEmEdicao?.label ?? ''}`}
            </p>
            <button type="button" className="btn-ghost" onClick={() => setEmEdicao(null)}>
              Cancelar
            </button>
          </div>
        )}

        {/* O nome vem primeiro: é como a clínica vai reconhecer o número no
            inbox, nos templates e nas configurações (pedido do Heitor,
            2026-10-09). Sem nome, vale o da conta — nunca o id técnico. */}
        {adicionando && (
          <div style={{ marginBottom: 20, display: 'flex', flexDirection: 'column', gap: 5 }}>
            <span style={linhaComDica}>
              <label htmlFor="whatsapp-nome-novo" style={{ fontSize: 'var(--text-xs-sz)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em' }}>
                Nome do número
              </label>
              <Dica rotulo="Onde esse nome aparece">
                É como ele aparece no inbox, nos templates e nas configurações. Dá para mudar depois.
              </Dica>
            </span>
            <input id="whatsapp-nome-novo" className="field" value={nomeNovo} maxLength={60}
              onChange={e => setNomeNovo(e.target.value)}
              placeholder="Ex.: Principal, Comercial, Dra. Ana" />
          </div>
        )}

        {/* Provider selector */}
        <div style={{ marginBottom: 20 }}>
          <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.04em', marginBottom: 10 }}>
            PROVEDOR
          </p>
          <div style={{ display: 'flex', gap: 8 }}>
            {(['uazapi', 'official'] as ProviderType[]).map(p => (
              <button
                key={p}
                type="button"
                onClick={() => setWpProvider(p)}
                style={{
                  flex: 1, padding: '10px 12px', borderRadius: 10, cursor: 'pointer',
                  border: wpProvider === p ? '2px solid var(--brand)' : '1.5px solid var(--border)',
                  background: wpProvider === p ? 'var(--brand-soft)' : 'var(--bg-app)',
                  fontWeight: 700, fontSize: 'var(--text-base-sz)',
                  color: wpProvider === p ? 'var(--brand)' : 'var(--text-muted)',
                  transition: 'all 120ms',
                }}
              >
                {nomeDoProvedor(p)}
                <p style={{ fontSize: 'var(--text-overline)', fontWeight: 500, marginTop: 3, color: 'inherit', opacity: 0.75 }}>
                  {p === 'uazapi' ? 'Conecta por QR code — mais fácil de configurar' : 'Meta Cloud API — requer aprovação da Meta'}
                </p>
              </button>
            ))}
          </div>
        </div>
        {wpProvider === 'uazapi' ? (
          <>
            {/* Dois caminhos para o mesmo provedor: conectar por aqui (instância
                na nossa conta de integrador) ou usar uma conta própria. */}
            <div style={{ display: 'flex', gap: 6, marginBottom: 16 }}>
              <SegSelect
                options={[
                  { key: 'gerenciada', label: 'Conectar por aqui' },
                  { key: 'propria',    label: 'Usar conta própria' },
                ]}
                value={uazapiModo}
                onSelect={m => setUazapiModo(m as 'gerenciada' | 'propria')}
                ariaLabel="Como conectar o WhatsApp"
              />
            </div>
            {uazapiModo === 'gerenciada'
              // A chave remonta a tela ao trocar de caixa: cada uma tem o seu estado e o seu QR.
              ? <UazapiConnect key={caixaEmEdicao?.id ?? 'novo'} numeroId={caixaEmEdicao?.id ?? null} nomeDoNumero={adicionando ? nomeNovo : undefined} />
              : <UazapiForm numero={caixaEmEdicao} nomeDoNumero={adicionando ? nomeNovo : undefined} />}
          </>
        ) : (
          <OfficialForm numero={caixaEmEdicao} configIdDoCadastro={configIdDoCadastro} appIdDaMeta={appIdDaMeta} nomeDoNumero={adicionando ? nomeNovo : undefined} />
        )}
        </>
        )}
      </SectionCard>

      <SectionCard
        id="meta_messaging" section={section} setSection={setSection}
        icon={<Instagram size={18} color="#E1306C" />}
        iconBg="#E1306C15" iconColor="#E1306C"
        title="Instagram e Messenger"
        subtitle={
          hasMetaMsg
            ? `Conectado · ${String((metaMsgConfig?.config?.pages as Array<{ pageId: string; pageName: string }> | undefined)
                ?.find(p => p.pageId === metaMsgConfig?.config?.activePageId)?.pageName ?? 'Página')}`
            : 'Instagram Direct · Facebook Messenger'
        }
        isActive={!!hasMetaMsg}
      >
        <MetaMessagingConnect
          initial={metaMsgConfig}
          metaStep={metaStep}
          metaError={metaError}
          metaErrorReason={metaErrorReason}
        />
      </SectionCard>

      {/* E-mail ainda não tem provedor: fica como placeholder honesto. */}
      <div className="card" style={{ padding: '14px 20px', opacity: 0.55 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 38, height: 38, borderRadius: 10,
              background: 'var(--bg-app)', border: '1.5px solid var(--border)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}>
              <Mail size={18} color="var(--text-faint)" />
            </div>
            <div>
              <p style={{ fontSize: 'var(--text-base-sz)', fontWeight: 700, color: 'var(--text)', margin: 0 }}>E-mail (Resend)</p>
              <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-faint)', margin: 0, marginTop: 1 }}>Em breve</p>
            </div>
          </div>
          <span style={{
            fontSize: 'var(--text-2xs)', fontWeight: 700, padding: '2px 8px', borderRadius: 99,
            background: 'var(--bg-app)', color: 'var(--text-faint)', border: '1px solid var(--border)',
          }}>
            Em breve
          </span>
        </div>
      </div>

      {/* -- Seção: Marketing (só com os Anúncios no plano e no ar) ---------- */}
      {comAnuncios && <>
      <p style={{ fontSize: 'var(--text-2xs)', fontWeight: 700, color: 'var(--text-muted)', letterSpacing: '0.06em', textTransform: 'uppercase', marginTop: 8 }}>
        Marketing
      </p>

      <SectionCard
        id="meta_ads" section={section} setSection={setSection}
        icon={<Megaphone size={18} color="#1877F2" />}
        iconBg="#1877F215" iconColor="#1877F2"
        title="Meta Ads"
        subtitle={hasMetaAds ? `Conectado · Conta act_${String(metaAdsConfig?.config?.adAccountId ?? '')}` : 'Facebook · Instagram'}
        isActive={!!hasMetaAds}
      >
        <MetaAdsConnect initial={metaAdsConfig} metaStep={metaStep} metaError={metaError} metaErrorReason={metaErrorReason} />
      </SectionCard>

      <SectionCard
        id="google_ads" section={section} setSection={setSection}
        icon={<Megaphone size={18} color="#34A853" />}
        iconBg="#34A85315" iconColor="#34A853"
        title="Google Ads"
        subtitle={hasGoogleAds ? `Conectado · Cliente ${String(googleAdsConfig?.config?.customerId ?? '')}` : 'Google Search · Display · YouTube'}
        isActive={!!hasGoogleAds}
      >
        <GoogleAdsForm initial={googleAdsConfig} />
      </SectionCard>
      </>}
    </div>
  )
}
