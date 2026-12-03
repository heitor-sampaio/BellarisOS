import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.archlabs.bellarisos',
  appName: 'BellarisOS',
  webDir: 'dist',
  server: {
    // O app da rede pelo host dele (docs/regras/infra.md). O Capacitor manda
    // ao navegador de fora o que não é este host, e todo endereço absoluto que
    // o sistema monta (NEXT_PUBLIC_APP_URL, CLINICA_URL) é app.bellarisos.com.
    // Até 2026-12-03 era a URL interna do Railway.
    // Dev:  http://SEU_IP:3000  +  cleartext: true (e o IP no
    //       network_security_config.xml) — só na cópia local, nunca no commit.
    url: 'https://app.bellarisos.com',
    cleartext: false,
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
}

export default config
