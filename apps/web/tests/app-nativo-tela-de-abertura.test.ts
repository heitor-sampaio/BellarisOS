import { describe, it, expect } from 'vitest'
import { readFileSync, existsSync, readdirSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import path from 'node:path'

/**
 * A tela de abertura dos apps (o Heitor, 2026-12-03: "sim, faz a tela de
 * abertura"). Era a padrão do Capacitor (o logo dele sobre branco). Agora é a
 * da marca, desenhada pelo /lumiere-design: o rosé liso (--brand #c34d6b, sem
 * gradiente) com o emblema branco no centro, o mesmo par do ícone.
 */
const NATIVO = path.resolve(__dirname, '../../native')
const RES = path.join(NATIVO, 'android/app/src/main/res')
const ROSE = [0xc3, 0x4d, 0x6b]

/** PNG de 8 bits, RGB ou RGBA, sem entrelaçamento: largura, altura e o pixel (x, y). */
function lerPng(arquivo: string) {
  const b = readFileSync(arquivo)
  let p = 8, w = 0, h = 0, tipo = 0
  const dados: Buffer[] = []
  while (p < b.length) {
    const tam = b.readUInt32BE(p), nome = b.toString('ascii', p + 4, p + 8), c = b.subarray(p + 8, p + 8 + tam)
    if (nome === 'IHDR') { w = c.readUInt32BE(0); h = c.readUInt32BE(4); expect(c[8]).toBe(8); tipo = c.readUInt8(9); expect(c[12]).toBe(0) }
    if (nome === 'IDAT') dados.push(c)
    p += 12 + tam
  }
  const bpp = tipo === 6 ? 4 : tipo === 2 ? 3 : NaN
  expect(bpp, `PNG tipo ${tipo}`).not.toBeNaN()
  const cru = inflateSync(Buffer.concat(dados)), linha = w * bpp, px = Buffer.alloc(h * linha)
  for (let y = 0; y < h; y++) {
    const f = cru.readUInt8(y * (linha + 1)), o = y * (linha + 1) + 1
    for (let x = 0; x < linha; x++) {
      const a = x >= bpp ? px.readUInt8(y * linha + x - bpp) : 0, c = y > 0 ? px.readUInt8((y - 1) * linha + x) : 0
      const d = x >= bpp && y > 0 ? px.readUInt8((y - 1) * linha + x - bpp) : 0, v = cru.readUInt8(o + x)
      const pa = Math.abs(c - d), pb = Math.abs(a - d), pc = Math.abs(a + c - 2 * d)
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? c : d
      px[y * linha + x] = (v + ([0, a, c, (a + c) >> 1, paeth][f] ?? 0)) & 255
    }
  }
  return { w, h, pixel: (x: number, y: number) => [...px.subarray(y * linha + x * bpp, y * linha + x * bpp + 3)], alfa: (x: number, y: number) => bpp === 4 ? px.readUInt8(y * linha + x * bpp + 3) : 255 }
}

const perto = (a: number[], b: number[]) => a.every((v, i) => Math.abs(v - (b[i] ?? -999)) <= 2)
const branco = (a: number[]) => a.every(v => v >= 240)

describe('a tela de abertura do iOS', () => {
  const pasta = path.join(NATIVO, 'ios/App/App/Assets.xcassets/Splash.imageset')

  it('as três imagens: rosé nas bordas, o emblema branco no centro', () => {
    for (const nome of ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']) {
      const img = lerPng(path.join(pasta, nome))
      expect([img.w, img.h]).toEqual([2732, 2732])
      for (const [x, y] of [[0, 0], [2731, 0], [0, 2731], [2731, 2731], [1366, 400], [700, 1366]] as const) {
        expect(perto(img.pixel(x, y), ROSE), `${nome} (${x},${y}) = ${img.pixel(x, y)}`).toBe(true)
      }
      // O emblema cabe na faixa que o "aspect fill" deixa à vista no celular em pé.
      let brancos = 0
      for (let x = 1366 - 200; x <= 1366 + 200; x += 4) if (branco(img.pixel(x, 1366 - 120))) brancos++
      expect(brancos, `${nome}: sem branco do emblema no centro`).toBeGreaterThan(5)
      for (let x = 0; x < 1366 - 260; x += 8) expect(branco(img.pixel(x, 1366)), `${nome}: emblema largo demais`).toBe(false)
    }
  })

  it('o fundo da tela é o rosé, também onde a imagem não cobre', () => {
    const tela = readFileSync(path.join(NATIVO, 'ios/App/App/Base.lproj/LaunchScreen.storyboard'), 'utf8')
    expect(tela).not.toMatch(/systemBackgroundColor/)
    expect(tela).toMatch(/<color key="backgroundColor" red="0\.76470588\d*" green="0\.30196078\d*" blue="0\.41960784\d*" alpha="1" colorSpace="custom" customColorSpace="sRGB"\/>/)
  })
})

describe('a tela de abertura do Android', () => {
  it('sem o splash.png do Capacitor em pasta nenhuma', () => {
    const sobras = readdirSync(RES, { recursive: true }).map(String).filter(f => /splash\.png$/.test(f))
    expect(sobras).toEqual([])
  })

  it('até o Android 11: o rosé com o emblema no centro, sem esticar (a imagem esticada era o splash.png)', () => {
    const xml = readFileSync(path.join(RES, 'drawable/splash.xml'), 'utf8')
    expect(xml).toMatch(/<layer-list/)
    expect(xml).toMatch(/<color android:color="@color\/ic_launcher_background"\s*\/>/)
    // A fonte é de 176dp (o Android 12+ a desenha em ~173dp); aqui ela entra reduzida a 108dp.
    expect(xml).toMatch(/<item android:width="108dp" android:height="108dp" android:gravity="center" android:drawable="@drawable\/splash_emblema"\s*\/>/)
    const tamanhos: Record<string, number> = { mdpi: 176, hdpi: 264, xhdpi: 352, xxhdpi: 528, xxxhdpi: 704 }
    for (const [d, lado] of Object.entries(tamanhos)) {
      const img = lerPng(path.join(RES, `drawable-${d}/splash_emblema.png`))
      expect([img.w, img.h], d).toEqual([lado, lado])
      expect(img.alfa(0, 0), `${d}: o canto é transparente`).toBe(0)
    }
  })

  it('do Android 12 em diante: o fundo rosé e o emblema no lugar do ícone', () => {
    const estilos = readFileSync(path.join(RES, 'values/styles.xml'), 'utf8')
    const tema = estilos.match(/<style name="AppTheme\.NoActionBarLaunch"[\s\S]*?<\/style>/)?.[0] ?? ''
    expect(tema).toMatch(/<item name="windowSplashScreenBackground">@color\/ic_launcher_background<\/item>/)
    expect(tema).toMatch(/<item name="windowSplashScreenAnimatedIcon">@drawable\/splash_icone<\/item>/)
    expect(tema).toMatch(/<item name="postSplashScreenTheme">@style\/AppTheme\.NoActionBar<\/item>/)
    const icone = readFileSync(path.join(RES, 'drawable/splash_icone.xml'), 'utf8')
    expect(icone).toMatch(/<inset[^>]*android:drawable="@drawable\/splash_emblema"/)
    expect(existsSync(path.join(RES, 'values/ic_launcher_background.xml'))).toBe(true)
    expect(readFileSync(path.join(RES, 'values/ic_launcher_background.xml'), 'utf8')).toMatch(/#C34D6B/i)
  })
})

describe('os XML da casca', () => {
  it('sem "--" dentro de comentário (o Android recusa o arquivo e o build quebra)', () => {
    const xmls = readdirSync(RES, { recursive: true }).map(String).filter(f => f.endsWith('.xml'))
    expect(xmls.length).toBeGreaterThan(0)
    for (const f of xmls) {
      for (const c of readFileSync(path.join(RES, f), 'utf8').match(/<!--([\s\S]*?)-->/g) ?? []) {
        expect(c.slice(4, -3), `${f}: ${c.slice(0, 60)}`).not.toContain('--')
      }
    }
  })
})
