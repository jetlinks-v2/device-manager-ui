import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

import * as vue from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const base = 'views/device/Instance/Detail/DeviceDocument/'
const loadSource = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const loadPure = async path => {
  const { outputText } = ts.transpileModule(loadSource(path), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } })
  return import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`)
}
const { diagnosticQuestion } = await loadPure(`${base}deviceDiagnostics.ts`)
const { metricDiagnosticSnapshot } = await loadPure('views/device/metrics/metricDiagnostics.ts')

test('diagnostic prefill preserves zero and does not borrow other-device or product readings', () => {
  const owner = { ownerType: 'device', ownerId: 'd1' }
  const result = { reference: { targetType: 'device', targetId: 'd1', outputId: 'temperature' }, outputName: 'Temperature', value: '0 °C', time: 12 }
  const snapshot = metricDiagnosticSnapshot(owner, result, 'Metric')
  const translate = (key, values) => ({ key, ...values })
  assert.deepEqual(diagnosticQuestion(snapshot, translate), { key: 'DeviceDiagnostics.metricValueQuestion', title: 'Temperature', value: '0 °C' })
  assert.equal(diagnosticQuestion({ ...snapshot, value: undefined }, translate).key, 'DeviceDiagnostics.metricQuestion')
  assert.equal(metricDiagnosticSnapshot(owner, { ...result, sample: { thingId: 'other' } }, 'Metric'), undefined)
  assert.equal(metricDiagnosticSnapshot({ ...owner, ownerType: 'product' }, result, 'Metric'), undefined)
})

const metricSnapshot = { kind: 'metric', deviceId: 'd1', title: 'Temperature', value: '20 °C' }
const detailPath = '/resources/devices/list/Detail/d1'
const target = { clientId: 'deviceDetailChat', subjectType: 'device', subjectId: 'd1', scopeKey: 'project-a' }
const ready = { activeClientId: 'deviceDetailChat', pendingClientId: '', showAiButton: true, agentList: [{ agentId: 'device-agent' }],
  parameters: { subjectType: 'device', subjectId: 'd1', projectId: 'project-a' } }

async function diagnosticHarness(path, state = {}) {
  const page = { render: () => null }
  const router = createRouter({ history: createMemoryHistory(), routes: [
    { path: '/metrics/:id', component: page },
    { path: '/resources/devices/list/Detail/:id', component: page, meta: { pageAgentClientId: 'deviceDetailChat' } },
    { path: '/device/Instance/detail/:id', component: page, meta: { pageAgentClientId: 'deviceDetailChat' } },
  ] })
  await router.push(path)
  const navigation = [], messages = [], opened = []
  router.afterEach(to => navigation.push(to.fullPath))
  const ai = vue.reactive({ pendingClientId: '', activeClientId: '', parameters: {}, showAiButton: false, agentList: [],
    setDrawer: open => opened.push(open), ...state })
  const storage = new Map()
  const sessionStorage = { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value), removeItem: key => storage.delete(key) }
  const window = Object.assign(new EventTarget(), { sessionStorage, localStorage: sessionStorage })
  const handoffSource = readFileSync(new URL('../../../jetlinks-web-core/src/layout/components/AiChat/agentHandoff.ts', import.meta.url), 'utf8')
  const { outputText } = ts.transpileModule(handoffSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const handoff = {}
  new Function('exports', 'window', outputText)(handoff, window)
  const modules = runtimeModules({
    'vue-router': { useRouter: () => router },
    '@jetlinks-web-core/utils/comm': { onlyMessage: (...args) => messages.push(args) },
    '@jetlinks-web-core/store/ai': { useAIStore: () => ai },
    '../../../list/agent/useDeviceDetailAgent': { DEVICE_DETAIL_AGENT_CLIENT_ID: 'deviceDetailChat', DEVICE_AGENT_SUBJECT_TYPE: 'device' },
    '@jetlinks-web-core/utils/project-runtime': { getProjectIdFromLocation: () => 'project-a' },
    '@jetlinks-web-core/layout/components/AiChat/agentHandoff': handoff,
  })
  const { open, canDiagnoseDevice } = modules.load(`${base}useDeviceDiagnosticsPanel.ts`).useDeviceDiagnosticsPanel()
  return { open, canDiagnoseDevice, router, ai, handoff, navigation, messages, opened }
}

test('metric diagnosis is available only for the current device with an authorized, ready deployment', async () => {
  const f = await diagnosticHarness(detailPath, { aiAgentSupported: true, pendingClientId: 'deviceDetailChat' })
  const visible = vue.computed(() => f.canDiagnoseDevice('d1'))
  assert.equal(visible.value, false, 'support or a pending query is not a usable deployment')
  f.ai.pendingClientId = ''
  assert.equal(visible.value, false, 'an empty result or failure leaves the action hidden')

  Object.assign(f.ai, ready, { agentList: [] })
  assert.equal(visible.value, false, 'stale client identity is not enough')
  f.ai.agentList = ready.agentList
  assert.equal(visible.value, true, 'no management-menu permission is needed')
  f.ai.parameters = { ...ready.parameters, subjectId: 'd2' }
  assert.equal(visible.value, false)
  f.ai.parameters = { ...ready.parameters, projectId: 'another-scope' }
  assert.equal(visible.value, false)
  f.ai.parameters = ready.parameters
  await f.router.push('/metrics/d1')
  assert.equal(visible.value, false, 'a retained assistant cannot expose actions outside its device page')
})

test('the device alarm card hides diagnosis until the matching assistant is available', async () => {
  const alarmPath = `${detailPath}?tab=alarm`
  const f = await diagnosticHarness(alarmPath, { pendingClientId: 'deviceDetailChat' })
  const { compileScript, parse } = await import('vue/compiler-sfc')
  const { renderToString } = await import('vue/server-renderer')
  const source = loadSource(`${base}DiagnosticsAction.vue`)
  const { descriptor } = parse(source, { filename: 'DiagnosticsAction.vue' })
  const { content } = compileScript(descriptor, { id: 'alarm-diagnosis', inlineTemplate: true })
  const { outputText } = ts.transpileModule(content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const exports = {}
  new Function('exports', 'require', outputText)(exports, id => {
    if (id === 'vue') return vue
    assert.equal(id, './useDeviceDiagnosticsPanel')
    return { useDeviceDiagnosticsPanel: () => f }
  })

  const snapshot = { kind: 'alarm', deviceId: 'd1', recordId: 'alarm-1', title: 'Offline' }
  let click
  async function render(deviceId = 'd1') {
    const app = vue.createSSRApp({ render: () => vue.h(exports.default, { snapshot: { ...snapshot, deviceId } }) })
    app.config.globalProperties.$t = key => key
    app.component('AIcon', () => null)
    app.component('j-permission-button', { props: ['hasPermission', 'onClick'], setup(props, { slots }) {
      assert.equal(props.hasPermission, true)
      click = props.onClick
      return () => vue.h('button', slots.default())
    } })
    return renderToString(app)
  }

  assert.doesNotMatch(await render(), /<button/)
  f.ai.pendingClientId = ''
  assert.doesNotMatch(await render(), /<button/)
  Object.assign(f.ai, ready)
  assert.doesNotMatch(await render('d2'), /<button/)
  assert.match(await render(), /<button\b[^>]*>DeviceDiagnostics\.action<\/button>/)
  click({ stopPropagation() {} })
  assert.deepEqual(f.opened, [true])
  assert.deepEqual(f.navigation, [])
  assert.equal(f.router.currentRoute.value.fullPath, alarmPath)
  assert.match(f.handoff.readAiAgentHandoff(target).prompt, /DeviceDiagnostics.alarmQuestion/)

  f.ai.showAiButton = false
  click({ stopPropagation() {} })
  assert.deepEqual(f.opened, [true], 'a stale click cannot open an unavailable assistant')
})

test('diagnosis on the current device opens the existing assistant without changing the route or sending a message', async () => {
  const path = '/device/Instance/detail/d1?tab=metrics'
  const f = await diagnosticHarness(path, ready)
  const key = f.handoff.resolveAiAgentConversationHandoffKey(target)
  await f.open(metricSnapshot)
  const record = f.handoff.readAiAgentHandoff(target)
  assert.equal(record.preserveDraft, true)
  assert.equal(record.autoOpen, false)
  assert.equal(record.target.handoffKey, key)
  assert.equal(record.prompt, 'DeviceDiagnostics.metricValueQuestion')
  assert.deepEqual(f.opened, [true])
  assert.deepEqual(f.navigation, [])
  assert.equal(f.router.currentRoute.value.fullPath, path)
})

test('diagnostic prefill is cleared when leaving or switching tabs on the device page', async () => {
  const path = '/device/Instance/detail/d1?tab=metrics'
  const f = await diagnosticHarness(path, ready)
  await f.open(metricSnapshot)
  assert.ok(f.handoff.readAiAgentHandoff(target))

  await f.router.push('/device/Instance/detail/d1?tab=alarm')
  assert.equal(f.handoff.readAiAgentHandoff(target), undefined)
  assert.deepEqual(f.opened, [true, false])

  await f.open(metricSnapshot)
  await f.router.push('/metrics/source-id')
  assert.equal(f.handoff.readAiAgentHandoff(target), undefined)
})

test('a pending deployment without subject parameters opens only after the current device assistant is ready', async () => {
  const f = await diagnosticHarness(detailPath, { pendingClientId: 'deviceDetailChat' })
  const opening = f.open(metricSnapshot)
  assert.deepEqual(f.opened, [])
  Object.assign(f.ai, ready)
  await opening
  assert.deepEqual(f.opened, [true])
  assert.deepEqual(f.navigation, [])
  assert.equal(f.handoff.readAiAgentHandoff(target).preserveDraft, true)
})

test('an unavailable or mismatched device assistant reports failure and removes its own draft', async () => {
  const f = await diagnosticHarness(detailPath, { pendingClientId: 'deviceDetailChat' })
  const opening = f.open(metricSnapshot)
  f.ai.pendingClientId = ''
  await opening
  assert.deepEqual(f.opened, [])
  assert.deepEqual(f.navigation, [])
  assert.deepEqual(f.messages, [['DeviceDiagnostics.unavailable', 'warning']])
  assert.equal(f.handoff.readAiAgentHandoff(target), undefined)

  Object.assign(f.ai, ready, { parameters: { ...ready.parameters, projectId: 'other-scope' } })
  await f.open(metricSnapshot)
  assert.deepEqual(f.opened, [])
  assert.equal(f.messages.length, 2)
})

test('diagnosis from another route binds the handoff to the destination assistant, not the source route ID', async () => {
  const f = await diagnosticHarness('/metrics/source-id')
  f.router.afterEach(() => Object.assign(f.ai, ready))
  await f.open(metricSnapshot)
  assert.deepEqual(f.navigation, [detailPath])
  assert.deepEqual(f.opened, [true])
  assert.deepEqual(f.messages, [])
  assert.equal(f.handoff.readAiAgentHandoff(target).preserveDraft, true)
  assert.equal(f.handoff.readAiAgentHandoff({ ...target, scopeKey: 'source-id' }), undefined)
})

test('leaving while a diagnosis waits cannot open the assistant for the previous route', async () => {
  const f = await diagnosticHarness(detailPath, { pendingClientId: 'deviceDetailChat' })
  const opening = f.open(metricSnapshot)
  await f.router.push('/metrics/another-device')
  Object.assign(f.ai, ready)
  await opening
  assert.deepEqual(f.opened, [])
  assert.deepEqual(f.messages, [])
  assert.equal(f.handoff.readAiAgentHandoff(target), undefined)
})

test('a navigation guard rejects the diagnostic handoff with feedback', async () => {
  const f = await diagnosticHarness('/metrics/source-id')
  f.router.beforeEach(() => false)
  await f.open(metricSnapshot)
  assert.equal(f.router.currentRoute.value.path, '/metrics/source-id')
  assert.deepEqual(f.opened, [])
  assert.deepEqual(f.messages, [['DeviceDiagnostics.unavailable', 'warning']])
  assert.equal(f.handoff.readAiAgentHandoff(target), undefined)
})

test('device knowledge tools can search by document and still read the returned published fragment', async t => {
  const searches = [], reads = []
  const signal = new AbortController().signal
  const fragment = {
    knowledge: { id: 'resource-1', name: 'MQTT离线排查', type: 'file', libraryId: 'device-docs' },
    snippet: '青栎三点对照法',
    expands: { indexVersion: 'version-1', chunkId: 'chunk-1', contentHash: 'fragment-hash' },
  }
  const modules = runtimeModules({
    'ant-design-vue': {},
    './knowledgeAgentReferences': { useKnowledgeReferences() {} },
    './useKnowledgeReferenceView': { useKnowledgeReferenceView: () => ({ panels: { resourcePreviewId: vue.ref(), feedback: vue.ref() } }) },
    '@jetlinks-web-core/layout/components/AiChat/clientToolApi': {
      defineClientTool: definition => definition,
      clientToolOutput: { recordSet: value => value, lookup: value => value, detail: value => value },
      clientToolResult: { success: (data, options) => ({ data, options }) },
    },
    '../../api': {
      async searchKnowledge(request, activeSignal) {
        searches.push([request, activeSignal])
        return { searchId: 'search-1', results: [fragment] }
      },
      async readCitation(locator, activeSignal) {
        reads.push([locator, activeSignal])
        return new Blob(['青栎三点对照法：接入配置、连接会话、业务数据。'])
      },
    },
  })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const { useKnowledgeAgentExtension } = modules.load('../jetlinks-knowledge-ui/views/intelligentSearch/useKnowledgeAgentExtension.ts')
  const params = { contextObject: { type: 'device', id: 'd1' }, libraryIds: ['device-docs'] }
  const grouped = scope.run(() => useKnowledgeAgentExtension(() => ({ ...params, resourcesOnly: true })))
  const unchanged = scope.run(() => useKnowledgeAgentExtension(() => params))
  const [search, read] = grouped.tools
  const query = { query: ' 青栎三点对照法 ' }
  const output = await search.execute(query, {}, { signal })
  await unchanged.tools[0].execute(query, {}, { signal })
  assert.deepEqual(searches, [true, false].map(resourcesOnly => [
    { limit: '10', resourcesOnly, text: '青栎三点对照法', params }, signal,
  ]))
  assert.equal(output.options.supportsAbsenceClaim, false)
  const [hit] = output.data.hits
  assert.equal(hit.reference, 'search-1-1')
  assert.equal(output.data.presentation.searchRequest.resourcesOnly, true)
  const evidence = await read.execute({ reference: hit.reference }, {}, { signal })
  assert.equal(evidence.citation, '[MQTT离线排查](search-1-1)')
  assert.match(evidence.content, /接入配置、连接会话、业务数据/)
  assert.deepEqual(reads, [[{
    resourceId: 'resource-1', indexVersion: 'version-1', chunkId: 'chunk-1', chunkContentHash: 'fragment-hash',
    chunkStart: undefined, chunkEnd: undefined, chunkType: undefined,
  }, signal]])
})

test('content search uses one fixed library and current object; stale results are discarded', async t => {
  const calls = []
  const modules = runtimeModules({
    './deviceDocumentKnowledge': {
      deviceDocumentLibraryId: 'device-docs', deviceDocumentResourcePreview: () => undefined,
      deviceDocumentSearch: () => (request, signal) => new Promise(resolve => calls.push({ request, signal, resolve })),
    },
  })
  const scope = vue.effectScope()
  t.after(() => scope.stop())
  const target = vue.ref({ kind: 'instance', id: 'd1', productId: 'not-client-supplied' })
  const state = scope.run(() => modules.load(`${base}useDeviceDocumentSearch.ts`).useDeviceDocumentSearch(target))
  await state.run('  ')
  assert.equal(calls.length, 0)
  const first = state.run(' wiring ')
  assert.deepEqual(calls[0].request.params, { libraryIds: ['device-docs'], contextObject: { type: 'device', id: 'd1' } })
  assert.equal(calls[0].request.text, 'wiring')
  assert.equal(calls[0].request.resourcesOnly, true)
  target.value = { kind: 'product', id: 'p1' }
  assert.equal(calls[0].signal.aborted, true)
  const second = state.run('protocol')
  assert.deepEqual(calls[1].request.params.contextObject, { type: 'product', id: 'p1' })
  calls[1].resolve({ results: [{ knowledge: { id: 'p1-result' } }] })
  await second
  calls[0].resolve({ results: [{ knowledge: { id: 'stale' } }] })
  await first
  assert.equal(state.results.value[0].knowledge.id, 'p1-result')
  state.clear()
  assert.equal(state.keyword.value, '')
  assert.deepEqual(state.results.value, [])
})

test('document list previews through the shared file URL and device metrics select the reading-first card', () => {
  const load = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const workspace = load('../views/device/Instance/Detail/DeviceDocument/DocumentWorkspace.vue')
  const entry = load('../views/device/metrics/DeviceMetricsTab.vue')
  const detail = load('../views/device/list/components/IotDeviceDetailView.vue')
  assert.match(workspace, /<a v-if="documentFileId\(record\)" :href="documentFileUrl\(record\)"/)
  assert.match(workspace, /<DocumentFileActions :document="record" download-only/)
  assert.match(detail, /:update-permission="embeddedDocumentUpdatePermission"/)
  assert.match(detail, /:delete-permission="embeddedDocumentDeletePermission"/)
  assert.match(entry, /cardPresentation: 'device-detail'/)
})

test('optional permission boolean props default to undefined at runtime so omitted callers fall back to auth', async () => {
  const { createRequire } = await import('node:module')
  const { compileScript, parse } = await import('vue/compiler-sfc')
  const { transformSync } = await import('esbuild')
  const vue = await import('vue')
  const { renderToString } = createRequire(import.meta.url)('vue/server-renderer')
  const compileProps = (relativePath, id) => {
    const source = readFileSync(new URL(relativePath, import.meta.url), 'utf8')
    const { descriptor } = parse(source)
    const script = compileScript(descriptor, { id })
    const match = script.content.match(/props:\s*(\{[\s\S]*?\n  \}),/)
    assert.ok(match, `compiled props block missing for ${id}`)
    const js = transformSync(`export const props = ${match[1]}`, { loader: 'ts', format: 'cjs' }).code
    const mod = { exports: {} }
    Function('module', 'exports', js)(mod, mod.exports)
    return mod.exports.props
  }
  const inspect = async (propsDef, rawProps, propNames) => {
    let seen
    const Comp = vue.defineComponent({
      props: propsDef,
      setup(props) {
        seen = Object.fromEntries(propNames.map(name => [name, props[name]]))
        return () => vue.h('div')
      },
    })
    await renderToString(vue.createSSRApp({ render: () => vue.h(Comp, rawProps) }))
    return seen
  }
  const docProps = compileProps('../views/device/Instance/Detail/DeviceDocument/DocumentWorkspace.vue', 'doc-ws')
  assert.deepEqual(await inspect(docProps, { target: { kind: 'instance', id: 'd1' } }, ['updatePermission', 'deletePermission']), {
    updatePermission: undefined,
    deletePermission: undefined,
  })
  assert.deepEqual(await inspect(docProps, { target: { kind: 'instance', id: 'd1' }, updatePermission: false, deletePermission: true }, ['updatePermission', 'deletePermission']), {
    updatePermission: false,
    deletePermission: true,
  })
  const metricProps = compileProps('../views/device/metrics/DeviceMetricsTab.vue', 'device-metrics')
  assert.deepEqual(await inspect(metricProps, { deviceId: 'd1' }, ['editable']), { editable: undefined })
  assert.deepEqual(await inspect(metricProps, { deviceId: 'd1', editable: false }, ['editable']), { editable: false })
  assert.deepEqual(await inspect(metricProps, { deviceId: 'd1', editable: true }, ['editable']), { editable: true })
})

test('document browsing uses a toolbar content search instead of duplicating the document list', () => {
  const load = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const base = '../views/device/Instance/Detail/DeviceDocument/'
  const workspace = load(`${base}DocumentWorkspace.vue`)
  const hook = load(`${base}useDeviceDocuments.ts`)
  const api = load('../api/deviceDocuments.ts')
  assert.match(workspace, /class="document-workspace__toolbar"[\s\S]*?v-else-if="searchAvailable"[\s\S]*?class="document-workspace__filter"/)
  assert.match(workspace, /class="document-content-results"/)
  assert.doesNotMatch(workspace, /<DocumentBrowseList/)
  assert.match(hook, /withInheritance\(target.value, listBoundDocuments\)/)
  assert.match(api, /\/_query/)
  assert.doesNotMatch(`${workspace}\n${hook}\n${api}`, /\/_search|searchBoundDocuments|<mark>/)
})


test('document status renders the backend enum label and does not translate a legacy status code', async () => {
  const { compileScript, parse } = await import('vue/compiler-sfc')
  const { renderToString } = await import('vue/server-renderer')
  const { descriptor } = parse(loadSource(`${base}DocumentKnowledgeStatus.vue`), { filename: 'DocumentKnowledgeStatus.vue' })
  const { content } = compileScript(descriptor, { id: 'device-document-status', inlineTemplate: true })
  const { outputText } = ts.transpileModule(content, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
  const exports = {}
  const documents = runtimeModules({ '@device-manager-ui/api/deviceDocuments': {}, '@jetlinks-web-core/api/comm': {} })
  new Function('exports', 'require', outputText)(exports, id => {
    if (id === 'vue') return vue
    if (id === './useDeviceDocuments') return documents.load(`${base}useDeviceDocuments.ts`)
    assert.equal(id, '@jetlinks-web-core/components/StatusTag/index.vue')
    return { default: { props: ['text', 'status'], setup: props => () => vue.h('span', { 'data-status': props.status }, props.text) } }
  })
  async function render(knowledgeStatus) {
    const app = vue.createSSRApp({ render: () => vue.h(exports.default, { document: { knowledgeStatus } }) })
    app.component('a-space', (_, { slots }) => vue.h('div', slots.default?.()))
    return renderToString(app)
  }
  assert.match(await render({ value: 'failed', text: 'Localized by the server' }), /data-status="error">Localized by the server/)
  assert.match(await render('failed'), /<span>—<\/span>/)
})
