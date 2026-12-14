import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'

/**
 * As migrations ficam em LF também na cópia de trabalho do Windows
 * (`.gitattributes`: `supabase/migrations/*.sql text eol=lf`). O banco local nasce
 * da cópia de trabalho: o arquivo em CRLF põe o CR no corpo das funções, e o
 * `banco-local.mjs conferir` acusa a função diferente da produção sem nenhuma
 * diferença de verdade. Em 11/12 eram nove arquivos em CRLF; o mesmo CR já tinha ido
 * à produção em duas funções dos webhooks, aplicadas a partir de um texto em CRLF.
 */
const PASTA = path.join(__dirname, '..', '..', '..', 'supabase', 'migrations')

describe('migrations em LF', () => {
  it('nenhuma migration da cópia de trabalho tem CR', () => {
    const comCr = fs.readdirSync(PASTA)
      .filter(f => f.endsWith('.sql'))
      .filter(f => fs.readFileSync(path.join(PASTA, f)).includes(13))
    expect(comCr).toEqual([])
  })
})
