import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

/**
 * As cascas do celular (`apps/native`): o portal web num Capacitor, Android e
 * iOS (o Heitor, 2026-12-03: "Os apps android e ios acessam apenas o
 * app.bellaris.com", e escolheu criar o iOS). O que a casca decide, travado aqui.
 */
const NATIVO = path.resolve(__dirname, '../../native')
const ler = (p: string) => readFileSync(path.join(NATIVO, p), 'utf8')

describe('as duas cascas', () => {
  it('se identificam ao servidor: BellarisOSApp no fim do user-agent', () => {
    // O Heitor, 2026-12-03: "pelo app, não dá pra contrar adicional e nem
    // mudar plano, apenas pela versão desktop". A action só sabe que o pedido
    // veio do app por esta marca; fica no topo da config, valendo para o
    // Android e o iOS, sem o android/ios que a sobrescreveria em um só.
    const config = ler('capacitor.config.ts')
    expect(config).toMatch(/^\s{2}appendUserAgent:\s*'BellarisOSApp',?$/m)
    expect(config).not.toMatch(/(android|ios):\s*\{[^}]*appendUserAgent/)
  })
})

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

  it('o minSdk é 24, o mínimo da Proteção Automática da Play', () => {
    // O primeiro envio à Play (2026-12-03) foi recusado com o minSdk 23: "A
    // Proteção Automática do Google Play requer uma versão mínima do SDK de 24".
    expect(ler('android/variables.gradle')).toMatch(/^\s*minSdkVersion = 24\r?$/m)
  })

  it('o target e o compile são a API 36, o mínimo que a Play aceita', () => {
    // A versão 1 (1.0) foi barrada na confirmação (2026-12-03): "o nível desejado
    // da API do app é 35. No entanto, esse nível precisa ser de pelo menos 36".
    const variaveis = ler('android/variables.gradle')
    expect(variaveis).toMatch(/^\s*targetSdkVersion = 36\r?$/m)
    expect(variaveis).toMatch(/^\s*compileSdkVersion = 36\r?$/m)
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

describe('a casca iOS', () => {
  const IOS = 'ios/App'

  it('existe, com o plugin e o mesmo id do app', () => {
    const pkg = JSON.parse(ler('package.json')) as { dependencies?: Record<string, string> }
    expect(pkg.dependencies).toHaveProperty('@capacitor/ios')
    const projeto = ler(`${IOS}/App.xcodeproj/project.pbxproj`)
    expect(projeto).toMatch(/PRODUCT_BUNDLE_IDENTIFIER = com\.archlabs\.bellarisos;/)
  })

  it('os plugins entram pelo Swift Package Manager (gerado no Windows, sem CocoaPods)', () => {
    const pacote = ler(`${IOS}/CapApp-SPM/Package.swift`)
    for (const plugin of ['CapacitorPushNotifications', 'CapacitorPreferences', 'CapacitorStatusBar', 'CapacitorApp']) {
      expect(pacote).toContain(plugin)
    }
    expect(existsSync(path.join(NATIVO, `${IOS}/Podfile`))).toBe(false)
  })

  it('o push entrega ao servidor o token do FCM, não o do APNs', () => {
    // O servidor manda pelo FCM v1 (sendFcmToTokens): com o token cru do APNs,
    // que é o que o plugin entrega no iOS, o envio falharia.
    const app = ler(`${IOS}/App/AppDelegate.swift`)
    expect(app).toMatch(/import FirebaseMessaging/)
    expect(app).toMatch(/FirebaseApp\.configure\(\)/)
    expect(app).toMatch(/Messaging\.messaging\(\)\.apnsToken = deviceToken/)
    expect(app).toMatch(/capacitorDidRegisterForRemoteNotifications, object: token/)
    const projeto = ler(`${IOS}/App.xcodeproj/project.pbxproj`)
    expect(projeto).toContain('https://github.com/firebase/firebase-ios-sdk')
    expect(projeto).toMatch(/productName = FirebaseMessaging;/)
    expect(projeto).toContain('GoogleService-Info.plist')
  })

  it('a chave do Firebase do iOS não entra no repositório', () => {
    const ignorados = readFileSync(path.resolve(NATIVO, '../../.gitignore'), 'utf8')
    expect(ignorados).toContain('apps/native/ios/App/App/GoogleService-Info.plist')
  })

  it('avisos com o app fechado, e o ambiente do APNs declarado', () => {
    const info = ler(`${IOS}/App/Info.plist`)
    expect(info).toMatch(/<key>UIBackgroundModes<\/key>\s*<array>\s*<string>remote-notification<\/string>/)
    expect(info).not.toContain('NSAllowsArbitraryLoads')
    const direitos = ler(`${IOS}/App/App.entitlements`)
    expect(direitos).toMatch(/<key>aps-environment<\/key>/)
    expect(ler(`${IOS}/App.xcodeproj/project.pbxproj`)).toMatch(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/)
  })

  it('o ícone é o da marca, o mesmo do Android (assets/icon-only.png, sem transparência)', () => {
    const icone = readFileSync(path.join(NATIVO, `${IOS}/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png`))
    expect(icone.equals(readFileSync(path.join(NATIVO, 'assets/icon-only.png')))).toBe(true)
  })

  it('não leva a sessão para o backup do iCloud', () => {
    // O cookie httpOnly da sessão mora nos dados do WebKit, dentro de Library.
    const app = ler(`${IOS}/App/AppDelegate.swift`)
    expect(app).toMatch(/isExcludedFromBackup = true/)
    for (const pasta of ['"WebKit"', '"Cookies"']) expect(app).toContain(pasta)
  })
})

describe('o push da equipe registra o aparelho com o sistema dele', () => {
  it('a topbar não grava todo aparelho como Android', () => {
    const topbar = readFileSync(path.resolve(__dirname, '../components/shared/topbar.tsx'), 'utf8')
    expect(topbar).not.toMatch(/platform:\s*'android'/)
    expect(topbar).toMatch(/Capacitor\.getPlatform\(\)/)
  })
})
