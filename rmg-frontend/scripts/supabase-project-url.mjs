export function resolveSupabaseProjectUrl(...values) {
  for (const value of values) {
    try {
      const url = new URL(value)
      if (!['http:', 'https:'].includes(url.protocol)) continue
      if (['supabase.com', 'www.supabase.com'].includes(url.hostname) || url.hostname.endsWith('.supabase.com')) continue
      return `${url.origin}${url.pathname.replace(/\/$/, '')}`
    } catch {
      continue
    }
  }
  return ''
}
