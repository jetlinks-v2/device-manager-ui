import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { Subject, firstValueFrom } from 'rxjs'

const require = createRequire(import.meta.url)
const ts = require('typescript')
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

function createLoader(overrides = {}) {
  const cache = new Map()
  const load = (absPath) => {
    if (cache.has(absPath)) return cache.get(absPath)
    const exportsObj = {}
    cache.set(absPath, exportsObj)
    const output = ts.transpileModule(readFileSync(absPath, 'utf8'), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        esModuleInterop: true,
        target: ts.ScriptTarget.ES2022,
      },
      fileName: absPath,
    }).outputText
    new Function('exports', 'require', output)(exportsObj, (id) => {
      if (Object.hasOwn(overrides, id)) return overrides[id]
      if (id.startsWith('@jetlinks-web-core/object-capability/')) {
        return load(resolve(root, `../../jetlinks-web-core/src/${id.slice('@jetlinks-web-core/'.length)}.ts`))
      }
      if (id.startsWith('@device-manager-ui/')) {
        return load(resolve(root, `${id.slice('@device-manager-ui/'.length)}.ts`))
      }
      if (id.startsWith('.')) {
        return load(resolve(dirname(absPath), `${id}.ts`))
      }
      return require(id)
    })
    return exportsObj
  }
  return load
}

function createBaseMocks(extra = {}) {
  return {
    '@jetlinks-web-core/locales': { __esModule: true, default: { global: { t: key => key } } },
    '@jetlinks-web-core/data-capability': {
      getDataCapabilityRequest: ctx => ctx?.request,
    },
    '@jetlinks-web/core': {
      request: {
        get: async () => ({ success: true, result: {} }),
        post: async () => ({ success: true, result: [] }),
      },
      wsClient: {
        url: '',
        isConnected: false,
        getWebSocket: () => undefined,
      },
    },
    ...extra,
  }
}

const sampleDetailResponse = (overrides = {}) => ({
  success: true,
  result: {
    id: 'dev-1',
    name: '一号空压机',
    productId: 'prod-1',
    independentMetadata: false,
    productMetadata: JSON.stringify({
      properties: [
        {
          id: 'temperature',
          name: '温度',
          valueType: { type: 'float', unit: 'celsius', unitName: '' },
          expands: { isKeyMetric: true, type: ['read', 'report'] },
        },
        {
          id: 'running',
          name: '运行状态',
          valueType: { type: 'boolean', unit: 'noUnits' },
          expands: { isKeyMetric: true, type: ['read', 'write'] },
        },
        {
          id: 'motor',
          name: '电机状态',
          valueType: { type: 'object' },
          expands: { type: ['read'] },
        },
        {
          id: 'location',
          name: '坐标',
          valueType: { type: 'geoPoint' },
          expands: { type: ['read'] },
        },
        {
          id: 'mode',
          name: '模式',
          valueType: { type: 'string' },
          expands: { type: ['read'] },
        },
      ],
    }),
    ...overrides,
  },
})

function createMockSocket() {
  const sent = []
  let closed = false
  const socket = {
    readyState: 0,
    sent,
    get closed() { return closed },
    onopen: null,
    onmessage: null,
    onerror: null,
    onclose: null,
    send(data) {
      sent.push(JSON.parse(data))
    },
    close() {
      closed = true
      socket.readyState = 3
    },
    emitOpen() {
      socket.readyState = 1
      socket.onopen?.({})
    },
    emitMessage(payload) {
      socket.onmessage?.({ data: JSON.stringify(payload) })
    },
    emitClose() {
      socket.readyState = 3
      socket.onclose?.({})
    },
  }
  return socket
}

test('loadDevicePropertyOptions 缺 deviceId 返回空，支持搜索并按 client / release / scope 隔离缓存', async () => {
  const load = createLoader(createBaseMocks())
  const service = load(resolve(root, 'dataCapabilities/devicePropertyMonitoring.service.ts'))
  let detailCalls = 0
  let currentRelease = 'rel-a'
  const sharedClient = {
    getWebSocketUrl: () => `wss://example.test/messaging/${currentRelease}`,
    async get(url) {
      detailCalls += 1
      assert.equal(url, '/device-instance/dev-1/detail')
      return sampleDetailResponse({ name: `设备-${currentRelease}` })
    },
    async post() {
      return { success: true, result: [] }
    },
  }

  assert.deepEqual(await service.loadDevicePropertyOptions({}, undefined, sharedClient), [])
  assert.equal(detailCalls, 0)

  const all = await service.loadDevicePropertyOptions({ deviceId: 'dev-1' }, undefined, sharedClient, 'proj-1')
  assert.equal(all.length, 5)
  assert.equal(all[0].label, '温度')
  assert.equal(detailCalls, 1)

  const searched = await service.loadDevicePropertyOptions({ deviceId: 'dev-1', keyword: '运行' }, undefined, sharedClient, 'proj-1')
  assert.deepEqual(searched, [{ label: '运行状态', value: 'running' }])
  const searchedById = await service.loadDevicePropertyOptions({ deviceId: 'dev-1', keyword: 'running' }, undefined, sharedClient, 'proj-1')
  assert.deepEqual(searchedById, [{ label: '运行状态', value: 'running' }])
  assert.equal(detailCalls, 1, '同一 client + release + scope 命中 30s 缓存')

  // 切换 runtimeScopeKey 或 getWebSocketUrl()（外链 release 切换）必须隔离缓存。
  await service.loadDevicePropertyOptions({ deviceId: 'dev-1' }, undefined, sharedClient, 'proj-2')
  assert.equal(detailCalls, 2)

  currentRelease = 'rel-b'
  await service.loadDevicePropertyOptions({ deviceId: 'dev-1' }, undefined, sharedClient, 'proj-2')
  assert.equal(detailCalls, 3)
})

test('设备实时属性：双基数输出、保留 0/false、处理 formatValue:null 与对象属性、乱序时间戳防护及降级', async () => {
  const load = createLoader(createBaseMocks())
  const service = load(resolve(root, 'dataCapabilities/devicePropertyMonitoring.service.ts'))
  let dashboardCalls = 0

  const client = {
    async get() {
      return sampleDetailResponse()
    },
    async post(url, body) {
      dashboardCalls += 1
      assert.equal(url, '/dashboard/_multi')
      assert.equal(body[0].object, 'prod-1')
      return {
        success: true,
        result: [
          {
            data: {
              property: 'temperature',
              timestamp: 1_700_000_005_000,
              value: { property: 'temperature', value: 0, formatValue: null },
            },
          },
          // 乱序更旧的样本不能覆盖上面的 1_700_000_005_000
          {
            data: {
              property: 'temperature',
              timestamp: 1_700_000_001_000,
              value: { property: 'temperature', value: 99, formatValue: '99℃' },
            },
          },
          {
            data: {
              property: 'running',
              timestamp: 1_700_000_005_000,
              value: { property: 'running', value: false, formatValue: '' },
            },
          },
          // 对象类型属性带内部 id，不能被误当成属性名，也不能丢失对象值
          {
            data: {
              property: 'motor',
              timestamp: 1_700_000_005_000,
              value: { id: 'm1', rpm: 1500 },
            },
          },
        ],
      }
    },
  }

  // 1) 非 live 模式：双基数输出（顶层映射首项 + items 列表）
  const snapshot = await firstValueFrom(service.createDeviceRealtimePropertiesStream(
    { deviceId: 'dev-1', propertyIds: ['temperature', 'running', 'motor'] },
    { live: false },
    client,
  ))
  assert.equal(dashboardCalls, 1)
  assert.equal(snapshot.data.property, 'temperature')
  assert.equal(snapshot.data.value, 0)
  assert.equal(snapshot.data.numberValue, 0)
  assert.equal(snapshot.data.unit, '℃')
  assert.equal(snapshot.data.formatValue, '0℃')
  assert.equal(snapshot.data.items.length, 3)
  assert.equal(snapshot.data.items[1].value, false)
  assert.equal(snapshot.data.items[1].formatValue, 'false')
  assert.equal(snapshot.data.items[1].unit, '')
  assert.deepEqual(snapshot.data.items[2].value, { id: 'm1', rpm: 1500 })
  assert.equal(snapshot.data.items[2].numberValue, null)

  // 2) live 模式：首帧 HTTP + WS 增量 + 乱序拒绝 + 重复回放去重 + 异常后降级轮询
  const emissions = []
  let wsHandlers
  let unsubscribed = false
  const sub = service.createDeviceRealtimePropertiesStream(
    { deviceId: 'dev-1', propertyIds: ['temperature', 'motor'] },
    {
      live: true,
      throttleMs: 15,
      fallbackPollMs: 40,
      subscribeWs(_reqId, topic, params, handlers) {
        assert.equal(topic, '/dashboard/device/prod-1/properties/realTime')
        assert.deepEqual(params.properties, ['temperature', 'motor'])
        wsHandlers = handlers
        return {
          unsubscribe() {
            unsubscribed = true
          },
        }
      },
    },
    client,
  ).subscribe(event => emissions.push(event.data))

  await new Promise(r => setTimeout(r, 25))
  assert.equal(emissions.length, 1)
  assert.equal(emissions[0].value, 0)

  // 重复同时间戳同值回放与更旧时间戳均应被忽略，不触发多余 emit
  wsHandlers.next({
    data: { property: 'temperature', timestamp: 1_700_000_005_000, value: { property: 'temperature', value: 0 } },
  })
  wsHandlers.next({
    data: { property: 'temperature', timestamp: 1_700_000_002_000, value: { property: 'temperature', value: 88 } },
  })
  await new Promise(r => setTimeout(r, 35))
  assert.equal(emissions.length, 1)

  // 推送新温度 + 新对象属性（含内层 id）+ 已带单位 formatValue 不应双重拼单位
  wsHandlers.next({
    data: { property: 'temperature', timestamp: 1_700_000_010_000, value: { property: 'temperature', value: 25.3, formatValue: '25.3°C' } },
  })
  wsHandlers.next({
    data: { property: 'motor', timestamp: 1_700_000_010_000, value: { id: 'm1', rpm: 1800 } },
  })
  await new Promise(r => setTimeout(r, 35))
  assert.equal(emissions.length, 2)
  assert.equal(emissions[1].value, 25.3)
  assert.equal(emissions[1].formatValue, '25.3°C')
  assert.deepEqual(emissions[1].items[1].value, { id: 'm1', rpm: 1800 })

  // 模拟 WS 断连 -> 触发 HTTP 降级轮询
  const callsBeforeError = dashboardCalls
  wsHandlers.error(new Error('ws down'))
  await new Promise(r => setTimeout(r, 65))
  assert.ok(dashboardCalls > callsBeforeError, 'WS 异常后应平滑降级为 HTTP 轮询')

  sub.unsubscribe()

  // 3) 同步 unsubscribe 时不能泄漏 wsSub
  let syncUnsubscribed = false
  let syncSub
  syncSub = service.createDeviceRealtimePropertiesStream(
    { deviceId: 'dev-1', propertyIds: ['temperature'] },
    {
      live: true,
      throttleMs: 5,
      subscribeWs(_reqId, _topic, _params, handlers) {
        handlers.next({ data: { property: 'temperature', timestamp: 1_700_000_099_000, value: 30 } })
        syncSub.unsubscribe()
        return {
          unsubscribe() {
            syncUnsubscribed = true
          },
        }
      },
    },
    client,
  ).subscribe()
  await new Promise(r => setTimeout(r, 25))
  assert.equal(syncUnsubscribed, true, '同步取消订阅时必须回收 wsSub')
  assert.equal(unsubscribed, false)

  // 4) 缺少 productId 时不得拿 deviceId 调 /dashboard/_multi，且流应正常完成不空转轮询
  let missingProductPosts = 0
  const noProductClient = {
    async get() { return sampleDetailResponse({ productId: null }) },
    async post() { missingProductPosts += 1; return { success: true, result: [] } },
  }
  let completed = false
  const noProductEmissions = []
  await new Promise((resolveDone) => {
    service.createDeviceRealtimePropertiesStream(
      { deviceId: 'dev-1', propertyIds: ['temperature'] },
      { live: true, fallbackPollMs: 20 },
      noProductClient,
    ).subscribe({
      next: v => noProductEmissions.push(v.data),
      complete: () => { completed = true; resolveDone() },
    })
  })
  assert.equal(missingProductPosts, 0)
  assert.equal(completed, true)
  assert.equal(noProductEmissions.length, 1)
})

test('WebSocket 传输路由：按 getWebSocketUrl 池化隔离、阻止非默认 client 串用全局 wsClient、探测全局断连', async () => {
  const globalSubSubject = new Subject()
  let globalCalls = 0
  const mockGlobalWsClient = {
    url: '',
    isConnected: false,
    getWebSocket() {
      globalCalls += 1
      return globalSubSubject.asObservable()
    },
  }
  const defaultReq = { get: async () => ({}), post: async () => ({}) }
  const load = createLoader(createBaseMocks({
    '@jetlinks-web/core': {
      request: defaultReq,
      wsClient: mockGlobalWsClient,
    },
  }))
  const wsMod = load(resolve(root, 'dataCapabilities/devicePropertyRealtimeWs.ts'))

  // 1) client.getWebSocketUrl 返回 undefined -> 直接返回 undefined，绝不触碰全局 wsClient
  const emptyUrlClient = { ...defaultReq, getWebSocketUrl: () => undefined }
  const sub1 = wsMod.createClientScopedWsSubscriber(emptyUrlClient)('r1', '/t', {}, { next() {}, error() {}, complete() {} })
  assert.equal(sub1, undefined)
  assert.equal(globalCalls, 0)

  // 2) 非默认独立 client 无 getWebSocketUrl -> 绝不串用全局 wsClient
  const isolatedClient = { get: async () => ({}), post: async () => ({}) }
  const sub2 = wsMod.createClientScopedWsSubscriber(isolatedClient)('r2', '/t', {}, { next() {}, error() {}, complete() {} })
  assert.equal(sub2, undefined)
  assert.equal(globalCalls, 0)

  // 3) 同一 getWebSocketUrl 的两个订阅共享一条连接，消息路由与 error/close 正确传播并在全部退订后关闭
  const createdSockets = []
  const tokenClient = {
    get: async () => ({}),
    post: async () => ({}),
    getWebSocketUrl: () => 'wss://share.test/messaging/tok-1',
  }
  const subscriber = wsMod.createClientScopedWsSubscriber(tokenClient, {
    wsFactory: (url) => {
      const sock = createMockSocket()
      sock.url = url
      createdSockets.push(sock)
      return sock
    },
    heartbeatMs: 60_000,
    connectTimeoutMs: 5_000,
  })

  const receivedA = []
  const errorsB = []
  const handleA = subscriber('req-a', '/dashboard/device/p1/properties/realTime', { deviceId: 'd1' }, {
    next: p => receivedA.push(p),
    error() {},
    complete() {},
  })
  const handleB = subscriber('req-b', '/dashboard/device/p1/properties/realTime', { deviceId: 'd2' }, {
    next() {},
    error: e => errorsB.push(e),
    complete() {},
  })
  assert.equal(createdSockets.length, 1, '同 URL 应复用同一个 WebSocket 连接')
  createdSockets[0].emitOpen()
  assert.equal(createdSockets[0].sent.filter(m => m.type === 'sub').length, 2)

  createdSockets[0].emitMessage({ type: 'result', requestId: 'req-a', payload: { value: 12 } })
  assert.deepEqual(receivedA, [{ value: 12 }])

  createdSockets[0].emitMessage({ type: 'error', requestId: 'req-b', message: 'forbidden' })
  assert.equal(errorsB.length, 1)
  assert.match(errorsB[0].message, /forbidden/)

  handleA.unsubscribe()
  handleB.unsubscribe()
  assert.equal(createdSockets[0].closed, true, '最后一个订阅退订后关闭连接')

  // 4) 主应用默认 client：未初始化 url 时返回 undefined；已连接后断连通过健康检查触发 error 降级
  const uninitSub = wsMod.createClientScopedWsSubscriber(defaultReq)('r3', '/t', {}, { next() {}, error() {}, complete() {} })
  assert.equal(uninitSub, undefined)

  mockGlobalWsClient.url = 'wss://main.test/messaging/ok'
  mockGlobalWsClient.isConnected = true
  let globalError = null
  const activeGlobalSub = wsMod.createClientScopedWsSubscriber(defaultReq, { healthCheckMs: 25 })(
    'r4',
    '/t',
    {},
    { next() {}, error: e => { globalError = e }, complete() {} },
  )
  assert.ok(activeGlobalSub)
  mockGlobalWsClient.isConnected = false
  await new Promise(r => setTimeout(r, 45))
  assert.ok(globalError instanceof Error, '全局 wsClient 断连后应触发降级 error')
  activeGlobalSub.unsubscribe()
  wsMod.resetPooledDevicePropertyWsForTests()
})

test('设备历史属性：Safari 本地时间解析、正序排列、COUNT 无单位、别名回退、非数值/非标量拦截与严格数值转换', async () => {
  const load = createLoader(createBaseMocks())
  const service = load(resolve(root, 'dataCapabilities/devicePropertyMonitoring.service.ts'))
  const calls = []
  const client = {
    async get() {
      return sampleDetailResponse()
    },
    async post(url, body) {
      calls.push({ url, body })
      if (url.endsWith('/agg/_query')) {
        if (body.columns[0].agg === 'COUNT') {
          return {
            success: true,
            result: [
              { time: '2026-12-30', temperature_COUNT: '42' },
              { time: '2026-12-29', temperature_COUNT: 0 },
            ],
          }
        }
        return {
          success: true,
          result: [
            { time: '2026-12-30 11:00:00', temperature_AVG: '24.5' },
            { time: '2026-12-30 10:00:00', temperature_AVG: '22.1' },
          ],
        }
      }
      return {
        success: true,
        result: {
          data: [
            { timestamp: 1_700_000_020_000, value: [], formatValue: '' },
            { timestamp: 1_700_000_010_000, value: '   ', formatValue: null },
            { timestamp: 1_700_000_005_000, value: 0, formatValue: null },
          ],
        },
      }
    },
  }

  // 1) AVG 聚合：解析空格时间与字符串数值，且按时间正序输出
  const aggRows = await service.loadDevicePropertyHistory({
    deviceId: 'dev-1',
    propertyId: 'temperature',
    agg: 'AVG',
    startTime: 1_700_000_000_000,
    endTime: 1_700_003_600_000,
    limit: 200,
  }, undefined, client)
  assert.equal(aggRows.length, 2)
  assert.equal(aggRows[0].time, '2026-12-30 10:00:00')
  assert.equal(aggRows[0].value, 22.1)
  assert.equal(aggRows[0].numberValue, 22.1)
  assert.equal(aggRows[0].formatValue, '22.1℃')
  assert.ok(aggRows[0].timestamp < aggRows[1].timestamp)

  // 2) COUNT 聚合：不带物理单位（不输出 "42℃"），保留 0，支持 boolean 属性计数
  const countRows = await service.loadDevicePropertyHistory({
    deviceId: 'dev-1',
    propertyId: 'temperature',
    agg: 'COUNT',
    interval: '1d',
    startTime: 1_700_000_000_000,
    endTime: 1_700_172_800_000,
    limit: 200,
  }, undefined, client)
  assert.equal(countRows[0].time, '2026-12-29')
  assert.equal(countRows[0].value, 0)
  assert.equal(countRows[0].unit, '')
  assert.equal(countRows[0].formatValue, '0')
  assert.equal(countRows[1].value, 42)
  assert.equal(countRows[1].unit, '')
  assert.equal(countRows[1].formatValue, '42')

  // 3) RAW 原始记录：严格数值转换不把 [] / "   " 错转成 0，且保留真实 0
  const rawRows = await service.loadDevicePropertyHistory({
    deviceId: 'dev-1',
    propertyId: 'temperature',
    agg: 'RAW',
    startTime: 1_700_000_000_000,
    endTime: 1_700_000_100_000,
    limit: 50,
  }, undefined, client)
  assert.equal(rawRows[0].value, 0)
  assert.equal(rawRows[0].numberValue, 0)
  assert.equal(rawRows[0].formatValue, '0℃')
  assert.equal(rawRows[1].numberValue, null)
  assert.equal(rawRows[2].numberValue, null)

  // 4) 非数值标量（boolean / string）与非标量（geoPoint）均禁止数值聚合
  for (const propId of ['running', 'mode', 'location']) {
    await assert.rejects(
      () => service.loadDevicePropertyHistory({
        deviceId: 'dev-1',
        propertyId: propId,
        agg: 'AVG',
        startTime: 1_700_000_000_000,
        endTime: 1_700_003_600_000,
        limit: 50,
      }, undefined, client),
      /nonScalarAggregation/,
    )
  }

  // 5) 超过 500 桶点数预算被拦截
  await assert.rejects(
    () => service.loadDevicePropertyHistory({
      deviceId: 'dev-1',
      propertyId: 'temperature',
      agg: 'AVG',
      interval: '1m',
      startTime: 1_700_000_000_000,
      endTime: 1_700_000_000_000 + 24 * 60 * 60 * 1000,
      limit: 200,
    }, undefined, client),
    /pointLimitExceeded/,
  )
})

test('devicePropertyMonitoringProvider 注册契约、参数校验、双基数输出 Schema 与 live 透传', async () => {
  const load = createLoader(createBaseMocks())
  const providerMod = load(resolve(root, 'dataCapabilities/devicePropertyMonitoringProvider.ts'))
  const provider = providerMod.default
  const loaded = provider.load()

  assert.equal(loaded.sources.length, 2)
  assert.equal(loaded.optionSources.length, 1)

  const realtime = loaded.sources.find(s => s.id === 'device.property.realtime')
  const history = loaded.sources.find(s => s.id === 'device.property.history')
  const options = loaded.optionSources[0]

  assert.equal(realtime.outputSchema.type, 'object')
  assert.equal(realtime.outputSchema.properties.items.type, 'array')
  assert.deepEqual(realtime.modes, ['snapshot', 'poll', 'stream'])
  assert.deepEqual(history.modes, ['snapshot', 'poll'])

  assert.throws(() => providerMod.toRealtimeQuery({ query: {} }), /invalidDeviceId/)
  assert.throws(() => providerMod.toHistoryQuery({ query: { deviceId: 'dev-1' } }), /invalidPropertyId/)
  assert.throws(() => providerMod.toHistoryQuery({
    query: { deviceId: 'dev-1', propertyId: 'temperature', startTime: 2000, endTime: 1000 },
  }), /invalidTimeRange/)

  const client = {
    async get() { return sampleDetailResponse() },
    async post() {
      return {
        success: true,
        result: [{ data: { property: 'temperature', timestamp: 1_700_000_001_000, value: 18 } }],
      }
    },
  }

  const optRes = await options.query({ query: { deviceId: 'dev-1' } }, { request: client, parameters: { projectId: 'p1' } })
  assert.equal(optRes.total, 5)

  const snap = await firstValueFrom(realtime.create().query(
    { query: { deviceId: 'dev-1', propertyIds: ['temperature'] }, live: false },
    { request: client, parameters: { projectId: 'p1' } },
  ))
  assert.equal(snap.data.value, 18)
  assert.equal(snap.data.items.length, 1)
})

test('默认账号的实时属性使用平台 WS，自定义请求不会借用账号连接', async () => {
  const request = {
    get: async () => sampleDetailResponse(),
    post: async () => ({ success: true, result: [] }),
  }
  const socket = new Subject()
  const topics = []
  const load = createLoader(createBaseMocks({
    '@jetlinks-web-core/data-capability': {
      getDataCapabilityRequest: context => context.request ?? { ...request },
    },
    '@jetlinks-web/core': {
      request,
      wsClient: {
        getWebSocket(_id, topic) {
          topics.push(topic)
          return socket
        },
      },
    },
  }))
  const provider = load(resolve(root, 'dataCapabilities/devicePropertyMonitoringProvider.ts')).default
  const realtime = provider.load().sources.find(s => s.id === 'device.property.realtime')
  const query = { query: { deviceId: 'dev-1', propertyIds: ['temperature'] }, live: true }
  await firstValueFrom(realtime.create().query(query, {}))
  await firstValueFrom(realtime.create().query(query, { request: { ...request } }))
  assert.deepEqual(topics, ['/dashboard/device/prod-1/properties/realTime'])
  assert.equal(socket.observed, false)
})

test('WS 断开后逐属性合并轮询快照，保留较新值并在销毁后停止轮询', async t => {
  const service = createLoader(createBaseMocks())(resolve(root, 'dataCapabilities/devicePropertyMonitoring.service.ts'))
  const sample = (property, seconds, value) => ({ data: { property, timestamp: 1_700_000_000_000 + seconds * 1000, value } })
  const snapshots = [
    [sample('temperature', 5, 20), sample('running', 5, false)],
    [sample('temperature', 5, 20), sample('running', 11, true)],
    [sample('temperature', 12, 26)],
  ]
  let calls = 0, ws
  const frames = []
  const sub = service.createDeviceRealtimePropertiesStream(
    { deviceId: 'dev-1', propertyIds: ['temperature', 'running'] },
    {
      live: true, throttleMs: 1, fallbackPollMs: 5,
      subscribeWs(_id, _topic, _params, handlers) {
        ws = handlers
        return { unsubscribe() {} }
      },
    },
    {
      get: async () => sampleDetailResponse(),
      post: async () => ({ success: true, result: snapshots[calls++] ?? [] }),
    },
  ).subscribe(({ data }) => frames.push(data))
  t.after(() => sub.unsubscribe())
  await new Promise(resolve => setImmediate(resolve))
  ws.next(sample('temperature', 10, 25))
  await new Promise(resolve => setTimeout(resolve, 10))
  ws.error(new Error('disconnected'))
  await new Promise(resolve => setTimeout(resolve, 35))
  sub.unsubscribe()
  const count = calls
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.equal(calls, count)
  assert.deepEqual(frames.map(frame => [frame.value, frame.items[1].value]), [
    [20, false], [25, false], [25, true], [26, true],
  ])
  assert.equal(frames[2].timestamp, 1_700_000_010_000)
})
