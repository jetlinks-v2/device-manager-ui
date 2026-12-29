import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import * as vue from 'vue'
import { createComponentLoader, createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
const path = source => fileURLToPath(new URL(source, import.meta.url))
const t = key => key
const load = createComponentLoader({ 'vue-i18n': { useI18n: () => ({ t, locale: vue.ref('en') }) }, '../../../api/product': {}, '../../Metadata/context': {} })
const { localizedOperators } = load(path('../components/FRuleEditor/Operator/useRuleOperators.ts'))
const { treeFilter } = load(path('../components/FRuleEditor/utils.ts'))

test('operator localization and search retain ancestors, original dictionary and unknown-language fallback', () => {
  const dictionary = [{ id: 'root', name: 'Root', code: '', children: [{ id: 'in-function', name: 'Function', code: 'f()', i18nMessages: { name: { ja: '関数' } }, children: [{ id: 'child', name: 'Nested', code: 'child()' }] }] }]
  const before = structuredClone(dictionary), localized = localizedOperators(dictionary, ['in-function'], 'ja')
  assert.equal(localized[0].children[0].name, '関数')
  assert.equal(localized[0].children[0].children[0].id, 'child')
  assert.equal(localizedOperators(dictionary, ['in-function'], 'en')[0].children[0].name, 'Function')
  const filtered = treeFilter(localized, 'Nested', 'name')
  assert.equal(filtered[0].children[0].children[0].id, 'child')
  assert.deepEqual(dictionary, before)
})

test('rule debugging accepts zero, cancels both subscriptions and ignores late frames after stop or unmount', async () => {
  const subscriptions = [], warnings = [], timers = new Set()
  const previousInterval = globalThis.setInterval, previousClear = globalThis.clearInterval
  globalThis.setInterval = callback => { timers.add(callback); return callback }
  globalThis.clearInterval = timer => timers.delete(timer)
  const store = { state: vue.reactive({ log: [] }), set: (_key, value) => { store.state.log = value } }
  const loader = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t }) },
    '@jetlinks-web/core': { wsClient: { getWebSocket: (_id, _topic, input) => ({ subscribe(next, error, complete) {
      const value = { input, next, error, complete, stopped: false, unsubscribe() { this.stopped = true } }; subscriptions.push(value); return value
    } }) } },
    '@jetlinks-web-core/utils/comm': { onlyMessage: (...args) => warnings.push(args) },
    '../../../store/ruleEditor': { useRuleEditorStore: () => store },
    '../../Metadata/context': { useTableWrapper: () => vue.ref() },
  })
  const { useRuleDebug } = loader(path('../components/FRuleEditor/Debug/useRuleDebug.ts'))
  const props = vue.reactive({ id: 'derived', virtualRule: { script: 'a', type: 'window' }, propertiesOptions: [{ id: 'a', name: 'A' }] })
  let state
  const view = createComponentRenderer(), app = view.renderer.createApp({ setup() { state = useRuleDebug(props, () => {}); return () => vue.h('div') } })
  app.mount(view.root)
  try {
    state.property.value = [{ id: 'a', current: 0 }]
    state.beginAction()
    assert.equal(subscriptions.length, 1)
    assert.equal(timers.size, 1)
    assert.deepEqual(warnings, [])
    state.runScriptAgain(); assert.equal(subscriptions.length, 2)
    subscriptions[0].next({ payload: { value: false } })
    assert.equal(store.state.log.length, 1)
    state.stopAction()
    assert.ok(subscriptions.every(value => value.stopped))
    assert.equal(timers.size, 0)
    subscriptions[0].next({ payload: 'late' })
    assert.equal(store.state.log.length, 1)
    state.beginAction(); app.unmount()
    assert.equal(timers.size, 0)
    assert.ok(subscriptions.at(-1).stopped)
    subscriptions.at(-1).next({ payload: 'after unmount' })
    assert.deepEqual(store.state.log, [])
  } finally { app.unmount(); globalThis.setInterval = previousInterval; globalThis.clearInterval = previousClear }
})
