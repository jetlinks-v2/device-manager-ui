<script lang="ts">
import type { IotDevice } from '@device-manager-ui/views/device/list/types'

interface DeviceLatestProp {
  key: string
  name: string
  value: string
  unit?: string
  timestamp?: number
}

interface DeviceRecentAlarm {
  id?: string
  name?: string
  description?: string
  createTime?: number
}

interface DevicePreviewCacheEntry {
  device?: IotDevice
  latestProps: DeviceLatestProp[]
  alarmCount: number
  alarmSummary: string
  recentAlarms: DeviceRecentAlarm[]
}

const PREVIEW_CACHE_LIMIT = 64
const previewCache = new Map<string, DevicePreviewCacheEntry>()

function readPreviewCache(key: string) {
  const entry = previewCache.get(key)
  if (!entry) return undefined
  previewCache.delete(key)
  previewCache.set(key, entry)
  return entry
}

function writePreviewCache(key: string, entry: DevicePreviewCacheEntry) {
  previewCache.delete(key)
  previewCache.set(key, entry)
  while (previewCache.size > PREVIEW_CACHE_LIMIT) {
    const oldest = previewCache.keys().next().value as string | undefined
    if (oldest === undefined) break
    previewCache.delete(oldest)
  }
}
</script>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { request } from '@jetlinks-web/core'
import type { ObjectPreviewProps } from '@jetlinks-web-core/types/object-presentation'
import type { IotDevice } from '@device-manager-ui/views/device/list/types'
import { getDeviceDetail_api } from '../../api/device'

const props = defineProps<ObjectPreviewProps>()
const { t } = useI18n({ useScope: 'local', messages: {
  zh: { status: '连接状态', latest: '最新数据', report: '最近上报', alarms: '告警', noData: '暂无数据', loading: '加载中', failed: '读取失败', alarmCount: '{count} 条待处理', noAlarm: '暂无待处理告警', online: '在线', offline: '离线', notActive: '未激活', fault: '故障' },
  en: { status: 'Connection', latest: 'Latest values', report: 'Last report', alarms: 'Alarms', noData: 'No data', loading: 'Loading', failed: 'Unable to load', alarmCount: '{count} pending', noAlarm: 'No pending alarms', online: 'Online', offline: 'Offline', notActive: 'Not active', fault: 'Fault' },
  ja: { status: '接続状態', latest: '最新データ', report: '最終報告', alarms: 'アラーム', noData: 'データなし', loading: '読み込み中', failed: '読み込みに失敗しました', alarmCount: '{count} 件の未処理', noAlarm: '未処理のアラームはありません', online: 'オンライン', offline: 'オフライン', notActive: '未アクティブ', fault: '障害' },
} })

const loading = ref(false)
const error = ref('')
const device = ref<IotDevice>()
const latestProps = ref<DeviceLatestProp[]>([])
const alarmCount = ref(0)
const alarmSummary = ref('')
const recentAlarms = ref<DeviceRecentAlarm[]>([])
let epoch = 0

function text(value: unknown) {
  if (value && typeof value === 'object') {
    const item = value as { text?: unknown; value?: unknown; label?: unknown }
    return String(item.text ?? item.label ?? item.value ?? '').trim()
  }
  return String(value ?? '').trim()
}
function time(value: unknown) {
  const stamp = Number(value || 0)
  return stamp > 0 ? new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' }).format(stamp) : t('noData')
}
function unwrap<T>(value: unknown): T | undefined {
  if (value && typeof value === 'object' && 'result' in value) return (value as { result?: T }).result
  return value as T
}

const statusText = computed(() => {
  const raw = text(device.value?.connectionStatusText || device.value?.connectionStatus || device.value?.status).toLowerCase()
  if (['online', 'connected'].includes(raw)) return t('online')
  if (['offline', 'disconnected'].includes(raw)) return t('offline')
  if (['notactive', 'disabled'].includes(raw)) return t('notActive')
  if (['fault', 'alarm'].includes(raw)) return t('fault')
  return text(device.value?.connectionStatusText || device.value?.status) || t('noData')
})
const statusTone = computed(() => {
  const raw = text(device.value?.connectionStatus || device.value?.status).toLowerCase()
  return raw === 'online' ? 'success' : raw === 'offline' ? 'warning' : raw === 'fault' || raw === 'alarm' ? 'error' : 'neutral'
})
const values = computed(() => {
  const fromDevice = (device.value?.latestValues || [])
    .filter(item => item && item.value !== undefined)
    .slice(0, 6)
    .map(item => ({
      key: String(item.entryId || item.column || item.name),
      name: String(item.name || item.column || ''),
      value: String(item.value),
      unit: item.unit ? String(item.unit) : undefined,
      timestamp: Number(item.timestamp || item.valueSince || 0),
    }))
  return fromDevice.length ? fromDevice : latestProps.value
})
const latestReportStamp = computed(() => {
  const stamps = values.value.map(item => Number(item.timestamp || 0)).filter(Number.isFinite)
  return Math.max(device.value?.lastReportAt || 0, ...stamps, 0)
})
const latestReport = computed(() => time(latestReportStamp.value))

async function load() {
  const id = ++epoch
  const cacheKey = `${props.projectId || ''}::${props.object.id}`
  const cached = readPreviewCache(cacheKey)
  error.value = ''
  device.value = cached?.device
  latestProps.value = cached?.latestProps ?? []
  alarmCount.value = cached?.alarmCount ?? 0
  alarmSummary.value = cached?.alarmSummary ?? ''
  recentAlarms.value = cached?.recentAlarms ?? []
  loading.value = !cached?.device
  try {
    const [detail, latestRes, records] = await Promise.all([
      getDeviceDetail_api(props.object.id, props.signal),
      request.get(`/device-instance/${encodeURIComponent(props.object.id)}/properties/latest`, {}, {
        signal: props.signal, hiddenError: true,
      }).catch(() => undefined),
      request.post('/alarm/record/device/_query', {
        pageIndex: 0, pageSize: 3, sorts: [{ name: 'lastAlarmTime', order: 'desc' }],
        terms: [{ column: 'targetId', termType: 'eq', value: props.object.id }, { column: 'state', termType: 'eq', value: 'warning' }]
      }, { signal: props.signal, hiddenError: true }).catch(() => undefined),
    ])
    props.signal.throwIfAborted()
    if (!detail) throw new Error('notFound')
    if (id !== epoch) return
    const rawLatest = unwrap<unknown[]>(latestRes)
    const nextLatestProps: DeviceLatestProp[] = Array.isArray(rawLatest)
      ? rawLatest.filter(row => row && typeof row === 'object' && (row as Record<string, unknown>).value !== undefined).slice(0, 6).map(row => {
          const item = row as Record<string, unknown>
          const key = text(item.property || item.id)
          const formatted = text(item.formatValue)
          const unit = text(item.unit) || undefined
          return {
            key,
            name: text(item.propertyName || item.name || key),
            value: formatted || text(item.value),
            unit: formatted && unit && formatted.endsWith(unit) ? undefined : unit,
            timestamp: Number(item.timestamp || 0),
          }
        })
      : []
    const alarmPage = unwrap<{ total?: number; data?: unknown[] }>(records)
    const rows = alarmPage?.data
    const nextRecentAlarms: DeviceRecentAlarm[] = Array.isArray(rows) ? rows.slice(0, 3).map(row => {
      const item = row as Record<string, unknown>
      return { id: text(item.id), name: text(item.alarmName || item.name), description: text(item.actualDesc || item.triggerDesc), createTime: Number(item.lastAlarmTime || item.createTime || 0) }
    }) : []
    const nextAlarmCount = Number(alarmPage?.total ?? nextRecentAlarms.length)
    const nextAlarmSummary = nextRecentAlarms[0]?.description || nextRecentAlarms[0]?.name || ''
    device.value = detail
    latestProps.value = nextLatestProps
    recentAlarms.value = nextRecentAlarms
    alarmCount.value = nextAlarmCount
    alarmSummary.value = nextAlarmSummary
    writePreviewCache(cacheKey, {
      device: detail,
      latestProps: nextLatestProps,
      alarmCount: nextAlarmCount,
      alarmSummary: nextAlarmSummary,
      recentAlarms: nextRecentAlarms,
    })
  } catch (cause) {
    if (!props.signal.aborted && id === epoch && !device.value) {
      error.value = cause instanceof Error ? cause.message : String(cause)
    }
  } finally {
    if (!props.signal.aborted && id === epoch) loading.value = false
  }
}

watch(() => [props.object.id, props.projectId, props.signal], load, { immediate: true })
</script>

<template>
  <section class="device-preview" :aria-busy="loading">
    <div v-if="error && !device" class="device-preview__state" role="alert">{{ t('failed') }}</div>
    <template v-else>
      <div class="device-preview__status-row">
        <span class="device-preview__status-label">{{ t('status') }}</span>
        <span v-if="loading" class="device-preview__skeleton device-preview__skeleton--pill" aria-hidden="true" />
        <span v-else class="device-preview__status" :data-tone="statusTone">{{ statusText }}</span>
      </div>
      <dl class="device-preview__facts">
        <div>
          <dt>{{ t('report') }}</dt>
          <dd :class="{ 'is-muted': !loading && !latestReportStamp }">
            <span v-if="loading" class="device-preview__skeleton device-preview__skeleton--wide" aria-hidden="true" />
            <template v-else>{{ latestReport }}</template>
          </dd>
        </div>
      </dl>
      <section v-if="!loading && values.length" class="device-preview__section">
        <h4>{{ t('latest') }}</h4>
        <div class="device-preview__values">
          <div v-for="item in values" :key="item.key">
            <span>{{ item.name }}</span>
            <strong>{{ item.value }}<small v-if="item.unit"> {{ item.unit }}</small></strong>
          </div>
        </div>
      </section>
      <section class="device-preview__section">
        <h4>{{ t('alarms') }}</h4>
        <div v-if="loading" class="device-preview__skeleton-box" aria-hidden="true" />
        <template v-else>
          <p v-if="alarmCount" class="device-preview__alarm-summary">{{ t('alarmCount', { count: alarmCount }) }}<span v-if="alarmSummary"> · {{ alarmSummary }}</span></p>
          <div v-else class="device-preview__empty">{{ t('noAlarm') }}</div>
          <ul v-if="recentAlarms.length" class="device-preview__alarms">
            <li v-for="alarm in recentAlarms" :key="alarm.id || `${alarm.name}-${alarm.createTime}`"><strong>{{ alarm.name || t('alarms') }}</strong><span v-if="alarm.description">{{ alarm.description }}</span><small v-if="alarm.createTime">{{ time(alarm.createTime) }}</small></li>
          </ul>
        </template>
      </section>
    </template>
  </section>
</template>

<style scoped>
.device-preview { min-width:0; }
.device-preview__state, .device-preview__muted { color:var(--ant-color-text-secondary, var(--ink-3)); }
.device-preview__status-row { display:flex; align-items:center; justify-content:space-between; gap:8px; min-height:22px; padding-bottom:10px; margin-bottom:10px; border-bottom:1px solid var(--ant-color-border-secondary, var(--line, #f0f0f0)); }
.device-preview__status-label { color:var(--ant-color-text-secondary, var(--ink-3)); font-size:12px; font-weight:600; }
.device-preview__status { flex:none; display:inline-flex; align-items:center; height:20px; padding:0 8px; border-radius:999px; background:var(--ant-color-fill-secondary, var(--bg-sunken)); font-size:12px; font-weight:500; line-height:1; }
.device-preview__status[data-tone="success"] { background:color-mix(in srgb, #16a34a 12%, transparent); color:#15803d; }
.device-preview__status[data-tone="warning"] { background:color-mix(in srgb, #d48806 12%, transparent); color:#b45309; }
.device-preview__status[data-tone="error"] { background:color-mix(in srgb, #dc2626 12%, transparent); color:#dc2626; }
.device-preview__facts { display:grid; gap:7px; margin:0; }
.device-preview__facts > div { display:grid; grid-template-columns:64px minmax(0,1fr); align-items:center; gap:8px; min-height:20px; }
.device-preview__facts dt { color:var(--ant-color-text-secondary, var(--ink-3)); font-size:13px; }
.device-preview__facts dd { margin:0; text-align:right; font-size:13px; overflow-wrap:anywhere; }
.device-preview__facts dd.is-muted { color:var(--ant-color-text-secondary, var(--ink-3)); }
.device-preview__section { margin-top:10px; padding-top:10px; border-top:1px solid var(--ant-color-border-secondary, var(--line, #f0f0f0)); }
.device-preview__section h4 { margin:0 0 8px; font-size:12px; font-weight:600; color:var(--ant-color-text-secondary, var(--ink-3)); }
.device-preview__values { display:grid; gap:6px; }
.device-preview__values > div { display:flex; justify-content:space-between; gap:8px; font-size:13px; }
.device-preview__values span { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; color:var(--ant-color-text-secondary, var(--ink-3)); }
.device-preview__values strong { flex:none; font-weight:500; }
.device-preview__values small { color:var(--ant-color-text-secondary, var(--ink-3)); font-weight:400; }
.device-preview__alarm-summary { margin:0; font-size:13px; }
.device-preview__empty { padding:8px 10px; border-radius:6px; background:var(--ant-color-fill-quaternary, #f8fafc); color:var(--ant-color-text-secondary, var(--ink-3)); font-size:13px; text-align:center; }
.device-preview__alarms { display:grid; gap:6px; padding:0; margin:8px 0 0; list-style:none; }
.device-preview__alarms li { display:grid; gap:2px; padding:6px 8px; border-radius:6px; background:var(--ant-color-fill-quaternary, var(--bg-sunken)); }
.device-preview__alarms span, .device-preview__alarms small { color:var(--ant-color-text-secondary, var(--ink-3)); font-size:12px; }
.device-preview__skeleton, .device-preview__skeleton-box { display:inline-block; border-radius:4px; background:linear-gradient(90deg, rgba(148,163,184,.16) 25%, rgba(148,163,184,.28) 50%, rgba(148,163,184,.16) 75%); background-size:200% 100%; animation:device-preview-shimmer 1.2s ease-in-out infinite; }
.device-preview__skeleton { height:13px; vertical-align:middle; }
.device-preview__skeleton--pill { width:42px; height:20px; border-radius:999px; }
.device-preview__skeleton--wide { width:124px; }
.device-preview__skeleton-box { display:block; width:100%; height:36px; border-radius:6px; }
@keyframes device-preview-shimmer { from { background-position:200% 0; } to { background-position:-200% 0; } }
@media (prefers-reduced-motion: reduce) { .device-preview__skeleton, .device-preview__skeleton-box { animation:none; } }
</style>
