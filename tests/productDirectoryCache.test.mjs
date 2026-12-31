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
  const previous = { requestAnimationFrame: globalThis.requestAnimationFrame, cancelAnimationFrame: globalThis.cancelAnimationFrame }
  globalThis.requestAnimationFrame = callback => setImmediate(callback)
  globalThis.cancelAnimationFrame = clearImmediate
  const Scroll = vue.defineComponent({
    props: ['data', 'dataSource', 'columns'],
    setup(props, { expose, slots }) {
      const body = vue.ref()
      const api = {
        scrollTo(value) {
          body.value.scrollTop = value
          let viewport = body.value.parent
          while (viewport && !viewport.props.onScrollCapture) viewport = viewport.parent
          viewport.props.onScrollCapture({ target: body.value })
        },
        getScrollTop: () => body.value.scrollTop,
      }
      scrolls.push(api)
      expose(api)
      vue.onMounted(() => Object.assign(body.value, {
        isConnected: true, clientWidth: 1000, clientHeight: 700, scrollTop: 0, scrollLeft: 0,
      }))
      vue.onDeactivated(() => {
        if (body.value) Object.assign(body.value, { isConnected: false, scrollTop: 0 })
      })
      vue.onActivated(() => { body.value.isConnected = true })
      return () => {
        const rows = props.dataSource || []
        const children = rows.length
          ? rows.flatMap(record => (props.columns || []).flatMap(column => slots.bodyCell?.({ column, record }) || []))
          : slots.emptyText?.()
        return vue.h('div', { ref: body, tabindex: 0, class: 'ant-table-body' }, children)
      }
    },
  })
  const PassThrough = vue.defineComponent({ setup(_, { slots }) { return () => vue.h('div', slots.default?.()) } })
  const load = createComponentLoader({
    'vue-i18n': { useI18n: () => ({ t: key => key, locale: vue.ref('zh-CN') }) },
    '@vueuse/core': { createReusableTemplate, useElementSize: () => ({ width: vue.ref(1000), height: vue.ref(700) }) },
    '@jetlinks-web-core/components': { EntityNameLink: PassThrough, VirtualTable: Scroll },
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
    revision: revision.value, getActions: () => [], canViewDevices: () => false,
  }) }) })
  app.mount(view.root)
  t.after(() => { app.unmount(); Object.assign(globalThis, previous) })
  await flush()
  await flush()
  scrolls[0].scrollTo(560)
  state.value = 1
  await flush()
  state.value = undefined
  await flush()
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
