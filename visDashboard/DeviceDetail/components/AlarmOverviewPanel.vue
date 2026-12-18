<template>
  <div class="alarm-overview">
    <div :id="listId">
      <AlarmsPanel v-if="canExpand && expanded" :rows="overview.current" />
      <div v-else class="alarm-overview__facts">
        <template v-if="latest">
          <a-tag class="alarm-overview__level" :color="alarmLevelColors[latest.levelValue]">{{ latest.level }}</a-tag>
          <strong class="alarm-overview__name">{{ latest.title }}</strong>
          <time>{{ t('deviceOverviewVisual.latestAlarmTime', { time: latest.time }) }}</time>
        </template>
        <span v-else class="alarm-overview__empty">{{ t(overview.currentTotal === 0 ? 'IotDeviceDetail.overview.noActiveAlarms' : 'comm.table.empty-2') }}</span>
      </div>
    </div>
    <footer v-if="canExpand" class="alarm-overview__footer">
      <a-button type="text" size="small" :aria-controls="listId" :aria-expanded="expanded" @click="expanded = !expanded">
        <span class="alarm-overview__toggle">
          {{ t(expanded ? 'deviceOverviewVisual.collapseAlarms' : 'deviceOverviewVisual.expandAlarms') }}
          <AIcon :type="expanded ? 'UpOutlined' : 'DownOutlined'" aria-hidden="true" />
        </span>
      </a-button>
    </footer>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { alarmLevelColors, type AlarmOverview } from '../shared'
import AlarmsPanel from './AlarmsPanel.vue'

const props = defineProps<{ overview: AlarmOverview }>()
const { t } = useI18n()
const listId = useId()
const expanded = ref(false)
// The bounded preview is sorted by trigger time, not by severity.
const latest = computed(() => props.overview.current[0])
const canExpand = computed(() => props.overview.current.length > 1)
watch(canExpand, available => { if (!available) expanded.value = false })
</script>

<style scoped>
.alarm-overview { display:grid; align-content:start; gap:var(--space-2); min-width:0; overflow:auto; }
.alarm-overview__facts { display:flex; align-items:center; flex-wrap:wrap; gap:var(--space-2); min-width:0; padding:var(--space-2) var(--space-3); border:1px solid var(--jet-theme-border-secondary); border-radius:var(--r-2,6px); }
.alarm-overview__level { margin:0; }
.alarm-overview__name { min-width:0; font-weight:500; overflow-wrap:anywhere; }
.alarm-overview time,.alarm-overview__empty { color:var(--jet-theme-text-secondary); font-size:var(--fs-12); }
.alarm-overview time { margin-inline-start:auto; font-variant-numeric:tabular-nums; }
.alarm-overview__footer { display:flex; justify-content:center; }
.alarm-overview__toggle { display:inline-flex; align-items:center; gap:var(--space-2,8px); }
</style>
