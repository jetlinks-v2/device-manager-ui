import { fileURLToPath } from 'node:url'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, writeFile, rm } from 'node:fs/promises'
import { build } from 'esbuild'
import { parse, compileScript, compileTemplate } from 'vue/compiler-sfc'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import AntDesign from 'ant-design-vue'

const source = new URL('../views/link/plugin/Save.vue', import.meta.url)
const { descriptor } = parse(await readFile(source, 'utf8'), { filename: fileURLToPath(source) })
const script = compileScript(descriptor, { id: 'plugin-save', genDefaultAs: '__sfc__' })
const template = compileTemplate({ source: descriptor.template.content, filename: fileURLToPath(source),
  id: 'plugin-save', compilerOptions: { bindingMetadata: script.bindings } })
assert.deepEqual(template.errors, [])
const temporary = new URL(`../.plugin-save-test-${process.pid}.mjs`, import.meta.url)
const result = await build({ stdin: {
  contents: `${script.content}\n${template.code}\n__sfc__.render = render; export default __sfc__`,
  loader: 'ts', resolveDir: fileURLToPath(new URL('../views/link/plugin/', import.meta.url)),
}, bundle: true, write: false, platform: 'node', format: 'esm', external: ['vue'], plugins: [{
  name: 'ui-boundaries', setup(api) {
    api.onResolve({ filter: /vue-i18n|@jetlinks-web-core|components\/Form\/rules$|api\/link\/plugin$|hooks\/usePermission$|^\.\/util$|\.vue$/ },
      args => ({ path: args.path, namespace: 'ui' }))
    api.onLoad({ filter: /.*/, namespace: 'ui' }, args => ({ contents:
      args.path === 'vue-i18n' ? `const labels = {
        'plugin.provider.jar': '本地上传', 'plugin.provider.marketplace': '能力市场'
      }; export const useI18n = () => ({t: (key, fallback) => labels[key] || fallback || key})`
      : args.path.endsWith('/rules') ? 'export const ID_Rule=[], Max_Length_64=[], Max_Length_200=[], RequiredStringFn=()=>({})'
      : args.path.endsWith('/plugin') ? 'export const add=async()=>({success:true}), update=add, detail=async()=>({success:true,result:{}}), vailIdFn=add, getProviders=add'
      : args.path.endsWith('/usePermission') ? 'export const usePluginPermission=()=>"link/plugin"'
      : args.path.endsWith('/store') ? 'export const useAuthStore=()=>({hasPermission:()=>true})'
      : args.path === './util' ? 'export const getPluginTypeLabel=type=>type'
      : args.path.endsWith('/comm') ? 'export const onlyMessage=()=>{}'
      : args.path.endsWith('/hooks') ? 'export const useTabSaveSuccessBack=()=>({onBack(){}})'
      : args.path.endsWith('/components') ? 'export const I18nTextField={render:()=>null}'
      : args.path.endsWith('UploadFile.vue') ? 'import {h} from "vue";export default {render:()=>h("div",{"data-upload":"true"})}'
      : 'export default {render:()=>null}' }))
  },
}] })
let Save
try {
  await writeFile(temporary, result.outputFiles[0].text)
  Save = (await import(temporary.href)).default
} finally {
  await rm(temporary, { force: true })
}

async function render(data = {}, beforeRender = () => {}) {
  let state
  const app = createSSRApp({ ...Save, setup(props, context) {
    state = Save.setup(props, context)
    beforeRender(state)
    return state
  } }, { data })
  const slotContainer = { setup: (_, { slots }) => () => h('div', slots.default?.()) }
  app.component('AModal', slotContainer)
  app.component('AAlert', slotContainer)
  app.component('ASpin', slotContainer)
  app.component('AForm', slotContainer)
  app.component('AFormItem', slotContainer)
  app.component('ATooltip', slotContainer)
  app.component('AInput', { render: () => h('input') })
  app.component('AButton', { setup: (_, { slots }) => () => h('button', slots.default?.()) })
  app.component('AIcon', { render: () => h('i') })
  app.component('ARadioGroup', AntDesign.Radio.Group)
  app.component('ARadioButton', AntDesign.Radio.Button)
  return { html: await renderToString(app), state }
}

test('editing shows only the saved source as text, including a historical provider', async () => {
  for (const provider of ['jar', 'legacy-provider']) {
    const { html, state } = await render({ id: 'driver', provider, version: '1.0', configuration: { location: 'old.jar' } })
    assert.ok(html.includes(provider === 'jar' ? '本地上传' : provider))
    assert.equal(html.includes('能力市场'), false)
    assert.equal(html.includes('role="button"'), false)
    assert.equal(html.includes('type="radio"'), false)
    state.onProviderItemClick('marketplace')
    assert.equal(state.modelRef.provider, provider)
    assert.equal(state.modelRef.configuration.location, 'old.jar')
  }
})

test('editing a marketplace driver retains the upgrade action and package details', async () => {
  const { html, state } = await render({ id: 'driver', provider: 'marketplace',
    configuration: { pkgId: 'package-id', pkgName: 'Installed package', pkgVersion: '2.0' } })
  assert.ok(html.includes('能力市场'))
  assert.ok(html.includes('Installed package'))
  assert.ok(html.includes('从能力市场升级'))
  assert.equal(html.includes('本地上传'), false)
  assert.equal(html.includes('type="radio"'), false)
  await state.openMarketplaceInstall()
  assert.equal(state.marketplaceInstallVisible.value, true)
  assert.equal(state.installPayload.value.id, 'driver')
})

test('creation uses standard radios and changing source clears only package-specific fields', async () => {
  const { html, state } = await render({ name: 'Custom name', description: 'Custom description',
    version: '1.0', filename: 'old.jar', type: 'data_collector',
    configuration: { location: 'old.jar', pkgId: 'old', pkgName: 'Old package', pkgVersion: '1.0', retained: true } })
  assert.equal((html.match(/type="radio"/g) || []).length, 2)
  assert.ok(html.includes('本地上传'))
  assert.ok(html.includes('能力市场'))
  state.onProviderItemClick('marketplace')
  assert.equal(state.modelRef.provider, 'marketplace')
  assert.equal(state.modelRef.version, undefined)
  assert.equal(state.modelRef.filename, undefined)
  assert.equal(state.modelRef.type, undefined)
  assert.deepEqual(state.modelRef.configuration, { retained: true })
  assert.equal(state.modelRef.name, 'Custom name')
  assert.equal(state.modelRef.description, 'Custom description')
})

test('saving or uploading disables source radios and rejects a source change', async () => {
  for (const busy of ['loading', 'uploading']) {
    const { html, state } = await render({ version: '1.0', configuration: { location: 'old.jar' } }, state => {
      state[busy].value = true
    })
    assert.equal((html.match(/type="radio"[^>]*disabled/g) || []).length, 2)
    state.onProviderItemClick('marketplace')
    assert.equal(state.modelRef.provider, 'jar')
    assert.equal(state.modelRef.version, '1.0')
    assert.equal(state.modelRef.configuration.location, 'old.jar')
  }
})

test('handleSave locks loading before async validation resolves and prevents duplicate submits', async () => {
  const { state } = await render({ name: 'Demo', version: '1.0', configuration: { location: 'demo.jar' } })
  let resolveValidate
  let validateCount = 0
  state.formRef.value = {
    validate: () => {
      validateCount += 1
      return new Promise(resolve => { resolveValidate = resolve })
    },
  }
  const first = state.handleSave()
  assert.equal(state.loading.value, true)
  const second = state.handleSave()
  assert.equal(validateCount, 1)
  resolveValidate({ name: 'Demo', description: '' })
  await Promise.all([first, second])
  assert.equal(state.loading.value, false)
})

test('creation with marketplace provider uses modal footer okText without rendering a duplicate inline primary button', async () => {
  const { html, state } = await render({ provider: 'marketplace' })
  assert.equal(state.modalOkText.value, '从能力市场安装插件包')
  assert.equal(html.includes('marketplace-open-btn'), false)
})
