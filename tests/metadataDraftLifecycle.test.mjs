import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import * as vue from 'vue'
import { createComponentLoader, createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
const path = value => fileURLToPath(new URL(value, import.meta.url))
const t = key => key
const boundaries = { 'vue-i18n': { useI18n: () => ({ t }) }, 'ant-design-vue': { Form: { useInjectFormItemContext: () => ({ onFieldChange() {} }) } } }
const array = createComponentLoader(boundaries)(path('../components/Metadata/components/Array/useArrayTypeDraft.ts'))

test('legacy nested array drafts isolate cancel edits and preserve zero, false and root extensions', () => {
  const original = { type: 'object', custom: false, properties: [{ id: 'mode', name: 'Mode', valueType: { type: 'boolean', trueValue: false, falseValue: 0 } }] }
  const before = structuredClone(original), draft = array.createArrayTypeDraft(original, t)
  draft.properties[0].name = 'Unsaved'
  assert.deepEqual(original, before)
  const result = array.serializeArrayTypeDraft(draft, original)
  assert.equal(result.custom, false)
  assert.equal(result.properties[0].name, 'Unsaved')
  assert.equal(result.properties[0].valueType.trueValue, false)
  assert.equal(result.properties[0].valueType.falseValue, 0)
  result.properties[0].name = 'Detached result'
  assert.equal(draft.properties[0].name, 'Unsaved')
  const booleanDraft = array.createArrayTypeDraft({ type: 'boolean', trueValue: false, falseValue: 0, trueText: '', falseText: '' }, t)
  assert.deepEqual(booleanDraft.boolean, { trueValue: false, falseValue: 0, trueText: '', falseText: '' })
  const textDraft = array.createArrayTypeDraft({ type: 'string', maxLength: 0 }, t)
  assert.equal(textDraft.expands.maxLength, 0)
})

test('legacy array confirmation blocks invalid nested rows, cancels without emit and submits once', async () => {
  let editor, release, validations = 0
  const props = vue.reactive({ value: { type: 'object', properties: [] } }), events = []
  const view = createComponentRenderer(), app = view.renderer.createApp({ setup() { editor = array.useArrayTypeDraft(props, (...args) => events.push(args)); return () => vue.h('div') } })
  app.mount(view.root)
  try {
    editor.visible.value = true
    editor.formRef.value = { validate: async () => ({}) }
    editor.tableRef.value = { validate: async () => false }
    await editor.onOk()
    assert.equal(editor.visible.value, true)
    assert.deepEqual(events, [])
    editor.tableRef.value = { validate: () => { validations++; return new Promise(resolve => { release = resolve }) } }
    const pending = editor.onOk(); await flush(); await editor.onOk()
    assert.equal(validations, 1)
    release([{ id: 'a', name: 'A', valueType: { type: 'int' } }]); await pending
    assert.deepEqual(events.map(item => item[0]), ['update:value', 'confirm'])
    assert.equal(editor.visible.value, false)
    editor.formRef.value = { resetFields() {} }
    editor.formData.value.properties[0].name = 'Cancelled'
    editor.onCancel()
    assert.equal(props.value.properties.length, 0)
    assert.equal(events.at(-1)[0], 'cancel')
  } finally { app.unmount() }
})

const document = createComponentLoader()(path('../views/device/components/Metadata/Import/importDocument.ts'))
test('import preparation preserves extensions and unknown sections while deduplicating declared members', () => {
  const original = { properties: [{ id: 'a', name: 'Old' }, { id: 'a', name: 'New', valueType: { type: 'double', scale: 0 } }], functions: [{ id: 'f', inputs: [{ id: 'v', expands: { required: false, custom: 0 } }] }], expands: { keep: false }, custom: ['untouched'] }
  const before = structuredClone(original), prepared = document.prepareImportedMetadata(original, false)
  assert.deepEqual(original, before)
  assert.equal(prepared.properties.length, 1)
  assert.equal(prepared.properties[0].name, 'New')
  assert.equal(prepared.properties[0].valueType.scale, 0)
  assert.deepEqual(prepared.expands, { keep: false })
  assert.deepEqual(prepared.custom, ['untouched'])
  assert.equal(prepared.functions[0].inputs[0].expands.required, false)
  assert.equal(document.prepareImportedMetadata(original, true).properties.length, 2)
  for (const source of ['null', '[]', '{}', '"value"']) assert.throws(() => document.parseImportedMetadata(source))
  assert.deepEqual(document.parseImportedMetadata('{"properties":[]}'), { properties: [] })
})

const validation = createComponentLoader()(path('../components/Metadata/hooks/useValidate.ts'))
test('legacy table async validation preserves row order and submission snapshots with late completions', async () => {
  const releases = new Map(), rows = vue.ref([{ id: 'first', name: 'First' }, { id: 'second', name: 'Second' }])
  const columns = vue.ref([{ dataIndex: 'name', form: { rules: [{ asyncValidator: (_rule, value) => new Promise(resolve => releases.set(value, resolve)) }] } }])
  const state = validation.useValidate(rows, columns, 'id')
  const pending = state.validate()
  rows.value[0].name = 'Further draft'
  releases.get('Second')(); await flush(); releases.get('First')()
  assert.deepEqual(await pending, [{ id: 'first', name: 'First' }, { id: 'second', name: 'Second' }])
  columns.value = [{ dataIndex: 'name', form: { rules: [{ max: 2, message: 'Too long' }] } }]
  await assert.rejects(state.validate(), errors => errors.length === 2 && errors[0][0].message === 'Too long')
})

const viewport = createComponentLoader({ '../components/ContextMenu': { default: () => ({ destroy() {}, cleanCopy() {} }), __esModule: true }, '../context': { useRightMenuContext: () => ({}) } })(path('../components/Metadata/hooks/useLegacyTableViewport.ts'))
test('legacy viewport selection matches reported intent and row identities do not mutate metadata', async () => {
  let state
  const row = { id: 0, name: 'Zero', expands: { custom: false } }, original = structuredClone(row), events = []
  const props = vue.reactive({ dataSource: [row], height: 300, cellHeight: 50, rowKey: 'id', disableMenu: false, openGroup: false,
    rowSelection: { selectedRowKeys: [], onSelect: (record, selected) => events.push([record.id, selected]) } })
  const view = createComponentRenderer(), app = view.renderer.createApp({ setup() { state = viewport.useLegacyTableViewport(props, () => {}); return () => vue.h('div') } })
  app.mount(view.root)
  try {
    const identity = state.rowIdentity(props.dataSource[0])
    assert.equal(state.rowIdentity(props.dataSource[0]), identity)
    assert.deepEqual(row, original)
    state.rowClick(props.dataSource[0]); assert.deepEqual(state.selectedRowKeys.value, [0])
    state.rowClick(props.dataSource[0]); assert.deepEqual(state.selectedRowKeys.value, [])
    assert.deepEqual(events, [[0, true], [0, false]])
    assert.deepEqual(row, original)
  } finally { app.unmount() }
})

test('metadata import keeps failed drafts, blocks duplicate validation and ignores a closed session before persistence', async () => {
  const props = vue.reactive({ visible: true, type: 'product' }), events = [], writes = []
  const product = vue.reactive({ current: { id: 'p' }, getDetail: async () => {} })
  let validation = async () => {}, response = { success: false }, editor
  const load = createComponentLoader({
    'vue-router': { useRoute: () => ({ params: { id: 'p' } }) },
    'vue-i18n': { useI18n: () => ({ t }) },
    'ant-design-vue': { Modal: { info() {} } },
    '../../../../../api/product': { queryNoPagingPost: async () => ({ status: 200, result: [] }), getCodecs: async () => ({ status: 200, result: [] }) },
    '../../../../../store/instance': { useInstanceStore: () => ({ current: {}, refresh: async () => {} }) },
    '../../../../../store/product': { useProductStore: () => product },
    '../../../../../store/metadata': { useMetadataStore: () => ({ set() {} }) },
    '@jetlinks-web-core/api/comm': { FileStaticPath: () => '' },
    '@jetlinks-web-core/utils': { getUploadHeaders: () => ({}) },
    '@jetlinks-web/utils': { onlyMessage() {} },
    './validateImport': { validateImportedMetadata: () => validation() },
    './importService': { persistImportedMetadata: async (...args) => { writes.push(args); return response } },
  })
  const module = load(path('../views/device/components/Metadata/Import/useMetadataImport.ts'))
  const view = createComponentRenderer(), app = view.renderer.createApp({ setup() { editor = module.useMetadataImport(props, (...args) => events.push(args)); return () => vue.h('div') } })
  app.mount(view.root)
  try {
    editor.formRef.value = { validate: async () => ({}) }
    editor.formModel.import = '{"properties":[]}'
    await editor.handleImport()
    assert.equal(editor.loading.value, false)
    assert.equal(editor.formModel.import, '{"properties":[]}')
    assert.equal(editor.error.value, 'ThingModelEditor.saveFailed')
    assert.deepEqual(events, [])
    let release
    validation = () => new Promise(resolve => { release = resolve })
    const pending = editor.handleImport(); await flush(); await editor.handleImport()
    assert.equal(writes.length, 1, 'second click cannot start a second persistence request during validation')
    props.visible = false; await flush(); release(); await pending
    assert.equal(writes.length, 1, 'closed import cannot persist after asynchronous validation')
    assert.deepEqual(events, [])
  } finally { app.unmount() }
})
