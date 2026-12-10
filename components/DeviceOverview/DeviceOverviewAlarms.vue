<template>
  <section class="overview-alarms" :class="{ 'overview-alarms--compact': compact }" :aria-label="t('IotDeviceDetail.overview.currentAlarms')">
    <div v-if="loading" class="overview-alarms__state">
      <span>{{ t('IotDeviceDetail.overview.currentAlarms') }}</span><a-spin size="small" />
    </div>
    <div v-else-if="error" class="overview-alarms__state" role="alert">
      <span>{{ t('deviceDetailDashboard.loadError') }}</span>
      <a-button size="small" @click="$emit('retry')">{{ t('deviceDetailDashboard.retry') }}</a-button>
    </div>
    <div v-else-if="overview" class="overview-alarms__layout">
      <details :open="expanded" @toggle="onToggle">
        <summary>
          <div class="overview-alarms__facts">
            <span class="overview-alarms__count" :aria-label="t('IotDeviceDetail.overview.currentAlarms')" :title="t('IotDeviceDetail.overview.currentAlarms')"><AIcon type="BellOutlined" aria-hidden="true" />
              <strong>{{ overview.currentTotal ?? t('comm.table.empty-2') }}</strong>
            </span>
            <template v-if="latest">
              <a-tag class="overview-alarms__level" :color="alarmLevelColors[latest.levelValue]">{{ latest.level }}</a-tag>
              <span class="overview-alarms__name">{{ latest.title }}</span>
              <time>{{ t('deviceOverviewVisual.latestAlarmTime', { time: latest.time }) }}</time>
            </template>
            <span v-else-if="overview.currentTotal === 0" class="overview-alarms__empty">{{ t('IotDeviceDetail.overview.noActiveAlarms') }}</span>
          </div>
          <span class="overview-alarms__disclosure" :aria-label="t(expanded ? 'deviceOverviewVisual.collapseAlarms' : 'deviceOverviewVisual.expandAlarms')" :title="t(expanded ? 'deviceOverviewVisual.collapseAlarms' : 'deviceOverviewVisual.expandAlarms')"><AIcon class="overview-alarms__chevron" type="DownOutlined" /></span>
        </summary>
        <div v-if="expanded" class="overview-alarms__body">
          <section v-if="overview.current.length">
            <h3>{{ t('IotDeviceDetail.overview.currentAlarms') }}</h3>
            <AlarmsPanel :rows="overview.current" />
          </section>
          <section>
            <h3>{{ t('IotDeviceDetail.overview.recentAlarmHistory') }}</h3>
            <AlarmsPanel v-if="overview.recent.length" :rows="overview.recent" />
            <p v-else class="overview-alarms__empty">{{ t('IotDeviceDetail.overview.emptyAlarmsHint') }}</p>
          </section>
        </div>
      </details>
      <a-button v-if="canNavigate" type="link" size="small" @click="$emit('open')">{{ t('IotDeviceDetail.overview.viewAllAlarms') }}</a-button>
    </div>
    <span v-else class="overview-alarms__empty">{{ t('comm.table.empty-2') }}</span>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import AlarmsPanel from '@device-manager-ui/visDashboard/DeviceDetail/components/AlarmsPanel.vue'
import { alarmLevelColors, type AlarmOverview } from '@device-manager-ui/visDashboard/DeviceDetail/shared'

const props = defineProps({ overview: Object as PropType<AlarmOverview>, loading: Boolean, error: Boolean, canNavigate: Boolean, compact: Boolean })
defineEmits<{ retry: []; open: [] }>()
const { t } = useI18n()
const expanded = ref(false)
// The query is time-ordered and bounded; its latest record is not a global highest-severity summary.
const latest = computed(() => props.overview?.current[0])
function onToggle(event: Event) { expanded.value = (event.currentTarget as HTMLDetailsElement).open }
</script>

<style scoped>
.overview-alarms { min-width: 0; padding: var(--space-2) var(--space-3); border: 1px solid var(--jet-theme-border-color-1); border-radius: var(--r-3); background: var(--jet-theme-bg-container); container: device-detail-widget / inline-size; }
.overview-alarms__layout { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: var(--space-2) var(--space-3); align-items: start; }
.overview-alarms details { min-width: 0; }
.overview-alarms summary { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-3); min-height: 1.5rem; cursor: pointer; list-style: none; }
.overview-alarms summary::-webkit-details-marker { display: none; }
.overview-alarms__facts, .overview-alarms__count, .overview-alarms__disclosure, .overview-alarms__state { display: flex; align-items: center; flex-wrap: wrap; gap: var(--space-2); min-width: 0; }
.overview-alarms__count { font-size: var(--fs-14); }
.overview-alarms__count strong { font-weight: 500; font-variant-numeric: tabular-nums; }
.overview-alarms__level { margin: 0; }
.overview-alarms__name { overflow-wrap: anywhere; }
.overview-alarms time, .overview-alarms__empty, .overview-alarms__disclosure { color: var(--jet-theme-text-secondary); font-size: var(--fs-12); }
.overview-alarms time { font-variant-numeric: tabular-nums; }
.overview-alarms__disclosure { flex-shrink: 0; }
.overview-alarms details[open] .overview-alarms__chevron { transform: rotate(180deg); }
.overview-alarms__body { display: flex; flex-direction: column; gap: var(--space-3); margin-top: var(--space-3); padding-top: var(--space-3); border-top: 1px solid var(--jet-theme-border-color-1); }
.overview-alarms h3 { margin: 0; font-size: var(--fs-13); font-weight: 500; }
.overview-alarms p { margin: var(--space-2) 0 0; }
.overview-alarms--compact { padding: var(--space-3) 0 0; border: 0; border-top: 1px solid var(--jet-theme-border-secondary); border-radius: 0; background: transparent; }
@container device-overview (max-width: 520px) { .overview-alarms__layout { grid-template-columns: minmax(0, 1fr); } }
</style>
