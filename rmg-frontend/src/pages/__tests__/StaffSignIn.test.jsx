import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'

const auth = vi.hoisted(() => ({
  start: vi.fn(),
  finish: vi.fn(),
}))

vi.mock('framer-motion', () => ({ motion: { form: ({ children, ...props }) => createElement('form', props, children) } }))
vi.mock('../../components/ui', () => ({
  Logo: () => createElement('span', null, 'RMG'),
  LangToggle: () => createElement('button', { type: 'button' }, 'Language'),
  Button: ({ children, ...props }) => createElement('button', props, children),
}))
vi.mock('../../lib/i18n', () => ({
  useLang: () => ({ t: (key) => ({
    staff_title: 'Staff sign-in', staff_sub: 'Sign in with your staff ID.', staff_id: 'Staff ID',
    staff_password: 'Password', staff_signin: 'Sign in', staff_signing_in: 'Signing in',
    staff_need_password: 'Enter a password.', staff_wrong: 'ID or password is wrong.',
    staff_credential_help: 'Need a staff ID or temporary password? Ask your manager.',
    manager_email_help: 'Managers and owners only. Sign in with your account email.',
    staff_manager_signin: 'Manager or owner sign in with email', staff_id_signin: 'Staff sign in with ID',
    staff_reset_link: 'Forgot manager/owner password?', staff_reset_title: 'Reset manager or owner password',
    staff_reset_intro: 'Enter the verified email for your manager or owner account.',
    staff_reset_email_sent: 'If this email is registered, you may receive a reset code. This confirmation appears whether or not a code was sent.',
    staff_reset_code_help: 'Enter the six-digit code from your email.', staff_reset_send: 'Send reset code',
    staff_reset_set: 'Set new password', staff_reset_back: 'Back to sign in',
    staff_reset_email_label: 'Manager or owner email', staff_reset_code_label: 'Six-digit reset code',
    staff_reset_password_label: 'New password (10 characters minimum)', acc_pw_show: 'Show', acc_pw_hide: 'Hide',
  }[key] ?? key) }),
}))
vi.mock('../../lib/session', () => ({ signIn: vi.fn(), homeFor: vi.fn(() => '/staff/dine-in'), demoStaffIds: [] }))
vi.mock('../../lib/odoo', () => ({
  backendOn: true,
  loginManagerEmail: vi.fn(),
  startManagerPasswordRecovery: auth.start,
  finishManagerPasswordRecovery: auth.finish,
}))
vi.mock('../../lib/data', () => ({ photo: () => null, photos: { diningRoom: null } }))
vi.mock('../../components/PublicFooter', () => ({ default: () => null }))

import StaffSignIn from '../StaffSignIn'

const change = (input, value) => {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
  setter.call(input, value)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

describe.each([['mobile', 360], ['desktop', 1280]])('staff password recovery at %s width', (_label, width) => {
  let root
  let container

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true
    window.innerWidth = width
    window.dispatchEvent(new Event('resize'))
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    auth.start.mockReset().mockResolvedValue({ message: 'generic server response' })
    auth.finish.mockReset().mockRejectedValueOnce(new Error('This code is incorrect or has expired. Request a new one.')).mockResolvedValue({ ok: true })
  })

  afterEach(() => {
    act(() => root.unmount())
    container.remove()
    globalThis.IS_REACT_ACT_ENVIRONMENT = false
  })

  it('keeps staff guidance separate and completes the generic manager/owner reset flow', async () => {
    await act(async () => root.render(createElement(MemoryRouter, null, createElement(StaffSignIn))))

    expect(container.textContent).toContain('Need a staff ID or temporary password? Ask your manager.')
    expect(container.querySelector('p.mt-2').className).toContain('text-foreground/80')
    expect([...container.querySelectorAll('button')].some((button) => button.textContent.includes('Forgot'))).toBe(false)
    expect(container.querySelector('button[aria-label="Show"]').className).toContain('w-11')
    const switchToEmail = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Manager or owner sign in with email')
    expect(switchToEmail.className).toContain('min-h-11')
    await act(async () => switchToEmail.click())
    expect(container.textContent).toContain('Managers and owners only. Sign in with your account email.')

    await act(async () => [...container.querySelectorAll('button')].find((button) => button.textContent === 'Forgot manager/owner password?').click())
    expect(container.textContent).toContain('Reset manager or owner password')

    const email = container.querySelector('#manager-reset-email')
    change(email, 'manager@example.com')
    await act(async () => email.closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(auth.start).toHaveBeenCalledWith('manager@example.com')
    expect(container.textContent).toContain('This confirmation appears whether or not a code was sent.')

    change(container.querySelector('#manager-reset-code'), '123456')
    change(container.querySelector('#manager-reset-password'), 'a-long-new-password')
    await act(async () => container.querySelector('#manager-reset-code').closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(container.textContent).toContain('This code is incorrect or has expired.')
    expect(container.textContent).not.toContain('email address was not found')

    await act(async () => container.querySelector('#manager-reset-code').closest('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(container.textContent).toContain('Password updated. You can now sign in.')
    expect(auth.finish).toHaveBeenCalledWith('manager@example.com', '123456', 'a-long-new-password')
  })
})
