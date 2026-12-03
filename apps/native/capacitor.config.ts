import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'com.archlabs.bellarisos',
  appName: 'BellarisOS',
  webDir: 'dist',
  // A marca do app no user-agent, no Android e no iOS: é por ela que o
  // servidor sabe que o pedido veio do app (o Heitor, 2026-12-03: "pelo app,
  // não dá pra contrar adicional e nem mudar plano, apenas pela versão
  // desktop"). A versão que já estava na Play não a manda.
  appendUserAgent: 'BellarisOSApp',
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
