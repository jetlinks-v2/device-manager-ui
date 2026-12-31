import { existsSync, readFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transformSync } from 'esbuild'
import { compileScript, parse } from 'vue/compiler-sfc'
import * as vue from 'vue'
import { createReusableTemplate } from '@vueuse/core'
import { createComponentRenderer, textContent, walk } from '../../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './runtimeModules.mjs'

const root = fileURLToPath(new URL('../../', import.meta.url))
const { h, ref, Suspense } = vue
export const translate = key => key
export const shell = name => ({
  inheritAttrs: false,
  setup(_, { attrs, slots }) {
    return () => h(name, { ...attrs }, slots.default?.())
  },
})

// 挂载生产 SFC。只对外部布局、路由和传输做替换，保留 Vue 的 ref、Suspense、事件绑定和作用域释放。
export function detailComponents(t, overrides = {}, real = []) {
  const { renderer, root: tree } = createComponentRenderer()
  const dependencies = {
    vue, 'vue-i18n': { useI18n: () => ({ t: translate, locale: ref('zh') }) },
    '@vueuse/core': { createReusableTemplate },
    'vue-router': { onBeforeRouteLeave() {}, onBeforeRouteUpdate() {} },
    ...overrides,
  }
  const { load } = runtimeModules(dependencies)
  const cache = new Map()
  function compile(filename) {
    if (cache.has(filename)) return cache.get(filename)
    const readFile = path => readFileSync(path, 'utf8')
    const { descriptor } = parse(readFile(filename), { filename })
    const script = compileScript(descriptor, {
      id: filename, inlineTemplate: true, fs: { fileExists: existsSync, readFile },
    })
    const { code } = transformSync(script.content, {
      loader: 'ts', format: 'cjs', supported: { 'dynamic-import': false },
      // Node 的 CommonJS 夹具没有 Vite 注入的环境，按生产语义关闭开发期目录诊断。
      define: { 'import.meta.env.DEV': 'false' },
    })
    const mod = { exports: {} }
    new Function('require', 'module', 'exports', code)(id => {
      if (Object.hasOwn(dependencies, id)) return dependencies[id]
      const target = id.startsWith('@device-manager-ui/') ? resolve(root, id.slice('@device-manager-ui/'.length)) : resolve(dirname(filename), id)
      if (id.endsWith('.vue')) {
        const name = basename(id, '.vue')
        return real.includes(name) ? compile(target) : shell(name)
      }
      return load(target)
    }, mod, mod.exports)
    cache.set(filename, mod.exports.default)
    return mod.exports.default
  }
  // 公共注册表按名称返回组件，允许外层页面在同一棵 Vue 树内挂载真实宿主。
  const component = path => compile(resolve(root, path))
  const instance = ref()
  const mounted = []
  function mount(path, props = {}, visible) {
    const entry = component(path)
    const content = () => h(entry, { ...props, ref: instance })
    const app = renderer.createApp({ render: () => h(Suspense, null, {
      default: () => visible
        ? h(vue.KeepAlive, null, { default: () => visible.value ? content() : null })
        : content(),
    }) })
    app.config.globalProperties.$t = translate
    app.mixin({ mounted() { mounted.push(this.$options.__name ?? this.$options.name) } })
    for (const name of ['a-button', 'a-space', 'a-tooltip', 'a-popconfirm', 'a-popover', 'a-tab-pane', 'a-alert', 'a-skeleton',
      'a-modal', 'a-form', 'a-form-item', 'a-checkbox', 'a-spin', 'a-radio', 'a-radio-group', 'a-radio-button', 'a-input-number', 'a-input', 'a-textarea',
      'a-typography-paragraph', 'a-select', 'AIcon', 'CloudEmpty', 'FullPage', 'PageChrome', 'j-permission-button']) app.component(name, shell(name))
    app.mount(tree)
    t.after(() => app.unmount())
    return app
  }
  const all = type => walk(tree, n => n.type === type)
  const byClass = name => walk(tree, n => n.props.class?.split(' ').includes(name))
  return { mount, all, byClass, mounted, instance, load, component, tree, text: () => textContent(tree) }
}

export function detailHostDependencies(useIotDeviceDetailView, useDeviceDetailAgent = () => ({}), router) {
  const LEAVE_KEY = Symbol('test-detail-leave-guard')
  const DetailWorkspaceStub = vue.defineComponent({
    name: 'DetailWorkspace',
    props: {
      entityId: String,
      status: { type: String, default: 'ready' },
      embedded: Boolean,
      backLabel: String,
      errorMessage: String,
      tabs: { type: Array, default: () => [] },
      activeTab: String,
      subTabs: { type: Array, default: () => [] },
      activeSubTab: String,
      guardRouteLeave: { type: Boolean, default: true },
    },
    emits: ['back', 'retry', 'tabChange', 'subTabChange'],
    setup(props, { slots, emit }) {
      const guards = new Set()
      const confirmLeave = async () => {
        for (const fn of [...guards]) {
          if ((await fn()) === false) return false
        }
        return true
      }
      vue.provide(LEAVE_KEY, {
        register(fn) {
          guards.add(fn)
          return () => guards.delete(fn)
        },
        confirmLeave,
      })
      if (!props.embedded && props.guardRouteLeave && router) {
        router.onBeforeRouteLeave?.(() => confirmLeave())
        router.onBeforeRouteUpdate?.((to, from) => (to.path !== from.path ? confirmLeave() : true))
      }
      return () => {
        if (props.status === 'error') {
          return h('div', [
            !props.embedded && props.backLabel ? h('PageChrome', [h('back', { onBack: () => emit('back') })]) : null,
            h('a-alert', { type: 'error', message: props.errorMessage }),
            h('a-button', { class: 'detail-workspace__retry', onClick: () => emit('retry') }),
          ])
        }
        if (props.status === 'loading') {
          return h('DetailWorkspaceSkeleton')
        }
        if (props.status === 'not-found') {
          return h('div', [
            !props.embedded && props.backLabel ? h('PageChrome', [h('back', { onBack: () => emit('back') })]) : null,
            h('CloudEmpty'),
            h('a-button', { class: 'detail-workspace__back', onClick: () => emit('back') }),
          ])
        }
        if (props.embedded) {
          return h('div', slots.default?.())
        }
        return h('main', [
          slots.header?.(),
          props.tabs?.length
            ? h('Tabs', { activeKey: props.activeTab, options: props.tabs, onChange: key => emit('tabChange', String(key)) })
            : null,
          slots.default?.(),
          slots.overlays?.(),
        ])
      }
    },
  })
  return {
    '../hooks/useIotDeviceDetailView': {
      useIotDeviceDetailView(...args) {
        const session = useIotDeviceDetailView(...args)
        if (!vue.isReactive(session)) return session
        return Object.fromEntries(Object.entries(session).map(([key, value]) => [
          key, typeof value === 'function' || key === 'ready' ? value : vue.toRef(session, key),
        ]))
      },
    },
    '../agent/useDeviceDetailAgent': { useDeviceDetailAgent },
    '../../../../deviceDetailConnection': { provideDeviceConnectionObservation() {} },
    '@device-manager-ui/visDashboard/DeviceDetail/hooks/context': { useDeviceDetailScope: () => ref('device') },
    '@jetlinks-web-core/components/DocumentHelp': shell('Help'),
    '@jetlinks-web-core/components/SlantedTabs': shell('Tabs'),
    '@jetlinks-web-core/components': {
      DetailWorkspace: DetailWorkspaceStub,
      DetailWorkspaceSkeleton: shell('DetailWorkspaceSkeleton'),
      DetailActionMenu: shell('DetailActionMenu'),
      useRegisterDetailLeaveGuard(fn) {
        const ctx = vue.inject(LEAVE_KEY, null)
        if (!ctx) return () => {}
        const off = ctx.register(fn)
        if (vue.getCurrentScope()) vue.onScopeDispose(off)
        return off
      },
    },
  }
}
