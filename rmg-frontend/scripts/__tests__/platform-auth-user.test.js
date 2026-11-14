import { describe, expect, it } from 'vitest'
import { findAuthUserByEmail } from '../platform-auth-user.mjs'

describe('findAuthUserByEmail', () => {
  it('finds an exact email match without relying on letter casing', () => {
    expect(findAuthUserByEmail({
      users: [
        { id: 'other-user', email: 'other@example.com' },
        { id: 'target-user', email: 'Target@example.com' },
      ],
    }, 'target@example.com')).toEqual({ id: 'target-user', email: 'Target@example.com' })
  })

  it('returns null when the email is not present', () => {
    expect(findAuthUserByEmail({ users: [] }, 'target@example.com')).toBeNull()
  })

  it('rejects malformed or ambiguous Auth responses', () => {
    expect(() => findAuthUserByEmail({}, 'target@example.com')).toThrow(/unexpected Auth user lookup/)
    expect(() => findAuthUserByEmail({
      users: [
        { id: 'first', email: 'target@example.com' },
        { id: 'second', email: 'TARGET@example.com' },
      ],
    }, 'target@example.com')).toThrow(/Multiple Auth users/)
  })
})
