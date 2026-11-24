import { describe, expect, it } from 'vitest'
import { appsLauncherAvailable, dockFor, sideItemsFor } from '../roles'
import { appsFor } from '../apps'
import { homeFor } from '../session'

const routes = (items) => items.map(({ to }) => to)

describe('role navigation', () => {
  it('lists every manager app in the sidebar and uses Staff & roles on mobile', () => {
    const session = { roles: ['manager'] }
    const sidebarRoutes = routes(sideItemsFor(session))
    const mobileRoutes = routes(dockFor(session))

    expect(sidebarRoutes).toEqual(expect.arrayContaining([
      '/staff/dine-in',
      '/staff/kitchen',
      '/staff/manager',
      '/staff/ledger',
      '/staff/ai',
      '/staff/cameras',
      '/staff/updates',
      '/staff/team',
      '/staff/schedule',
      '/staff/issues',
      '/staff/menu',
      '/staff/inventory',
      '/staff/profile',
    ]))
    expect(sidebarRoutes.filter((route) => route === '/staff/profile')).toHaveLength(1)
    // Managers review operations; cashiers own payment verification and drawer actions.
    expect(sidebarRoutes).not.toContain('/staff/cashier?filter=open')
    expect(sidebarRoutes).not.toContain('/staff/settings')
    expect(mobileRoutes).toEqual([
      '/staff/dashboard',
      '/staff/kitchen',
      '/staff/team',
      '/staff/manager',
      '/staff/apps',
    ])
  })

  it('keeps owner navigation focused on the owner hub and Gursha AI', () => {
    const sidebarRoutes = routes(sideItemsFor({ roles: ['owner'] }))
    const mobileRoutes = routes(dockFor({ roles: ['owner'] }))

    expect(sidebarRoutes).toEqual([
      '/staff/owner',
      '/staff/ai',
      '/staff/profile',
    ])
    expect(mobileRoutes).toEqual(['/staff/owner', '/staff/manager', '/staff/team', '/staff/ai'])
    expect(appsFor({ roles: ['owner'] }).map((app) => app.id)).toEqual(['owner', 'ai'])
    expect(appsFor({ roles: ['manager', 'owner'] }).map((app) => app.id)).toEqual(['owner', 'ai'])
    expect(appsLauncherAvailable({ roles: ['owner'] })).toBe(false)
  })

  it.each(['kitchen', 'barista'])('removes Apps for %s but keeps work links and personal settings', (role) => {
    const session = { roles: [role] }
    const sidebarRoutes = routes(sideItemsFor(session))
    const mobileRoutes = routes(dockFor(session))

    expect(sidebarRoutes).toContain('/staff/kitchen')
    expect(sidebarRoutes).toContain('/staff/history')
    expect(sidebarRoutes).toContain('/staff/profile')
    expect(sidebarRoutes).not.toContain('/staff/settings')
    expect(sidebarRoutes).not.toContain('/staff/apps')
    expect(sidebarRoutes).not.toContain('/staff/apps')
    expect(mobileRoutes).toContain('/staff/profile')
    expect(mobileRoutes).not.toContain('/staff/apps')
    expect(appsLauncherAvailable(session)).toBe(false)
  })

  it.each(['kitchen', 'barista'])('sends %s directly to the kitchen queue', (role) => {
    expect(homeFor({ roles: [role] })).toBe('/staff/kitchen')
  })
})
