import { describe, expect, it } from 'vitest'
import { stationOf } from '../data'
import { stationsFor } from '../roles'

const categories = [
  { id: 'mains', drink: false },
  { id: 'coffee-tea', drink: true },
  { id: 'fresh-juice', drink: true },
]

const stations = [
  { id: 'hot', categories: ['mains'] },
  { id: 'drinks', categories: ['drinks'] },
]

describe('drink station routing', () => {
  it('keeps food items on their explicitly assigned station', () => {
    const menu = [{ id: 'mains-item', category: 'mains', name: { en: 'Main dish' } }]

    expect(stationOf(menu, { en: 'Main dish' }, stations, categories)).toBe('hot')
  })

  it('routes custom drink categories to the drinks station', () => {
    const menu = [{ id: 'latte', category: 'coffee-tea', name: { en: 'Latte' } }]

    expect(stationOf(menu, { en: 'Latte' }, stations, categories)).toBe('drinks')
  })

  it('respects an explicit station assignment for a custom drink category', () => {
    const menu = [{ id: 'juice', category: 'fresh-juice', name: { en: 'Fresh juice' } }]
    const configuredStations = [
      ...stations,
      { id: 'juice-bar', categories: ['fresh-juice'] },
    ]

    expect(stationOf(menu, { en: 'Fresh juice' }, configuredStations, categories)).toBe('juice-bar')
  })

  it('defaults unassigned baristas to stations covering any drink category', () => {
    const customDrinkStations = [
      { id: 'hot', categories: ['mains'] },
      { id: 'coffee-bar', categories: ['coffee-tea'] },
    ]

    expect(stationsFor({ id: 'B-1', roles: ['barista'] }, {}, customDrinkStations, categories)).toEqual(['coffee-bar'])
  })

  it('keeps kitchen and barista routing safe when saved categories are null', () => {
    const menu = [{ id: 'coffee', category: 'coffee-tea', name: { en: 'Coffee' } }]

    expect(stationOf(menu, { en: 'Coffee' }, stations, null)).toBe('hot')
    expect(stationsFor({ id: 'B-1', roles: ['barista'] }, {}, stations, null)).toEqual([])
  })
})
