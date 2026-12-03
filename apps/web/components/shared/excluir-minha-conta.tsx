'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Trash2 } from 'lucide-react'
import { JanelaModal } from '@/components/shared/janela-modal'
import { excluirMinhaConta } from '@/actions/conta'

/**
 * "Excluir minha conta" (o Heitor, 2026-12-03; R85 a cliente, R86 a equipe).
 * A confirmação diz em uma frase o que se apaga e pede a senha; o que fica e
 * por quê está na página pública `/excluir-conta` (princípio 7).
 */
export function ExcluirMinhaConta({ quem, ultimaAdmin = false }: {
  quem: 'cliente' | 'equipe'
  /** A última Admin ativa da rede não exclui (R86): a linha diz o caminho. */
  ultimaAdmin?: boolean
}) {
  const [aberta, setAberta] = useState(false)
  const [senha, setSenha] = useState('')
  const [erro, setErro] = useState<string | null>(null)
  const [excluindo, startExcluir] = useTransition()

  if (ultimaAdmin) {
    return (
      <p data-excluir-conta-ultima-admin style={{ fontSize: 'var(--text-xs-sz)', color: 'var(--text-muted)' }}>
        Você é a única Admin da rede ativa e não pode excluir a sua conta. Para encerrar a rede, fale com o BellarisOS pela Ajuda.
      </p>
    )
  }

  const oQueSeApaga = quem === 'cliente'
    ? 'O seu login (e-mail e senha) é apagado e você perde o acesso ao app em todas as redes, que recebem o pedido de eliminação dos seus dados.'
    : 'O seu login (e-mail e senha) é apagado e você sai da equipe da rede.'

  function fechar() {
    if (excluindo) return
    setAberta(false); setSenha(''); setErro(null)
  }

  function confirmar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    startExcluir(async () => {
      const r = await excluirMinhaConta(senha)
      if ('error' in r) { setErro(r.error); return }
      window.location.href = r.redirectTo
    })
  }

  return (
    <>
      <button type="button" className="btn-ghost" onClick={() => setAberta(true)}
        style={{ width: '100%', justifyContent: 'center', color: 'var(--danger)' }}>
        <Trash2 size={14} aria-hidden="true" /> Excluir minha conta
      </button>

      {aberta && (
        <JanelaModal rotulo="Excluir minha conta?" largura={440} papel="alertdialog" travado={excluindo} fechaNoFundo={false} onFechar={fechar}>
          <form onSubmit={confirmar} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <h2 style={{ fontSize: 'var(--text-card-title)', fontWeight: 'var(--weight-extrabold)', color: 'var(--text)' }}>
              Excluir minha conta?
            </h2>
            <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text)' }}>
              {oQueSeApaga} Não dá para desfazer.{' '}
              <Link href="/excluir-conta" target="_blank" style={{ color: 'var(--brand)', fontWeight: 'var(--weight-semibold)' }}>
                O que se apaga e o que fica
              </Link>
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <label htmlFor="senha-para-excluir" className="overline">Sua senha</label>
              <input id="senha-para-excluir" type="password" className="field" autoComplete="current-password"
                required value={senha} onChange={e => setSenha(e.target.value)} disabled={excluindo} />
            </div>
            {erro && <p role="alert" style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 'var(--weight-semibold)' }}>{erro}</p>}
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" disabled={excluindo} onClick={fechar}>Voltar</button>
              <button type="submit" className="btn-primary" disabled={excluindo || !senha}>
                {excluindo ? 'Excluindo…' : 'Excluir a conta'}
              </button>
            </div>
          </form>
        </JanelaModal>
      )}
    </>
  )
}
