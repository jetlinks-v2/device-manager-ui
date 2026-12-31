import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { ref } from 'vue'
import { createComponentLoader, createComponentRenderer, passthrough, textContent, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

const filename = fileURLToPath(new URL('../views/link/Protocol/Save/index.vue', import.meta.url))
const labels = { jar: 'Jar 包', local: '本地', marketplace: '能力市场' }

function mount(t, data, available) {
  const load = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: (key, fallback) => fallback || key }) },
    '../useProtocolTypeProviders': { useProtocolTypeProviders: () => ({
      supportedTypes: ref(available), typeLabel: type => labels[type] || type, typeHint: () => '',
      coerceType: type => available.includes(type) ? type : available[0],
    }) },
    '../protocolTypeAssets': { protocolTypeFontIcon: type => type },
    '../../../../api/link/protocol': {},
    '@jetlinks-web-core/hooks': { useTabSaveSuccessBack: () => ({ onBack() {} }) },
    '@jetlinks-web-core/components': { I18nTextField: passthrough('i18n-text') },
  })
  const { renderer, root } = createComponentRenderer()
  const app = renderer.createApp(load(filename).default, { data })
  for (const name of ['a-modal', 'a-form', 'a-form-item', 'a-input', 'a-button', 'j-permission-button', 'AIcon']) app.component(name, passthrough(name))
  app.mount(root)
  t.after(() => app.unmount())
  return walk(root, node => node.type === 'a-form-item' && node.props.name === 'type')[0]
}

test('editing only shows the saved protocol type as a read-only value', t => {
  for (const [type, label] of [['jar', 'Jar 包'], [{ value: 'local' }, '本地'], [['marketplace'], '能力市场'], ['legacy', 'legacy']]) {
    const field = mount(t, { id: 'protocol-1', type }, ['jar', 'marketplace'])
    assert.equal(textContent(field), label)
    assert.equal(walk(field, node => node.props.role === 'button').length, 0)
  }
})

test('creation continues to offer the local type only when advertised by the provider list', t => {
  const types = available => walk(mount(t, undefined, available), node => node.props.role === 'button').map(textContent)
  assert.deepEqual(types(['jar', 'marketplace']), ['Jar 包', '能力市场'])
  assert.deepEqual(types(['jar', 'local', 'marketplace']), ['Jar 包', '本地', '能力市场'])
})
