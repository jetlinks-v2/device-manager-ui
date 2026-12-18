import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { compileTemplate, parse } from 'vue/compiler-sfc'
import { handleColumnsWidth } from '../../../jetlinks-web-core/src/components/Metadata/utils.ts'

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

const englishFunctionColumns = () => [
  serial,
  { dataIndex: 'id' },
  { dataIndex: 'name' },
  { dataIndex: 'async', width: 110, minWidth: 90 },
  { dataIndex: 'inputs', width: 144, minWidth: 144 },
  { dataIndex: 'output', width: 200, minWidth: 150 },
  { dataIndex: 'other', width: 160, minWidth: 124 },
  { dataIndex: 'description', width: 220, minWidth: 110 },
]

test('English function table preserves inputs button width so it does not overlap output select', () => {
  for (const width of [887, 960, 1200]) {
    const columns = handleColumnsWidth(englishFunctionColumns(), width)
    const result = byKey(columns)
    assert.equal(result.inputs.width, 144, `inputs width at ${width}`)
    assert.ok(result.output.width >= 150, `output width at ${width}`)
    assert.equal(result.output.left, result.inputs.left + result.inputs.width)
    assert.equal(total(columns), width)
  }
})

test('metadata columns define safe minWidth and the shared editor constrains long parameter labels', async () => {
  const columnsSource = await readFile(
    new URL('../views/device/components/Metadata/Base/columns.tsx', import.meta.url),
    'utf8',
  )
  assert.doesNotMatch(columnsSource, /i18n\.global\.locale\s*===\s*'zh'/)
  assert.match(columnsSource, /dataIndex:\s*'inputs'[\s\S]*?width:\s*isZh \? 120 : 144,[\s\S]*?minWidth:\s*isZh \? 110 : 144,/)

  const baseSource = await readFile(
    new URL('../views/device/components/Metadata/Base/Base.vue', import.meta.url),
    'utf8',
  )
  const { descriptor, errors } = parse(baseSource, { filename: 'Metadata/Base/Base.vue' })
  assert.deepEqual(errors, [])
  const templateResult = compileTemplate({
    id: 'metadata-base',
    filename: 'Metadata/Base/Base.vue',
    source: descriptor.template.content,
  })
  assert.deepEqual(templateResult.errors, [])
  assert.match(descriptor.template.content, /<ThingModelEditor/)
  const editor = '../../../jetlinks-web-core/src/components/Metadata/SectionEditor/'
  const controls = await readFile(new URL(editor + 'ModelItemControls.vue', import.meta.url), 'utf8')
  const signature = await readFile(new URL(editor + 'FunctionSignature.vue', import.meta.url), 'utf8')
  assert.match(controls, /\.model-cell-value\s*\{[^}]*overflow:hidden;[^}]*text-overflow:ellipsis/)
  assert.match(signature, /\.signature-token\s*\{[^}]*max-width:100%;[^}]*overflow-wrap:anywhere/)
})
