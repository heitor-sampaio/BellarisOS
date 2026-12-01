import { Bell, Smartphone } from 'lucide-react'

/**
 * Onde ficou o aviso no celular: o sino aceso quando ficou guardado no sino do
 * app, o celular aceso quando chegou no aparelho (o Heitor, 30/11, R66: "Inves
 * de uma frase de aviso, usa ícones que acendem. Sino para quando ficar
 * guardado no sino, celular quando recebeu no app."). O aceso é o rosé da
 * marca; o apagado, o texto fraco. A frase curta fica só no `title` e para o
 * leitor de tela — nada de frase à vista (princípio 7: intuitivo não é
 * explicativo). A automação (o passo a passo da execução) e a campanha (os
 * últimos envios, NC-06) falam por este mesmo componente.
 */
export function SinoOuCelular({ onde }: { onde: 'sino' | 'celular' }) {
  const frase = onde === 'sino' ? 'Guardado no sino' : 'Recebido no celular'
  const cor = (aceso: boolean) => (aceso ? 'var(--brand)' : 'var(--text-faint)')
  return (
    <span data-sino-ou-celular={onde} title={frase} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, verticalAlign: 'middle' }}>
      <span data-icone="sino" data-aceso={String(onde === 'sino')} style={{ color: cor(onde === 'sino'), display: 'inline-flex' }}>
        <Bell size={14} strokeWidth={onde === 'sino' ? 2.2 : 1.8} aria-hidden />
      </span>
      <span data-icone="celular" data-aceso={String(onde === 'celular')} style={{ color: cor(onde === 'celular'), display: 'inline-flex' }}>
        <Smartphone size={14} strokeWidth={onde === 'celular' ? 2.2 : 1.8} aria-hidden />
      </span>
      <span className="sr-only">{frase}</span>
    </span>
  )
}
