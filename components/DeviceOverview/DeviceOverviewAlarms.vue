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
    <AlarmOverviewPanel v-else-if="overview" :overview="overview" />
    <span v-else class="overview-alarms__empty">{{ t('comm.table.empty-2') }}</span>
  </section>
</template>

<script setup lang="ts">
import type { PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import AlarmOverviewPanel from '@device-manager-ui/visDashboard/DeviceDetail/components/AlarmOverviewPanel.vue'
import type { AlarmOverview } from '@device-manager-ui/visDashboard/DeviceDetail/shared'

defineProps({ overview: Object as PropType<AlarmOverview>, loading: Boolean, error: Boolean, canNavigate: Boolean, compact: Boolean })
defineEmits<{ retry: []; open: [] }>()
const { t } = useI18n()
</script>

<style scoped>
.overview-alarms { display:grid; gap:var(--space-2); min-width:0; padding:var(--space-3); border:1px solid var(--jet-theme-border-color-1); border-radius:var(--r-3); background:var(--jet-theme-bg-container); }
.overview-alarms__header,.overview-alarms__heading,.overview-alarms h3,.overview-alarms__state { display:flex; align-items:center; gap:var(--space-2); }
.overview-alarms__header { justify-content:space-between; }
.overview-alarms h3 { margin:0; font-size:var(--fs-14,14px); font-weight:600; line-height:1.5; }
.overview-alarms__count { padding-inline:var(--space-2); border-radius:1rem; background:var(--bg-2); color:var(--jet-theme-text-secondary); font-size:var(--fs-12); font-variant-numeric:tabular-nums; }
.overview-alarms__empty { color:var(--jet-theme-text-secondary); font-size:var(--fs-12); }
.overview-alarms--compact { padding:var(--space-3) 0 0; border:0; border-top:1px solid var(--jet-theme-border-secondary); border-radius:0; background:transparent; }
</style>
