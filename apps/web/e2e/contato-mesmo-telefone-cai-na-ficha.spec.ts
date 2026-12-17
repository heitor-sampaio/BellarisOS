import { test, expect } from '@playwright/test'
import { banco } from './apoio/banco'
import { criarOutraRede, type OutraRede } from './apoio/outra-rede'

/**
 * Duas pessoas do CRM com o mesmo telefone, uma com ficha e outra sem (a mãe
 * com ficha e a pessoa digitada à mão no card): a mensagem nova cai na que tem
 * ficha, sempre (o Heitor, 17/12, fora da lista: "Corrigir"; Conferência 2,
 * CR7). O gatilho `fn_conversa_ganha_contato` achava a pessoa com `limit 1` sem
 * ordem, e a da Caixa Dois foi para a pessoa sem ficha. Migration
 * `20270207500001`.
 */

const marca = Date.now().toString(36)
let rede: OutraRede | null = null

test.beforeAll(async () => { rede = await criarOutraRede(`mtf${marca}`) })
test.afterAll(async () => { await rede?.limpar() })

test('a conversa nova do telefone de duas pessoas é da que tem ficha', async () => {
  const db = banco()
  const telefone = '5548' + String(Date.now()).slice(-9)
  const ficha = await rede!.criarCliente('Helena da ficha')

  // A pessoa SEM ficha nasce antes: era ela que a leitura sem ordem devolvia.
  const { data: sem, error: eSem } = await db.from('contacts')
    .insert({ tenant_id: rede!.tenantId, name: 'Outra Pessoa Digitada', phone: telefone, identifiers: [telefone] })
    .select('id').single<{ id: string }>()
  expect(eSem, 'a pessoa sem ficha').toBeNull()
  const { data: com, error: eCom } = await db.from('contacts')
    .insert({ tenant_id: rede!.tenantId, name: 'Helena', phone: telefone, identifiers: [telefone], client_id: ficha })
    .select('id').single<{ id: string }>()
  expect(eCom, 'a pessoa com ficha').toBeNull()

  const { data: conv, error: eConv } = await db.from('conversations')
    .insert({
      tenant_id: rede!.tenantId, channel: 'whatsapp', status: 'open',
      contact_name: telefone, contact_phone: telefone, contact_external_id: telefone, contact_aliases: [telefone],
    })
    .select('contato_id, client_id').single<{ contato_id: string; client_id: string | null }>()
  expect(eConv, 'a conversa nova').toBeNull()
  expect(conv!.contato_id, 'a mensagem cai na pessoa com ficha').toBe(com!.id)
  expect(conv!.contato_id).not.toBe(sem!.id)
})
