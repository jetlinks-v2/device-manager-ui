import { onScopeDispose, ref, type Ref } from 'vue'
import { map } from 'rxjs/operators'
import { wsClient } from '@jetlinks-web/core'
import { randomString } from '@jetlinks-web/utils'
import type { TraceObservation } from '../../../../../utils/deviceTraceObservation'
import * as traceUtils from '../../../../../utils/deviceTraceLog'

export type IotTraceEventItem = {
  key: string
  traceId?: string
  type?: string
  logLevel?: string
  operation?: string
  observation?: TraceObservation
  startTime?: number
  endTime?: number
  startTimeNano?: string | number | bigint
  endTimeNano?: string | number | bigint
  detail?: string
  message?: string
  error?: boolean
  upstream?: boolean
  downstream?: boolean
  [k: string]: any
}

export type IotTraceGroup = {
  key: string
  traceId: string
  traceIds?: string[]
  messageId?: string
  upstream?: boolean
  downstream?: boolean
  version?: number
  events: IotTraceEventItem[]
}

const MAX_TRACE_GROUPS = traceUtils.MAX_TRACE_GROUPS

function dedupeGroupEvents(group: IotTraceGroup): void {
  group.events = traceUtils.dedupeTraceEvents(group.events)
}

function mergeTraceIds(target: IotTraceGroup, source: IotTraceGroup): void {
  target.traceIds = traceUtils.collectTraceIds(
    target.traceId,
    source.traceId,
    target.traceIds,
    source.traceIds,
  )
}

function hasSpanRelation(a: IotTraceGroup, b: IotTraceGroup): boolean {
  return traceUtils.hasTraceSpanRelation(a, b)
}

export function compareIotTraceEvents(a: IotTraceEventItem, b: IotTraceEventItem) {
  return traceUtils.compareTraceLogEvents(a, b)
}

export function formatIotTraceEventDuration(ev: IotTraceEventItem): string {
  return traceUtils.formatTraceDuration(ev)
}

export function formatIotTraceEventTime(ev: IotTraceEventItem): string {
  const ms = traceUtils.eventMaxTraceTimeMs(ev)
  if (!ms) return '-'
  const date = new Date(ms)
  if (Number.isNaN(date.getTime())) return '-'
  const pad = (input: number, width = 2) => String(input).padStart(width, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}`
}

function groupLastActivityMs(group: IotTraceGroup): number {
  if (!group.events.length) return 0
  return Math.max(...group.events.map((event) => traceUtils.eventMaxTraceTimeMs(event)))
}

export function iotTraceGroupLastTime(group: IotTraceGroup): number {
  return groupLastActivityMs(group)
}

function trimGroupEventsToLimit(group: IotTraceGroup): void {
  group.events = traceUtils.trimTraceGroupEvents(group.events)
}

function trimTraceGroupsToLimit(groups: IotTraceGroup[]): IotTraceGroup[] {
  return traceUtils.trimTraceGroups(groups)
}

function buildEventItem(payload: IotTraceEventItem): IotTraceEventItem {
  return {
    ...payload,
    key: payload.key || randomString(),
    ...traceUtils.normalizeTraceEventFields(payload),
  }
}

function markTraceGroupUpdated(group: IotTraceGroup): void {
  group.version = (typeof group.version === 'number' ? group.version : 0) + 1
}

/**
 * 设备列表 TraceLog 会话。traceGroups 与待处理队列由本 Hook 独占写入，调用方只消费快照与操作方法。
 * 订阅由设备 ID 显式触发，设备变化、清空、停用和卸载时先取消帧调度再退订，避免迟到事件写入旧会话。
 * 该 Hook 保留列表历史 append 与 iot-device-debug 主题契约，纯解析、排序和裁剪委托给无副作用工具。
 */
export function useIotDeviceTraceLog(deviceId: Ref<string | undefined>) {
  const traceGroups = ref<IotTraceGroup[]>([])
  let socketSub: { unsubscribe: () => void } | undefined
  let pendingPayloads: IotTraceEventItem[] = []
  let rafId: number | null = null
  let subscriptionEpoch = 0

  const mergeGroupMeta = (target: IotTraceGroup, source: IotTraceGroup) => {
    if (!target.messageId && source.messageId) target.messageId = source.messageId
    mergeTraceIds(target, source)
    if (typeof source.upstream === 'boolean') {
      if (typeof target.upstream !== 'boolean') target.upstream = source.upstream
      else if (target.upstream !== source.upstream) target.upstream = undefined
    }
    if (typeof source.downstream === 'boolean') {
      if (typeof target.downstream !== 'boolean') target.downstream = source.downstream
      else if (target.downstream !== source.downstream) target.downstream = undefined
    }
  }

  const mergeGroupsByIndex = (targetIdx: number, sourceIdx: number): number => {
    if (targetIdx === sourceIdx) return targetIdx
    const groups = traceGroups.value
    const target = groups[targetIdx]
    const source = groups[sourceIdx]
    if (!target || !source) return targetIdx
    target.events.push(...source.events)
    mergeGroupMeta(target, source)
    dedupeGroupEvents(target)
    groups.splice(sourceIdx, 1)
    return sourceIdx < targetIdx ? targetIdx - 1 : targetIdx
  }

  const mergeDuplicateMessageIdGroups = (modifiedGroups: Set<IotTraceGroup>) => {
    const groupsSnapshot = [...traceGroups.value]
    const firstGroupByMessageId = new Map<string, IotTraceGroup>()
    for (const g of groupsSnapshot) {
      if (!g.messageId) continue
      const first = firstGroupByMessageId.get(g.messageId)
      if (!first) {
        firstGroupByMessageId.set(g.messageId, g)
        continue
      }
      if (first === g) continue
      first.events.push(...g.events)
      mergeGroupMeta(first, g)
      dedupeGroupEvents(first)
      const removeIdx = traceGroups.value.indexOf(g)
      if (removeIdx >= 0) traceGroups.value.splice(removeIdx, 1)
      modifiedGroups.add(first)
    }
  }

  const mergeDuplicateTraceIdGroups = (modifiedGroups: Set<IotTraceGroup>) => {
    const groupsSnapshot = [...traceGroups.value]
    const firstGroupByTraceId = new Map<string, IotTraceGroup>()
    for (const g of groupsSnapshot) {
      const tid = String(g.traceId ?? '_no_trace_')
      const first = firstGroupByTraceId.get(tid)
      if (!first) {
        firstGroupByTraceId.set(tid, g)
        continue
      }
      if (first === g) continue
      first.events.push(...g.events)
      mergeGroupMeta(first, g)
      dedupeGroupEvents(first)
      const removeIdx = traceGroups.value.indexOf(g)
      if (removeIdx >= 0) traceGroups.value.splice(removeIdx, 1)
      modifiedGroups.add(first)
    }
  }

  const mergeBySpanRelation = (modifiedGroups: Set<IotTraceGroup>) => {
    let changed = true
    while (changed) {
      changed = false
      const list = traceGroups.value
      outer: for (let i = 0; i < list.length; i++) {
        for (let j = i + 1; j < list.length; j++) {
          const a = list[i]
          const b = list[j]
          if (!a || !b) continue
          if (!hasSpanRelation(a, b)) continue
          a.events.push(...b.events)
          mergeGroupMeta(a, b)
          dedupeGroupEvents(a)
          list.splice(j, 1)
          modifiedGroups.add(a)
          changed = true
          break outer
        }
      }
    }
  }

  const findGroupIndexByTraceId = (traceId: string): number => {
    const n = traceUtils.normalizeTraceIdText(traceId)
    if (!n) return -1
    return traceGroups.value.findIndex((g) => {
      const primary = traceUtils.normalizeTraceIdText(g.traceId)
      if (primary === n) return true
      return (g.traceIds || []).some((id) => traceUtils.normalizeTraceIdText(id) === n)
    })
  }

  const flushPending = () => {
    if (!pendingPayloads.length) return
    const batch = pendingPayloads
    pendingPayloads = []
    const modifiedGroups = new Set<IotTraceGroup>()

    for (const raw of batch) {
      const ev = buildEventItem(raw)
      const tid = String(ev.traceId ?? '_no_trace_')
      const mid = traceUtils.normalizeTraceKey(ev.messageId ?? (ev as Record<string, unknown>).message_id)
      let idxByMessage = -1
      if (mid) idxByMessage = traceGroups.value.findIndex((g) => g.messageId === mid)
      let idxByTrace = findGroupIndexByTraceId(tid)
      if (idxByMessage >= 0 && idxByTrace >= 0 && idxByMessage !== idxByTrace) {
        idxByMessage = mergeGroupsByIndex(idxByMessage, idxByTrace)
        idxByTrace = idxByMessage
      }
      const idx = idxByMessage >= 0 ? idxByMessage : idxByTrace
      if (idx >= 0) {
        const g = traceGroups.value[idx]
        g.events.push(ev)
        if (mid && !g.messageId) g.messageId = mid
        if (typeof ev.upstream === 'boolean') {
          if (typeof g.upstream !== 'boolean') g.upstream = ev.upstream
          else if (g.upstream !== ev.upstream) g.upstream = undefined
        }
        if (typeof ev.downstream === 'boolean') {
          if (typeof g.downstream !== 'boolean') g.downstream = ev.downstream
          else if (g.downstream !== ev.downstream) g.downstream = undefined
        }
        modifiedGroups.add(g)
      } else {
        const newGroup: IotTraceGroup = {
          key: randomString(),
          traceId: tid,
          traceIds: traceUtils.normalizeTraceIdText(tid) ? [traceUtils.normalizeTraceIdText(tid)] : [],
          ...(mid ? { messageId: mid } : {}),
          upstream: ev.upstream,
          downstream: ev.downstream,
          version: 0,
          events: [ev],
        }
        traceGroups.value.push(newGroup)
        modifiedGroups.add(newGroup)
      }
    }

    mergeDuplicateMessageIdGroups(modifiedGroups)
    mergeDuplicateTraceIdGroups(modifiedGroups)
    mergeBySpanRelation(modifiedGroups)

    for (const g of modifiedGroups) {
      if (!traceGroups.value.includes(g)) continue
      dedupeGroupEvents(g)
      g.events.sort(compareIotTraceEvents)
      trimGroupEventsToLimit(g)
      markTraceGroupUpdated(g)
    }

    if (traceGroups.value.length > MAX_TRACE_GROUPS) {
      traceGroups.value = trimTraceGroupsToLimit(traceGroups.value)
    }
  }

  const scheduleFlush = () => {
    if (rafId != null) return
    rafId = requestAnimationFrame(() => {
      rafId = null
      flushPending()
    })
  }

  const enqueue = (payload: IotTraceEventItem) => {
    pendingPayloads.push(payload)
    scheduleFlush()
  }

  /** Appends persisted trace rows through the same grouping and de-duplication path as live WebSocket events. */
  const appendTracePayload = (payload: IotTraceEventItem) => {
    enqueue({
      ...payload,
      key: payload.key || randomString(),
    })
  }

  const subscribe = () => {
    unsubscribe()
    const id = deviceId.value
    if (!id) return
    const epoch = subscriptionEpoch
    socketSub = wsClient
      .getWebSocket(`iot-device-debug-${id}`, `/debug/device/${id}/trace`, {})
      ?.pipe(map((res: any) => (res != null && res.payload !== undefined ? res.payload : res)))
      .subscribe((payload: any) => {
        if (epoch !== subscriptionEpoch) return
        const typeStr = payload?.type != null ? String(payload.type).toLowerCase() : ''
        enqueue({
          key: randomString(),
          ...payload,
          ...(typeStr === 'log' ? { type: 'log' } : {}),
        })
      })
  }

  const unsubscribe = () => {
    subscriptionEpoch += 1
    if (rafId != null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
    flushPending()
    socketSub?.unsubscribe()
    socketSub = undefined
  }

  const clear = () => {
    pendingPayloads = []
    if (rafId != null) {
      cancelAnimationFrame(rafId)
      rafId = null
    }
    traceGroups.value = []
  }

  onScopeDispose(() => { unsubscribe(); clear() })

  return {
    traceGroups,
    subscribe,
    unsubscribe,
    clear,
    appendTracePayload,
  }
}
