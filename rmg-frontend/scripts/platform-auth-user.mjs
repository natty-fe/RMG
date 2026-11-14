export function findAuthUserByEmail(response, email) {
  if (!Array.isArray(response?.users)) {
    throw new Error('Supabase returned an unexpected Auth user lookup response. No account changes were made.')
  }

  const matches = response.users.filter((user) =>
    typeof user?.email === 'string' && user.email.toLowerCase() === email.toLowerCase(),
  )

  if (matches.length > 1) {
    throw new Error('Multiple Auth users matched this email. No account changes were made.')
  }
  if (matches.length === 1 && typeof matches[0].id !== 'string') {
    throw new Error('Supabase returned incomplete Auth user data. No account changes were made.')
  }

  return matches[0] ?? null
}
