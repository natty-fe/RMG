import { describe, expect, it } from 'vitest'
import { resolveSupabaseProjectUrl } from '../supabase-project-url'

describe('resolveSupabaseProjectUrl', () => {
  it('skips a dashboard URL and uses the project API URL fallback', () => {
    expect(resolveSupabaseProjectUrl(
      'https://supabase.com/dashboard/org/example',
      'https://project-ref.supabase.co/',
    )).toBe('https://project-ref.supabase.co')
  })

  it('rejects a dashboard URL when no project URL is configured', () => {
    expect(resolveSupabaseProjectUrl('https://supabase.com/dashboard/org/example')).toBe('')
  })

  it('accepts a self-hosted project URL', () => {
    expect(resolveSupabaseProjectUrl('https://db.example.org/supabase/')).toBe('https://db.example.org/supabase')
  })
})
