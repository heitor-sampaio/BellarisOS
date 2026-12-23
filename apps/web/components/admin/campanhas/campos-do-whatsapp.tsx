'use client'

import { useId, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle } from 'lucide-react'
import { Dica } from '@/components/shared/dica'
import { SegSelect } from '@/components/shared/seg-select'
import { EscolherImagem } from '@/components/shared/escolher-imagem'
import { subirImagemDaCampanha } from '@/actions/campanha-whatsapp'
import type { ModeloDaCampanha } from '@/lib/campanhas/tipos'
import type { OpcoesDoWhatsapp } from '@/lib/campanhas/opcoes'
import { faltaNoWhatsapp, templatesDoNumero, trocarNumero, type EstadoDoWhatsapp } from './estado'

const PARAR = 'Responda PARAR para não receber mais.'
const NAO_ENVIAR = ''
const linha = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' } as const
const apagado = { fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)' } as const

/** O número, a mensagem e o ritmo da campanha por WhatsApp. O mesmo no formulário e no envio pausado. */
export function CamposDoWhatsapp({ estado: e, mudar, opcoes: o, quemRecebeFixo = false }: {
  estado: EstadoDoWhatsapp; mudar: (e: EstadoDoWhatsapp) => void; opcoes: OpcoesDoWhatsapp
  /** No envio que já saiu, quem recebe não muda. */
  quemRecebeFixo?: boolean
}) {
  const id = useId()
  const [urls, setUrls] = useState(o.imagens)
  const set = (p: Partial<EstadoDoWhatsapp>) => mudar({ ...e, ...p })
  const ritmo = (p: Partial<EstadoDoWhatsapp>) => mudar({ ...e, ...p, tocados: [...e.tocados, 'ritmo'] })
  const numero = o.numeros.find(n => n.id === e.numeroId)
  const templates = templatesDoNumero(o, e.numeroId)
  const escolherImagem = (i: { path: string; url: string } | null): string | null => {
    if (i) setUrls(u => ({ ...u, [i.path]: i.url }))
    return i?.path ?? null
  }

  if (!o.numeros.length) return (
    <div style={{ ...linha, padding: '14px 16px', border: '1px solid var(--border)', borderRadius: 'var(--radius-field-token)' }}>
      <span style={apagado}>Nenhum número de WhatsApp conectado.</span>
      <Link href="/admin/settings?tab=integrations" className="btn-secondary" style={{ textDecoration: 'none' }}>Conectar um número</Link>
    </div>
  )

  const falta = faltaNoWhatsapp(e, o)
  const doRitmo = falta && /intervalo|horário|máximo/i.test(falta) ? falta : null
  const menor = Number(e.variavel ? e.min : e.fixo)
  const escolherTemplate = (m: ModeloDaCampanha, trocar: (m: ModeloDaCampanha) => void) => {
    const t = templates.find(x => x.id === m.templateId)
    return t && (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {t.temImagem && (
          <EscolherImagem nome="imagem-do-template" rotulo="Imagem do template" url={(m.imagem && urls[m.imagem]) || t.imagemUrl}
            subir={subirImagemDaCampanha} aoEscolher={i => trocar({ ...m, imagem: escolherImagem(i) })} />
        )}
        <p style={{ ...apagado, whiteSpace: 'pre-wrap', overflowWrap: 'break-word', padding: '10px 14px', background: 'var(--bg-app)', borderRadius: 'var(--radius-field-token)' }}>{t.texto}</p>
        {t.variaveis.map(v => (
          <div key={v}>
            <label className="field-label" style={{ textTransform: 'none' }} htmlFor={`${id}-${t.id}-${v}`}>{`{{${v}}}`}</label>
            <input id={`${id}-${t.id}-${v}`} className="field" value={m.valores[v] ?? ''} placeholder="ex: {{first_name}}"
              onChange={x => trocar({ ...m, valores: { ...m.valores, [v]: x.target.value } })} />
          </div>
        ))}
      </div>
    )
  }
  const semTemplate = (
    <div style={linha}>
      <span style={apagado}>Nenhum template {numero?.oficial ? 'aprovado neste número' : 'salvo'}.</span>
      <Link href="/admin/templates" className="btn-secondary" style={{ textDecoration: 'none' }}>Templates</Link>
    </div>
  )

  return (
    <div data-campos-do-whatsapp style={{ display: 'flex', flexDirection: 'column', gap: 20, minWidth: 0 }}>
      <div>
        <label className="field-label" htmlFor={`${id}-numero`}>Número</label>
        <select id={`${id}-numero`} className="filtro-select" style={{ maxWidth: '100%', minWidth: 0 }} value={e.numeroId} onChange={x => mudar(trocarNumero(e, o, x.target.value))}>
          {!numero && <option value="">Escolha o número</option>}
          {o.numeros.map(n => <option key={n.id} value={n.id}>{`${n.nome} · ${n.oficial ? 'Oficial da Meta' : 'WhatsApp Web'}`}</option>)}
        </select>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <SegSelect ariaLabel="Tipo da mensagem" value={e.tipo} onSelect={k => set({ tipo: k as EstadoDoWhatsapp['tipo'] })}
          options={[{ key: 'texto', label: 'Texto livre' }, { key: 'modelo', label: 'Template salvo' }]} />
        {e.tipo === 'texto' ? (
          <>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <label className="field-label" htmlFor={`${id}-texto`}>Mensagem do WhatsApp</label>
                <Dica rotulo="Como pôr o nome da cliente na mensagem">Para pôr o primeiro nome da cliente, escreva {'{{first_name}}'}.</Dica>
              </div>
              <textarea id={`${id}-texto`} className="field" rows={5} value={e.texto} onChange={x => set({ texto: x.target.value })}
                placeholder="ex: Oi, {{first_name}}! Preparamos uma condição especial este mês." style={{ resize: 'vertical' }} />
              {!e.texto.includes(PARAR) && (
                <button type="button" className="btn-ghost" style={{ marginTop: 6, whiteSpace: 'normal', textAlign: 'left' }}
                  onClick={() => set({ texto: e.texto.trim() ? `${e.texto.trimEnd()}\n\n${PARAR}` : PARAR })}>{PARAR}</button>
              )}
            </div>
            <EscolherImagem nome="imagem-da-campanha" rotulo="Imagem (opcional)" url={(e.imagem && urls[e.imagem]) || null} removivel
              subir={subirImagemDaCampanha} aoEscolher={i => set({ imagem: escolherImagem(i) })} />
            {numero?.oficial && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <label className="field-label" htmlFor={`${id}-fora`}>Fora da janela de 24 horas</label>
                    <Dica rotulo="Sobre a janela de 24 horas">A Meta só entrega texto livre a quem escreveu para este número nas últimas 24 horas. As outras só recebem um template aprovado.</Dica>
                  </div>
                  <select id={`${id}-fora`} className="filtro-select" style={{ maxWidth: '100%', minWidth: 0 }} value={e.fora?.templateId ?? NAO_ENVIAR}
                    onChange={x => set({ fora: x.target.value ? { templateId: x.target.value, valores: {}, imagem: null } : null })}>
                    <option value={NAO_ENVIAR}>Não enviar</option>
                    {templates.map(t => <option key={t.id} value={t.id}>{`Template: ${t.nome}`}</option>)}
                  </select>
                </div>
                {e.fora && escolherTemplate(e.fora, fora => set({ fora }))}
              </div>
            )}
          </>
        ) : !templates.length ? semTemplate : (
          <>
            <div>
              <label className="field-label" htmlFor={`${id}-template`}>Template</label>
              <select id={`${id}-template`} className="filtro-select" style={{ maxWidth: '100%', minWidth: 0 }} value={e.modelo.templateId}
                onChange={x => set({ modelo: { templateId: x.target.value, valores: {}, imagem: null } })}>
                <option value="" disabled>Escolha o template</option>
                {templates.map(t => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
            </div>
            {escolherTemplate(e.modelo, modelo => set({ modelo }))}
          </>
        )}
      </div>

      {!quemRecebeFixo && (
        <div>
          <label className="field-label" htmlFor={`${id}-quem`}>Quem recebe</label>
          <select id={`${id}-quem`} className="filtro-select" style={{ maxWidth: '100%', minWidth: 0 }} value={e.quemRecebe} onChange={x => set({ quemRecebe: x.target.value as EstadoDoWhatsapp['quemRecebe'] })}>
            <option value="nao_saiu">Quem não pediu para sair</option>
            <option value="aceitou">Só quem aceitou</option>
          </select>
        </div>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <span className="field-label" style={{ marginBottom: 0 }}>Ritmo</span>
        <SegSelect ariaLabel="Ritmo do envio" value={e.variavel ? 'variavel' : 'fixo'} onSelect={k => ritmo({ variavel: k === 'variavel' })}
          options={[{ key: 'variavel', label: 'Variável' }, { key: 'fixo', label: 'Fixo' }]} />
        <div style={{ ...linha, ...apagado }}>
          {e.variavel ? (
            <>
              <span>De</span><Numero rotulo="De quantos segundos" valor={e.min} mudar={min => ritmo({ min })} />
              <span>a</span><Numero rotulo="Até quantos segundos" valor={e.max} mudar={max => ritmo({ max })} />
              <span>segundos entre um envio e outro</span>
            </>
          ) : (
            <><span>A cada</span><Numero rotulo="A cada quantos segundos" valor={e.fixo} mudar={fixo => ritmo({ fixo })} /><span>segundos</span></>
          )}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
        <div>
          <span className="field-label">Horário</span>
          <div style={{ ...linha, ...apagado }}>
            <span>das</span><input type="time" className="field" style={{ width: 120 }} aria-label="Horário: das" value={e.horaInicio} onChange={x => set({ horaInicio: x.target.value })} />
            <span>às</span><input type="time" className="field" style={{ width: 120 }} aria-label="Horário: até" value={e.horaFim} onChange={x => set({ horaFim: x.target.value })} />
          </div>
        </div>
        <div>
          <label className="field-label" htmlFor={`${id}-maximo`}>Máximo por dia</label>
          <input id={`${id}-maximo`} type="number" min={1} className="field" style={{ width: 130 }} placeholder="Sem máximo" value={e.maxPorDia}
            onChange={x => mudar({ ...e, maxPorDia: x.target.value, tocados: [...e.tocados, 'maximo'] })} />
        </div>
      </div>
      {doRitmo && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 700 }}>{doRitmo}</p>}

      <div role="note" style={{ display: 'flex', gap: 10, padding: '12px 16px', borderRadius: 'var(--radius-field-token)', background: 'var(--warning-soft)', border: '1px solid var(--border)', fontSize: 'var(--text-sm-sz)', color: 'var(--text)', lineHeight: 1.5 }}>
        <AlertTriangle size={16} aria-hidden style={{ flexShrink: 0, marginTop: 2, color: 'var(--warning)' }} />
        <div>
          {numero && !numero.oficial && <p>Disparo em massa pode fazer o WhatsApp banir este número.</p>}
          {numero && !numero.oficial && menor >= 1 && menor < 10 && <p>Um intervalo curto aumenta o risco de o WhatsApp banir este número.</p>}
          <p>Mande só a quem aceitou receber mensagens da rede.</p>
        </div>
      </div>
    </div>
  )
}

function Numero({ rotulo, valor, mudar }: { rotulo: string; valor: string; mudar: (v: string) => void }) {
  return <input type="number" min={1} step={1} className="field" style={{ width: 84 }} aria-label={rotulo} value={valor} onChange={e => mudar(e.target.value)} />
}
