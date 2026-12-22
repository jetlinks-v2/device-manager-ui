import assert from 'node:assert/strict'
import test from 'node:test'
import { ref } from 'vue'
import { request } from '@jetlinks-web/core'
import { createDeviceAnalysisTools } from '../agentCapabilities/deviceAnalysis/tools.ts'
import { createDeviceDetailClientToolRuntime } from '../views/device/Instance/Detail/clientTools.ts'
import { useDeviceMetadataReferences } from '../views/device/Instance/Detail/useDeviceMetadataReferences.ts'
import { createDevicePropertyAggregateTool } from '../views/device/agentTools/propertyAggregateTool.ts'
import { createDeviceDomainTools } from '../views/device/Domain/agentDeviceDomainTools.ts'
import { createDeviceDetailAgentService } from '../views/device/list/agent/deviceDetailAgent.service.ts'
import { createDeviceDetailAgentTools } from '../views/device/list/agent/deviceDetailAgent.tools.ts'
import { mapApiDevice } from '../views/device/list/services/adapters/iotDeviceApiAdapter.ts'

// 通过现有 Agent 加载器执行真实声明、结果编译和交付。只替换 HTTP 与会话文件边界。
const model = 'device_model_get', search = 'device_metadata_search', aggregate = 'device_property_aggregate'
const range = { startTime: 1750000000000, endTime: 1750003600000, interval: '1m' }
const metadata = {
  properties: [
    { id: 'temp', name: '热|度', valueType: { type: 'double', unit: 'C' }, expands: { type: ['read', 'write'] }, description: 'A\r\nB', extra: { zero: 0, off: false, unset: null } },
    { id: 'humidity', name: '湿度', valueType: 'float' },
    { id: 'label', name: 'Label', valueType: 'string' },
    { id: 'geo', valueType: { type: 'geoPoint' } }, { id: 'route', valueType: 'geoPoint' },
  ],
  functions: [{ id: 'reset', inputs: [{ id: 'which', name: '源', valueType: 'int' }], output: { type: 'array', elementType: 'long' } }],
  events: [{ id: 'high', expands: { eventType: 'warn' }, valueType: { properties: [{ id: 'code', valueType: 'int' }] } }],
  tags: [{ key: 'area', dataType: 'string' }],
}
function instance(t, device = ref({ id: 'current', metadata }), prefix = '') {
  const runtime = createDeviceDetailClientToolRuntime(() => device.value, key => prefix + key)
  t.after(() => runtime.dispose())
  return {
    tools: runtime.clientTools,
    call: (toolName, args = {}, sessionFiles) => runtime.handleClientToolCall({
      id: toolName + '-call', toolName, arguments: args, sessionFiles, environment: { timeZone: 'Asia/Tokyo' },
    }),
  }
}
function transport(t, handlers) {
  const initial = Object.fromEntries(Object.keys(handlers).map(key => [key, request[key]]))
  Object.assign(request, handlers)
  t.after(() => { Object.assign(request, initial) })
}
function domain(toolName, args, codes = ['device/Instance']) {
  const menus = codes.map(code => ({ code }))
  const tool = createDeviceDomainTools().find(tool => tool.id === toolName)
  assert.ok(tool)
  return tool.execute(args, { currentRoute: {}, menus, findMenu: id => menus.find(m => m.code === id) }, { id: 'domain', toolName })
}

test('传统详情仅发布一个模型入口，内联按分区采样，Markdown 与 JSON 导出选中分区的全量原文', async t => {
  const { tools, call } = instance(t)
  assert.equal(tools.filter(tool => tool.id === model).length, 1)
  assert.ok(!tools.some(tool => tool.id === 'device_metadata_markdown'))
  const getter = tools.find(tool => tool.id === model)
  assert.deepEqual(getter.inputs.map(input => input.id), ['section', 'format', 'limit', 'writeToPath'])
  assert.ok(getter.expands['x-ai-routing'].producerPorts.some(port => port.name === 'subject-schema-file'))
  const written = []
  const files = {
    async upload(path, text, options) {
      written.push({ path, text, options })
      return { path: 'saved/' + path, size: text.length }
    },
    toUri: path => 'fs://' + path,
  }
  const inline = await call(model, { limit: 1 }, files)
  assert.equal(inline.success, true)
  assert.equal(written.length, 0)
  assert.match(inline.__clientToolOutputs.output4, /热\\\|度 \| double \| read\/write \| A<br>B/)
  assert.doesNotMatch(inline.__clientToolOutputs.output4, /humidity/)
  assert.equal(inline.__clientToolOutputs.output5, undefined)
  for (const format of ['markdown', 'json']) {
    const path = 'model.' + format
    const result = await call(model, { format, limit: 1, section: ' properties ', writeToPath: path }, files)
    assert.equal(result.success, true)
    const { output0, output4, output5 } = result.__clientToolOutputs
    assert.deepEqual(output0, ['temp'])
    assert.deepEqual(result.summary.counts, { properties: 5, functions: 1, events: 1, tags: 1 })
    const write = written.at(-1)
    assert.deepEqual(write.options, { append: false, charset: 'UTF-8' })
    assert.equal(write.path, path)
    assert.equal(output5.path, 'saved/' + path)
    assert.equal(output5.uri, 'fs://saved/' + path)
    if (format === 'json') {
      assert.deepEqual(output4, { properties: metadata.properties.slice(0, 1) })
      assert.deepEqual(JSON.parse(write.text), { properties: metadata.properties })
    } else {
      assert.doesNotMatch(output4, /humidity/)
      assert.match(write.text, /humidity/)
      assert.doesNotMatch(write.text, /reset|which/)
    }
  }
  assert.equal(written.length, 2)
})

test('模型文件拒写、无回执、服务缺失和异常均失败，兼容旧 writeText 及其实际 URI', async t => {
  const { call } = instance(t)
  const args = { writeToPath: 'model.md', limit: 1 }
  for (const [files, message] of [
    [undefined, /sessionFileApiUnavailable/], [{}, /sessionFileApiUnavailable/],
    [{ upload: async () => ({ ok: false, path: 'bad' }) }, /sessionFileWriteFailed/],
    [{ upload: async () => undefined }, /sessionFileWriteFailed/],
    [{ upload: async () => { throw new Error('disk full') } }, /disk full/],
  ]) {
    const response = await call(model, args, files)
    assert.equal(response.success, false)
    assert.match(response.message, message)
    assert.equal(response.__clientToolOutputs, undefined)
  }
  const saved = await call(model, args, {
    writeText: async (path, text, options) => {
      assert.equal(options.charset, 'UTF-8')
      assert.match(text, /humidity/)
      return { ok: true, path, uri: 'fs://original' }
    },
  })
  assert.equal(saved.__clientToolOutputs.output5.uri, 'fs://original')
})

test('对象和 JSON 字符串按分区各取默认 40、上限 120，搜索先匹配后限制并随当前设备更新', async t => {
  const rows = Array.from({ length: 125 }, (_, i) => ({ id: 'id-' + i }))
  const device = ref({ id: 'A', metadata: JSON.stringify({ properties: rows, events: rows }) })
  const { call } = instance(t, device)
  for (const [limit, size] of [[undefined, 40], [250, 120], [0, 1]]) {
    const result = await call(model, { format: 'JSON', section: 'bad', limit })
    const sample = result.__clientToolOutputs.output4
    assert.equal(sample.properties.length, size)
    assert.equal(sample.events.length, size)
    assert.deepEqual(sample.functions, [])
    assert.equal(result.summary.counts.properties, 125)
  }
  const found = await call(search, { keyword: 'ID-124', types: ['events', 'properties'], limit: 1 })
  assert.equal(found.__clientToolOutputs.output4[0].type, 'events')
  assert.equal(found.__clientToolOutputs.output4[0].id, 'id-124')
  assert.equal((await call(search)).summary.returned, 20)
  assert.equal((await call(search, { limit: 500 })).summary.returned, 100)
  device.value = { id: 'B', metadata }
  assert.equal((await call(search, { keyword: 'id-124' })).status, 'empty')
  assert.equal((await call(model)).summary.deviceId, 'B')
})

test('引用与两种工具使用相同类型和访问文字，保留 Domain 主体、分隔符和事件回退差异', async t => {
  const device = ref({ id: 'A', metadata })
  const { call } = instance(t, device)
  const references = useDeviceMetadataReferences({ device, t: key => key })
  const items = references.referenceProviders.value[0].candidates
  const paths = []
  transport(t, { get: async url => { paths.push(url); return { result: { id: 'A', deriveMetadata: metadata } } } })
  const detail = (await call(search)).__clientToolOutputs.output4
  const other = await domain(search, { deviceId: ' A ', types: 'properties,functions、events/tags' })
  assert.deepEqual(items.map(item => item.value), detail.map(item => item.type + ':' + item.id))
  assert.match(items[0].description, /^double · read\/write/)
  assert.equal(detail[0].access, 'read/write')
  assert.equal(detail.find(item => item.type === 'functions').valueType, 'array<long>')
  const withoutCopy = ({ typeName, ...match }) => match
  assert.deepEqual(other.__clientToolOutputs.output4.map(withoutCopy), detail.map(withoutCopy))
  assert.equal((await call(search, { keyword: ' temp ' })).status, 'empty')
  assert.equal((await domain(search, { deviceId: 'A', keyword: ' TEMP ' })).summary.returned, 1)
  const md = (await domain(model, { deviceId: 'A', section: 'events' })).__clientToolOutputs.output4
  assert.match(md, /warn \| code:int/)
  assert.doesNotMatch((await call(model, { section: 'events' })).__clientToolOutputs.output4, /warn|code:int/)
  assert.deepEqual(paths, Array(3).fill('/device-instance/A/detail'))
})

test('Domain 模型读取和搜索分别校验产品、设备菜单，同时给出两种标识时以显式主体为准', async t => {
  const paths = []
  transport(t, { get: async url => {
    paths.push(url)
    return { result: { metadata: JSON.stringify(metadata), deriveMetadata: { properties: [{ id: 'wrong' }] } } }
  } })
  for (const tool of [model, search]) {
    await assert.rejects(() => domain(tool, { productId: 'P' }), /noProductPermission/)
    await assert.rejects(() => domain(tool, { deviceId: 'D', productId: 'P' }, ['device/Product']), /noDevicePermission/)
    const product = await domain(tool, { subjectType: 'product', productId: ' P ', deviceId: 'D' }, ['device/Product'])
    assert.deepEqual(product.__clientToolOutputs.output0, metadata.properties.map(item => item.id))
  }
  assert.deepEqual(paths, ['/device-product/P', '/device-product/P'])
})

test('并存运行时的 Markdown、搜索分区和文件失败文案使用创建时的翻译函数', async t => {
  const first = instance(t, undefined, 'zh:')
  const second = instance(t, undefined, 'ja:')
  for (const [runtime, prefix] of [[first, 'zh:'], [second, 'ja:']]) {
    assert.ok((await runtime.call(model)).__clientToolOutputs.output4.startsWith('# ' + prefix))
    assert.ok((await runtime.call(search)).__clientToolOutputs.output4[0].typeName.startsWith(prefix))
    assert.ok((await runtime.call(model, { writeToPath: 'a' })).message.startsWith(prefix))
  }
})

test('传统聚合绑定当前设备，标量保持参数、零值、单位、时区和非数值降级，错误参数不发请求', async t => {
  const { call } = instance(t)
  const requests = []
  transport(t, { post: async (url, body) => {
    requests.push({ url, body })
    return { result: [{ time: range.startTime, temp: 0, label: 2 }] }
  } })
  const result = await call(aggregate, { ...range, deviceId: 'foreign', propertyId: 'temp', propertyIds: ['label', 'temp'], agg: 'AVG' })
  assert.deepEqual(requests, [{ url: '/device-instance/current/agg/_query', body: {
    columns: [{ property: 'temp', alias: 'temp', agg: 'AVG' }, { property: 'label', alias: 'label', agg: 'COUNT' }],
    query: { from: range.startTime, to: range.endTime, interval: '1m', format: 'yyyy-MM-dd HH:mm:ss' },
  } }])
  assert.equal(result.__clientToolOutputs.output0[0].temp, 0)
  assert.equal(result.summary.warnings.length, 1)
  assert.equal(result.evidence.facts.bucketCount, 1)
  const binding = result.outputBindings[0]
  assert.equal(binding.fields[1].unit, 'c')
  assert.equal(binding.fields[2].aggregation, 'count')
  assert.deepEqual(binding.requestedRange, { start: range.startTime, end: range.endTime, zoneId: 'Asia/Tokyo' })
  assert.equal(binding.observedRange.end, range.startTime)
  assert.equal(result.complete, true)
  assert.equal((await call(aggregate, { ...range, propertyId: 'temp', interval: '0m' })).code, 'AGGREGATE_INTERVAL_INVALID')
  assert.equal((await call(aggregate, { ...range, propertyId: 'temp', endTime: range.startTime + 5000 * 60000 })).code, 'AGGREGATE_POINT_LIMIT')
  assert.equal(requests.length, 1)
})

test('布尔 LAST 保留 false 和空值，非空桶未通过动态指标校验时不能宣称完整', async t => {
  const { call } = instance(t, ref({ id: 'current', metadata: {
    properties: [...metadata.properties, { id: 'switch', valueType: 'boolean' }],
  } }))
  let rows = [{ time: range.startTime, switch: false }, { time: range.endTime, switch: null }]
  transport(t, { post: async () => ({ result: rows }) })
  const valid = await call(aggregate, { ...range, agg: 'LAST', propertyId: 'switch' })
  assert.equal(valid.complete, true)
  assert.deepEqual(valid.__clientToolOutputs.output0.map(row => row.switch), [false, null])
  assert.equal(valid.outputBindings[0].fields[1].type, 'boolean')
  // 服务返回了桶，但 double 字段没有任何合法数值，编译器会省略可选绑定。
  rows = [{ time: range.startTime, temp: false }]
  const incomplete = await call(aggregate, { ...range, propertyId: 'temp' })
  assert.equal(incomplete.status, 'partial')
  assert.equal(incomplete.complete, false)
  assert.equal(incomplete.evidence.exhaustive, false)
  assert.equal(incomplete.evidence.supportsAbsenceClaim, false)
  assert.equal(incomplete.evidence.facts.bucketCount, 1)
  assert.equal(incomplete.__clientToolOutputs?.output0, undefined)
})

test('Domain 聚合先校验菜单与主体，随后读取设备模型和空统计，不复用传统详情身份', async t => {
  const paths = []
  transport(t, {
    get: async url => { paths.push(url); return { result: { metadata } } },
    post: async url => { paths.push(url); return { result: [] } },
  })
  await assert.rejects(() => domain(aggregate, {}, ['device/Product']), /noDevicePermission/)
  await assert.rejects(() => domain(aggregate, { deviceId: ' ' }), { code: 'device.device_id_required' })
  assert.deepEqual(paths, [])
  const result = await domain(aggregate, { ...range, deviceId: ' D ', propertyId: 'temp' })
  assert.deepEqual(paths, ['/device-instance/D/detail', '/device-instance/D/agg/_query'])
  assert.equal(result.status, 'empty')
  assert.equal(result.summary.total, 0)
  assert.equal(result.complete, true)
})

test('GeoPoint 按时间升序从 0 页读取，已知总数不足、未知末页、空页、失败和轨迹精度可区分', async t => {
  const { call } = instance(t)
  const pages = []
  let response
  transport(t, { post: async (url, body) => {
    assert.equal(url, '/device/instance/current/property/geo/_query')
    assert.deepEqual(body.sorts, [{ name: 'timestamp', order: 'asc' }])
    assert.deepEqual(body.terms, [{ column: 'timestamp', termType: 'btw', value: [range.startTime, range.endTime] }])
    pages.push([body.pageIndex, body.pageSize])
    return response(body)
  } })
  const point = n => ({ timestamp: range.startTime + n * 60000, value: [110 + n, 30] })
  const args = { ...range, interval: '1d', propertyId: 'geo' }
  response = () => ({ result: { total: 3, data: [point(1), point(0)] } })
  const partial = await call(aggregate, args)
  assert.equal(partial.complete, false)
  assert.equal(partial.truncated, true)
  assert.equal(partial.evidence.limitReason, 'records')
  assert.equal(partial.summary.resolutionAdjusted, true)
  assert.equal(partial.summary.requestedInterval, '1d')
  assert.deepEqual(partial.__clientToolOutputs.output0.map(({ x, y }) => [x, y]), [[110, 30], [111, 30]])
  assert.deepEqual(partial.outputBindings[0].fields.slice(1).map(field => field.role), ['longitude', 'latitude'])
  response = ({ pageIndex }) => pageIndex === 0 ? Array(1000).fill(point(0)) : []
  const full = await call(aggregate, args)
  assert.equal(full.complete, true)
  assert.equal(full.summary.rawRecordCount, 1000)
  assert.deepEqual(pages, [[0, 1000], [0, 1000], [1, 1000]])
  response = ({ pageIndex }) => ({
    result: { total: 1001, data: pageIndex ? [point(1)] : Array(1000).fill(point(0)) },
  })
  const last = await call(aggregate, args)
  assert.equal(last.complete, true)
  assert.equal(last.summary.rawRecordCount, 1001)
  assert.deepEqual(pages.slice(3), [[0, 1000], [1, 1000]])
  response = () => []
  assert.equal((await call(aggregate, args)).status, 'empty')
  response = () => { throw new Error('history unavailable') }
  const failed = await call(aggregate, args)
  assert.equal(failed.success, false)
  assert.match(failed.message, /history unavailable/)
})

test('标量与历史 API 显式拒绝时立即失败，不把失败包装当空页，也不交付之前成功的页', async t => {
  const { call } = instance(t)
  const seen = []
  transport(t, { post: async (_url, body) => {
    seen.push(body.pageIndex)
    if (body.pageIndex === 0) return { data: Array(1000).fill({ timestamp: range.startTime, value: [116, 31] }) }
    return { success: false, message: 'read denied' }
  } })
  for (const propertyIds of [['temp', 'geo'], ['geo']]) {
    const result = await call(aggregate, { ...range, propertyIds })
    assert.equal(result.success, false)
    assert.match(result.message, /read denied/)
    assert.equal(result.__clientToolOutputs, undefined)
  }
  assert.deepEqual(seen, [undefined, 0, 1])
})

test('两个复杂属性共享一万条原始记录上限，未知总数撞限不能标记完整', async t => {
  const { call } = instance(t)
  const pages = []
  transport(t, { post: async (url, { pageIndex, pageSize }) => {
    pages.push([url.split('/').at(-2), pageIndex, pageSize])
    return { data: Array(pageSize).fill({ timestamp: range.startTime, value: [116, 31] }) }
  } })
  const result = await call(aggregate, { ...range, propertyIds: ['geo', 'route'] })
  assert.deepEqual(pages, ['geo', 'route'].flatMap(id => Array.from({ length: 5 }, (_, index) => [id, index, 1000])))
  assert.equal(result.summary.rawRecordCount, 10000)
  assert.equal(result.evidence.limitReason, 'records')
  assert.equal(result.complete, false)
  assert.equal(result.outputBindings[0].complete, false)
})

test('超过内联条数的聚合先校验指标再产出流，实际模型可完整接收预算内的 500 条记录', async t => {
  const { call } = instance(t)
  const rows = Array.from({ length: 500 }, (_, i) => ({ time: range.startTime + i * 60000, temp: i }))
  transport(t, { get: async () => ({ result: { metadata } }), post: async () => ({ result: rows }) })
  const args = { ...range, endTime: rows.at(-1).time, propertyId: 'temp', limit: 2 }
  const prepared = await domain(aggregate, { ...args, deviceId: 'D' })
  assert.equal(prepared.data.kind, 'ai-client-tool-record-stream/v1')
  assert.equal(prepared.data.bindingName, 'property-aggregate')
  assert.equal(prepared.data.limits.fallbackSampleLimit, 2)
  const consumed = []
  await prepared.data.source.consume(row => consumed.push(row), { signal: new AbortController().signal })
  assert.deepEqual(consumed.map(row => row.temp), rows.map(row => row.temp))
  const inline = await call(aggregate, args)
  assert.equal(inline.complete, true)
  assert.equal(inline.truncated, false)
  assert.equal(inline.outputBindings[0].recordCount, 500)
  assert.equal(inline.outputBindings[0].path, '$.data.sample')
  assert.equal(inline.outputBindings[0].fields[1].name, 'temp')
  assert.deepEqual(inline.data.sample, consumed)
  assert.equal(inline.evidence.facts.bucketCount, 500)
})

test('只有提供独立路径解析的聚合适配器显式指定记录流文件，保留完整性和字段身份', async t => {
  transport(t, { post: async () => ({ result: [{ time: range.startTime, temp: 0 }] }) })
  const tool = createDevicePropertyAggregateTool({
    copy: { description: 'aggregate', help: 'query', propertyId: 'id', propertyIds: 'ids', aggregation: 'agg',
      interval: 'interval', timeRange: 'range', startTime: 'start', endTime: 'end', limit: 'limit' },
    resolveSubject: () => ({ deviceId: 'D', metadata }),
    resolveTimeRange: () => ({ start: range.startTime, end: range.endTime }),
    describeTimeRange: () => range, dataTypeText: type => type.type,
    resolveRecordPath: args => args.writeToPath,
  })
  const result = await tool.execute({ ...range, propertyId: 'temp', writeToPath: 'records.jsonl' }, {}, { id: 'p', toolName: aggregate })
  assert.equal(result.data.path, 'records.jsonl')
  assert.equal(result.data.recordPath, '$')
  assert.equal(result.data.fields[1].name, 'temp')
  assert.equal(result.data.schema.properties.temp['x-ai-unit'], 'c')
  assert.equal(result.evidence.complete, true)
})

test('超过回复字节预算时真正写出全部 3800 行，拒写、无回执或无服务均保留部分结果标志', async t => {
  const { call } = instance(t)
  const rows = Array.from({ length: 3800 }, (_, i) => ({ time: range.startTime + i * 60000, temp: i }))
  transport(t, { post: async () => ({ result: rows }) })
  const writes = []
  const args = { ...range, endTime: rows.at(-1).time, propertyId: 'temp', limit: 2 }
  const files = {
    upload: async (path, body) => {
      writes.push({ path, content: JSON.parse(body) })
      return { path, ok: true, size: body.length }
    },
    toUri: path => 'fs://' + path,
    remove: async () => ({ ok: true }),
  }
  const full = await call(aggregate, args, files)
  assert.equal(writes.length, 1)
  assert.equal(full.status, 'ok')
  assert.equal(full.complete, true)
  assert.equal(full.truncated, false)
  assert.equal(full.evidence.facts.bucketCount, rows.length)
  const binding = full.outputBindings[0]
  assert.equal(binding.recordCount, rows.length)
  assert.equal(binding.ref, files.toUri(writes[0].path))
  assert.equal(binding.path, undefined)
  assert.equal(binding.mediaType, 'application/json')
  assert.equal(binding.fields[1].name, 'temp')
  assert.equal(binding.observedRange.end, rows.at(-1).time)
  assert.deepEqual(writes[0].content, rows.map(row => ({ ...row, time: new Date(row.time).toISOString() })))
  for (const target of [undefined, { ...files, upload: async () => ({ ok: false }) }, { ...files, upload: async () => null }]) {
    const limited = await call(aggregate, args, target)
    assert.equal(limited.status, 'partial')
    assert.equal(limited.complete, false)
    assert.equal(limited.truncated, true)
    assert.equal(limited.evidence.limitReason, 'client_tool_result_too_large')
    assert.equal(limited.outputBindings[0].complete, false)
    assert.equal(limited.outputBindings[0].ref, undefined)
  }
})

test('统一详情公开导航工具使用宿主默认项和显式可选范围', async t => {
  const device = mapApiDevice({ id: 'D', metadata }, 'P')
  const navigated = []
  const tabs = ['access', 'runtime', 'messages']
  const service = createDeviceDetailAgentService(device, { tabSurface: { tabs, defaultTab: 'runtime', navigate: async tab => navigated.push(tab) } })
  t.after(() => service.dispose())
  const tool = createDeviceDetailAgentTools(service, { tabs }).find(item => item.id === 'device_open_tab')
  assert.ok(tool)
  const run = args => tool.execute(args, {}, { id: 'tab', toolName: tool.id })
  await run({})
  await run({ tab: 'messages' })
  await assert.rejects(() => run({ tab: 'logs' }), { code: 'ENUM_UNSUPPORTED' })
  assert.deepEqual(navigated, ['runtime', 'messages'])
})

test('边缘诊断沿用调用时的设备与接入方式，普通设备不能通过显式 ID 发起边缘请求', async t => {
  const device = ref({ id: 'D', accessProvider: 'mqtt' })
  const { call } = instance(t, device)
  const requests = []
  transport(t, { post: async url => { requests.push(url); return { result: '/work' } } })
  const rejected = await call('edge_system_file_workdir', { deviceId: 'foreign' })
  assert.equal(rejected.success, false)
  assert.match(rejected.message, /unsupportedAccessProvider/)
  assert.deepEqual(requests, [])
  device.value = { id: 'edge', accessProvider: 'agent-device-gateway' }
  const accepted = await call('edge_system_file_workdir', { deviceId: 'foreign' })
  assert.equal(accepted.success, true)
  assert.deepEqual(requests, ['/edge/device/edge/_/file/system/command/SystemFileWorkingDirectory/_execute'])
})

test('统一详情聚合复用页面模型，通用聚合按参数读模型，两者一次查询保留 AVG/MAX 身份及统计值数量', async t => {
  const paths = []
  transport(t, {
    get: async url => { paths.push(url); return { result: { id: 'general', metadata } } },
    post: async (url, body) => {
      paths.push(url)
      assert.deepEqual(body.columns, [
        { property: 'temp', alias: 'temp_avg', agg: 'AVG' },
        { property: 'temp', alias: 'temp_max', agg: 'MAX' },
      ])
      return { result: [{ time: range.startTime, temp_avg: 0, temp_max: 25 }] }
    },
  })
  const service = createDeviceDetailAgentService(mapApiDevice({ id: 'page', metadata }, 'P'))
  t.after(() => service.dispose())
  const detail = createDeviceDetailAgentTools(service).find(tool => tool.id === aggregate)
  const general = createDeviceAnalysisTools().find(tool => tool.id === aggregate).build()
  const args = { ...range, timeRange: 'custom', deviceId: 'general', propertyId: 'temp', analysisMode: 'statistics', aggregates: ['AVG', 'MAX'] }
  for (const tool of [detail, general]) {
    const result = await tool.execute(args, { currentRoute: {}, menus: [{ code: 'device/Instance' }] }, { id: 'agg', toolName: aggregate })
    assert.equal(result.success, true, JSON.stringify(result).slice(0, 400))
    assert.equal(result.summary.aggregateValueCount, 2)
    assert.equal(result.evidence.facts.aggregateValueCount, 2)
    assert.equal(result.__clientToolOutputs.output0[0].temp_avg, 0)
    assert.equal(result.__clientToolOutputs.output0[0].temp_max, 25)
    assert.deepEqual(result.outputBindings[0].fields.slice(1).map(f => f.name), ['temp_avg', 'temp_max'])
  }
  assert.deepEqual(paths, ['/device-instance/page/agg/_query', '/device-instance/general/detail', '/device-instance/general/agg/_query'])
})

test('统一详情与通用聚合拒绝失败回执，轨迹总数为空白时继续读下一页，不把首批作为完整结果', async t => {
  const requests = []
  transport(t, {
    get: async () => ({ result: { id: 'general', metadata } }),
    post: async (url, body) => {
      requests.push([url, body.pageIndex, body.pageSize])
      if (body.pageIndex === 0) return { result: {
        total: ' ', data: Array(1000).fill({ timestamp: range.startTime, value: [110, 30] }),
      } }
      return { success: false, status: 403, message: 'read denied' }
    },
  })
  const service = createDeviceDetailAgentService(mapApiDevice({ id: 'page', metadata }, 'P'))
  t.after(() => service.dispose())
  const detail = createDeviceDetailAgentTools(service).find(tool => tool.id === aggregate)
  const general = createDeviceAnalysisTools().find(tool => tool.id === aggregate).build()
  for (const [id, tool] of [['page', detail], ['general', general]]) {
    const results = []
    for (const [propertyId, analysisMode] of [['temp', 'statistics'], ['geo', 'ordered_path']]) {
      results.push(await tool.execute(
        { ...range, timeRange: 'custom', deviceId: 'general', propertyId, analysisMode },
        { currentRoute: {}, menus: [{ code: 'device/Instance' }] }, { id: 'agg', toolName: aggregate },
      ))
    }
    const history = '/device/instance/' + id + '/property/geo/_query'
    assert.deepEqual(requests.splice(0), [
      ['/device-instance/' + id + '/agg/_query', undefined, undefined],
      [history, 0, 1000], [history, 1, 1000],
    ])
    for (const result of results) {
      assert.equal(result.success, false)
      assert.notEqual(result.complete, true)
      assert.equal(result.__clientToolOutputs, undefined)
    }
  }
})

test('通用模型与历史记录用显式设备加载元数据，宿主执行上下文不能替代元数据解析器', async t => {
  const paths = []
  transport(t, {
    get: async url => { paths.push(url); return { result: { id: 'D', metadata } } },
  })
  const tools = createDeviceAnalysisTools()
  const run = toolName => tools.find(tool => tool.id === toolName).build().execute(
    { ...range, timeRange: 'custom', deviceId: 'D', propertyId: 'temp', section: 'properties' }, { currentRoute: {} }, { id: 'x', toolName },
  )
  const modelResult = await run(model)
  assert.equal(modelResult.success, true, JSON.stringify(modelResult).slice(0, 500))
  assert.ok(modelResult.__clientToolOutputs.output0.includes('temp'))
  const history = await run('device_property_raw_records')
  assert.equal(history.success, true, history.message)
  // 历史记录按需消费，准备流时仅校验目标属性，不在此阶段发出历史 HTTP 请求。
  assert.equal(history.data.kind, 'ai-client-tool-record-stream/v1')
  assert.equal(history.summary.deviceId, 'D')
  assert.equal(history.summary.propertyId, 'temp')
  assert.deepEqual(paths, ['/device-instance/D/detail', '/device-instance/D/detail'])
})
