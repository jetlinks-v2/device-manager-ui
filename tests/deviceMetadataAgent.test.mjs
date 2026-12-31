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
function domain(toolName, args, codes = ['device/Instance'], userMessage) {
  const menus = codes.map(code => ({ code }))
  const tool = createDeviceDomainTools().find(tool => tool.id === toolName)
  assert.ok(tool)
  return tool.execute(args, { currentRoute: {}, menus, findMenu: id => menus.find(m => m.code === id) },
    { id: 'domain', toolName, executionContext: { userMessage } })
}

test('首页和详情聚合共用同一套时间参数及其说明', t => {
  const detail = instance(t).tools.find(tool => tool.id === aggregate)
  const home = createDeviceDomainTools().find(tool => tool.id === aggregate)
  for (const id of ['timeRange', 'startTime', 'endTime']) {
    const expected = detail.inputs.find(input => input.id === id)
    const actual = home.inputs.find(input => input.id === id)
    assert.ok(expected.description)
    assert.equal(actual.description, expected.description)
    assert.deepEqual(actual.valueType, expected.valueType)
  }
})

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

test('首页与详情检索保留物模型声明的单位，未声明时不推断，详情仍从页面取主体', async t => {
  const source = { properties: [
    { id: 'alpha', valueType: { type: 'double', unit: 'm/s' } },
    { id: 'beta', dataType: { type: 'float', expands: { unit: 'V', unitText: 'Volt' } } },
    { id: 'other', name: '电压(V)', valueType: 'double' },
  ] }
  transport(t, { get: async () => ({ success: true, result: { id: 'A', metadata: source } }) })
  const { tools, call } = instance(t, ref({ id: 'A', metadata: source }))
  for (const id of [model, search]) {
    assert.equal(tools.find(tool => tool.id === id).parameterSchema?.oneOf, undefined)
    const args = id === model ? { section: 'properties' } : {}
    for (const result of [await call(id, args), await domain(id, { ...args, deviceId: 'A' })]) {
      const binding = result.outputBindings.find(item => item.shape === 'schema.field-descriptors')
      const rows = result.__clientToolOutputs[binding.path.split('.').at(-1)]
      assert.deepEqual(rows.map(row => row.unit), ['m/s', 'V', undefined])
      assert.equal(rows[1].unitLabel, 'Volt')
      assert.equal(binding.fields.find(field => field.name === 'unit').role, 'label')
    }
  }
})

test('默认全区导出保留旧字段、嵌套类型和 JSON 原序，文件不受内联条数限制', async t => {
  const legacy = {
    properties: [
      { key: 'temp2', dataType: 'long', extra: [0, false, null] },
      { key: 'nested', dataType: { type: 'object', properties: [{ key: 'x', dataType: 'int' }] } },
      null,
    ],
    functions: [{ key: 'run', inputs: [{ key: 'a', dataType: 'long' }], output: { type: 'array', elementType: 'int' } }],
    events: [{ key: 'alarm', type: 'warn', properties: [{ key: 'level', dataType: 'byte' }] }],
    tags: [{ id: 0, key: 'old', dataType: 'string' }],
  }
  const { call } = instance(t, ref({ id: 'A', metadata: legacy }))
  transport(t, { get: async () => ({ result: { id: 'A', metadata: legacy } }) })
  const writes = []
  const files = { upload: async (path, text) => { writes.push(text); return { path } } }
  const md = await call(model, { limit: 1, writeToPath: 'all.md' }, files)
  const rows = [
    '| temp2 |  | long |  |  |',
    '| nested |  | object{x:int} |  |  |',
    '| run |  | a:long | array<int> |  |',
    '| alarm |  | warn | level:byte |  |',
    '| 0 |  | string |  |',
  ]
  const tableRows = text => text.split('\n').filter(line => line.startsWith('| ') && !line.startsWith('| ---'))
  assert.deepEqual(tableRows(md.__clientToolOutputs.output4), rows.filter((_, i) => i !== 1))
  assert.deepEqual(tableRows(writes[0]), rows)
  const json = await call(model, { format: 'json', limit: 1, writeToPath: 'all.json' }, files)
  assert.deepEqual(json.__clientToolOutputs.output4, { ...legacy, properties: legacy.properties.slice(0, 1) })
  assert.deepEqual(JSON.parse(writes[1]), legacy)
  for (const result of [await call(search), await domain(search, { deviceId: 'A' })]) {
    const hits = result.__clientToolOutputs.output4
    assert.deepEqual(hits.map(({ id, valueType }) => [id, valueType]), [
      ['temp2', 'long'], ['nested', 'object{x:int}'], ['run', 'array<int>'], ['alarm', 'object{level:byte}'], ['0', 'string'],
    ])
    assert.equal(hits[2].inputs[0].id, 'a')
    assert.equal(hits[2].inputs[0].valueType, 'long')
  }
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

for (const method of ['upload', 'writeText']) {
  test('模型导出校验 ' + method + ' 回执，失败无文件端口，兼容省略 ok 的定位信息', async t => {
    const { call } = instance(t)
    const write = receipt => call(model, { format: 'json', writeToPath: 'model.json' }, {
      [method]: async () => receipt, toUri: path => path === 'saved' ? ' ' : 'fs://' + path,
    })
    for (const receipt of [
      false, true, '', 'saved', 0, [], null, undefined, {}, { ok: true }, { path: 42 },
      { ok: false, path: 'bad' }, { ok: true, success: false, uri: 'fs://bad' },
      { path: '  ' }, { uri: '\t' }, { path: '  ', uri: '  ' },
    ]) {
      const failed = await write(receipt)
      assert.equal(failed.success, false, JSON.stringify(receipt))
      assert.match(failed.message, /sessionFileWriteFailed/)
      assert.equal(failed.__clientToolOutputs, undefined)
    }
    for (const [receipt, path, uri] of [
      [{ path: ' saved/model.json ', size: 9 }, 'saved/model.json', 'fs://saved/model.json'],
      [{ path: ' saved ', uri: ' ' }, 'saved', 'fs://saved'],
      [{ uri: ' fs://original ' }, 'model.json', 'fs://original'],
      [{ path: ' ', uri: ' fs://original ' }, 'model.json', 'fs://original'],
      [{ path: ' saved ', uri: ' fs://original ' }, 'saved', 'fs://original'],
    ]) {
      const saved = await write(receipt)
      assert.equal(saved.success, true)
      assert.deepEqual(saved.__clientToolOutputs.output5, { ...receipt, path, uri })
    }
  })
}

test('详情和 Domain 先排除无标识命中再限量，状态、摘要与投影一致且可搜索数值 0', async t => {
  const source = { properties: [
    { name: 'temp' }, { id: ' ', key: ' ', name: 'temp' }, { key: 'temp2', dataType: 'long' },
    { id: 0, key: 'other' }, { id: null, key: 0 }, { name: 'onlyName' },
  ] }
  const { call } = instance(t, ref({ id: 'A', metadata: source }))
  transport(t, { get: async () => ({ result: { id: 'A', metadata: source } }) })
  for (const [keyword, limit, expected] of [['temp', 1, ['temp2']], ['0', 2, ['0', '0']], ['onlyName', 1, []]]) {
    const args = { keyword, limit }
    for (const result of [await call(search, args), await domain(search, { ...args, deviceId: 'A' })]) {
      const hits = result.__clientToolOutputs.output4
      assert.deepEqual(hits.map(item => item.id), expected)
      assert.equal(result.summary.returned, hits.length)
      assert.equal(result.status, hits.length ? 'ok' : 'empty')
    }
  }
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
  assert.deepEqual(paths, Array(3).fill('/device-instance/A/stored-model'))
})

test('Domain 显式主体缺对应 ID 时读取和搜索均报参数错误，不请求另一主体', async t => {
  const paths = []
  transport(t, { get: async url => { paths.push(url); return { result: { id: 'D', metadata } } } })
  for (const tool of [model, search]) {
    for (const absent of [undefined, ' \t']) {
      for (const args of [
        { subjectType: 'device', deviceId: absent, productId: 'P' },
        { subjectType: 'product', productId: absent, deviceId: 'D' },
      ]) {
        await assert.rejects(() => domain(tool, args, ['device/Instance', 'device/Product']), {
          code: 'device.subject_required', message: 'Domain.homeAgent.tool.common.subjectIdRequired',
        })
      }
    }
  }
  assert.deepEqual(paths, [])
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

// 传统运行时把异常封装为失败结果，Domain 编译工具直接抛出。两者使用相同的轮次和 HTTP 替身。
for (const entry of ['传统详情', 'Domain']) {
  function aggregateSession(t, post, deviceMetadata = metadata) {
    const device = { id: 'D', metadata: deviceMetadata }
    transport(t, { get: async () => ({ result: device }), post })
    const runtime = entry === '传统详情' && createDeviceDetailClientToolRuntime(() => device, key => key)
    if (runtime) t.after(() => runtime.dispose())
    const tool = createDeviceDomainTools().find(item => item.id === aggregate)
    const menus = [{ code: 'device/Instance' }]
    const context = { currentRoute: {}, menus, findMenu: id => menus.find(menu => menu.code === id) }
    const run = (args, environment = { turnStartedAt: range.endTime, timeZone: 'Asia/Tokyo' }) => {
      const call = { id: 'agg', toolName: aggregate, environment }
      return runtime
        ? runtime.handleClientToolCall({ ...call, arguments: args })
        : tool.execute({ ...args, deviceId: device.id }, context, call)
    }
    const reject = async (args, code) => {
      if (!runtime) return assert.rejects(() => run(args), { code })
      const result = await run(args)
      assert.equal(result.success, false, JSON.stringify(args))
      assert.equal(result.code, code, JSON.stringify(args))
    }
    return { run, reject }
  }

  test(entry + '轨迹按属性结转 500 + 9500 条预算，三属性均分时限于 3333、3333、3334 条', async t => {
    const ids = ['geo', 'route', 'other']
    let totals
    const offsets = []
    const { run } = aggregateSession(t, async (url, { pageIndex, pageSize }) => {
      const id = url.split('/').at(-2)
      const total = totals[ids.indexOf(id)]
      const offset = pageIndex * pageSize
      offsets.push([id, offset])
      return { result: { total, data: Array.from({ length: Math.min(pageSize, total - offset) }, (_, i) => ({
        timestamp: range.startTime + offset + i, value: [(offset + i) / 100, 30],
      })) } }
    }, { properties: ids.map(id => ({ id, valueType: 'geoPoint' })) })
    for (const available of [[500, 9500], [500, 9501], [4000, 4000, 4000]]) {
      totals = available
      const limits = totals.length === 2 ? [500, 9500] : [3333, 3333, 3334]
      const result = await run({ ...range, propertyIds: ids.slice(0, totals.length) })
      assert.deepEqual(offsets.splice(0), limits.flatMap((limit, i) =>
        Array.from({ length: Math.ceil(limit / 1000) }, (_, n) => [ids[i], n * 1000])))
      assert.equal(result.summary.rawRecordCount, 10000)
      const row = result.__clientToolOutputs.output0.at(-1)
      limits.forEach((limit, i) => assert.equal(row[ids[i] + '_longitude'], (limit - 1) / 100))
      const truncated = totals.some((total, i) => total > limits[i])
      assert.equal(result.complete, !truncated)
      assert.equal(result.truncated, truncated)
      assert.equal(result.evidence.limitReason, truncated ? 'records' : undefined)
    }
  })

  test(entry + '聚合按轮次冻结四种预设，显式 custom 按 ISO 边界原值查询，兼容旧宿主', async t => {
    const queries = []
    const { run } = aggregateSession(t, async (_, { query }) => {
      queries.push([query.from, query.to])
      return { result: [{ time: query.from, temp: 0 }] }
    })
    const end = range.endTime
    const day = 86400000
    const custom = { timeRange: 'custom', startTime: new Date(range.startTime).toISOString(), endTime: new Date(end).toISOString() }
    for (const [input, from] of [
      [{ timeRange: 'today' }, new Date(end).setHours(0, 0, 0, 0)],
      [{ timeRange: '24h' }, end - day],
      [{ timeRange: '7d' }, end - 7 * day],
      [{ timeRange: '30d' }, end - 30 * day],
      [custom, range.startTime],
    ]) {
      const result = await run({ ...input, propertyId: 'temp', interval: '1h' })
      assert.equal(result.status, 'ok', input.timeRange)
      assert.deepEqual(queries.pop(), [from, end])
      assert.equal(result.__clientToolOutputs.output0[0].temp, 0)
    }
    for (const [input, duration] of [[custom, 3600000], [{ timeRange: '24h' }, day], [{ timeRange: '最近2小时' }, 7200000]]) {
      assert.equal((await run({ ...input, propertyId: 'temp' }, {})).status, 'ok')
      const [from, to] = queries.pop()
      assert.equal(to - from, duration)
    }
  })

  test(entry + '整段按来源返回标量和请求范围，省略、空值与显式粒度仍走时间序列', async t => {
    const queries = []
    const { run, reject } = aggregateSession(t, async (_, { query }) => {
      queries.push(query)
      return { result: [query.interval === null
        ? { temp: 0, humidity: 1.5, unrelated: 'private' }
        : { time: query.from, temp: 0 }] }
    })
    const args = { ...range, propertyId: 'temp', agg: 'MAX', interval: 'whole' }
    await reject({ ...args, propertyIds: ['geo'], agg: 'LAST' }, 'AGGREGATE_INTERVAL_INVALID')
    const result = await run({ ...args, propertyIds: ['humidity'] })
    assert.deepEqual(queries, [{ from: range.startTime, to: range.endTime, interval: null }])
    assert.equal(result.status, 'ok')
    assert.equal(result.complete, true)
    assert.equal(result.outputBindings.length, 1)
    const [binding] = result.outputBindings
    assert.equal(binding.shape, 'time-series.summary')
    assert.deepEqual(binding.fields.map(field => field.name), ['propertyId', 'propertyName', 'formattedValue'])
    assert.deepEqual(result.summary.properties.map(property => property.aggregate), ['MAX', 'MAX'])
    assert.deepEqual(binding.requestedRange, { start: range.startTime, end: range.endTime, zoneId: 'Asia/Tokyo' })
    assert.equal(binding.ordering, undefined)
    assert.equal(binding.observedRange, undefined)
    assert.equal(result.evidence.facts.bucketCount, undefined)
    assert.equal(binding.recordPath, '$.data')
    assert.equal(Object.keys(result.__clientToolOutputs).length, 1)
    assert.deepEqual(JSON.parse(JSON.stringify(result.__clientToolOutputs.output1.data)), [
      { propertyId: 'temp', propertyName: '热|度', value: 0, formattedValue: '0 C', unit: 'C' },
      { propertyId: 'humidity', propertyName: '湿度', value: 1.5, formattedValue: '1.5' },
    ])
    const count = await run({ ...args, agg: 'COUNT' })
    assert.equal(count.__clientToolOutputs.output1.data[0].unit, 'count')
    assert.equal(count.__clientToolOutputs.output1.data[0].formattedValue, '0')
    for (const override of [{}, { interval: null }, { interval: '' }, { interval: '1d' }]) {
      const series = await run({ startTime: range.startTime, endTime: range.endTime, propertyId: 'temp', ...override })
      assert.equal(queries.at(-1).interval, override.interval || '1m')
      assert.deepEqual(series.outputBindings.map(binding => binding.shape), ['time-series.aggregate'])
    }
  })

  test(entry + '整段按聚合方法区分计数与同名物理单位', async t => {
    const { run } = aggregateSession(t, async () => ({ result: [{ quantity: 4 }] }), {
      properties: [{ id: 'quantity', valueType: { type: 'int', unit: 'count', unitName: '件' } }],
    })
    const args = { ...range, propertyId: 'quantity', interval: 'whole' }
    const peak = await run({ ...args, agg: 'MAX' })
    assert.equal(peak.__clientToolOutputs.output1.data[0].formattedValue, '4 件')
    const count = await run({ ...args, agg: 'COUNT' })
    assert.equal(count.__clientToolOutputs.output1.data[0].formattedValue, '4')
  })

  test(entry + '整段不从分桶、缺列或不完整分页取值，空结果不补零', async t => {
    let response
    const { run } = aggregateSession(t, async () => ({ result: response }))
    const args = { ...range, propertyId: 'temp', interval: 'whole' }
    for (response of [[{ time: range.startTime, temp: 5 }], [{ timestamp: range.startTime, temp: 5 }],
      [{ createTime: range.startTime, temp: 5 }], [{ temp: 1 }, { temp: 2 }], [{ temp: true }], [{ temp: '5' }],
      [{}], [{ other: 1 }], { total: 2, data: [{ temp: 5 }] }]) {
      const partial = await run(args)
      assert.equal(partial.status, 'partial')
      assert.equal(partial.evidence.supportsAbsenceClaim, false)
      assert.equal(partial.evidence.outputBindings?.length || 0, 0)
    }
    for (response of [[{ temp: 1.5 }], [{ temp: -1 }]]) {
      const count = await run({ ...args, agg: 'COUNT' })
      assert.equal(count.status, 'partial')
      assert.equal(count.evidence.outputBindings?.length || 0, 0)
    }
    for (response of [[], [{ temp: null }]]) {
      const empty = await run(args)
      assert.equal(empty.status, 'empty')
      assert.equal(empty.summary.total, 0)
      assert.equal(empty.evidence.outputBindings?.length || 0, 0)
    }
  })

  test(entry + '聚合拒绝缺失、无效、倒置、冲突和超预算的时间范围，不发 POST', async t => {
    const posts = []
    const { reject } = aggregateSession(t, async url => { posts.push(url); return [] })
    const custom = { ...range, propertyId: 'temp', timeRange: 'custom' }
    for (const [overrides, code] of [
      [{ startTime: undefined }, 'TIME_RANGE_INCOMPLETE'],
      [{ endTime: undefined }, 'TIME_RANGE_INCOMPLETE'],
      [{ startTime: 'not-a-date' }, 'TIME_RANGE_INVALID_VALUE'],
      [{ endTime: '2025-02-30T12:00:00Z' }, 'TIME_RANGE_INVALID_VALUE'],
      [{ startTime: range.endTime + 1 }, 'TIME_RANGE_INVALID'],
      [{ endTime: range.startTime }, 'TIME_RANGE_INVALID'],
      [{ timeRange: '24h' }, 'TIME_RANGE_CONFLICT'],
      [{ endTime: range.startTime + 5000 * 60000 }, 'AGGREGATE_POINT_LIMIT'],
      [{ endTime: range.startTime + 91 * 86400000, interval: '1d' }, 'TIME_RANGE_TOO_LARGE'],
    ]) await reject({ ...custom, ...overrides }, code)
    await reject({ timeRange: '7d', interval: '1m', propertyId: 'temp' }, 'AGGREGATE_POINT_LIMIT')
    assert.deepEqual(posts, [])
  })

  test(entry + '聚合将同分钟标量和轨迹交付为一个完整的绑定桶', async t => {
    const start = Math.floor(range.startTime / 60000) * 60000
    const { run } = aggregateSession(t, async (_, body) => body.columns
      ? { result: [{ time: start, temp: 0 }] }
      : { result: { total: 1, data: [{ timestamp: start + 55000, value: [120, 30] }] } })
    const result = await run({ ...range, propertyIds: ['geo', 'temp'] })
    assert.equal(result.summary.total, 1)
    assert.equal(result.status, 'ok')
    assert.equal(result.complete, true)
    assert.equal(result.outputBindings[0].recordCount, 1)
    assert.deepEqual(result.__clientToolOutputs.output0, [
      { time: new Date(start).toISOString(), temp: 0, geo_longitude: 120, geo_latitude: 30 },
    ])
  })

  test(entry + '聚合拒绝非法方法和未知属性，省略方法与合法方法降级可区分', async t => {
    const posts = []
    const { run, reject } = aggregateSession(t, async (_, body) => {
      posts.push(body)
      return { result: [{ time: range.startTime, temp: 1, label: 0 }] }
    })
    for (const propertyId of ['temp', 'geo']) {
      for (const agg of ['bogus', 'constructor', ' ', null, ['AVG']]) {
        await reject({ ...range, propertyId, agg }, 'ENUM_UNSUPPORTED')
      }
    }
    await reject({ ...range, propertyIds: ['temp', 'missing'] }, 'PROPERTY_NOT_FOUND')
    assert.deepEqual(posts, [])
    const defaults = await run({ ...range, propertyIds: ['temp', 'label'] })
    assert.deepEqual(posts[0].columns.map(column => column.agg), ['AVG', 'COUNT'])
    assert.equal(defaults.summary.warnings, undefined)
    const fallback = await run({ ...range, propertyId: 'label', agg: 'AVG' })
    assert.equal(posts[1].columns[0].agg, 'COUNT')
    assert.equal(fallback.summary.warnings.length, 1)
    assert.equal(fallback.__clientToolOutputs.output0[0].label, 0)
  })

  test(entry + '模型不全时不能把仅有时间和无关列的桶作为完整证据', async t => {
    const { run } = aggregateSession(t, async () => ({
      result: [{ time: range.startTime, temp: 3, missing_format: '3' }],
    }), {})
    const result = await run({ ...range, propertyId: 'missing' })
    assert.equal(result.status, 'partial')
    assert.equal(result.complete, false)
    assert.equal(result.evidence.supportsAbsenceClaim, false)
    assert.ok(!result.__clientToolOutputs?.output0?.length)
  })

  test(entry + '聚合按旧模型 key 和 dataType 校验属性，缺列桶不覆盖有效的零值桶', async t => {
    const { run } = aggregateSession(t, async () => ({ result: [
      { time: range.startTime, temp: 0 },
      { time: range.endTime, temp: null, other: 2 },
    ] }), { properties: [null, { key: 'temp', dataType: 'double' }] })
    const result = await run({ ...range, propertyId: 'temp', agg: '平均值' })
    assert.equal(result.complete, false)
    assert.equal(result.status, 'partial')
    assert.equal(result.summary.total, 1)
    assert.equal(result.summary.properties[0].aggregate, 'AVG')
    assert.equal(result.outputBindings[0].complete, false)
    assert.deepEqual(result.__clientToolOutputs.output0, [{ time: new Date(range.startTime).toISOString(), temp: 0 }])
  })
}

// 共用真实工具编译路径，传统详情还经过宿主交付。Domain 直接执行时由上层运行时捕获异常。
for (const entry of ['传统详情', 'Domain', '统一详情', '通用分析']) {
  function aggregateRunner(t, post) {
    const device = { id: 'D', metadata: { properties: [
      ...metadata.properties,
      ...['int', 'long', 'integer'].map(type => ({ id: type, valueType: { type } })),
    ] } }
    transport(t, { get: async () => ({ result: device }), post })
    const runtime = entry === '传统详情' && instance(t, ref(device))
    let tool
    if (entry === '统一详情') {
      const service = createDeviceDetailAgentService(mapApiDevice(device, 'P'))
      t.after(() => service.dispose())
      tool = createDeviceDetailAgentTools(service).find(item => item.id === aggregate)
    } else if (entry === '通用分析') {
      tool = createDeviceAnalysisTools().find(item => item.id === aggregate).build()
    }
    return input => {
      const args = { ...range, timeRange: 'custom', ...input }
      if (runtime) return runtime.call(aggregate, args)
      if (entry === 'Domain') return domain(aggregate, { ...args, deviceId: 'D' })
      return tool.execute({
        ...args, deviceId: 'D', analysisMode: input.propertyId === 'geo' ? 'ordered_path' : 'statistics',
      }, {}, { id: 'agg', toolName: aggregate })
    }
  }

  test(entry + '拒绝无效聚合响应和空白总数后的缺页，数组内同名字段不影响成功判定', async t => {
    let response
    const run = aggregateRunner(t, async (_, body) => body.pageIndex === 0
      ? { result: { total: ' ', data: Array(1000).fill({ timestamp: range.startTime, value: [110, 30] }) } }
      : response)
    for (response of [undefined, null, { success: true, result: null }, { status: 403, message: 'denied' },
      { status: 503, result: [] }, { success: false, result: [] }, { result: { data: {} } },
      { result: { status: 403, data: [] } }, { data: [null] }]) {
      for (const propertyId of ['temp', 'geo']) {
        if (entry === 'Domain') {
          await assert.rejects(() => run({ propertyId }))
          continue
        }
        const result = await run({ propertyId })
        assert.equal(result.success, false, JSON.stringify(response))
        assert.notEqual(result.complete, true)
        assert.notEqual(result.evidence?.supportsAbsenceClaim, true)
        assert.equal(result.__clientToolOutputs, undefined)
      }
    }
    response = { status: 200, result: { data: [{ time: range.startTime, temp: 0, status: 403, success: false }] } }
    const valid = await run({ propertyId: 'temp' })
    assert.equal(valid.complete, true)
    assert.equal(valid.__clientToolOutputs.output0[0].temp, 0)
    response = { result: [] }
    assert.equal((await run({ propertyId: 'temp' })).status, 'empty')
  })

  test(entry + '轨迹次页总数倒退不能抹去已知缺口', async t => {
    const run = aggregateRunner(t, async (_, { pageIndex }) => ({ result: pageIndex
      ? { total: 0, data: [] }
      : { total: 1100, data: Array(1000).fill({ timestamp: range.startTime, value: [110, 30] }) }
    }))
    const result = await run({ propertyId: 'geo' })
    assert.equal(result.summary.rawRecordCount, 1000)
    assert.equal(result.complete, false)
    assert.equal(result.truncated, true)
    assert.equal(result.evidence.limitReason, 'records')
    assert.notEqual(result.evidence.supportsAbsenceClaim, true)
  })

  test(entry + '整数属性 AVG 允许小数均值并保留动态绑定', async t => {
    const run = aggregateRunner(t, async () => ({ result: [{ time: range.startTime, int: 1.5, long: 1.5, integer: 1.5 }] }))
    const ids = ['int', 'long', 'integer']
    const result = await run({ propertyIds: ids, agg: 'AVG' })
    assert.equal(result.complete, true)
    assert.deepEqual(result.outputBindings[0].fields.slice(1).map(field => field.type), ids.map(() => 'number'))
    for (const id of ids) assert.equal(result.__clientToolOutputs.output0[0][id], 1.5)
  })

  test(entry + '稀疏指标和非法数值未通过动态绑定时只能返回部分证据', async t => {
    let rows
    const run = aggregateRunner(t, async () => ({ result: rows }))
    for (rows of [
      [{ time: range.startTime, temp: 0, humidity: null }, { time: range.endTime, temp: null, humidity: 2 }],
      [{ time: range.startTime, temp: false }],
      [{ time: range.startTime, temp: 'invalid' }],
    ]) {
      const result = await run({ propertyIds: rows.length === 2 ? ['temp', 'humidity'] : ['temp'] })
      assert.equal(result.status, 'partial')
      for (const evidence of [result, result.evidence]) {
        assert.equal(evidence.complete, false)
        assert.equal(evidence.requestSatisfied, false)
        assert.equal(evidence.exhaustive, false)
        assert.ok(!evidence.outputBindings?.length)
      }
      assert.equal(result.evidence.supportsAbsenceClaim, false)
      assert.equal(result.__clientToolOutputs?.output0, undefined)
      assert.equal(result.evidence.facts.bucketCount, rows.length)
    }
  })
}

test('首页和详情从同一设备、同一属性的已声明记录绑定数值列，原始行和分页范围保持不变', async t => {
  const tool = 'device_property_raw_records'
  const { call } = instance(t)
  const args = { propertyId: 'temp', startTime: range.startTime, endTime: range.endTime }
  const reading = { deviceId: 'current', property: 'temp', type: 'double', unit: 'kW', unitLabel: '千瓦' }
  const data = [
    { ...reading, timestamp: range.endTime, value: 0, formatValue: '0.00 千瓦' },
    { ...reading, timestamp: range.startTime, value: 1.5, formatValue: '1.50 千瓦' },
  ]
  let requests = 0
  transport(t, { post: async (url, body) => {
    requests++
    assert.equal(url, '/device/instance/current/property/temp/_query')
    assert.deepEqual(body.terms, [{ column: 'timestamp', termType: 'btw', value: [range.startTime, range.endTime] }])
    return { result: { total: 3, data } }
  } })
  await assert.rejects(() => domain(tool, { ...args, deviceId: 'current' }, ['device/Product']), /noDevicePermission/)
  assert.equal(requests, 0)
  for (const result of [await domain(tool, { ...args, deviceId: 'current' }), await call(tool, args)]) {
    assert.equal(result.complete, false)
    assert.equal(result.truncated, true)
    assert.equal(result.summary.total, 3)
    const [binding] = result.outputBindings
    assert.deepEqual(binding.fields.map(field => field.name), ['timestamp', 'formattedValue', 'value'])
    assert.equal(binding.fields[0].encoding, 'epoch-millis')
    assert.equal(binding.fields[1].type, 'string')
    const value = binding.fields[2]
    assert.deepEqual([value.type, value.role, value.unit, value.unitLabel], ['number', 'measure', 'kw', '千瓦'])
    assert.equal(value.aggregation, undefined)
    assert.deepEqual(result.evidence.outputBindings, result.outputBindings)
    assert.deepEqual(result.__clientToolOutputs.output0.map(row => [row.value, row.formattedValue, row.unit]),
      [[0, '0.00 千瓦', 'kW'], [1.5, '1.50 千瓦', 'kW']])
  }
  assert.equal(requests, 2)
})

test('首页历史明细只标注本轮点名且原始行归属一致的设备，身份与单位分别核对', async t => {
  const row = { deviceId: 'meter_1-A', property: 'level', type: 'double', value: 0, timestamp: range.endTime }
  const args = { ...range, deviceId: row.deviceId, propertyId: row.property }
  let data = [row]
  transport(t, { post: async () => ({ result: { total: data.length, data } }) })
  const read = message => domain('device_property_raw_records', args, undefined, message)
  for (const unit of [undefined, 'm']) {
    data = [{ ...row, unit }]
    const result = await read('查meter_1-A的读数')
    assert.match(result.outputBindings[0].label, / · meter_1-A$/)
    assert.equal(result.evidence.outputBindings[0].label, result.outputBindings[0].label)
    assert.equal(result.__clientToolOutputs.output0[0].deviceId, undefined)
    assert.equal(result.outputBindings[0].fields.length, unit ? 3 : 2)
  }
  for (const message of [undefined, 'other', 'meter_1-A2', 'X-meter_1-A']) {
    assert.equal((await read(message)).outputBindings[0].label, undefined)
  }
  for (const invalid of [[], ...[{ deviceId: undefined }, { property: undefined }]
    .map(change => [row, { ...row, ...change }])]) {
    data = invalid
    assert.equal((await read(row.deviceId)).outputBindings[0]?.label, undefined)
  }
})

test('历史明细、摘要和仅计数均拒绝明确指向其他设备或属性的响应', async t => {
  const row = { deviceId: 'current', property: 'temp', timestamp: range.endTime, value: 3 }
  const args = { ...range, deviceId: row.deviceId, propertyId: row.property }
  const { call } = instance(t)
  let data
  transport(t, { post: async () => ({ result: { total: data.length, data } }) })
  for (const conflict of [{ deviceId: 'other' }, { property: 'other' }]) {
    data = [row, { ...row, ...conflict }]
    await assert.rejects(() => domain('device_property_raw_records', args), /Invalid device property query response/)
    await assert.rejects(() => domain('device_property_history_summary', args), /Invalid device property query response/)
    const result = await call('device_property_raw_records', { ...range, propertyId: row.property })
    assert.equal(result.success, false)
    assert.equal(result.__clientToolOutputs, undefined)
    data = [data[1]]
    await assert.rejects(() => domain('device_property_history_summary', { ...args, sampleLimit: 0 }),
      /Invalid device property query response/)
  }
})

test('原始记录缺证明或同页口径不一时只保留时间和展示列，不按首行、格式文本或当前物模型推断', async t => {
  const tool = 'device_property_raw_records'
  const { call } = instance(t)
  const first = { deviceId: 'current', property: 'temp', type: 'double', unit: '℃', timestamp: range.endTime, value: 1 }
  let data = []
  transport(t, { post: async () => ({ result: { total: data.length, data } }) })
  for (const unit of ['MW', 'mW']) {
    data = [{ ...first, unit }]
    const result = await call(tool, { propertyId: 'temp' })
    const field = result.outputBindings[0].fields.find(column => column.name === 'value')
    assert.equal(field.unitLabel, unit)
  }
  for (const invalid of [{ unit: 'u'.repeat(33) }, { unitLabel: 'x'.repeat(121) }]) {
    data = [{ ...first, ...invalid }]
    const result = await call(tool, { propertyId: 'temp' })
    assert.deepEqual(result.outputBindings[0].fields.map(field => field.name), ['timestamp', 'formattedValue'])
    assert.equal(result.__clientToolOutputs.output0[0].value, first.value)
  }
  for (const changes of [
    { deviceId: undefined }, { property: undefined },
    { type: 'float' }, { type: 'enum' }, { type: undefined }, { unit: '%' }, { unit: ' ' },
    { unitLabel: 'other' }, { value: '1' }, { value: null }, { value: false }, { value: Infinity },
    { value: undefined, formatValue: '42.00 ℃' },
  ]) {
    data = [first, { ...first, timestamp: range.startTime, ...changes }]
    const result = await call(tool, { propertyId: 'temp' })
    assert.deepEqual(result.outputBindings[0].fields.map(field => field.name), ['timestamp', 'formattedValue'])
    assert.equal(result.__clientToolOutputs.output0.length, 2)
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
    get: async url => { paths.push(url); return { result: { id: 'D', metadata } } },
    post: async url => { paths.push(url); return { result: [] } },
  })
  await assert.rejects(() => domain(aggregate, {}, ['device/Product']), /noDevicePermission/)
  await assert.rejects(() => domain(aggregate, { deviceId: ' ' }), { code: 'device.device_id_required' })
  assert.deepEqual(paths, [])
  const result = await domain(aggregate, { ...range, deviceId: ' D ', propertyId: 'temp' })
  assert.deepEqual(paths, ['/device-instance/D/stored-model', '/device-instance/D/agg/_query'])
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
  transport(t, { get: async () => ({ result: { id: 'D', metadata } }), post: async () => ({ result: rows }) })
  const args = { ...range, endTime: rows.at(-1).time, propertyId: 'temp', limit: 2 }
  const prepared = await domain(aggregate, { ...args, deviceId: 'D' })
  assert.equal(prepared.data.kind, 'ai-client-tool-record-stream/v1')
  assert.equal(prepared.data.bindingName, 'property-aggregate')
  assert.equal(prepared.data.limits.fallbackSampleLimit, 2)
  const consumed = []
  await prepared.data.source.consume(row => consumed.push(row), { signal: new AbortController().signal })
  assert.deepEqual(consumed.map(row => row.temp), rows.map(row => row.temp))
  let uploads = 0
  const inline = await call(aggregate, args, {
    upload: async path => { uploads++; return { path } }, toUri: path => 'fs://' + path,
  })
  assert.equal(uploads, 0)
  assert.equal(inline.complete, true)
  assert.equal(inline.truncated, false)
  assert.equal(inline.outputBindings[0].recordCount, 500)
  assert.equal(inline.outputBindings[0].path, '$.data.sample')
  assert.equal(inline.outputBindings[0].fields[1].name, 'temp')
  assert.deepEqual(inline.data.sample, consumed)
  assert.equal(inline.evidence.facts.bucketCount, 500)
})

test('适配器的显式路径只传入流描述符，此处仅校验字段和交付前的完整性', async t => {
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

for (const count of [2040, 3800]) test(`整份回复超限时写出全部 ${count} 行，拒写、无回执或无服务均保留部分结果标志`, async t => {
  const { call } = instance(t)
  const rows = Array.from({ length: count }, (_, i) => ({ time: range.startTime + i * 60000, temp: i }))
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
  assert.deepEqual(paths, ['/device-instance/page/agg/_query', '/device-instance/general/stored-model', '/device-instance/general/agg/_query'])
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
  assert.deepEqual(paths, ['/device-instance/D/stored-model', '/device-instance/D/stored-model'])
})
