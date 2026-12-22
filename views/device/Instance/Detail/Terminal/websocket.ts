import { Observable, type Subscriber } from 'rxjs'
import { notification } from 'ant-design-vue'
import { getToken } from '@jetlinks-web/utils'
import { getBaseApi } from '@jetlinks-web-core/utils'
import { TOKEN_KEY_URL } from '@jetlinks-web/constants'

export interface TerminalMessage extends Record<string, unknown> {
  requestId?: string
  type?: string
  message?: string
  payload?: {sessionId?: string; output?: string}
}
interface SubscriptionEntry { frame: string; listeners: Set<Subscriber<TerminalMessage>> }
interface TerminalConnection {
  deviceId: string
  socket?: WebSocket
  attempts: number
  closed: boolean
  heartbeat?: ReturnType<typeof setInterval>
  reconnect?: ReturnType<typeof setTimeout>
  subscriptions: Map<string, SubscriptionEntry>
  queue: {id: string; frame: string}[]
}
const connections = new Map<string, TerminalConnection>()
const maxAttempts = 100

function connection(deviceId: string): TerminalConnection {
  const existing = connections.get(deviceId)
  if (existing) return existing
  const entry: TerminalConnection = {deviceId, attempts: 0, closed: false, subscriptions: new Map(), queue: []}
  connections.set(deviceId, entry)
  return entry
}
function clearTimers(entry: TerminalConnection) {
  if (entry.heartbeat) clearInterval(entry.heartbeat)
  if (entry.reconnect) clearTimeout(entry.reconnect)
  entry.heartbeat = undefined
  entry.reconnect = undefined
}
function scheduleReconnect(entry: TerminalConnection) {
  if (entry.closed || entry.reconnect || entry.attempts >= maxAttempts) return
  if (entry.heartbeat) clearInterval(entry.heartbeat)
  entry.heartbeat = undefined
  entry.reconnect = setTimeout(() => {
    entry.reconnect = undefined
    if (!entry.closed) connect(entry)
  }, 5000 * entry.attempts)
}

/** 每个设备持有一条终端通道，旧 socket 的迟到事件不会操作新连接。 */
function connect(entry: TerminalConnection): WebSocket | undefined {
  const token = getToken()
  if (!token || entry.closed) return
  if (entry.socket) return entry.socket
  if (entry.attempts >= maxAttempts) return
  entry.attempts++
  const url = `${document.location.protocol.replace('http', 'ws')}//${document.location.host}${getBaseApi()}/edge/device/${entry.deviceId}/_ws/messaging/${token}?${TOKEN_KEY_URL}=${token}`
  const socket = entry.socket = new WebSocket(url)
  socket.onopen = () => {
    if (entry.closed || entry.socket !== socket) return
    clearTimers(entry)
    entry.attempts = 0
    entry.heartbeat = setInterval(() => {
      if (entry.socket === socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({type:'ping'}))
    }, 2000)
    // 重连先恢复活跃订阅，再按进入顺序发送离线期间缓存的数据。
    const subscriptions = new Set([...entry.subscriptions.values()].map(item => item.frame))
    subscriptions.forEach(frame => socket.send(frame))
    const pending = entry.queue.splice(0)
    pending.forEach(item => { if (!subscriptions.has(item.frame)) socket.send(item.frame) })
  }
  const disconnect = () => {
    if (entry.socket !== socket) return
    entry.socket = undefined
    scheduleReconnect(entry)
  }
  socket.onclose = disconnect
  socket.onerror = () => { disconnect(); socket.close() }
  socket.onmessage = event => {
    if (entry.closed || entry.socket !== socket) return
    let value: unknown
    try { value = JSON.parse(String(event.data)) } catch { return }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return
    const data = value as TerminalMessage
    if (data.type === 'error') notification.error({key:'error',message:data.message})
    const listeners = data.requestId ? entry.subscriptions.get(data.requestId)?.listeners : undefined
    // complete 会同步触发 Observable teardown，使用快照避免迭代中的删除影响其他消费者。
    for (const listener of [...listeners || []]) {
      if (data.type === 'complete') listener.complete()
      else if (data.type === 'result') listener.next(data)
    }
  }
  return socket
}

export function initWebSocket(deviceId: string) {
  const entry = connection(deviceId)
  entry.closed = false
  return connect(entry)
}
function send(entry: TerminalConnection, id: string, frame: string) {
  const socket = initWebSocket(entry.deviceId)
  if (socket?.readyState === WebSocket.OPEN) socket.send(frame)
  else if (socket) entry.queue.push({id,frame})
}

/** 订阅的 teardown 仅移除自身消费者，最后一个消费者离开时发送取消消息。 */
export function getWebSocket(id: string, topic: string, parameter: Record<string, unknown>, deviceId: string) {
  return new Observable<TerminalMessage>(subscriber => {
    const entry = connection(deviceId)
    const frame = JSON.stringify({id,topic,parameter,type:'sub'})
    let subscription = entry.subscriptions.get(id)
    if (!subscription) {
      subscription = {frame,listeners:new Set()}
      entry.subscriptions.set(id,subscription)
      subscription.listeners.add(subscriber)
      send(entry,id,frame)
    } else subscription.listeners.add(subscriber)
    return () => {
      subscription.listeners.delete(subscriber)
      if (subscription.listeners.size || entry.subscriptions.get(id) !== subscription) return
      entry.subscriptions.delete(id)
      entry.queue = entry.queue.filter(item => item.id !== id)
      if (entry.socket?.readyState === WebSocket.OPEN) entry.socket.send(JSON.stringify({id,type:'unsub'}))
    }
  })
}
export function sendWebSocketMessage(id: string, topic: string, parameter: Record<string, unknown>, deviceId: string) {
  const entry = connection(deviceId)
  send(entry,id,JSON.stringify({id,topic,parameter,type:'sub'}))
}

/** 手动关闭先停止重连与心跳，再关闭 socket，兼容原有不带参数的全量关闭入口。 */
export function closeWs(deviceId?: string) {
  const entries = deviceId ? [connections.get(deviceId)].filter((item): item is TerminalConnection => Boolean(item)) : [...connections.values()]
  for (const entry of entries) {
    entry.closed = true
    clearTimers(entry)
    const socket = entry.socket
    entry.socket = undefined
    entry.queue = []
    const listeners = [...entry.subscriptions.values()].flatMap(item => [...item.listeners])
    entry.subscriptions.clear()
    listeners.forEach(listener => listener.complete())
    socket?.close()
    connections.delete(entry.deviceId)
  }
}
