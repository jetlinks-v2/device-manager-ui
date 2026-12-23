import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'

const require = createRequire(import.meta.url)
const source = readFileSync(new URL('../views/device/list/unified/deviceListPresentation.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText
const presentation = {}
new Function('require', 'exports', code)(require, presentation)

test('connection timestamp belongs to the displayed state, never creation or registration', () => {
  const device = { onlineAt: 1000, offlineAt: 2000, createdAt: '2026-01-01', lastSeenTimestamp: 3000 }
  assert.equal(presentation.deviceConnectionTime({ ...device, connectionStatus: 'online' }), 1000)
  assert.equal(presentation.deviceConnectionTime({ ...device, connectionStatus: 'offline' }), 2000)
  assert.equal(presentation.deviceConnectionTime({ ...device, connectionStatus: 'disabled' }), undefined)
  assert.equal(presentation.deviceConnectionTime({ connectionStatus: 'offline', lastSeenTimestamp: 3000 }), undefined)
  assert.equal(presentation.deviceConnectionTime({ ...device, connectionStatus: 'online' }, { connectedAt: 4000 }), 4000)
  assert.equal(presentation.deviceConnectionTime({ ...device, connectionStatus: 'offline' }, { connectedAt: 4000 }), 2000)
})

test('list keeps actions at the right edge after optional gateway and latest data', () => {
  const base = { rows: [], activeType: 'all', showArea: true, showChannel: true }
  const keys = model => presentation.deviceListColumns(model, key => key).map(column => column.key)
  assert.deepEqual(keys(base), ['name', 'status', 'product', 'scope', 'action'])
  assert.deepEqual(keys({ ...base, activeType: 'gateway', monitorCell: {} }), ['name', 'status', 'monitor', 'product', 'scope', 'channel', 'action'])
  assert.deepEqual(keys({ ...base, activeType: 'gateway', showChannel: false }), ['name', 'status', 'product', 'scope', 'action'])
})

test('拆列前为选择框、操作、监控、通道和最新值预留完整宽度', () => {
  const base = { rows: [], activeType: 'all', showArea: true, showChannel: false }
  const total = presentation.deviceListTableWidth
  for (const [model, minimum] of [
    [base, 904],
    [{ ...base, showArea: false }, 904],
    [{ ...base, activeType: 'video', showChannel: true }, 992],
    [{ ...base, activeType: 'gateway', monitorCell: {}, showChannel: true, rows: [{ latestValues: [] }] }, 1440],
  ]) {
    const columns = width => presentation.deviceListColumns(model, key => key, width)
    const initial = columns(640)
    assert.equal(total(initial), minimum)
    assert.deepEqual(initial.at(-1), { title: 'UnifiedDeviceList.action', key: 'action', width: 80, fixed: 'right' })
    if (model.rows.length) assert.deepEqual(initial.slice(-3).map(column => column.key), ['channel', 'latest', 'action'])
    const scopeWidth = model.showArea ? 104 : 0
    for (let width = minimum; width <= minimum + 520; width++) {
      const values = columns(width)
      const has = key => values.some(column => column.key === key)
      assert.deepEqual(values.filter(column => column.width === undefined).map(column => column.key), ['product'])
      assert.equal(total(values), values.reduce((sum, column) => sum + (column.width ?? 176), 40))
      assert(total(values) <= width)
      assert.equal(has('area'), model.showArea && width >= minimum + scopeWidth)
      assert.equal(has('access'), width >= minimum + scopeWidth + 176)
      assert.equal(has('manufacturer'), width >= minimum + scopeWidth + 176 + 224)
      assert.equal(has('model'), has('manufacturer'))
      assert.deepEqual(values.at(-1), initial.at(-1))
    }
  }
})

test('access uses the bound gateway for children and deduplicates the named transport', () => {
  assert.deepEqual(presentation.deviceAccess({ accessName: 'MQTT', accessMode: 'provider-code', transport: 'MQTT' }), { gateway: '', text: 'MQTT', detail: 'MQTT' })
  assert.deepEqual(presentation.deviceAccess({ parentId: 'g', parentName: 'Workshop gateway', accessName: 'MQTT', transport: 'TCP' }), { gateway: 'Workshop gateway', text: 'Workshop gateway', detail: 'MQTT · TCP' })
  assert.equal(presentation.deviceAccess({ parentId: 'g', accessMode: '--' }).text, 'g')
  assert.equal(presentation.deviceAccess({ accessMode: '--', transport: '—' }).text, '')
})

test('scope editing retains multiple current groups and ignores missing area IDs', () => {
  const row = { groupBindings: [{ id: 'a' }, { id: 'b' }], areaBindings: [{ areaId: 'x' }, {}] }
  assert.deepEqual(presentation.deviceScopeIds(row, 'group'), ['a', 'b'])
  assert.deepEqual(presentation.deviceScopeIds(row, 'area'), ['x'])
})


test('group names use the active locale separator and preserve missing bindings', () => {
  const row = { groupBindings: [{ name: 'A' }, { name: 'B' }] }
  assert.equal(presentation.deviceGroup(row, 'en-US'), 'A, B')
  assert.equal(presentation.deviceGroup(row, 'ja'), 'A、B')
  assert.equal(presentation.deviceGroup({ groupName: 'Fallback' }, 'en'), 'Fallback')
})
