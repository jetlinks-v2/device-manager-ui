import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { computed, h, ref } from 'vue'
import { createComponentLoader, createComponentRenderer, flush, walk } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'

test('product summary previews the current address and only saves the raw cropped URL on confirmation', async t => {
  const source = 'http://old.example/api/file/product.jpg'
  const replacement = '/file/replacement.jpg?accessKey=test'
  const saved = []
  const shell = { default: { render() { return null } }, __esModule: true }
  const load = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => key }) },
    'vue-clipboard3': { default: () => ({}), __esModule: true },
    '@jetlinks-web-core/utils': { onlyMessage() {} },
    '@jetlinks-web-core/components': { DetailActionMenu: { render() { return null } } },
    '@jetlinks-web-core/services/file-address': {
      getFileReadUrl: value => '/current/file/_read?url=' + encodeURIComponent(value),
      getFileReadFallbackUrl: value => value?.startsWith('http') ? value : '',
    },
    '@jetlinks-web-core/hooks/useFileReadImage': {
      useFileReadImage(raw) {
        const phase = ref('primary')
        const normalized = computed(() => typeof raw === 'function' ? raw() : raw)
        const src = computed(() => phase.value === 'failed' ? '' : phase.value === 'fallback' ? normalized.value : '/current/file/_read?url=' + encodeURIComponent(normalized.value || ''))
        return { src, referrerpolicy: computed(() => phase.value === 'fallback' ? 'no-referrer' : undefined), handleError() { if (phase.value === 'primary' && normalized.value?.startsWith('http')) { phase.value = 'fallback'; return false } phase.value = 'failed'; return true } }
      },
    },
    '@jetlinks-web-core/components/DetailHeader': {
      __esModule: true, default: { render() { return this.$slots.icon() }, inheritAttrs: false },
    },
    '@jetlinks-web-core/components/DetailMetaItem': shell,
    '@jetlinks-web-core/components/StatusTag/index.vue': shell,
    '@jetlinks-web-core/components/IconValue/ObjectTypeIcon.vue': shell,
    '@jetlinks-web-core/components/I18n': {},
    '../../../../../utils/i18n': { getI18nText: () => 'Product' },
    '../../../../../hooks/useIotDeviceMeta': { getIotDeviceTypeIcon: () => 'ApiOutlined' },
  })
  const Summary = load(fileURLToPath(new URL('../views/device/Product/Detail/components/ProductDetailSummary.vue', import.meta.url))).default
  const { renderer, root } = createComponentRenderer()
  const app = renderer.createApp(Summary, {
    product: { id: 'p1', photoUrl: source }, canUpdate: true, busy: false, canAction: false,
    canDelete: false, canExport: false, canViewDevices: false,
    saveField: async (...args) => { saved.push(args); return true },
  })
  app.component('APopover', { render() {
    return h('popover', [this.$slots.default(), this.$attrs.open && this.$slots.content()])
  } })
  for (const name of ['AAvatar', 'ProUpload', 'AButton', 'ASpace', 'AIcon', 'JPermissionButton', 'ASelect', 'ADropdown']) {
    app.component(name, { render() { return h(name, this.$slots.default?.()) } })
  }
  app.mount(root)
  t.after(() => app.unmount())
  const props = type => walk(root, node => node.type === type)[0]?.props
  assert.equal(props('AAvatar').src, '/current/file/_read?url=' + encodeURIComponent(source))
  assert.equal(props('AAvatar')['load-error'](), false)
  await flush()
  assert.equal(props('AAvatar').src, source)
  assert.equal(props('AAvatar')['load-error'](), true)
  await flush()
  assert.equal(props('AAvatar').src, undefined)
  props('popover').onOpenChange(true)
  await flush()
  assert.equal(props('ProUpload').modelValue, source)
  props('ProUpload').onCropVisibleChange(true)
  props('popover').onOpenChange(false)
  props('ProUpload')['onUpdate:modelValue'](replacement)
  props('ProUpload').onCropVisibleChange(false)
  await flush()
  assert.equal(props('ProUpload').modelValue, replacement)
  assert.deepEqual(saved, [])
  await walk(root, node => node.type === 'AButton' && node.props.type === 'primary')[0].props.onClick()
  await flush()
  assert.deepEqual(saved, [['photoUrl', { value: replacement }]])
  assert.equal(props('popover').open, false)
})
