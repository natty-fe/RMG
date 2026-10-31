import { describe, expect, it } from 'vitest'
import { billDue, confirmedPaid, paymentKey, pendingPaid, toCents } from '../store'

const bill = (payments = []) => ({ id: 'B-1', items: [{ price: 100.1 }, { price: 0.2 }], payments })

describe('paymentKey', () => {
  it('repeats for a true retry', () => {
    expect(paymentKey(bill(), '1', 'cash', 500, 0)).toBe(paymentKey(bill(), '1', 'cash', 500, 0))
  })

  it('changes after a voided payment, so paying again is recorded', () => {
    const voided = bill([{ status: 'void', amount: 500 }])
    expect(paymentKey(voided, '1', 'cash', 500, 0)).not.toBe(paymentKey(bill(), '1', 'cash', 500, 0))
  })

  it('changes after a reversed payment', () => {
    const undone = bill([{ status: 'reversed', amount: 500 }])
    expect(paymentKey(undone, '1', 'cash', 500, 0)).not.toBe(paymentKey(bill(), '1', 'cash', 500, 0))
  })

  it('differs between cash and digital', () => {
    expect(paymentKey(bill(), '1', 'cash', 500, 0)).not.toBe(paymentKey(bill(), '1', 'digital', 500, 0))
  })
})

describe('money', () => {
  it('adds in santim, without floating-point drift', () => {
    expect(billDue(bill())).toBe(10030)
    expect(toCents(0.1 + 0.2)).toBe(30)
  })

  it('counts a discount line', () => {
    expect(billDue({ items: [{ price: 100 }, { price: -10, fixed: true }] })).toBe(9000)
  })

  it('counts only confirmed money as paid', () => {
    const b = bill([{ status: 'confirmed', amount: 100 }, { status: 'initiated', amount: 50 }, { status: 'void', amount: 999 }])
    expect(confirmedPaid(b)).toBe(100)
    expect(pendingPaid(b)).toBe(50)
  })
})
