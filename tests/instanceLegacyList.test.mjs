import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import * as vue from 'vue'
import { createComponentLoader, createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
const path = file => fileURLToPath(new URL(file, import.meta.url))
const query = createComponentLoader()(path('../utils/deviceLegacyQuery.ts'))

test('legacy search separates editor objects from asset/product/tag query values and preserves zero and false', () => {
  const input = { terms: [{ type: 'or', terms: [
    { column: 'classifiedId', termType: 'eq', value: 0 },
    { column: 'id$dim-assets', termType: 'not', value: '{"assetType":"device","targets":[]}' },
    { column: 'id$dev-tag', value: [{ column: 'tag', termType: 'eq', value: false }] },
  ] }] }
  const before = structuredClone(input), result = query.prepareLegacyDeviceSearch(input)
  assert.deepEqual(input, before)
  assert.equal(result.terms[0].terms[0].column, 'productId$product-info')
  assert.equal(result.terms[0].terms[0].value[0].value, 0)
  assert.equal(JSON.parse(result.terms[0].terms[1].value).not, true)
  assert.equal(result.terms[0].terms[1].termType, undefined)
  assert.equal(result.terms[0].terms[2].terms[0].value, false)
  const batch = query.prepareLegacyDeviceBatch(result)
  assert.equal(batch.terms[0].terms[0].column, 'productId')
  assert.equal(batch.terms[0].terms[0].termType, 'product-info')
  assert.equal(result.terms[0].terms[0].column, 'productId$product-info')
})

test('legacy URL encoding preserves falsy scalar values, empty arrays and nested group paths', () => {
  const encoded = new URLSearchParams(query.encodeLegacyDeviceQuery({ terms: [{ terms: [
    { column: 'number', value: 0 }, { column: 'flag', value: false }, { column: 'text', value: '' }, { column: 'empty', value: [] },
  ] }] }))
  assert.equal(encoded.get('terms[0].terms[0].value'), '0')
  assert.equal(encoded.get('terms[0].terms[1].value'), 'false')
  assert.equal(encoded.get('terms[0].terms[2].value'), '')
  assert.equal(encoded.get('terms[0].terms[3].value'), '')
})

test('legacy table and card selection share one owner and select-all only changes the current page', () => {
  const context = { selected: vue.ref(['another-page']), handleView: id => navigations.push(id) }, navigations = []
  const { useLegacyDeviceSelection } = createComponentLoader()(path('../views/device/Instance/hooks/useLegacyDeviceSelection.ts'))
  const state = useLegacyDeviceSelection(context)
  state.selectAll(true, [], [{ id: 'a' }, { id: 'b' }])
  assert.deepEqual(context.selected.value, ['another-page', 'a', 'b'])
  state.selectAll(false, [], [{ id: 'a' }]); assert.deepEqual(context.selected.value, ['another-page', 'b'])
  state.isCheck.value = true; state.handleClick({ id: 'b' }); assert.deepEqual(context.selected.value, ['another-page'])
  state.handleClick({ id: 'c' }); assert.deepEqual(context.selected.value, ['another-page', 'c'])
  state.isCheck.value = false; state.handleClick({ id: 'detail' }); assert.deepEqual(navigations, ['detail'])
  state.onCheckChange(); assert.deepEqual(context.selected.value, [])
})

test('legacy deletion unlocks after a failed detail read and retries without losing confirmation semantics', async () => {
  let dialogs = [], detailFailure = true, reads = 0, reloads = 0
  const loader = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'ant-design-vue': { Modal: { confirm: value => { dialogs.push(value); return { destroy() {} } } } },
    '@jetlinks-web/utils': { onlyMessage() {} }, '@jetlinks-web-core/utils': { mergeObjectArrays: value => value },
    '../../../../api/instance': { detail: async () => { reads++; if (detailFailure) throw new Error('read failed'); return { success: true, result: { accessProvider: 'Ctwing' } } },
      _delete: async () => ({ status: 200 }), _deploy: async () => ({ status: 200 }), _undeploy: async () => ({ status: 200 }) },
  })
  const context = { table: vue.ref({ reload() { reloads++ } }), selected: vue.ref(['device']), editing: { current: vue.ref({}), visible: vue.ref(false) }, handleView() {} }
  let state
  const { useLegacyDeviceActions } = loader(path('../views/device/Instance/hooks/useLegacyDeviceActions.ts'))
  const view = createComponentRenderer(), app = view.renderer.createApp({ setup() { state = useLegacyDeviceActions(context); return () => vue.h('div') } })
  app.mount(view.root)
  try {
    const record = { id: 'device', state: { value: 'notActive' } }
    state.getActions(record, 'table').find(item => item.key === 'delete').onClick(); await flush()
    assert.equal(reads, 1); assert.equal(dialogs.length, 0)
    detailFailure = false
    state.getActions(record, 'table').find(item => item.key === 'delete').onClick(); await flush()
    assert.equal(reads, 2); assert.equal(dialogs[0].title, 'Instance.index.133466-28')
    await dialogs[0].onOk(); assert.equal(reloads, 1); assert.deepEqual(context.selected.value, [])
    assert.equal(state.getActions({ ...record, state: { value: 'online' } }, 'table').find(item => item.key === 'delete').disabled, true)
    assert.ok(!state.getActions(record, 'card').some(item => item.key === 'view'))
  } finally { app.unmount() }
})
