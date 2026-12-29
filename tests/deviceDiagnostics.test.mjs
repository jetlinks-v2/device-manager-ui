import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'

const source = readFileSync(new URL('../views/device/Instance/Detail/DeviceDocument/deviceDiagnostics.ts', import.meta.url), 'utf8')
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText
const { diagnosticQuestion, diagnosticReply, diagnosticTopic, searchDiagnosticGuide } = await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)

const snapshot = { kind: 'alarm', deviceId: 'gateway-1', title: '磁盘 I/O 持续压力' }

test('device snapshots select an appropriate checklist without inventing a type for unknown calls', () => {
  assert.equal(diagnosticTopic(snapshot), 'storage')
  assert.equal(diagnosticTopic({ ...snapshot, title: 'e-22', detail: '重连超时' }), 'connection')
  assert.equal(diagnosticTopic({ ...snapshot, title: '设备属性上报缺数' }), 'reporting')
  assert.equal(diagnosticTopic({ ...snapshot, title: 'CPU 负载高' }), 'resource')
  assert.equal(diagnosticTopic({ ...snapshot, title: 'e-22' }), 'general')
})

test('follow-up recovery checks stay on the original topic and keep a matching reference', () => {
  const key = k => k
  const first = diagnosticReply(snapshot, '先查什么？', key)
  const recovery = diagnosticReply(snapshot, '怎么确认恢复？', key, true)
  assert.match(first.answer, /storage\.first$/)
  assert.match(recovery.answer, /storage\.verify$/)
  assert.deepEqual(recovery.reference, first.reference)
})

const metricSource = readFileSync(new URL('../views/device/metrics/metricDiagnostics.ts', import.meta.url), 'utf8')
const metricCode = ts.transpileModule(metricSource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
const { metricDiagnosticSnapshot } = await import(`data:text/javascript;base64,${Buffer.from(metricCode).toString('base64')}`)

test('metric diagnostics do not require an abnormal classification and never use another device’s result', () => {
  const device = { ownerType: 'device', ownerId: 'gateway-1', label: 'Gateway' }
  const result = { reference: { targetType: 'device', targetId: 'gateway-1', outputId: 'healthScore' }, name: 'Health', outputName: 'Score', value: '0 points', time: 12 }
  const captured = metricDiagnosticSnapshot(device, result, 'Metric', 'prod-1')
  assert.equal(captured.value, '0 points')
  assert.equal(captured.productId, 'prod-1')
  assert.equal(captured.time, 12)
  assert.equal(diagnosticReply(captured, 'What should I check?', key => key).answer, 'DeviceDiagnostics.topic.resource.metricFirst')
  const noReading = metricDiagnosticSnapshot(device, { ...result, value: undefined }, 'Metric')
  assert.equal(diagnosticReply(noReading, 'What should I check?', key => key).answer, 'DeviceDiagnostics.metricNoReading')
  assert.equal(metricDiagnosticSnapshot(device, { ...result, reference: { ...result.reference, targetId: 'other-device' } }, 'Metric'), undefined)
  assert.equal(metricDiagnosticSnapshot(device, { ...result, sample: { thingId: 'other-device' } }, 'Metric'), undefined)
  assert.equal(metricDiagnosticSnapshot({ ...device, ownerType: 'product' }, result, 'Metric'), undefined)
})

test('metric shortcuts keep three ordered sibling outputs and use each output’s own reading', () => {
  const device = { ownerType: 'device', ownerId: 'gateway-1' }
  const reference = { configId: 'config-1', targetType: 'device', targetId: device.ownerId, outputId: 'score' }
  const output = (id, value, overrides = {}) => ({
    reference: { ...reference, outputId: id, ...overrides },
    name: 'Health', outputName: id, value,
  })
  const captured = metricDiagnosticSnapshot(device, {
    ...output('score', '90'),
    relatedOutputs: [
      output('score', '90'), output('health', 'Good'), output('duration', '0 min'),
      output('duration', '0 min'), output('other-device', '1', { targetId: 'gateway-2' }),
      output('other-config', '2', { configId: 'config-2' }), output('state'), output('fourth', '9'),
    ],
  }, 'Metric')
  const translate = (key, values) => ({ key, ...values })
  assert.equal(captured.value, '90')
  assert.deepEqual(captured.relatedOutputs.map(item => item.id), ['health', 'duration', 'state'])
  assert.deepEqual(diagnosticQuestion(captured.relatedOutputs[1].snapshot, translate), {
    key: 'DeviceDiagnostics.metricValueQuestion', title: 'Health · duration', value: '0 min',
  })
  assert.equal(diagnosticQuestion(captured.relatedOutputs[2].snapshot, translate).key, 'DeviceDiagnostics.metricQuestion')
})

test('the diagnostic demo is enabled in production builds unless explicitly disabled', () => {
  const source = readFileSync(new URL('../views/device/Instance/Detail/DeviceDocument/useDeviceDocuments.ts', import.meta.url), 'utf8')
  const expression = source.match(/^export const knowledgePreviewEnabled = (.+)$/m)?.[1]
  assert.ok(expression)
  const enabled = env => Function('env', `return ${expression.replaceAll('import.meta.env', 'env')}`)(env)
  assert.equal(enabled({ DEV: false }), true)
  assert.equal(enabled({ DEV: false, VITE_DEVICE_KNOWLEDGE_PREVIEW: 'false' }), false)
})

test('diagnostics reuses the global drawer with an isolated local transcript', () => {
  const load = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const drawer = load('../../../jetlinks-web-core/src/layout/components/AiChat/AiChatDrawer.vue')
  const agent = load('../../jetlinks-ai-agent-ui/components/AgentConversation/index.vue')
  const access = load('../../jetlinks-ai-agent-ui/components/AgentAccessConversation/index.vue')
  const content = load('../views/device/Instance/Detail/DeviceDocument/DeviceDiagnosticsConversation.vue')
  assert.match(drawer, /v-if="localChat && conversationComponent"/)
  assert.match(drawer, /v-show="!localChat"/)
  assert.match(drawer, /:visible="generalOpen"/)
  assert.match(content, /:is="conversationComponent"[\s\S]*?:local-conversation="conversation"/)
  assert.doesNotMatch(content, /Teleport|a-textarea|fetch\(/)
  assert.match(agent, /const connectSession[\s\S]*?if \(props.localConversation\) return;/)
  assert.match(agent, /props.localConversation.send\(requestPayload.content\)/)
  assert.match(access, /if \(props.localConversation\) return;[\s\S]*?await loadHistorySessions/)
})

test('diagnostic full-text search only returns matching guide sections and ignores empty terms', () => {
  const copy = { 'DeviceDiagnostics.guide': 'General checklist', 'DeviceDiagnostics.topic.storage.section': '磁盘 I/O', 'DeviceDiagnostics.topic.storage.excerpt': '核对磁盘空间和读写队列。' }
  const t = key => copy[key] ?? ''
  assert.deepEqual(searchDiagnosticGuide('  i/o ', t), [{ topic: 'storage', title: 'General checklist', section: '磁盘 I/O', excerpt: '核对磁盘空间和读写队列。' }])
  assert.equal(searchDiagnosticGuide('磁盘空间', t).length, 1)
  assert.deepEqual(searchDiagnosticGuide(' ', t), [])
  assert.deepEqual(searchDiagnosticGuide('does-not-exist', t), [])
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

test('document browsing reuses the visible document list without full-text requests', () => {
  const load = path => readFileSync(new URL(path, import.meta.url), 'utf8')
  const base = '../views/device/Instance/Detail/DeviceDocument/'
  const workspace = load(`${base}DocumentWorkspace.vue`)
  const browse = load(`${base}DocumentBrowseList.vue`)
  const hook = load(`${base}useDeviceDocuments.ts`)
  const api = load('../api/deviceDocuments.ts')
  assert.match(workspace, /<DocumentBrowseList[\s\S]*?:documents="documents"/)
  assert.match(browse, /v-for="document in documents"/)
  assert.match(browse, /:href="documentFileUrl\(document\)"/)
  assert.match(browse, /<DocumentFileActions :document="document" download-only/)
  assert.match(hook, /withInheritance\(target.value, listBoundDocuments\)/)
  assert.match(api, /\/_query/)
  assert.doesNotMatch(`${workspace}\n${browse}\n${hook}\n${api}`, /\/_search|searchBoundDocuments|<mark>/)
})
