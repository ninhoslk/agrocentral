import { describe, expect, it } from 'vitest'
import { groupSum, REPORTS } from './reports'
describe('relatórios', () => {
  it('soma por grupo sem perder centavos', () => {
    const r = groupSum([{ k: 'a', v: 0.1 }, { k: 'b', v: 5 }, { k: 'a', v: 0.2 }], (x) => x.k, (x) => ({ Nome: x.k }), (x) => ({ Total: x.v }))
    expect(r).toEqual([{ Nome: 'a', Total: 0.3 }, { Nome: 'b', Total: 5 }])
  })
  it('ids únicos', () => expect(new Set(REPORTS.map((r) => r.id)).size).toBe(REPORTS.length))
})
