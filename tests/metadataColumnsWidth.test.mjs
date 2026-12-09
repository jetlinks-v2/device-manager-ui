import assert from 'node:assert/strict'
import test from 'node:test'
import { handleColumnsWidth } from '../components/Metadata/utils.ts'

const serial = { dataIndex: '__serial', width: 66, minWidth: 66 }
const propertyColumns = () => [
  serial,
  { dataIndex: 'id' },
  { dataIndex: 'name' },
  { dataIndex: 'valueType', width: 260, minWidth: 180 },
  { dataIndex: 'expands', width: 220, minWidth: 150 },
  { dataIndex: 'other', width: 170, minWidth: 110 },
]
const total = columns => columns.reduce((sum, item) => sum + item.width, 0)
const byKey = columns => Object.fromEntries(columns.map(item => [item.dataIndex, item]))

test('wide tables keep fixed widths and share the rest between identifier and name', () => {
  const result = byKey(handleColumnsWidth(propertyColumns(), 1200))
  assert.equal(result.valueType.width, 260)
  assert.equal(result.expands.width, 220)
  assert.equal(result.other.width, 170)
  assert.equal(result.id.width + result.name.width, 1200 - 66 - 260 - 220 - 170)
})

test('narrow tables shrink fixed columns so identifier and name inputs stay usable', () => {
  const columns = handleColumnsWidth(propertyColumns(), 805)
  const result = byKey(columns)
  assert.ok(result.id.width >= 120, `id width ${result.id.width}`)
  assert.ok(result.name.width >= 120, `name width ${result.name.width}`)
  assert.equal(result.__serial.width, 66)
  assert.ok(result.valueType.width >= 180 && result.valueType.width < 260)
  assert.ok(result.expands.width >= 150 && result.expands.width < 220)
  assert.ok(result.other.width >= 110 && result.other.width < 170)
  assert.equal(total(columns), 805)
})

test('columns are laid out left to right without overlap', () => {
  const columns = handleColumnsWidth(propertyColumns(), 805)
  columns.forEach((item, index) => {
    const expectedLeft = index === 0 ? 0 : columns[index - 1].left + columns[index - 1].width
    assert.equal(item.left, expectedLeft)
  })
})

test('input columns are not mutated, so later resizes still treat identifier and name as flexible', () => {
  const input = propertyColumns()
  handleColumnsWidth(input, 600)
  assert.equal(input[1].width, undefined)
  assert.equal(input[2].width, undefined)
  const widened = byKey(handleColumnsWidth(input, 1200))
  assert.equal(widened.valueType.width, 260)
  assert.ok(widened.id.width > 200)
})
