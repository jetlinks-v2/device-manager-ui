<template>
  <ol v-if="rows.length" class="detail-alarms">
    <li v-for="item in rows" :key="item.id">
      <a-tooltip>
        <template #title>
          <div>{{ t('IotDeviceDetail.overview.alarmTrigger', { value: item.trigger }) }}</div>
          <div>{{ t('IotDeviceDetail.overview.alarmReason', { value: item.summary }) }}</div>
        </template>
        <div class="detail-alarm">
          <span class="detail-alarm__pill" :class="`is-${levelTone(item.levelValue)}`">{{ item.level }}</span>
          <div class="detail-alarm__content">
            <strong :title="item.title">{{ item.title }}</strong>
            <span class="detail-alarm__reason">{{ item.summary }}</span>
          </div>
          <time>{{ item.time }}</time>
        </div>
      </a-tooltip>
    </li>
  </ol>
  <div v-else class="detail-alarms-empty">
    <strong>{{ t('IotDeviceDetail.overview.emptyAlarmsTitle') }}</strong>
    <p>{{ t('IotDeviceDetail.overview.emptyAlarmsHint') }}</p>
    <div class="detail-alarms-empty__actions"><slot name="empty-action" /></div>
  </div>
</template>
<script setup lang="ts">
import type { PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type { RecentAlarmRecord } from '../shared'
defineProps({ rows: { type: Array as PropType<RecentAlarmRecord[]>, required: true } })
const { t } = useI18n()

function levelTone(level: number) {
  if (level === 1) return 'error'
  if (level === 2 || level === 3) return 'warning'
  if (level === 4 || level === 5) return 'info'
  return 'default'
}
</script>
<style scoped>
.detail-alarms { display: flex; flex-direction: column; gap: 8px; list-style: none; margin: 0; padding: 0; overflow: auto; }
.detail-alarm {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 10px;
  padding: 10px 12px;
  border-radius: var(--r-4, 10px);
  background: var(--shell-surface-solid, #ffffff);
}
.detail-alarm__pill {
  display: inline-flex;
  align-items: center;
  height: 22px;
  padding: 0 9px;
  border-radius: var(--r-pill, 999px);
  font-size: 11.5px;
  font-weight: 500;
  white-space: nowrap;
  background: var(--shell-control-bg, #f2f3f5);
  color: var(--shell-ink-2, #4e5969);
}
.detail-alarm__pill.is-error { background: var(--shell-status-error-bg, #ffece8); color: var(--shell-status-error-ink, #cb2634); }
.detail-alarm__pill.is-warning { background: var(--shell-status-warning-bg, #fff7e8); color: var(--shell-status-warning-ink, #b25900); }
.detail-alarm__pill.is-info { background: var(--shell-status-info-bg, #e8f3ff); color: var(--shell-status-info-text, #0958d9); }
.detail-alarm__content { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.detail-alarm__content > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.detail-alarm strong { color: var(--shell-ink-1, #1f2329); font-size: 13px; font-weight: 500; }
.detail-alarm__reason,
.detail-alarm time { color: var(--shell-ink-muted, #8f959e); font-size: 12px; }
.detail-alarm time { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
.detail-alarms-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 100%;
  padding: 20px 16px;
  border-radius: var(--r-5, 12px);
  background: var(--shell-surface-solid, #ffffff);
  text-align: center;
}
.detail-alarms-empty strong { color: var(--shell-ink-1, #1f2329); font-size: 14px; font-weight: 600; }
.detail-alarms-empty p { margin: 0; max-width: 32ch; color: var(--shell-ink-muted, #8f959e); font-size: 12.5px; line-height: 1.5; }
.detail-alarms-empty__actions { margin-top: 6px; }
.detail-alarms-empty__actions:empty { display: none; }
@container device-detail-widget (max-width: 420px) {
  .detail-alarm { gap: 8px; }
  .detail-alarm time { max-width: 6.5em; white-space: normal; }
}
</style>
