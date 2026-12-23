import { map } from 'rxjs/operators'
import { wsClient } from '@jetlinks-web/core'
import { randomString } from '@jetlinks-web/utils'
import { onScopeDispose, ref, type Ref } from 'vue'
import type { TraceObservation } from '../../../../../../utils/deviceTraceObservation'
import * as traceUtils from '../../../../../../utils/deviceTraceLog'

export type TraceEventItem = {
  key: string
  traceId?: string
  type?: string
  /** 后端 TraceData.logLevel（如 INFO、WARN） */
  logLevel?: string
  operation?: string
  observation?: TraceObservation
  /** 链路步骤开始时间（毫秒，与纳秒二选一或同时存在） */
  startTime?: number
  endTime?: number
  /** 纳秒时间戳（优先参与排序与展示） */
  startTimeNano?: string | number | bigint
  endTimeNano?: string | number | bigint
  detail?: string
  error?: boolean
  upstream?: boolean
  downstream?: boolean
  [k: string]: any
}

export type TraceGroup = {
  key: string
  traceId: string
  traceIds?: string[]
  messageId?: string
  upstream?: boolean
  downstream?: boolean
  version?: number
  events: TraceEventItem[]
}

const MAX_TRACE_GROUPS = traceUtils.MAX_TRACE_GROUPS

function dedupeGroupEvents(group: TraceGroup): void {
  group.events = traceUtils.dedupeTraceEvents(group.events)
}

function mergeTraceIds(target: TraceGroup, source: TraceGroup): void {
  target.traceIds = traceUtils.collectTraceIds(
    target.traceId,
    source.traceId,
    target.traceIds,
    source.traceIds,
  )
}

function hasSpanRelation(a: TraceGroup, b: TraceGroup): boolean {
  return traceUtils.hasTraceSpanRelation(a, b)
}

export function normalizeDeviceTraceEvent(payload: TraceEventItem, detail: unknown = payload.detail): TraceEventItem {
  return {
    ...payload,
    key: payload.key || randomString(),
    ...traceUtils.normalizeTraceEventFields(payload, detail),
  }
}

function trimGroupEventsToLimit(group: TraceGroup): void {
  group.events = traceUtils.trimTraceGroupEvents(group.events)
}

function trimTraceGroupsToLimit(groups: TraceGroup[]): TraceGroup[] {
  return traceUtils.trimTraceGroups(groups)
}

function markTraceGroupUpdated(group: TraceGroup): void {
  group.version = (typeof group.version === 'number' ? group.version : 0) + 1
}

/**
 * 传统详情 TraceLog 会话。响应式分组、批处理队列与 WebSocket 订阅均由本 Hook 独占。
 * 设备切换、暂停或卸载时调用方负责触发 unsubscribe，Hook 释放帧调度并冲刷当前批次，迟到帧不会跨会话保存。
 * 这里保留 device-debug 主题和独立 append 行为，共享工具只负责纯解析、时间轴和容量边界。
 */
export function useDeviceTraceLog(deviceId: Ref<string | undefined>) {
  const traceGroups = ref<TraceGroup[]>([])
  let socketSub: { unsubscribe: () => void } | undefined

  let pendingPayloads: TraceEventItem[] = []
  let rafId: number | null = null
  let subscriptionEpoch = 0

  const mergeGroupMeta = (target: TraceGroup, source: TraceGroup) => {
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

  const mergeDuplicateMessageIdGroups = (modifiedGroups: Set<TraceGroup>) => {
    const groupsSnapshot = [...traceGroups.value]
    const firstGroupByMessageId = new Map<string, TraceGroup>()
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
      if (removeIdx >= 0) {
        traceGroups.value.splice(removeIdx, 1)
      }
      modifiedGroups.add(first)
    }
  }

  const mergeDuplicateTraceIdGroups = (modifiedGroups: Set<TraceGroup>) => {
    const groupsSnapshot = [...traceGroups.value]
    const firstGroupByTraceId = new Map<string, TraceGroup>()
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
      if (removeIdx >= 0) {
        traceGroups.value.splice(removeIdx, 1)
      }
      modifiedGroups.add(first)
    }
  }

  const mergeBySpanRelation = (modifiedGroups: Set<TraceGroup>) => {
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
    const modifiedGroups = new Set<TraceGroup>()

    for (const raw of batch) {
      const ev = normalizeDeviceTraceEvent(raw)
      const tid = String(ev.traceId ?? '_no_trace_')
      const mid = traceUtils.normalizeTraceKey(ev.messageId ?? (ev as Record<string, unknown>).message_id)
      let idxByMessage = -1
      if (mid) {
        idxByMessage = traceGroups.value.findIndex((g) => g.messageId === mid)
      }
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
        const newGroup: TraceGroup = {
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

    // 兜底：批次内若已存在多个相同 messageId 的分组，做整组归并（非单事件并入）
    mergeDuplicateMessageIdGroups(modifiedGroups)
    // 兜底：相同 traceId 的分组也应整组归并
    mergeDuplicateTraceIdGroups(modifiedGroups)
    // 兜底：按 span/parentSpan 关联归并（下发与应答跨 trace 时）
    mergeBySpanRelation(modifiedGroups)

    for (const g of modifiedGroups) {
      if (!traceGroups.value.includes(g)) continue
      dedupeGroupEvents(g)
      g.events.sort(traceUtils.compareTraceLogEvents)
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

  const enqueue = (payload: TraceEventItem) => {
    pendingPayloads.push(payload)
    scheduleFlush()
  }

  const pushOrMergeGroup = (payload: TraceEventItem) => {
    enqueue(payload)
  }

  const subscribe = () => {
    unsubscribe()
    const id = deviceId.value
    if (!id) return
    const epoch = subscriptionEpoch
    const wsId = `device-debug-${id}`
    const topic = `/debug/device/${id}/trace`
    socketSub = wsClient
      .getWebSocket(wsId, topic, {})
      ?.pipe(map((res: any) => (res != null && res.payload !== undefined ? res.payload : res)))
      .subscribe((payload: any) => {
        if (epoch !== subscriptionEpoch) return
        const typeStr = payload?.type != null ? String(payload.type).toLowerCase() : ''
        if (typeStr === 'log') {
          pushOrMergeGroup({
            key: randomString(),
            ...payload,
            type: 'log',
          })
          return
        }
        pushOrMergeGroup({ key: randomString(), ...payload })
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

  onScopeDispose(() => {
    unsubscribe()
    clear()
  })

  return {
    traceGroups,
    appendTracePayload: pushOrMergeGroup,
    subscribe,
    unsubscribe,
    clear,
  }
}
