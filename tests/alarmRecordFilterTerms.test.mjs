import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const compiler = runtimeModules({ '@jetlinks-web/utils': { randomString: () => 'term-key' } })
const { buildQueryFilter } = compiler.load('../../jetlinks-web-core/src/components/ConditionFilter/utils.ts')

const fixtures = [
  {
    name: 'product',
    path: 'views/device/Product/Detail/hooks/useProductAlarmRecords.ts',
    create: module => module.useProductAlarmRecords(),
    search: (state, payload) => state.submitSearch(payload),
    scope: {
      type: 'and',
      terms: [
        { column: 'sourceId$dev-instance', value: [{ column: 'productId', value: 'product-1', termType: 'eq' }] },
        { column: 'targetType', value: 'device', termType: 'eq' },
      ],
    },
  },
  {
    name: 'device',
    path: 'views/device/list/components/device-detail/useIotDeviceAlarmsTab.ts',
    create: module => module.useIotDeviceAlarmsTab({ device: { id: 'device-1' } }),
    search: (state, payload) => state.handleSearch(payload),
    scope: {
      type: 'and',
      terms: [
        { column: 'sourceId', value: 'device-1', termType: 'eq' },
        { column: 'targetType', value: 'device', termType: 'eq' },
      ],
    },
  },
]

function setup(t, fixture, queryDefaultAlarmLevels = async () => []) {
  const modules = runtimeModules({
    vue,
    '@jetlinks-web-core/components/ConditionFilter': { buildQueryFilter },
    '@device-manager-ui/api/rule-engine/log': { queryByDevice: async () => ({ success: true, result: [] }) },
    '@device-manager-ui/store/product': { useProductStore: () => ({ current: { id: 'product-1' } }) },
    '@device-manager-ui/views/device/alarm/service': { queryDefaultAlarmLevels },
    '../../services/iotDeviceDetailReal.service': { iotDeviceDetailRealApi: { queryAlarmByDevice: async () => ({ success: true, result: [] }) } },
  })
  // 级别请求归页签生命周期。真实挂载和卸载，覆盖请求晚于页签关闭返回的情况。
  const { renderer, root } = createComponentRenderer()
  let state
  const app = renderer.createApp({ setup() {
    state = fixture.create(modules.load(fixture.path))
    return () => null
  } })
  app.mount(root)
  const unmount = () => { if (root.children.length) app.unmount() }
  t.after(unmount)
  return { state, unmount }
}

test('closing the device tab invalidates late alarm level labels', async t => {
  const pending = Promise.withResolvers()
  let calls = 0
  const { state, unmount } = setup(t, fixtures.find(item => item.name === 'device'), () => { calls++; return pending.promise })
  assert.equal(calls, 1)
  const previous = state.levelLabel(1)
  unmount()
  pending.resolve([{ value: 1, label: 'Obsolete' }])
  await flush()
  assert.equal(state.levelLabel(1), previous)
})

test('alarm name fuzzy conditions are converted to wildcard syntax exactly once', () => {
  const fields = [{ dataIndex: 'alarmName', search: { type: 'string', defaultTermType: 'like' } }]
  const terms = buildQueryFilter([{ column: 'alarmName', termType: 'like', value: 'a' }], fields).terms

  assert.equal(terms[0].value, '%a%')
})

for (const fixture of fixtures) {
  test(`${fixture.name} alarm records retain raw drafts and compile only submitted request conditions`, t => {
    const { state } = setup(t, fixture)
    const raw = [{ column: 'alarmName', termType: 'like', value: 'a' }]
    state.filterTerms.value = raw
    assert.deepEqual(state.tableParams.value.terms, [fixture.scope])

    // ConditionFilter emits compiled change payloads while its v-model retains the raw draft.
    const changePayload = buildQueryFilter(raw, state.filterFields.value)
    assert.equal(changePayload.terms[0].value, '%a%')
    fixture.search(state, changePayload)

    assert.equal(state.filterTerms.value[0].value, 'a')
    assert.equal(state.tableParams.value.terms[1].value, '%a%')
    assert.deepEqual(state.tableParams.value.terms[0], fixture.scope)

    state.filterTerms.value = [{ column: 'alarmName', termType: 'like', value: 'b' }]
    assert.equal(state.tableParams.value.terms[1].value, '%a%')
    fixture.search(state, buildQueryFilter(state.filterTerms.value, state.filterFields.value))
    assert.equal(state.tableParams.value.terms[1].value, '%b%')
    assert.equal(state.filterTerms.value[0].value, 'b')
    assert.deepEqual(state.tableParams.value.terms[0], fixture.scope)
  })
}
