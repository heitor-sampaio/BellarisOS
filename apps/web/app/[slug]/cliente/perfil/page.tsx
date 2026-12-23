import { getTenantContext, assertClient } from '@/lib/auth'
import { createAdminClient } from '@/lib/supabase/admin'
import { formatDia } from '@estetica-os/utils'
import { BotaoSairDoPortal } from '@/components/client-portal/botao-sair'
import { EditProfileForm } from '@/components/client-portal/edit-profile-form'
import { CampanhasNoPortal } from '@/components/shared/preferencia-de-campanha'
import { lerPreferencia } from '@/lib/campanhas/preferencia'
import { redeTemRecurso } from '@estetica-os/nucleo/lib/planos/da-rede'
import { DataRequestCard } from '@/components/client-portal/data-request-card'
import { ExcluirMinhaConta } from '@/components/shared/excluir-minha-conta'
import { Dica } from '@/components/shared/dica'
import { getMyDataRequests } from '@/actions/lgpd'
import { ler } from '@/lib/db'
import { iniciaisDoNome } from '@estetica-os/utils'
import { ChevronRight, FileSignature, KeyRound } from 'lucide-react'
import { documentoDoPerfil } from '@/lib/clientes/textos-do-app'
import { falaDaRedeDoPortal } from '@/lib/clientes/nome-da-rede'
import { fusoDaRede } from '@/lib/unidades/fuso-da-unidade'
import { configDaRede } from '@/lib/fidelidade/leitura'
import Link from 'next/link'

export default async function ClientProfilePage({ params }: { params: Promise<{ slug: string }> }) {
  const ctx = await getTenantContext()
  assertClient(ctx)
  const { slug } = await params
  // CA1: o NOME da rede no lugar de "clínica".
  const { faleCom } = await falaDaRedeDoPortal(slug)

  const admin = createAdminClient()
  const data = await ler(admin
    .from('clients')
    .select('tenant_id, name, email, phone, document, documento_tipo, documento_numero, birth_date, gender, zip_code, address, address_number, address_complement, neighborhood, city, state')
    .eq('id', ctx.clientId!)
    .single(), 'buscar o cliente')

  type ClientRow = {
    tenant_id:          string
    name:               string
    email:              string | null
    phone:              string | null
    document:           string | null
    documento_tipo:     string | null
    documento_numero:   string | null
    birth_date:         string | null
    gender:             string | null
    zip_code:           string | null
    address:            string | null
    address_number:     string | null
    address_complement: string | null
    neighborhood:       string | null
    city:               string | null
    state:              string | null
  }

  const client = data as ClientRow | null
  if (!client) return null

  // D1 da 75ª (PG-02): o cartão da LGPD fala dos pontos só com a fidelidade ligada.
  const [dataRequests, fusoDoPedido, fidelidade, temCampanhas, campanhas] = await Promise.all([getMyDataRequests(), fusoDaRede(client.tenant_id), configDaRede(client.tenant_id),
    redeTemRecurso(client.tenant_id, 'campanhas'), lerPreferencia(client.tenant_id, client.phone)])

  // A36 da 26ª: sem CPF, o passaporte ou o RNE (CLAUDE.md §5).
  const documento = documentoDoPerfil(client)
  const genderMap: Record<string, string> = { M: 'Masculino', F: 'Feminino', O: 'Outro' }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>

      {/* -- Avatar + nome ------------------------------------------ */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        <div style={{
          width:          56,
          height:         56,
          borderRadius:   '50%',
          background:     'var(--brand-soft)',
          display:        'flex',
          alignItems:     'center',
          justifyContent: 'center',
          fontSize: 'var(--text-name)',
          fontWeight:     800,
          color:          'var(--brand)',
          flexShrink:     0,
        }}>
          {iniciaisDoNome(client.name, 1)}
        </div>
        <div>
          <h1 style={{ fontSize: 20, fontWeight: 800, color: 'var(--text)', letterSpacing: '-0.02em' }}>
            {client.name}
          </h1>
          {client.email && (
            <p style={{ fontSize: 'var(--text-base-sz)', color: 'var(--text-muted)', marginTop: 1 }}>{client.email}</p>
          )}
        </div>
      </div>

      {/* -- Documentos (A4 da 54ª; DC-01, princípio 7): a barra tem cinco lugares, e os
             documentos (os para assinar e os assinados) não tinham entrada no app. -- */}
      <Link href={`/${slug}/cliente/documentos`} data-documentos-no-perfil className="card"
        style={{ padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 12, textDecoration: 'none' }}>
        <div style={{ width: 38, height: 38, borderRadius: 'var(--radius-field-token)', background: 'var(--brand-soft)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <FileSignature size={17} color="var(--brand)" aria-hidden="true" />
        </div>
        <p style={{ flex: 1, minWidth: 0, fontWeight: 'var(--weight-bold)', color: 'var(--text)', fontSize: 'var(--text-base-sz)' }}>Documentos</p>
        <ChevronRight size={16} color="var(--text-faint)" aria-hidden="true" />
      </Link>

      {/* -- Dados imutáveis (staff-only) --------------------------- */}
      <section>
        <p style={{
          fontSize: 'var(--text-2xs)',
          fontWeight:    700,
          color:         'var(--text-muted)',
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          marginBottom:  12,
          display:       'flex',
          alignItems:    'center',
          gap:           6,
        }}>
          <span>Dados pessoais</span>
          {/* Quem altera estes dados mora na dica (docs/regras/design.md). */}
          <Dica rotulo="Como alterar estes dados">{`Para alterar esses dados, ${faleCom}.`}</Dica>
        </p>
        <div className="card" style={{ padding: '4px 22px' }}>
          <StaticRow label={documento.rotulo} value={documento.valor} />
          {client.birth_date && (
            <StaticRow
              label="Data de nascimento"
              value={formatDia(client.birth_date) ?? ''}
            />
          )}
          {client.gender && (
            <StaticRow label="Sexo" value={genderMap[client.gender] ?? client.gender} />
          )}
        </div>
      </section>

      {/* -- Contato + endereço (editável) ------------------------- */}
      <section>
        <EditProfileForm client={{
          phone:              client.phone,
          email:              client.email,
          zip_code:           client.zip_code,
          address:            client.address,
          address_number:     client.address_number,
          address_complement: client.address_complement,
          neighborhood:       client.neighborhood,
          city:               client.city,
          state:              client.state,
        }} />
      </section>

      {temCampanhas && client.phone && (
        <section className="card" style={{ padding: '18px 22px' }}>
          <CampanhasNoPortal key={client.phone} preferencia={campanhas} />
        </section>
      )}

      {/* -- Dados pessoais (LGPD) --------------------------------- */}
      <section>
        <DataRequestCard requests={dataRequests} fusoDaRede={fusoDoPedido} fidelidadeLigada={fidelidade.enabled} />
      </section>

      {/* -- Senha (2026-10-21): a inicial é o CPF, e ela troca quando quiser -- */}
      <section>
        <Link href="/update-password" className="btn-secondary" style={{ width: '100%', justifyContent: 'center' }}>
          <KeyRound size={14} aria-hidden="true" /> Trocar senha
        </Link>
      </section>

      {/* -- Logout ------------------------------------------------ */}
      <section style={{ paddingTop: 8 }}>
        {/* Sair também para as notificações deste navegador. */}
        <BotaoSairDoPortal />
      </section>

      {/* -- Excluir a conta (R85, o Heitor, 2026-12-03): o login some; as fichas ficam com cada rede -- */}
      <section>
        <ExcluirMinhaConta quem="cliente" />
      </section>

    </div>
  )
}

function StaticRow({ label, value }: { label: string; value: string }) {
  return (
    <div style={{
      display:       'flex',
      flexDirection: 'column',
      padding:       '13px 0',
      borderBottom:  '1px solid var(--hairline)',
    }}>
      <span style={{
        fontSize: 'var(--text-overline)',
        fontWeight:    700,
        color:         'var(--text-muted)',
        letterSpacing: '0.06em',
        textTransform: 'uppercase',
        marginBottom:  3,
      }}>
        {label}
      </span>
      <span style={{ fontSize: 'var(--text-card-title)', fontWeight: 600, color: 'var(--text)' }}>{value || '—'}</span>
    </div>
  )
}
