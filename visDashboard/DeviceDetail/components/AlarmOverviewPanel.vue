<template>
  <div class="alarm-overview">
    <section class="alarm-overview__section" :aria-label="t('IotDeviceDetail.overview.currentAlarms')">
      <div class="alarm-overview__heading">
        <strong>{{ t('IotDeviceDetail.overview.currentAlarms') }}</strong>
        <span v-if="currentTotal !== undefined">{{ t('IotDeviceDetail.overview.currentAlarmCount', { count: currentTotal }) }}</span>
      </div>
      <AlarmsPanel v-if="overview.current.length" :rows="overview.current" />
      <p v-else class="alarm-overview__empty">{{ t('IotDeviceDetail.overview.noActiveAlarms') }}</p>
    </section>
    <details class="alarm-overview__history" :open="historyOpen" @toggle="onHistoryToggle">
      <summary>
        <span>{{ t('IotDeviceDetail.overview.recentAlarmHistory') }}</span>
        <span class="alarm-overview__history-action">{{ historyAction }}</span>
      </summary>
      <AlarmsPanel v-if="overview.recent.length" :rows="overview.recent" />
      <p v-else class="alarm-overview__empty">{{ t('IotDeviceDetail.overview.emptyAlarmsHint') }}</p>
    </details>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AlarmOverview } from '../shared'
import AlarmsPanel from './AlarmsPanel.vue'

const props = defineProps({ overview: { type: Object as PropType<AlarmOverview>, required: true } })
const { t } = useI18n()
const currentTotal = computed(() => props.overview.currentTotal)
const historyOpen = ref(!props.overview.current.length)
const historyAction = computed(() => t(historyOpen.value
  ? 'IotDeviceDetail.overview.hideRecentAlarmHistory'
  : 'IotDeviceDetail.overview.showRecentAlarmHistory', { count: props.overview.recent.length }))
const onHistoryToggle = (event: Event) => { historyOpen.value = (event.currentTarget as HTMLDetailsElement).open }
</script>
<style scoped>
.alarm-overview { display: flex; flex-direction: column; min-height: 0; overflow: auto; }
.alarm-overview__section { min-width: 0; }
.alarm-overview__heading,
.alarm-overview__history > summary { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); min-height: 2rem; }
.alarm-overview__heading strong,
.alarm-overview__history > summary > span:first-child { font-size: var(--fs-14); font-weight: 500; }
.alarm-overview__heading span,
.alarm-overview__history-action { color: var(--jet-theme-text-secondary); font-size: var(--fs-12); white-space: nowrap; }
.alarm-overview__empty { margin: var(--space-2) 0 0; color: var(--jet-theme-text-secondary); font-size: var(--fs-13); }
.alarm-overview__history { margin-top: var(--space-3); border-top: 1px solid var(--jet-theme-border-secondary); }
.alarm-overview__history > summary { cursor: pointer; list-style: none; padding: var(--space-2) 0; }
.alarm-overview__history > summary::-webkit-details-marker { display: none; }
.alarm-overview__history[open] > summary { border-bottom: 1px solid var(--jet-theme-border-secondary); }
@container device-detail-widget (max-width: 420px) {
  .alarm-overview__heading,
  .alarm-overview__history > summary { align-items: flex-start; }
  .alarm-overview__history-action { white-space: normal; text-align: right; }
}
</style>
