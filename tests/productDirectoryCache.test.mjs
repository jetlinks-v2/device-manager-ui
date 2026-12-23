import assert from 'node:assert/strict'
import test from 'node:test'
import * as vue from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import { pathToFileURL, fileURLToPath } from 'node:url'

const helpers = process.env.JETLINKS_RUNTIME_UI_ROOT
  ? pathToFileURL(`${process.env.JETLINKS_RUNTIME_UI_ROOT}/jetlinks-web-core/tests/helpers/componentRuntime.mjs`)
  : new URL('../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs', import.meta.url)
const { createComponentLoader, createComponentRenderer, flush } = await import(helpers)

test('cached product states retain their cursor and only reload after invalidation', async t => {
  const requests = [], scrolls = []
  const Scroll = vue.defineComponent({
    props: ['data', 'dataSource', 'columns'],
    setup(props, { attrs, expose, slots }) {
      let top = 0
      const api = {
        scrollTo(value) { top = value; attrs.onScroll?.({ target: { scrollTop: value } }) },
        getScrollTop: () => top,
      }
      scrolls.push(api)
      expose(api)
      vue.onDeactivated(() => { top = 0 })
      return () => {
        if (props.data) return vue.h('div', props.data.flatMap(row => slots.renderItem?.(row) || []))
        const rows = props.dataSource || []
        if (!rows.length) return vue.h('div', slots.emptyText?.() || [])
        return vue.h('div', rows.flatMap(record => (props.columns || []).flatMap(column => slots.bodyCell?.({ column, record }) || [])))
      }
    },
  })
  const PassThrough = vue.defineComponent({ setup(_, { slots }) { return () => vue.h('div', slots.default?.()) } })
  const load = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('zh-CN') }) },
    '@vueuse/core': { createReusableTemplate, useElementSize: () => ({ width: vue.ref(1000), height: vue.ref(700) }) },
    '@jetlinks-web-core/components': { VirtualTable: Scroll },
    '@jetlinks-web-core/services/file-address': { getFileReadUrl: value => value },
    '@jetlinks-web-core/components/VirtualScroll/index.vue': { default: Scroll, __esModule: true },
    '@jetlinks-web-core/components/TableActions': { default: PassThrough, TableActionsItem: PassThrough, __esModule: true },
    '@jetlinks-web-core/components/PermissionButton': { default: PassThrough, __esModule: true },
    '@jetlinks-web-core/components/IconValue/ObjectTypeIcon.vue': { default: PassThrough, __esModule: true },
    '@jetlinks-web-core/components/DetailMetaItem': { detailMetaIcons: { access: 'ApiOutlined' } },
    '@jetlinks-web-core/components/SkeletonText/index.vue': { default: PassThrough, __esModule: true },
    '@jetlinks-web-core/components/StatusTag/index.vue': { default: PassThrough, __esModule: true },
    '../../../../hooks/useIotDeviceMeta': { getIotDeviceTypeIcon: () => 'ClusterOutlined' },
    '../../../../utils/i18n': { getI18nText: (record, key) => record?.[key] || '' },
    '../../../../api/product': {
      queryDetailList: async query => {
        const state = query.terms?.find(term => term.column === 'state')?.value
        requests.push(state)
        return { status: 200, result: { total: 1, data: [{ id: String(state), deviceCount: 0 }] } }
      },
      queryNoPagingPost: async query => ({ status: 200, result: query.terms[0].value.map(id => ({ id })) }),
    },
  })
  const moduleRoot = process.env.JETLINKS_RUNTIME_UI_ROOT
    ? `${process.env.JETLINKS_RUNTIME_UI_ROOT}/modules/device-manager-ui`
    : fileURLToPath(new URL('..', import.meta.url))
  const Results = load(`${moduleRoot}/views/device/Product/components/ProductDirectoryResults.vue`).default
  const state = vue.ref(), revision = vue.ref(0), view = createComponentRenderer()
  const app = view.renderer.createApp({ render: () => vue.h(vue.KeepAlive, { max: 3 }, { default: () => vue.h(Results, {
    key: state.value ?? 'all', params: { terms: state.value === undefined ? [] : [{ column: 'state', value: state.value }] },
    revision: revision.value, getActions: () => [], canViewDevices: false,
  }) }) })
  app.mount(view.root)
  t.after(() => app.unmount())
  await flush()
  scrolls[0].scrollTo(560)
  state.value = 1
  await flush()
  state.value = undefined
  await flush()
  assert.deepEqual(requests, [undefined, 1])
  assert.equal(scrolls[0].getScrollTop(), 560)
  revision.value++
  await flush()
  assert.deepEqual(requests, [undefined, 1, undefined])
  state.value = 1
  await flush()
  assert.deepEqual(requests, [undefined, 1, undefined, 1])
})
