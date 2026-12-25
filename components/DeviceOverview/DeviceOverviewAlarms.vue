<template>
  <section class="overview-alarms" :class="{ 'overview-alarms--compact': compact }" :aria-label="t('IotDeviceDetail.overview.recentAlarms')">
    <header class="overview-alarms__header">
      <div class="overview-alarms__heading">
        <h3><AIcon type="BellOutlined" aria-hidden="true" />{{ t('IotDeviceDetail.overview.recentAlarms') }}</h3>
        <span v-if="!loading && !error && overview" class="overview-alarms__count" :title="t('IotDeviceDetail.overview.currentAlarms')">
          {{ overview.currentTotal ?? t('comm.table.empty-2') }}
        </span>
      </div>
      <a-button v-if="canNavigate && !loading && !error && overview" type="text" size="small" @click="$emit('open')">{{ t('IotDeviceDetail.overview.viewAllAlarms') }}</a-button>
    </header>
    <div v-if="loading" class="overview-alarms__state"><a-spin size="small" /></div>
    <div v-else-if="error" class="overview-alarms__state" role="alert">
      <span>{{ t('deviceDetailDashboard.loadError') }}</span>
      <a-button size="small" @click="$emit('retry')">{{ t('deviceDetailDashboard.retry') }}</a-button>
    </div>
    <div v-else-if="overview" class="overview-alarms__panel">
      <div :id="listId">
        <AlarmsPanel v-if="canExpand && expanded" :rows="overview.current" />
        <div v-else class="overview-alarms__facts">
          <template v-if="latest">
            <StatusTag class="overview-alarms__level" :bordered="false" :status="alarmLevelStatus(latest.levelValue)">
              {{ latest.level }}
            </StatusTag>
            <strong class="overview-alarms__name">{{ latest.title }}</strong>
            <time>{{ t('deviceOverviewVisual.latestAlarmTime', { time: latest.time }) }}</time>
          </template>
          <span v-else class="overview-alarms__empty">{{ t(overview.currentTotal === 0 ? 'IotDeviceDetail.overview.noActiveAlarms' : 'comm.table.empty-2') }}</span>
        </div>
      </div>
      <footer v-if="canExpand" class="overview-alarms__footer">
        <a-button type="text" size="small" :aria-controls="listId" :aria-expanded="expanded" @click="expanded = !expanded">
          <span class="overview-alarms__toggle">
            {{ t(expanded ? 'deviceOverviewVisual.collapseAlarms' : 'deviceOverviewVisual.expandAlarms') }}
            <AIcon :type="expanded ? 'UpOutlined' : 'DownOutlined'" aria-hidden="true" />
          </span>
        </a-button>
      </footer>
    </div>
    <span v-else class="overview-alarms__empty">{{ t('comm.table.empty-2') }}</span>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import AlarmsPanel from '@device-manager-ui/visDashboard/DeviceDetail/components/AlarmsPanel.vue'
import type { AlarmOverview } from '@device-manager-ui/visDashboard/DeviceDetail/shared'

const props = defineProps({ overview: Object as PropType<AlarmOverview>, loading: Boolean, error: Boolean, canNavigate: Boolean, compact: Boolean })
defineEmits<{ retry: []; open: [] }>()
const { t } = useI18n()
const listId = useId()
const expanded = ref(false)
const latest = computed(() => props.overview?.current[0])
const canExpand = computed(() => (props.overview?.current.length ?? 0) > 1)
watch(canExpand, available => { if (!available) expanded.value = false })

function alarmLevelStatus(levelValue?: number) {
  if (levelValue === 1) return 'error'
  if (levelValue === 2 || levelValue === 3) return 'warning'
  if (levelValue === 4 || levelValue === 5) return 'info'
  return 'default'
}
</script>

<style scoped lang="less">
.overview-alarms {
  display: grid;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--r-3);
  background: var(--bg);
}

.overview-alarms__header,
.overview-alarms__heading,
.overview-alarms h3,
.overview-alarms__state {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.overview-alarms__header {
  justify-content: space-between;
}

.overview-alarms h3 {
  margin: 0;
  font-size: var(--fs-14);
  font-weight: 600;
  line-height: 1.5;
}

.overview-alarms__count {
  padding-inline: var(--space-2);
  border-radius: var(--r-pill);
  background: var(--bg-2);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
}

.overview-alarms__panel {
  display: grid;
  align-content: start;
  gap: var(--space-2);
  min-width: 0;
  overflow: auto;
  overscroll-behavior: contain;
}

.overview-alarms__facts {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-2);
  min-width: 0;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--line);
  border-radius: var(--r-2);
}

.overview-alarms__level {
  margin: 0;
}

.overview-alarms__name {
  min-width: 0;
  font-weight: 500;
  overflow-wrap: anywhere;
}

.overview-alarms__facts time,
.overview-alarms__empty {
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}

.overview-alarms__facts time {
  margin-inline-start: auto;
  font-variant-numeric: tabular-nums;
}

.overview-alarms__footer {
  display: flex;
  justify-content: center;
}

.overview-alarms__toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
}

.overview-alarms--compact {
  padding: var(--space-3) 0 0;
  border: 0;
  border-top: 1px solid var(--line);
  border-radius: 0;
  background: transparent;
}
</style>
