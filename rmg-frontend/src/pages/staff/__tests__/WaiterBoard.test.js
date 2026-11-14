import { describe, expect, it } from 'vitest'
import { countKitchenAndReadyOrders } from '../WaiterBoard'

describe('waiter board order counts', () => {
  it('counts each kitchen and ready ticket across tables', () => {
    const tickets = [
      { tableId: 't1', status: 'pending' },
      { tableId: 't1', status: 'accepted' },
      { tableId: 't1', status: 'preparing' },
      { tableId: 't1', status: 'ready' },
      { tableId: 't2', status: 'pending' },
      { tableId: 't2', status: 'preparing' },
      { tableId: 't2', status: 'ready' },
      { tableId: 't2', status: 'completed' },
    ]

    expect(countKitchenAndReadyOrders(tickets)).toEqual({ kitchen: 5, ready: 2 })
  })
})
