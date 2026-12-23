'use client'

import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import { formatDinheiroCampo, parseDecimal } from '@estetica-os/utils'
import { EscolherClientes } from '@/components/admin/escolher-clientes'
import { PickerCompacto } from '@/components/shared/picker-compacto'
import { MESES, nomeDaOpcao } from '@/lib/publicos/frase'
import {
  campoDe, operadorDe, ehDeRegistro,
  type CampoDoCatalogo, type Catalogo, type DiaEMes, type Faixa, type Opcao, type OpcoesDaRede, type OperadorDoCatalogo,
  type Quantos, type Regra, type RegraDeCampo, type RegraDeRegistro, type ValorDaRegra,
} from '@/lib/publicos/tipos'

/** Uma regra do público: o dado, a comparação e o valor. Tudo vem do catálogo do banco. */

interface Comum {
  catalogo: Catalogo
  opcoes: OpcoesDaRede
  /** A cliente escolhida pela busca ganha nome para o chip. */
  aoConhecerCliente: (o: Opcao) => void
}

const linha: React.CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', minWidth: 0 }
const campoCurto: React.CSSProperties = { width: 110, flex: '0 1 auto' }
const selecao: React.CSSProperties = { maxWidth: '100%', minWidth: 0 }
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

export function LinhaDaRegra({ regra, numero, falta, aoMudar, aoTirar, ...comum }: Comum & {
  regra: Regra
  numero: number
  /** O que falta nela, depois de a pessoa tentar salvar. */
  falta: string | null
  aoMudar: (r: Regra) => void
  aoTirar: () => void
}) {
  const { catalogo } = comum
  const registro = ehDeRegistro(regra) ? regra : null
  const assuntos = [...new Set(catalogo.campos.filter(c => !c.registro).map(c => c.assunto))]

  function escolherDado(v: string) {
    if (v.startsWith('registro:')) {
      aoMudar({ registro: v.slice(9) as RegraDeRegistro['registro'], quantos: 'ao_menos_um', condicoes: [] })
    } else aoMudar(comecoDaRegra(campoDe(catalogo, v, null), catalogo))
  }

  return (
    <div data-regra className="card" style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 10, ...(falta ? { borderColor: 'var(--danger)' } : {}) }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
        <div style={{ ...linha, flex: 1 }}>
          <select className="filtro-select" aria-label="Dado" style={selecao}
            value={registro ? `registro:${registro.registro}` : (regra as RegraDeCampo).campo} onChange={e => escolherDado(e.target.value)}>
            <option value="" disabled>Escolha o dado…</option>
            {assuntos.map(a => (
              <optgroup key={a} label={a}>
                {catalogo.campos.filter(c => !c.registro && c.assunto === a).map(c => <option key={c.chave} value={c.chave}>{c.rotulo}</option>)}
              </optgroup>
            ))}
            <optgroup label="O que ela fez ou comprou">
              {catalogo.registros.map(r => <option key={r.chave} value={`registro:${r.chave}`}>{maiuscula(r.rotulo)}</option>)}
            </optgroup>
          </select>
          {registro
            ? <QuantosDoRegistro regra={registro} catalogo={catalogo} aoMudar={aoMudar} />
            : <Comparacao regra={regra as RegraDeCampo} registro={null} aoMudar={aoMudar} {...comum} />}
        </div>
        <BotaoTirar rotulo={`Tirar a regra ${numero}`} aoTirar={aoTirar} />
      </div>
      {registro && <Condicoes regra={registro} aoMudar={aoMudar} {...comum} />}
      {falta && <p style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--danger)', fontWeight: 600 }}>{falta}</p>}
    </div>
  )
}

/**
 * A regra recém-escolhida: já com a primeira comparação quando ela ainda pede
 * um valor (ou é sim/não). Na data, quem escolhe é a pessoa: as primeiras valem
 * sem valor nenhum e mudariam o público sem ela ver.
 */
function comecoDaRegra(campo: CampoDoCatalogo | undefined, catalogo: Catalogo): RegraDeCampo {
  const primeira = campo && catalogo.operadores.find(o => o.tipo === campo.tipo)
  const jaVem = primeira && (primeira.valor !== 'nenhum' || campo.tipo === 'sim_nao')
  return { campo: campo?.chave ?? '', operador: jaVem ? primeira.operador : '' }
}

function BotaoTirar({ rotulo, aoTirar }: { rotulo: string; aoTirar: () => void }) {
  return (
    <button type="button" className="btn-ghost" aria-label={rotulo} title={rotulo} onClick={aoTirar} style={{ padding: 8, flexShrink: 0 }}>
      <X size={15} />
    </button>
  )
}

function QuantosDoRegistro({ regra, catalogo, aoMudar }: { regra: RegraDeRegistro; catalogo: Catalogo; aoMudar: (r: Regra) => void }) {
  const f = catalogo.registros.find(r => r.chave === regra.registro)?.genero === 'f'
  const opcoes: [Quantos, string][] = [
    ['ao_menos_um', f ? 'tem ao menos uma' : 'tem ao menos um'], ['nenhum', f ? 'não tem nenhuma' : 'não tem nenhum'],
    ['pelo_menos', 'tem pelo menos'], ['no_maximo', 'tem no máximo'],
  ]
  return (
    <>
      <select className="filtro-select" aria-label="Quantos" value={regra.quantos} style={selecao}
        onChange={e => aoMudar({ ...regra, quantos: e.target.value as Quantos })}>
        {opcoes.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
      </select>
      {['pelo_menos', 'no_maximo'].includes(regra.quantos) && (
        <CampoNumero rotulo="Número" inteiro valor={regra.n} aoMudar={n => aoMudar({ ...regra, n })} />
      )}
    </>
  )
}

function Condicoes({ regra, aoMudar, ...comum }: Comum & { regra: RegraDeRegistro; aoMudar: (r: Regra) => void }) {
  const campos = comum.catalogo.campos.filter(c => c.registro === regra.registro)
  const trocar = (i: number, c: RegraDeCampo) => aoMudar({ ...regra, condicoes: regra.condicoes.map((x, j) => j === i ? c : x) })
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, paddingLeft: 12, borderLeft: '2px solid var(--brand-soft-border)' }}>
      {regra.condicoes.map((c, i) => (
        // A posição e o dado: tirar uma do meio não deixa o texto dela no campo da seguinte.
        <div key={`${regra.condicoes.length}-${i}`} data-condicao style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <div style={{ ...linha, flex: 1 }}>
            <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{i === 0 ? 'em que' : 'e'}</span>
            <select className="filtro-select" aria-label="Dado" style={selecao} value={c.campo}
              onChange={e => trocar(i, comecoDaRegra(campos.find(x => x.chave === e.target.value), comum.catalogo))}>
              <option value="" disabled>Escolha o dado…</option>
              {campos.map(x => <option key={x.chave} value={x.chave}>{x.rotulo}</option>)}
            </select>
            <Comparacao regra={c} registro={regra.registro} aoMudar={r => trocar(i, r)} {...comum} />
          </div>
          <BotaoTirar rotulo={`Tirar a condição ${i + 1}`} aoTirar={() => aoMudar({ ...regra, condicoes: regra.condicoes.filter((_, j) => j !== i) })} />
        </div>
      ))}
      <div>
        <button type="button" className="btn-ghost" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          onClick={() => aoMudar({ ...regra, condicoes: [...regra.condicoes, { campo: '', operador: '' }] })}>
          <Plus size={14} /> Condição
        </button>
      </div>
    </div>
  )
}

function Comparacao({ regra, registro, aoMudar, catalogo, opcoes, aoConhecerCliente }: Comum & {
  regra: RegraDeCampo; registro: string | null; aoMudar: (r: RegraDeCampo) => void
}) {
  const campo = campoDe(catalogo, regra.campo, registro)
  if (!campo) return null
  const op = operadorDe(catalogo, campo.tipo, regra.operador)
  return (
    <>
      <select className="filtro-select" aria-label="Comparação" style={selecao} value={regra.operador}
        onChange={e => {
          const novo = operadorDe(catalogo, campo.tipo, e.target.value)
          // O valor fica quando a comparação nova pede o mesmo tipo ("há mais de" para "há menos de").
          const fica = novo && op && novo.valor === op.valor && regra.valor !== undefined
          aoMudar({ campo: regra.campo, operador: e.target.value, ...(fica && { valor: regra.valor }) })
        }}>
        <option value="" disabled>Escolha…</option>
        {catalogo.operadores.filter(o => o.tipo === campo.tipo).map(o => <option key={o.operador} value={o.operador}>{o.rotulo}</option>)}
      </select>
      {op && (
        <Valor key={`${regra.campo}:${op.valor}`} campo={campo} op={op} valor={regra.valor} catalogo={catalogo} opcoes={opcoes} aoConhecerCliente={aoConhecerCliente}
          aoMudar={valor => aoMudar({ campo: regra.campo, operador: regra.operador, ...(valor !== undefined && { valor }) })} />
      )}
    </>
  )
}

function Valor({ campo, op, valor, aoMudar, catalogo, opcoes, aoConhecerCliente }: Comum & {
  campo: CampoDoCatalogo; op: OperadorDoCatalogo; valor: ValorDaRegra | undefined; aoMudar: (v: ValorDaRegra | undefined) => void
}) {
  const dinheiro = campo.tipo === 'dinheiro'
  const numero = typeof valor === 'number' ? valor : undefined
  const faixa = (typeof valor === 'object' && !Array.isArray(valor) ? valor : {}) as Partial<Faixa> & Partial<DiaEMes>
  // A faixa e o dia do mês se guardam pela metade enquanto a pessoa preenche.
  const parte = (p: object) => aoMudar({ ...faixa, ...p } as ValorDaRegra)
  const texto = (t: string) => <span style={{ fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>{t}</span>
  const num = (x: unknown) => typeof x === 'number' ? x : undefined

  switch (op.valor) {
    case 'nenhum': return null
    case 'texto':
      return <input className="field" aria-label="Texto" value={typeof valor === 'string' ? valor : ''} onChange={e => aoMudar(e.target.value)} style={{ width: 200, maxWidth: '100%' }} />
    case 'numero': return <CampoNumero rotulo="Número" dinheiro={dinheiro} valor={numero} aoMudar={aoMudar} />
    case 'dias':   return <><CampoNumero rotulo="Número de dias" inteiro valor={numero} aoMudar={aoMudar} />{texto(numero === 1 ? 'dia' : 'dias')}</>
    case 'meses':  return <><CampoNumero rotulo="Número de meses" inteiro valor={numero} aoMudar={aoMudar} />{texto(numero === 1 ? 'mês' : 'meses')}</>
    case 'dia':    return <CampoNumero rotulo="Dia" inteiro valor={numero} aoMudar={aoMudar} />
    case 'mes':    return <SelecaoDeMes valor={numero} aoMudar={aoMudar} />
    case 'dia_mes':
      return <><CampoNumero rotulo="Dia" inteiro valor={num(faixa.dia)} aoMudar={dia => parte({ dia })} />{texto('de')}<SelecaoDeMes valor={num(faixa.mes)} aoMudar={mes => parte({ mes })} /></>
    case 'data':
      return <CampoData rotulo="Data" valor={typeof valor === 'string' ? valor : ''} aoMudar={aoMudar} />
    case 'faixa':
      return <><CampoNumero rotulo="De" dinheiro={dinheiro} valor={num(faixa.de)} aoMudar={de => parte({ de })} />{texto('e')}<CampoNumero rotulo="Até" dinheiro={dinheiro} valor={num(faixa.ate)} aoMudar={ate => parte({ ate })} /></>
    case 'faixa_de_datas':
      return <><CampoData rotulo="De" valor={String(faixa.de ?? '')} aoMudar={de => parte({ de })} />{texto('e')}<CampoData rotulo="Até" valor={String(faixa.ate ?? '')} aoMudar={ate => parte({ ate })} /></>
    case 'lista': {
      const escolhidas = Array.isArray(valor) ? valor : []
      const nome = (v: string) => nomeDaOpcao(campo.fonte, v, catalogo, opcoes)
      if (campo.fonte === 'clientes') {
        return (
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <EscolherClientes escolhidas={escolhidas.map(id => ({ id, name: nome(id) }))}
              aoMudar={lista => {
                for (const c of lista) if (!escolhidas.includes(c.id)) aoConhecerCliente({ valor: c.id, rotulo: c.name })
                aoMudar(lista.map(c => c.id))
              }} />
          </div>
        )
      }
      const todas = [...(catalogo.fontes_fixas[campo.fonte ?? ''] ?? []), ...(opcoes[campo.fonte ?? ''] ?? [])]
        .filter(o => !o.soNome || escolhidas.includes(o.valor))
      const alternar = (v: string) => aoMudar(escolhidas.includes(v) ? escolhidas.filter(x => x !== v) : [...escolhidas, v])
      return (
        <div style={{ ...linha, gap: 6 }}>
          {escolhidas.map(v => (
            <span key={v} className="chip-filtro is-ativo" style={{ cursor: 'default', paddingRight: 6 }}>
              {nome(v)}
              <button type="button" aria-label={`Tirar ${nome(v)}`} onClick={() => alternar(v)}
                style={{ border: 'none', background: 'none', cursor: 'pointer', padding: 0, color: 'inherit', lineHeight: 0 }}>
                <X size={12} />
              </button>
            </span>
          ))}
          <PickerCompacto rotuloBotao="Escolher" multiplo larguraPainel={280} opcoes={todas} selecionadas={escolhidas}
            textoListaVazia="A rede ainda não tem nada cadastrado aqui." onEscolher={alternar} />
        </div>
      )
    }
  }
}

function SelecaoDeMes({ valor, aoMudar }: { valor: number | undefined; aoMudar: (m: number) => void }) {
  return (
    <select className="filtro-select" aria-label="Mês" value={valor ?? ''} onChange={e => aoMudar(Number(e.target.value))}>
      <option value="" disabled>Mês…</option>
      {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
    </select>
  )
}

function CampoData({ rotulo, valor, aoMudar }: { rotulo: string; valor: string; aoMudar: (v: string) => void }) {
  return <input type="date" className="field" aria-label={rotulo} value={valor} onChange={e => aoMudar(e.target.value)} style={{ width: 150, maxWidth: '100%' }} />
}

/** O número como a pessoa digita ("1.500,50"); o ilegível fica no campo e a regra segue incompleta. */
function CampoNumero({ rotulo, valor, aoMudar, dinheiro = false, inteiro = false }: {
  rotulo: string; valor: number | undefined; aoMudar: (v: number | undefined) => void; dinheiro?: boolean; inteiro?: boolean
}) {
  const [texto, setTexto] = useState(valor === undefined ? '' : dinheiro ? formatDinheiroCampo(valor) : String(valor).replace('.', ','))
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      {dinheiro && <span aria-hidden style={{ position: 'absolute', left: 11, top: '50%', transform: 'translateY(-50%)', fontSize: 'var(--text-sm-sz)', color: 'var(--text-muted)' }}>R$</span>}
      <input className="field" type="text" inputMode={inteiro ? 'numeric' : 'decimal'} aria-label={rotulo} value={texto}
        style={{ ...campoCurto, ...(dinheiro ? { width: 130, paddingLeft: 34 } : inteiro ? { width: 74 } : {}) }}
        onChange={e => {
          const t = e.target.value
          setTexto(t)
          const n = inteiro ? (/^\d+$/.test(t.trim()) ? Number(t) : NaN) : parseDecimal(t, 2)
          aoMudar(t.trim() && Number.isFinite(n) ? n : undefined)
        }} />
    </span>
  )
}
