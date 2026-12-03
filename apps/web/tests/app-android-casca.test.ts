import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * A casca Android (`apps/native`): o portal web num Capacitor, só Android.
 * O que a casca decide, travado aqui (2026-12-03).
 */
const NATIVO = path.resolve(__dirname, '../../native')
const ler = (p: string) => readFileSync(path.join(NATIVO, p), 'utf8')

describe('a casca Android', () => {
  it('abre o app da rede pelo host dele, app.bellarisos.com (docs/regras/infra.md)', () => {
    // Era a URL interna do Railway: todo endereço absoluto que o sistema monta
    // (NEXT_PUBLIC_APP_URL, CLINICA_URL) é app.bellarisos.com, e o Capacitor
    // manda para o navegador de fora o que não é o host da casca.
    const config = ler('capacitor.config.ts')
    const url = config.match(/url:\s*'([^']+)'/)?.[1]
    expect(url).toBe('https://app.bellarisos.com')
    expect(config).toMatch(/cleartext:\s*false/)
  })

  it('não leva a sessão para o backup do Android', () => {
    // A sessão é o cookie httpOnly do WebView, gravado nos dados do app. Com o
    // backup ligado ele ia para o Google Drive e voltava em outro aparelho.
    const manifesto = ler('android/app/src/main/AndroidManifest.xml')
    expect(manifesto).toMatch(/android:allowBackup="false"/)
    expect(manifesto).toMatch(/android:fullBackupContent="false"/)
    expect(manifesto).toMatch(/android:dataExtractionRules="@xml\/data_extraction_rules"/)
    const regras = ler('android/app/src/main/res/xml/data_extraction_rules.xml')
    for (const bloco of ['cloud-backup', 'device-transfer']) {
      const trecho = regras.match(new RegExp(`<${bloco}[^>]*>([\\s\\S]*?)</${bloco}>`))?.[1] ?? ''
      for (const dominio of ['root', 'file', 'database', 'sharedpref', 'external']) {
        expect(trecho, `${bloco} sem excluir ${dominio}`).toMatch(new RegExp(`<exclude domain="${dominio}" path="\\."\\s*/>`))
      }
    }
  })

  it('só Android: sem o plugin de iOS', () => {
    const pkg = JSON.parse(ler('package.json')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
    expect({ ...pkg.dependencies, ...pkg.devDependencies }).not.toHaveProperty('@capacitor/ios')
  })

  it('a MainActivity mora na pasta do pacote dela', () => {
    const base = 'android/app/src/main/java/com/archlabs/bellarisos/MainActivity.java'
    expect(existsSync(path.join(NATIVO, base))).toBe(true)
    expect(ler(base)).toMatch(/^package com\.archlabs\.bellarisos;/m)
    expect(existsSync(path.join(NATIVO, 'android/app/src/main/java/br'))).toBe(false)
  })

  it('sem os testes de exemplo do modelo do Capacitor', () => {
    for (const pasta of ['android/app/src/test', 'android/app/src/androidTest']) {
      const p = path.join(NATIVO, pasta)
      expect(existsSync(p) ? readdirSync(p, { recursive: true }).filter(f => String(f).endsWith('.java')) : []).toEqual([])
    }
  })
})
