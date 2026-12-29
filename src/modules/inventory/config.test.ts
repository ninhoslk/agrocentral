import { describe, expect, it } from 'vitest'
import { ATTENTION, buildMovement, type Item } from './config'
const item = { current_quantity: 100 }
const row = (v: Record<string, unknown>) => { const r = buildMovement({ item_id: 'i', occurred_at: 't', ...v }, item); return 'row' in r ? r.row : r.error }
describe('movimento de estoque', () => {
  it('contagem vira a diferença', () => {
    expect(row({ action: 'contagem', quantity: 92.5, location_from_id: 'd' })).toMatchObject({ kind: 'ajuste', reason: 'inventario', quantity: -7.5, location_from_id: 'd' })
    expect(row({ action: 'contagem', quantity: 110, location_from_id: 'd' })).toMatchObject({ quantity: 10, location_to_id: 'd' })
    expect(row({ action: 'contagem', quantity: 0 })).toMatchObject({ quantity: -100 })
    expect(row({ action: 'contagem', quantity: 100 })).toMatch(/igual ao saldo/)
  })
  it('uso leva safra e talhão; perda não', () => {
    expect(row({ action: 'uso', quantity: 5, season_id: 's', field_id: 'f' })).toMatchObject({ kind: 'saida', reason: 'consumo', season_id: 's', field_id: 'f' })
    expect(row({ action: 'perda', quantity: 5, season_id: 's' })).not.toHaveProperty('season_id')
  })
  it('recusa dados incompletos', () => { expect(row({ action: 'uso', quantity: 0 })).toMatch(/maior que zero/); expect(row({ action: 'transferencia', quantity: 1 })).toMatch(/destino/); expect(row({ action: 'entrada', quantity: null })).toMatch(/quantidade/) })
  it('alertas', () => { expect(ATTENTION.vencendo.test({ expired_quantity: 0, expiring_quantity: 2 } as Item)).toBe(true); expect(ATTENTION.baixo.test({ is_low: false } as Item)).toBe(false) })
})
