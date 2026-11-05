import { describe, expect, it } from 'vitest'
import { seedMenu } from '../data'

describe('seed menu dish stories', () => {
  it('provides detailed preparation and cultural copy for every demo dish', () => {
    const dishes = seedMenu()
    expect(dishes.length).toBeGreaterThan(0)
    for (const dish of dishes) {
      expect(dish.story?.en?.trim().length, `${dish.id} English story`).toBeGreaterThan(500)
      expect(dish.story?.am?.trim().length, `${dish.id} Amharic story`).toBeGreaterThan(300)
    }
  })
})
