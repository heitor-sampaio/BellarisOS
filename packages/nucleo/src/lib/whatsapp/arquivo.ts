import type { MediaKind } from '../channels/types'

/**
 * O que a Meta aceita, por tipo.
 *
 * Os limites são dela, não nossos. Barrar aqui evita a pessoa esperar o upload
 * inteiro para receber um erro numérico da Graph API no fim.
 */
export const LIMITES_MIDIA: Record<MediaKind, { mb: number; mimes: string[] }> = {
  image: {
    mb: 5,
    mimes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  video: {
    mb: 16,
    mimes: ['video/mp4', 'video/3gpp'],
  },
  audio: {
    mb: 16,
    mimes: ['audio/aac', 'audio/mp4', 'audio/mpeg', 'audio/amr', 'audio/ogg', 'audio/mp3'],
  },
  document: {
    mb: 100,
    mimes: [],   // qualquer coisa vira documento
  },
}

/** De qual tipo é este arquivo, do ponto de vista do WhatsApp. */
export function classificarArquivo(mimeType: string): MediaKind {
  const mime = mimeType.split(';')[0]!.trim().toLowerCase()
  if (LIMITES_MIDIA.image.mimes.includes(mime)) return 'image'
  if (LIMITES_MIDIA.video.mimes.includes(mime)) return 'video'
  if (LIMITES_MIDIA.audio.mimes.includes(mime)) return 'audio'
  // GIF e outras imagens que a Meta não aceita como `image` viram documento —
  // é isso ou a mensagem ser recusada.
  return 'document'
}
