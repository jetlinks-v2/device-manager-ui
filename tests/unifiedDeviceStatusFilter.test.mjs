import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import test from 'node:test'
import ts from 'typescript'
import { computed, reactive, ref } from 'vue'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const require = createRequire(import.meta.url)
const { parse, compileScript, compileTemplate, compileStyleAsync } = require('vue/compiler-sfc')
const page = await readFile(new URL('../views/device/list/unified/index.vue', import.meta.url), 'utf8')
const list = await readFile(new URL('../views/device/list/unified/useUnifiedDeviceList.ts', import.meta.url), 'utf8')
const workspace = await readFile(new URL('../views/device/list/unified/useUnifiedDeviceWorkspace.ts', import.meta.url), 'utf8')

test('统一设备列表脚本、模板和 scoped Less 可编译', async () => {
  const filename = 'unified/index.vue'
  const id = 'data-v-unified-status-filter'
  const { descriptor, errors } = parse(page, { filename })
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id })
  const template = compileTemplate({ source: descriptor.template.content, filename, id, scoped: true, compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
  const [style] = descriptor.styles
  assert.ok(style.scoped)
  const css = await compileStyleAsync({ source: style.content, filename, id, scoped: style.scoped, preprocessLang: style.lang })
  assert.deepEqual(css.errors, [])
  assert.doesNotMatch(css.code, /\.ant-segmented-thumb/)
  assert.match(css.code, /\.unified-device-list\[[^\]]+\]\s*\{[^}]*padding:\s*18px 24px 16px/)
  assert.match(css.code, /@container\s*\(max-width:\s*768px\)\s*\{[^}]*padding:\s*12px 16px/)
  assert.match(css.code, /\.unified-device-list__result-region\.is-split[^{]*\{[^}]*padding-inline-start:\s*24px/)
  assert.match(css.code, /\.responsive-toolbar\.is-undocked\s*\{[^}]*--responsive-toolbar-undocked-padding:\s*0 0 12px/)
  assert.match(css.code, /:not\(\.is-stacked\) \.responsive-toolbar__search\s*\{[^}]*max-width:\s*440px/)
})

test('设备结果的头部和底栏对齐视口，移动端全选行不绘制横线', async () => {
  const filename = 'UnifiedDeviceResults.vue'
  const source = await readFile(new URL('../views/device/list/unified/' + filename, import.meta.url), 'utf8')
  const [style] = parse(source, { filename }).descriptor.styles
  const css = await compileStyleAsync({ source: style.content, filename, id: 'data-v-results', scoped: style.scoped, preprocessLang: style.lang })
  assert.deepEqual(css.errors, [])
  assert.match(css.code, /--splitter-pane-header-padding:\s*0 0 12px 0;/)
  assert.match(css.code, /--splitter-pane-footer-padding:\s*12px 0 0 0;/)
  assert.doesNotMatch(css.code, /\.device-results__select-loaded[^{]*\{[^}]*border-bottom/)
  assert.match(source, /:custom-header-row="[^"]*height: headerHeight \+ 'px'/)
  assert.match(source, /class="device-results__select-loaded" :style="\{ height: headerHeight \+ 'px' \}"/)
  // Tooltip 包装 PermissionButton 时，实际 button 不继承结果组件的 scoped 属性。
  assert.match(css.code, /\.device-results__state-summary\[data-v-results\] \.device-results__state-trigger\.ant-btn\s*\{[^}]*max-width:\s*100%/)
  assert.match(css.code, /\.device-results__state-tag > span\[data-v-results\][^{]*\{[^}]*text-overflow:\s*ellipsis/)
  assert.match(css.code, /\.device-results__card-actions\[data-v-results\] \.table-actions \.ant-btn[^{]*\{[^}]*height:\s*44px/)
})

test('状态分段控件使用受控值、插槽和重复激活事件', () => {
  const segmented = page.match(/<a-segmented\b[^>]*>[\s\S]*?<\/a-segmented>/)?.[0]
  assert.ok(segmented)
  for (const binding of [
    'class="unified-device-list__statuses"', ':value="status"', ':options="statusOptions"',
    ':aria-label="t(\'IotDeviceList.filter.status\')"', '#label="{ payload }"',
    '@change="changeStatus(String($event))"', '@click="handleStatusSegmentedClick"', '@keydown="handleStatusSegmentedKeydown"',
  ]) assert.ok(segmented.includes(binding), binding)
  assert.match(list, /status: value === status\.value \? undefined : value/)
})

// 仅执行两个 composable 中与筛选相关的声明，避免启动页面请求和监听器。
function loadBindings(source, hook, names, dependencies) {
  const file = ts.createSourceFile(hook + '.ts', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  const setup = file.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === hook)
  const bindings = setup.body.statements.filter(node => (
    ts.isVariableStatement(node) && node.declarationList.declarations.some(declaration => names.includes(declaration.name.getText(file)))
  ) || (ts.isFunctionDeclaration(node) && names.includes(node.name?.text)))
  assert.equal(bindings.length, names.length)
  const code = ts.transpileModule(bindings.map(node => node.getText(file)).join('\n'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText
  return new Function(...Object.keys(dependencies), code + '\nreturn { ' + names.join(', ') + ' }')(...Object.values(dependencies))
}

function createFilter() {
  const query = { scopeType: 'area', type: 'gateway', scopeId: 'area-1', q: 'encoded-condition' }
  const route = reactive({ query: { ...query } })
  const changes = []
  const router = { replace: ({ query }) => { changes.push(query.status); route.query = query; return Promise.resolve() } }
  const modules = runtimeModules()
  const { status, changeStatus } = loadBindings(list, 'useUnifiedDeviceList', ['status', 'changeStatus'], {
    computed, route, router, stateSelection: ref({}), filterFields: ref([]),
    decodeConditionFilterQuery: q => [{ column: 'name', value: q }],
    encodeConditionFilterQuery: terms => terms[0]?.value,
    splitDeviceListStatus: modules.load('deviceListStatusFilter.ts').splitDeviceListStatus,
    expandStateDurationTerms: modules.load('views/device/list/hooks/latestStateDuration.ts').expandStateDurationTerms,
  })
  return { query, route, changes, status, changeStatus }
}

test('仅展示三种状态，文案通过 payload 传递以保留 #label 插槽', () => {
  const statusCountsLoading = ref(true)
  const { statusOptions } = loadBindings(workspace, 'useUnifiedDeviceWorkspace', ['statusTones', 'statusOptions'], {
    computed, t: key => key, statusCounts: ref({ online: 2, offline: 1, disabled: 0 }), list: { statusCountsLoading },
  })
  assert.deepEqual(statusOptions.value.map(option => option.value), ['online', 'offline', 'disabled'])
  for (const [i, option] of statusOptions.value.entries()) {
    assert.equal(Object.hasOwn(option, 'label'), false)
    assert.equal(option.title, 'UnifiedDeviceList.' + option.value)
    assert.deepEqual(option.payload, { label: option.title, tone: ['success', 'error', 'default'][i], count: 2 - i, loading: true })
  }
  statusCountsLoading.value = false
  assert.ok(statusOptions.value.every(option => !option.payload.loading))
})

function createInteraction() {
  const filter = createFilter()
  filter.route.query.status = 'online'
  class Element {
    closest(selector) { return selector === '.ant-segmented-item' ? this : null }
    querySelector(selector) { return selector === 'input.ant-segmented-item-input' ? input : null }
  }
  class HTMLInputElement extends Element { checked = false }
  const input = new HTMLInputElement()
  const handlers = loadBindings(workspace, 'useUnifiedDeviceWorkspace', ['handleStatusSegmentedClick', 'handleStatusSegmentedKeydown'], {
    Element, HTMLInputElement, status: filter.status, changeStatus: filter.changeStatus,
  })
  return { ...filter, ...handlers, input, label: new Element() }
}

test('切换时标签和转发的 input 点击都交给原生 change，重复点击才清除', () => {
  const { status, changes, changeStatus, handleStatusSegmentedClick, input, label } = createInteraction()
  let prevented = 0
  const click = target => handleStatusSegmentedClick({ target, preventDefault: () => prevented++ })
  click(label)
  input.checked = true
  click(input)
  assert.deepEqual(changes, [])
  assert.equal(prevented, 0)
  changeStatus('offline')
  assert.equal(status.value, 'offline')
  click(label)
  assert.equal(prevented, 1)
  assert.equal(status.value, 'all')
  assert.deepEqual(changes, ['offline', undefined])
})

test('仅在选中的单选框上按空格或回车清除状态', () => {
  for (const key of [' ', 'Enter']) {
    const { status, changes, handleStatusSegmentedKeydown, input } = createInteraction()
    let prevented = 0
    const press = key => handleStatusSegmentedKeydown({ target: input, key, preventDefault: () => prevented++ })
    press(key)
    input.checked = true
    press('Tab')
    assert.deepEqual(changes, [])
    press(key)
    assert.equal(prevented, 1)
    assert.equal(status.value, 'all')
    assert.deepEqual(changes, [undefined])
  }
})

test('无路由状态时不选中，切换与取消保留其他条件，并支持恢复已有状态', () => {
  const { status, changeStatus, query, route } = createFilter()

  assert.equal(status.value, 'all')
  assert.equal(['online', 'offline', 'disabled'].includes(status.value), false)
  changeStatus('online')
  assert.equal(status.value, 'online')
  assert.deepEqual(route.query, { ...query, status: 'online' })
  changeStatus('offline')
  assert.equal(status.value, 'offline')
  changeStatus('offline')
  assert.equal(status.value, 'all')
  assert.deepEqual(route.query, { ...query, status: undefined })
  route.query = { ...query, status: 'disabled' }
  assert.equal(status.value, 'disabled')
  changeStatus('disabled')
  assert.equal(status.value, 'all')
})

test('右侧工具栏与列表头不再重复渲染范围标题，收起侧栏时仅按需挂载展开按钮插槽', () => {
  assert.doesNotMatch(page, /unified-device-list__scope-title|unified-device-list__range-summary|\bscopeTitle\b/)
  assert.match(page, /<template v-if="scopePanel\?\.collapsed" #context>/)
  assert.match(page, /<PanelCollapseButton :collapsed="true" :aria-controls="scopePanel\?\.startId" @toggle="scopePanel\?\.toggle\(\)" \/>/)
})

test('设备名称默认使用正文色且悬停切换为主题色，状态列复用无边框胶囊 StatusTag', async () => {
  const results = await readFile(new URL('../views/device/list/unified/UnifiedDeviceResults.vue', import.meta.url), 'utf8')
  const filename = 'unified/UnifiedDeviceResults.vue'
  const id = 'data-v-unified-results-name'
  const { descriptor, errors } = parse(results, { filename })
  assert.deepEqual(errors, [])
  const script = compileScript(descriptor, { id })
  const template = compileTemplate({ source: descriptor.template.content, filename, id, scoped: true, compilerOptions: { bindingMetadata: script.bindings } })
  assert.deepEqual(template.errors, [])
  const [style] = descriptor.styles
  assert.ok(style.scoped)
  const css = await compileStyleAsync({ source: style.content, filename, id, scoped: style.scoped, preprocessLang: style.lang })
  assert.deepEqual(css.errors, [])
  assert.match(css.code, /\.device-results__name\.ant-btn\.ant-btn-link\[data-v-unified-results-name\]\s*\{[^}]*color:\s*var\(--jet-theme-text\);/)
  assert.match(css.code, /\.device-results__name\.ant-btn\.ant-btn-link\[data-v-unified-results-name\]:not\(:disabled\):is\(:hover,\s*:focus-visible\)\s*\{[^}]*color:\s*var\(--primary-color,\s*var\(--jet-theme-primary\)\);/)
  assert.doesNotMatch(results, /<a-badge\b/)
  assert.equal((results.match(/<StatusTag\b[^>]*:bordered="false"/g) || []).length, 1)
  assert.match(results, /:has-permission="model.stateAction.allowed"/)
  assert.match(results, /row\.connectionStatus === 'disabled'\s*\?\s*'disabled'/)
})
