import http from 'node:http'
import type { AddressInfo } from 'node:net'

/**
 * Um ASAAS de mentira em `127.0.0.1` (a irmã de `graph-falsa.ts`): o servidor
 * do build sobe com `ASAAS_BASE_URL_TESTE` apontando para cá
 * (playwright.build.config.ts), e o app faz a cobrança inteira sem falar com o
 * Asaas de verdade. O teste lê o que teria ido para lá.
 *
 *  - GET  /customers?externalReference=… → os clientes criados com ela
 *  - POST /customers                     → `{ id: 'cus_falso_N' }`
 *  - POST /subscriptions                 → `{ id: 'sub_falsa_N', status: 'ACTIVE' }`
 *  - PUT/DELETE /subscriptions/{id}      → `{ id, deleted }`; o PUT guarda o corpo
 *  - GET  /subscriptions/{id}/payments   → as cobranças que o teste registrou
 *  - POST /payments                      → a cobrança avulsa `pay_falsa_N`, guardada pela referência
 *  - GET  /payments?externalReference=…  → as avulsas com ela (as removidas, não)
 *  - PUT /payments/{id}                  → muda a cobrança (o vencimento), na assinatura ou avulsa
 *  - DELETE /payments/{id}               → `{ id, deleted: true }`
 *
 * O CPF `00000000000` é recusado ao criar o cliente (o Asaas recusando o
 * documento), e `falhas` faz um caminho responder 500 (o Asaas fora do ar).
 * Com `faturaAoAssinar`, a assinatura nova já nasce com a primeira cobrança em
 * aberto (como o Asaas de verdade faz), e o "Pagar" da tela tem o que abrir.
 */
export interface ChamadaAoAsaas { metodo: string; caminho: string; corpo: Record<string, unknown>; chave: string | null }

export interface AsaasFalso {
  url: string
  chamadas: ChamadaAoAsaas[]
  /** As cobranças que `GET /subscriptions/{id}/payments` devolve. */
  cobrancas: Map<string, Record<string, unknown>[]>
  /** As avulsas criadas por `POST /payments`, pela referência (externalReference). */
  avulsas: Map<string, Record<string, unknown>[]>
  /** O corpo acumulado dos `PUT /subscriptions/{id}`, por assinatura. */
  assinaturas: Map<string, Record<string, unknown>>
  /** "MÉTODO /caminho" que responde 500, como o Asaas fora do ar (ex.: `PUT /subscriptions/sub_falsa_1`). */
  falhas: Set<string>
  /** "MÉTODO /caminho" que responde depois de N ms, como o Asaas lento (a chamada já fica registrada ao chegar). */
  atrasos: Map<string, number>
  /** A assinatura criada já devolve a primeira cobrança (PENDING, com o link) em `GET /subscriptions/{id}/payments`. */
  faturaAoAssinar: boolean
  fechar(): Promise<void>
}

export async function subirAsaasFalso(porta = 0): Promise<AsaasFalso> {
  let n = 0
  const clientes: { id: string; externalReference: string }[] = []
  const estado: AsaasFalso = {
    url: '', chamadas: [], cobrancas: new Map(), avulsas: new Map(), assinaturas: new Map(), falhas: new Set(), atrasos: new Map(), faturaAoAssinar: false,
    fechar: () => new Promise(resolve => servidor.close(() => resolve())),
  }
  const servidor = http.createServer((req, res) => {
    let bruto = ''
    req.on('data', p => { bruto += p })
    req.on('end', () => {
      let corpo: Record<string, unknown> = {}
      try { corpo = bruto ? JSON.parse(bruto) : {} } catch { /* não-JSON */ }
      const u = new URL(req.url ?? '/', 'http://x')
      const caminho = u.pathname.replace(/^\/v3/, '')
      const chave = (req.headers['access_token'] as string | undefined) ?? null
      estado.chamadas.push({ metodo: req.method ?? '', caminho, corpo, chave })
      const atraso = estado.atrasos.get(`${req.method} ${caminho}`) ?? 0
      const responder = (status: number, json: unknown) => {
        const enviar = () => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(json)) }
        if (atraso) setTimeout(enviar, atraso)
        else enviar()
      }
      if (!chave) return responder(401, { errors: [{ description: 'sem chave' }] })
      if (estado.falhas.has(`${req.method} ${caminho}`)) return responder(500, { errors: [{ description: 'O Asaas falso está fora do ar.' }] })

      if (req.method === 'GET' && caminho === '/customers') {
        const ref = u.searchParams.get('externalReference')
        return responder(200, { data: clientes.filter(c => c.externalReference === ref) })
      }
      if (req.method === 'POST' && caminho === '/customers') {
        if (!corpo.cpfCnpj) return responder(400, { errors: [{ description: 'cpfCnpj obrigatório' }] })
        if (corpo.cpfCnpj === '00000000000') return responder(400, { errors: [{ description: 'O CPF/CNPJ informado é inválido.' }] })
        const c = { id: `cus_falso_${++n}`, externalReference: String(corpo.externalReference ?? '') }
        clientes.push(c)
        return responder(200, c)
      }
      if (req.method === 'POST' && caminho === '/subscriptions') {
        const id = `sub_falsa_${++n}`
        if (estado.faturaAoAssinar) {
          const pagamento = `pay_falsa_${++n}`
          estado.cobrancas.set(id, [{
            id: pagamento, subscription: id, customer: corpo.customer, billingType: corpo.billingType, value: corpo.value, dueDate: corpo.nextDueDate,
            status: 'PENDING', invoiceUrl: `https://asaas.invalid/i/${pagamento}`,
          }])
        }
        return responder(200, { id, status: 'ACTIVE' })
      }
      const sub = caminho.match(/^\/subscriptions\/([^/]+)(\/payments)?$/)
      if (sub && req.method === 'GET' && sub[2]) return responder(200, { data: estado.cobrancas.get(sub[1]!) ?? [] })
      if (sub && req.method === 'PUT') {
        estado.assinaturas.set(sub[1]!, { ...(estado.assinaturas.get(sub[1]!) ?? {}), ...corpo })
        return responder(200, { id: sub[1], status: 'ACTIVE' })
      }
      if (sub && req.method === 'DELETE') return responder(200, { id: sub[1], deleted: true })
      if (req.method === 'POST' && caminho === '/payments') {
        const id = `pay_falsa_${++n}`
        const ref = String(corpo.externalReference ?? '')
        const c = { ...corpo, id, status: 'PENDING', invoiceUrl: `https://asaas.invalid/i/${id}`, deleted: false }
        estado.avulsas.set(ref, [...(estado.avulsas.get(ref) ?? []), c])
        return responder(200, c)
      }
      if (req.method === 'GET' && caminho === '/payments') {
        const ref = u.searchParams.get('externalReference') ?? ''
        return responder(200, { data: (estado.avulsas.get(ref) ?? []).filter(c => !c.deleted) })
      }
      const pay = caminho.match(/^\/payments\/([^/]+)$/)
      if (pay && req.method === 'PUT') {
        const todas = [...estado.cobrancas.values(), ...estado.avulsas.values()].flat()
        const c = todas.find(x => x.id === pay[1])
        if (!c) return responder(404, { errors: [{ description: `não conheço a cobrança ${pay[1]}` }] })
        if (!corpo.dueDate) return responder(400, { errors: [{ description: 'dueDate obrigatório' }] })
        Object.assign(c, corpo)
        return responder(200, c)
      }
      if (pay && req.method === 'DELETE') {
        for (const lista of estado.avulsas.values()) for (const c of lista) if (c.id === pay[1]) c.deleted = true
        return responder(200, { id: pay[1], deleted: true })
      }
      responder(404, { errors: [{ description: `não conheço ${req.method} ${caminho}` }] })
    })
  })
  await new Promise<void>(ok => servidor.listen(porta, '127.0.0.1', () => ok()))
  estado.url = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
  return estado
}
