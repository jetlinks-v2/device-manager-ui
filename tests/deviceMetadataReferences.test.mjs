import assert from 'node:assert/strict'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import * as vue from 'vue'
import { createComponentRenderer, flush } from '../../../jetlinks-web-core/tests/helpers/componentRuntime.mjs'
import { runtimeModules } from './helpers/runtimeModules.mjs'

const hook = 'views/device/Instance/Detail/useDeviceMetadataReferences.ts'
const utils = 'views/device/agentTools/deviceMetadata.ts'

test('引用的运行时闭包只需 Vue 和纯元数据实现，纯工具不导入宿主或运行时', async () => {
  const { metafile } = await build({
    entryPoints: [fileURLToPath(new URL('../' + hook, import.meta.url))],
    bundle: true, platform: 'node', format: 'esm', write: false, metafile: true,
    external: ['vue'], logLevel: 'silent',
  })
  const inputs = Object.entries(metafile.inputs)
  assert.equal(inputs.length, 2)
  assert.deepEqual(inputs.find(([path]) => path.endsWith(utils))[1].imports, [])
  const imports = inputs.find(([path]) => path.endsWith(hook))[1].imports
  assert.deepEqual(imports.filter(item => item.external).map(item => item.path), ['vue'])
  assert.ok(imports.some(item => !item.external && item.path.endsWith(utils)))
})

test('解析只接受对象或对象 JSON，保留原始字段、顺序、嵌套类型与展示上限', () => {
  const u = runtimeModules().load(utils)
  const model = { tags: [{ key: 't' }], properties: [{ id: 'x', extra: [0, false, null] }], events: null }
  for (const value of [undefined, null, '', '  ', '{', 'null', [], '[]', 1, 'true', '"text"']) {
    assert.deepEqual(u.parseJsonObject(value), {})
  }
  assert.equal(u.parseJsonObject(model), model)
  assert.deepEqual(u.parseJsonObject(JSON.stringify(model)), model)
  assert.deepEqual(u.metadataCounts(model), { properties: 1, functions: 0, events: 0, tags: 1 })
  assert.deepEqual(u.metadataSectionItems(model, 'all').map(item => item.__type), ['properties', 'tags'])
  assert.deepEqual(u.pickMetadataSections(model, 'properties', 1), { properties: model.properties })
  assert.equal(model.properties[0].__type, undefined)
  assert.equal(u.dataTypeText({ id: 'array', elementType: { type: 'object', properties: [
    { id: 's', valueType: { type: 'enum', elements: [{ text: '停', value: 0 }, { label: '否', value: false }] } },
  ] } }), 'array<object{s:enum(停:0, 否:false)}>')
  assert.equal(u.dataTypeText({ properties: Array.from({ length: 9 }, (_, id) => ({ id })) }).split(', ').length, 6)
  assert.equal(u.dataTypeText({ id: 'enum', elements: Array.from({ length: 11 }, (_, value) => ({ value })) }).split(', ').length, 8)
  assert.equal(u.propertyAccessText({ expands: { type: 'read,write' } }), 'read,write')
  assert.equal(u.propertyAccessText({ expands: { type: [] } }), '')
  assert.equal(u.propertyAccessText({ expands: { type: ['read', 'write'] } }), 'read/write')
})

test('旧模型分区中的空项不生成引用或搜索命中，JSON 采样、完整导出与计数仍基于原序', () => {
  const u = runtimeModules().load(utils)
  const item = { id: 'valid', valueType: { type: 'object', properties: [null, { id: 'x', valueType: 'int' }] } }
  const model = { properties: [null, false, [], item] }
  assert.deepEqual(u.metadataSectionItems(model, 'properties'), [item])
  assert.equal(u.metadataCounts(model).properties, 4)
  assert.deepEqual(u.pickMetadataSections(model, 'properties', 2), { properties: [null, false] })
  assert.deepEqual(u.pickMetadataSections(model, 'properties'), model)
  const matches = u.fuzzySearchMetadata(model, '', ['properties'], 1, key => key)
  assert.equal(matches[0].id, 'valid')
  assert.equal(matches[0].valueType, 'object{x:int}')
})

function mountReferences(t) {
  const { useDeviceMetadataReferences } = runtimeModules({ vue }).load(hook)
  const { renderer, root } = createComponentRenderer()
  const device = vue.ref(), locale = vue.ref('zh')
  const tFn = (key, args = []) => [locale.value, key.split('.').pop(), ...args].join('/')
  let provider, action
  const app = renderer.createApp({
    setup() {
      const session = useDeviceMetadataReferences({ device, t: tFn })
      return () => {
        provider = session.referenceProviders.value[0]
        action = session.composerAddActions.value[0]
        return vue.h('input', { value: provider.candidates.map(item => item.insertText).join(' ') })
      }
    },
  })
  app.mount(root)
  t.after(() => app.unmount())
  return { device, locale, get provider() { return provider }, get action() { return action } }
}

test('真实 Vue 挂载随语言、设备和物模型替换重算四类 @ 引用与添加操作', async t => {
  const f = mountReferences(t)
  assert.deepEqual(f.provider, {
    key: 'device-metadata', type: 'device-metadata', trigger: '@', marker: '@',
    label: 'zh/metadata', emptyText: 'zh/emptyMetadata', candidates: [],
  })
  assert.deepEqual(f.action, {
    key: 'device-detail-reference-metadata', icon: 'ProfileOutlined', category: 'page', categoryLabel: 'zh/page',
    label: 'zh/referenceMetadata', description: 'zh/referenceMetadataDesc',
    referenceTrigger: '@', referenceProviderKey: f.provider.key, visible: false,
  })
  f.device.value = { id: 'A', metadata: JSON.stringify({
    tags: [{ key: 'tag', dataType: 'string' }],
    properties: [{ id: 'p', name: '温度', dataType: 'float', expands: { type: ['read', 'write'] }, description: ' °C ' }],
    functions: [{ id: 'fn', name: 'fn', inputs: [{ key: 'a', name: '甲', dataType: 'long' }], output: { type: 'array', elementType: 'int' } }],
    events: [{ name: 'E', type: 'warn', properties: [{ id: 'level', valueType: 'int' }] }],
  }) }
  await flush()
  assert.equal(f.action.visible, true)
  assert.deepEqual(f.provider.candidates, [
    ['properties', 'p', '温度(p)', 'property', 'ProfileOutlined', 'float · read/write · °C'],
    ['functions', 'fn', 'fn', 'function', 'ThunderboltOutlined', 'zh/inputDescription/甲(a):long · zh/outputDescription/array<int>'],
    ['events', 'E', 'E', 'event', 'AlertOutlined', 'zh/eventTypeDescription/warn · zh/outputDescription/level:int'],
    ['tags', 'tag', 'tag', 'tag', 'TagsOutlined', 'string'],
  ].map(([category, id, label, kind, icon, description]) => ({
    type: 'device-metadata-' + category, category, categoryLabel: 'zh/' + category, value: category + ':' + id,
    label, insertText: 'zh/' + kind + 'Insert/' + label, icon, description,
  })))
  f.locale.value = 'ja'
  await flush()
  assert.equal(f.provider.candidates[0].insertText, 'ja/propertyInsert/温度(p)')
  f.device.value = { id: 'B', metadata: '{' }
  await flush()
  assert.equal(f.action.visible, false)
  assert.deepEqual(f.provider.candidates, [])
  f.device.value.metadata = { properties: [{ key: 'b' }] }
  await flush()
  assert.deepEqual(f.provider.candidates.map(item => item.value), ['properties:b'])
  f.device.value.metadata.properties[0].key = 'refreshed'
  await flush()
  assert.equal(f.provider.candidates[0].label, 'refreshed')
})

test('引用保留仅名称候选，数值 0 优先于旧 key，搜索只交付有效标识', async t => {
  const f = mountReferences(t)
  const metadata = { properties: [
    { name: '温度' }, { id: 0, key: 'old', name: '零' }, { id: ' ', key: ' temp2 ' }, { key: 0 },
  ] }
  f.device.value = { metadata }
  await flush()
  assert.deepEqual(f.provider.candidates.map(({ value, label }) => [value, label]), [
    ['properties:温度', '温度'], ['properties:0', '零(0)'], ['properties:temp2', 'temp2'],
  ])
  const u = runtimeModules().load(utils)
  const hits = u.fuzzySearchMetadata(metadata, '', ['properties'], 2, key => key)
  assert.deepEqual(hits.map(item => item.id), ['0', 'temp2'])
})

test('空标签先过滤，按分区原序截取 120 再去重，保留首项且不补第 121 项', async t => {
  const f = mountReferences(t)
  f.device.value = { metadata: {
    properties: [{}, { id: 'same', name: 'first' }, { id: 'same', name: 'second' }, ...Array.from({ length: 117 }, (_, i) => ({ id: 'p' + i }))],
    functions: [{ id: 'same' }, { id: 'overflow' }],
  } }
  await flush()
  assert.equal(f.provider.candidates.length, 119)
  assert.equal(f.provider.candidates[0].label, 'first(same)')
  assert.equal(f.provider.candidates.at(-1).value, 'functions:same')
})

test('会话输入框实际键入 @ 后可按名称过滤、鼠标插入，切设备时不显示旧候选', async t => {
  const { detailComponents } = await import('./helpers/detailComponents.mjs')
  const f = detailComponents(t, {
    '@jetlinks-web-core/router': {}, '@assistant-ui/vue': {}, '@jetlinks-web/utils': { randomString: () => 'test' },
    '@jetlinks-web-core/api/comm': {}, '@jetlinks-web-core/utils': { ConcurrencyControl: class {} },
    '@jetlinks-web-core/store': { useSystemStore: () => ({}) },
    '@jetlinks-web-core/layout/components/AiChat/generalAgentExtensions': {
      generalAgentExtensionRegistry: { version: vue.ref(0) },
      GENERAL_AGENT_MARKDOWN_TEXT_RESOURCE_RESOLVER_KEY: Symbol(), GENERAL_AGENT_TOOL_ACTION_KEY: Symbol(),
    },
    '@jetlinks-web-core/layout/components/AiChat/clientTools': {
      createAiClientToolCatalogSnapshot: () => ({ definitions: [], wireDefinitions: [], report: { valid: true, summary: {} } }),
    },
    '@jetlinks-ai-agent-ui/api/agent': {}, './adapter': {}, './markdownPresentation': { registerBuiltinMarkdownPresentation() {}, buildMarkdownPresentationSessionCapabilities: () => [] },
    './useConversationScroll': { useConversationScroll: () => ({ isPinned: vue.ref(true), refresh() {}, scrollToBottom() {} }) },
    './clientToolCallLifecycle': { subscribeClientToolExecutionSignals() {} },
    './sessionFileApi': { createSessionFileApi: () => ({}) },
    './markdownTextResource': { createMarkdownTextResourceResolver: () => undefined },
  })
  const device = vue.ref({ metadata: { properties: [{ id: 'p', name: '温度' }], tags: [{ key: 'zone' }] } })
  const { useDeviceMetadataReferences } = f.load(hook)
  const session = useDeviceMetadataReferences({ device, t: (key, args) => args ? '属性' + args[0] : key })
  const props = vue.reactive({ ...session, autoConnect: false, sessionFilesEnabled: false })
  const original = Object.getOwnPropertyDescriptor(globalThis, 'HTMLTextAreaElement')
  globalThis.HTMLTextAreaElement = class {}
  try {
    f.mount('../jetlinks-ai-agent-ui/components/AgentConversation/index.vue', props)
  } finally {
    // 卸载时清除 textarea ref 仍要检查元素类型，先执行挂载夹具注册的卸载。
    t.after(() => {
      if (original) Object.defineProperty(globalThis, 'HTMLTextAreaElement', original)
      else delete globalThis.HTMLTextAreaElement
    })
  }
  await flush()
  const input = f.all('textarea')[0]
  const type = async value => { input.props.onInput({ target: { value } }); await flush() }
  const buttons = () => f.byClass('agent-conversation__reference-item')
  await type('查看 @')
  assert.equal(buttons().length, 2)
  await type('查看 @温')
  assert.equal(buttons().length, 1)
  buttons()[0].props.onMousedown({ preventDefault() {} })
  await flush()
  assert.equal(input.props.value, '查看 @属性温度(p) ')
  assert.equal(buttons().length, 0)
  await type('@温')
  device.value = { metadata: { events: [{ id: 'high' }] } }
  await flush()
  assert.equal(buttons().length, 0)
  assert.equal(f.byClass('agent-conversation__reference-empty').length, 1)
})
