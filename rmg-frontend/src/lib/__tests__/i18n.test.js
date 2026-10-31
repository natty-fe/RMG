import { describe, expect, it } from 'vitest'
import { strings } from '../i18n'

const placeholders = (s) => (String(s).match(/\{[a-z]+\}/g) ?? []).sort()

describe.each(['am', 'om'])('%s translation', (lang) => {
  it('has nothing English doesn’t', () => {
    expect(Object.keys(strings[lang]).filter((k) => !(k in strings.en))).toEqual([])
  })

  it('keeps every placeholder', () => {
    const broken = Object.keys(strings[lang]).filter((k) => placeholders(strings[lang][k]).join() !== placeholders(strings.en[k]).join())
    expect(broken).toEqual([])
  })
})

describe('Amharic', () => {
  it('covers every key', () => {
    expect(Object.keys(strings.en).filter((k) => !(k in strings.am))).toEqual([])
  })
})
