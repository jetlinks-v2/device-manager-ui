import type { DataCapabilityRequest } from '@jetlinks-web-core/data-capability'
import { request as defaultRequest, wsClient } from '@jetlinks-web/core'
import { map, type Subscription } from 'rxjs'

export interface DevicePropertyWsSubscription {
  unsubscribe(): void
}

export interface DevicePropertyWsHandlers {
  next: (payload: unknown) => void
  error: (error: unknown) => void
  complete: () => void
}

export type DevicePropertyWsSubscriber = (
  requestId: string,
  topic: string,
  params: Record<string, unknown>,
  handlers: DevicePropertyWsHandlers,
) => DevicePropertyWsSubscription | undefined

export interface WebSocketLike {
  readonly readyState: number
  send(data: string): void
  close(code?: number, reason?: string): void
  onopen: ((event: unknown) => void) | null
  onmessage: ((event: { data: unknown }) => void) | null
  onerror: ((event: unknown) => void) | null
  onclose: ((event: unknown) => void) | null
}

export type WebSocketFactory = (url: string) => WebSocketLike

export interface ManagedWsTransportOptions {
  wsFactory?: WebSocketFactory
  connectTimeoutMs?: number
  heartbeatMs?: number
  healthCheckMs?: number
}

interface PooledSubscriberEntry {
  requestId: string
  topic: string
  parameter: Record<string, unknown>
  handlers: DevicePropertyWsHandlers
}

interface PooledConnection {
  url: string
  ws: WebSocketLike
  subscribers: Map<string, PooledSubscriberEntry>
  pendingIds: string[]
  heartbeatTimer?: ReturnType<typeof setInterval>
  connectTimer?: ReturnType<typeof setTimeout>
  closed: boolean
}

const WS_OPEN = 1
const DEFAULT_CONNECT_TIMEOUT_MS = 8_000
const DEFAULT_HEARTBEAT_MS = 15_000
const DEFAULT_HEALTH_CHECK_MS = 12_000

const pooledConnections = new Map<string, PooledConnection>()

const defaultWebSocketFactory: WebSocketFactory = (url) => {
  const Ctor = (globalThis as { WebSocket?: new (target: string) => WebSocketLike }).WebSocket
  if (typeof Ctor !== 'function') {
    throw new Error('WebSocket is unavailable in current runtime')
  }
  return new Ctor(url)
}

function sendJson(ws: WebSocketLike, payload: Record<string, unknown>): boolean {
  if (ws.readyState !== WS_OPEN) return false
  try {
    ws.send(JSON.stringify(payload))
    return true
  } catch {
    return false
  }
}

function clearPoolTimers(pool: PooledConnection) {
  if (pool.heartbeatTimer) {
    clearInterval(pool.heartbeatTimer)
    pool.heartbeatTimer = undefined
  }
  if (pool.connectTimer) {
    clearTimeout(pool.connectTimer)
    pool.connectTimer = undefined
  }
}

function closePool(pool: PooledConnection, error?: unknown) {
  if (pool.closed) return
  pool.closed = true
  clearPoolTimers(pool)
  if (pooledConnections.get(pool.url) === pool) {
    pooledConnections.delete(pool.url)
  }
  const entries = [...pool.subscribers.values()]
  pool.subscribers.clear()
  pool.pendingIds = []
  try {
    pool.ws.close()
  } catch {
    // ignore close error during teardown
  }
  if (error !== undefined) {
    entries.forEach((entry) => {
      try {
        entry.handlers.error(error)
      } catch {
        // isolate subscriber callback failures
      }
    })
  }
}

function createPooledConnection(
  url: string,
  options: ManagedWsTransportOptions,
): PooledConnection | undefined {
  const factory = options.wsFactory ?? defaultWebSocketFactory
  const connectTimeoutMs = options.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS
  const heartbeatMs = options.heartbeatMs ?? DEFAULT_HEARTBEAT_MS

  let ws: WebSocketLike
  try {
    ws = factory(url)
  } catch {
    return undefined
  }

  const pool: PooledConnection = {
    url,
    ws,
    subscribers: new Map(),
    pendingIds: [],
    closed: false,
  }

  const flushPending = () => {
    const ids = pool.pendingIds.splice(0, pool.pendingIds.length)
    for (const id of ids) {
      const entry = pool.subscribers.get(id)
      if (!entry) continue
      sendJson(pool.ws, {
        id: entry.requestId,
        topic: entry.topic,
        parameter: entry.parameter,
        type: 'sub',
      })
    }
  }

  const startHeartbeat = () => {
    if (pool.heartbeatTimer || pool.closed) return
    pool.heartbeatTimer = setInterval(() => {
      if (pool.closed || pool.ws.readyState !== WS_OPEN) return
      sendJson(pool.ws, { type: 'ping' })
    }, heartbeatMs)
  }

  pool.connectTimer = setTimeout(() => {
    if (!pool.closed && pool.ws.readyState !== WS_OPEN) {
      closePool(pool, new Error('WebSocket connection timed out'))
    }
  }, connectTimeoutMs)

  ws.onopen = () => {
    if (pool.closed) return
    if (pool.connectTimer) {
      clearTimeout(pool.connectTimer)
      pool.connectTimer = undefined
    }
    flushPending()
    startHeartbeat()
  }

  ws.onmessage = (event) => {
    if (pool.closed) return
    let message: Record<string, unknown>
    try {
      message = typeof event?.data === 'string'
        ? JSON.parse(event.data)
        : (event?.data && typeof event.data === 'object' ? event.data as Record<string, unknown> : {})
    } catch {
      return
    }

    const type = String(message.type || '')
    if (type === 'pong') return

    const requestId = typeof message.requestId === 'string' ? message.requestId : ''
    if (type === 'error') {
      const error = new Error(typeof message.message === 'string' && message.message ? message.message : 'WebSocket error')
      if (requestId) {
        const entry = pool.subscribers.get(requestId)
        if (entry) {
          pool.subscribers.delete(requestId)
          entry.handlers.error(error)
          if (!pool.subscribers.size) closePool(pool)
        }
      } else {
        closePool(pool, error)
      }
      return
    }

    const entry = requestId ? pool.subscribers.get(requestId) : undefined
    if (!entry) return
    if (type === 'complete') {
      pool.subscribers.delete(requestId)
      entry.handlers.complete()
      if (!pool.subscribers.size) closePool(pool)
    } else if (type === 'result') {
      entry.handlers.next('payload' in message ? message.payload : message)
    }
  }

  ws.onerror = (event) => {
    closePool(pool, event ?? new Error('WebSocket transport error'))
  }

  ws.onclose = (event) => {
    closePool(pool, event ?? new Error('WebSocket closed'))
  }

  pooledConnections.set(url, pool)
  if (ws.readyState === WS_OPEN) {
    if (pool.connectTimer) {
      clearTimeout(pool.connectTimer)
      pool.connectTimer = undefined
    }
    startHeartbeat()
  }
  return pool
}

export function subscribePooledWebSocket(
  url: string,
  requestId: string,
  topic: string,
  params: Record<string, unknown>,
  handlers: DevicePropertyWsHandlers,
  options: ManagedWsTransportOptions = {},
): DevicePropertyWsSubscription | undefined {
  let pool = pooledConnections.get(url)
  if (!pool || pool.closed) {
    pool = createPooledConnection(url, options)
  }
  if (!pool) return undefined

  const entry: PooledSubscriberEntry = {
    requestId,
    topic,
    parameter: params,
    handlers,
  }
  pool.subscribers.set(requestId, entry)

  if (pool.ws.readyState === WS_OPEN) {
    sendJson(pool.ws, { id: requestId, topic, parameter: params, type: 'sub' })
  } else {
    pool.pendingIds.push(requestId)
  }

  const activePool = pool
  let unsubscribed = false
  return {
    unsubscribe() {
      if (unsubscribed) return
      unsubscribed = true
      if (!activePool.subscribers.delete(requestId)) return
      if (!activePool.closed && activePool.ws.readyState === WS_OPEN) {
        sendJson(activePool.ws, { id: requestId, type: 'unsub' })
      }
      if (!activePool.subscribers.size) {
        closePool(activePool)
      }
    },
  }
}

function resolveActiveGlobalWsClient(): Record<string, unknown> | undefined {
  const client = wsClient as unknown as Record<string, unknown> | undefined
  if (!client) return undefined
  const isMicroApp = typeof window !== 'undefined' && Boolean((window as unknown as Record<string, unknown>).__MICRO_APP_ENVIRONMENT__)
  if (isMicroApp && client.wsClient && typeof client.wsClient === 'object') {
    return client.wsClient as Record<string, unknown>
  }
  return client
}

function subscribeGlobalWsClient(
  requestId: string,
  topic: string,
  params: Record<string, unknown>,
  handlers: DevicePropertyWsHandlers,
  options: ManagedWsTransportOptions = {},
): DevicePropertyWsSubscription | undefined {
  if (typeof wsClient?.getWebSocket !== 'function') return undefined

  const activeClient = resolveActiveGlobalWsClient()
  if (
    activeClient
    && 'url' in activeClient
    && !activeClient.url
    && !activeClient.isConnected
  ) {
    return undefined
  }

  const observable = wsClient.getWebSocket(requestId, topic, params)
  if (!observable || typeof observable.subscribe !== 'function') return undefined

  const healthCheckMs = options.healthCheckMs ?? DEFAULT_HEALTH_CHECK_MS
  let tornDown = false
  let healthTimer: ReturnType<typeof setInterval> | undefined
  let subscription: Subscription | undefined

  const teardown = () => {
    if (tornDown) return
    tornDown = true
    if (healthTimer) {
      clearInterval(healthTimer)
      healthTimer = undefined
    }
    subscription?.unsubscribe?.()
  }

  subscription = observable
    .pipe(map((res: unknown) => (
      res && typeof res === 'object' && 'payload' in (res as Record<string, unknown>)
        ? (res as Record<string, unknown>).payload
        : res
    )))
    .subscribe({
      next: payload => {
        if (!tornDown) handlers.next(payload)
      },
      error: error => {
        if (tornDown) return
        teardown()
        handlers.error(error)
      },
      complete: () => {
        if (tornDown) return
        teardown()
        handlers.complete()
      },
    })

  // 平台全局 wsClient 在断连/重连后不会主动 error 或重发 sub，因此定期巡检连通态并触发降级。
  if (activeClient && 'isConnected' in activeClient) {
    let disconnectedCycles = 0
    healthTimer = setInterval(() => {
      if (tornDown) return
      const current = resolveActiveGlobalWsClient()
      if (current && current.isConnected === false) {
        disconnectedCycles += 1
        if (disconnectedCycles >= 1) {
          teardown()
          handlers.error(new Error('Global WebSocket client disconnected'))
        }
      } else {
        disconnectedCycles = 0
      }
    }, healthCheckMs)
  }

  return {
    unsubscribe: teardown,
  }
}

/**
 * 按运行时身份路由实时属性 WebSocket：
 * 1. client 声明 getWebSocketUrl() 时使用同身份连接池；URL 为空时直接返回 undefined 交由上层降级。
 * 2. 独立自定义 client 未提供 getWebSocketUrl() 时禁止借用全局 wsClient，避免跨身份/租户串用。
 * 3. 主应用默认 request 复用平台全局 wsClient，并附带断连巡检确保降级轮询真实可达。
 */
export function createClientScopedWsSubscriber(
  client: DataCapabilityRequest = defaultRequest,
  options: ManagedWsTransportOptions = {},
): DevicePropertyWsSubscriber {
  return (requestId, topic, params, handlers) => {
    if (typeof client.getWebSocketUrl === 'function') {
      const wsUrl = client.getWebSocketUrl()
      if (!wsUrl) return undefined
      return subscribePooledWebSocket(wsUrl, requestId, topic, params, handlers, options)
    }
    if (client !== defaultRequest) {
      return undefined
    }
    return subscribeGlobalWsClient(requestId, topic, params, handlers, options)
  }
}

export function resetPooledDevicePropertyWsForTests() {
  for (const pool of [...pooledConnections.values()]) {
    closePool(pool)
  }
  pooledConnections.clear()
}
