<template>
  <section class="device-detail-widget" :data-device-detail-kind="kind" :class="{ 'is-metric': isMetric }" :aria-label="title">
    <header v-if="!isMetric || loading || showFullError || showInlineError || (!deviceId && !isEdit)">
      <div class="widget-title-group">
        <h3>
          {{ title }}
          <DocumentHelp v-if="kind === 'Properties' || kind === 'RecentAlarms'" code="iot-user-device-list" :help-key="kind === 'Properties' ? 'overview.keyProperties' : 'overview.recentAlarms'" />
        </h3>
        <span v-if="kind === 'Properties' && propertyMode === 'preview'" class="widget-badge">
          {{ t('IotDeviceDetail.overview.propertyPreview') }}
        </span>
      </div>
      <div class="widget-head-meta">
        <button v-if="showInlineError" type="button" class="widget-inline-retry" @click="retry">
          {{ t('IotDeviceDetail.overview.refreshFailed') }} · {{ t('deviceDetailDashboard.retry') }}
        </button>
        <template v-if="kind === 'Properties'">
          <span v-if="propertyMode === 'focused'">{{ t('IotDeviceDetail.overview.thingModelReadonly') }}</span>
          <a-button v-if="canConfigure" type="link" size="small" class="widget-link-btn" @click="openProperties">
            {{ t('IotDeviceDetail.overview.viewAllProperties') }}
          </a-button>
        </template>
        <template v-else-if="kind === 'RecentAlarms'">
          <span v-if="!loading && !showFullError && (deviceId || isEdit)" class="widget-badge device-detail-widget__alarm-count" :title="t('IotDeviceDetail.overview.currentAlarms')">
            {{ alarmOverview.currentTotal ?? t('comm.table.empty-2') }}
          </span>
          <a-button v-if="canConfigure" type="link" size="small" class="widget-link-btn" @click="openAlarms">
            {{ t('IotDeviceDetail.overview.viewAllAlarms') }}
          </a-button>
        </template>
      </div>
    </header>
    <div v-if="!deviceId && !isEdit" class="widget-state widget-state--empty">
      <p>{{ t('deviceDetailDashboard.selectDevice') }}</p>
    </div>
    <div v-else-if="loading" class="widget-skeleton" :class="{ 'widget-skeleton--metric': isMetric }" aria-busy="true">
      <span class="widget-skeleton__bar widget-skeleton__bar--sm" />
      <span class="widget-skeleton__bar widget-skeleton__bar--lg" />
      <span v-if="!isMetric" class="widget-skeleton__bar widget-skeleton__bar--md" />
    </div>
    <div v-else-if="showFullError" class="widget-state widget-state--empty" role="alert">
      <p>{{ t('deviceDetailDashboard.loadError') }}</p>
      <button type="button" class="widget-pill-btn" @click="retry">{{ t('deviceDetailDashboard.retry') }}</button>
    </div>
    <StatPanel v-else-if="isMetric" :card="statCard" :title="config.title" />
    <MessageTrendPanel v-else-if="kind === 'MessageTrend'" :option="option" :totals="totals" :traffic="traffic" :has-activity="hasTrendActivity" />
    <PropertiesPanel v-else-if="kind === 'Properties'" :key="identity" :rows="properties" :device-id="deviceId" :page-size="config.pageSize" :is-edit="isEdit">
      <template #empty-action>
        <button v-if="canConfigure" type="button" class="widget-pill-btn" @click="configureProperties">
          {{ t('deviceDetailOptimization.configureProperties') }}
        </button>
      </template>
    </PropertiesPanel>
    <AlarmOverviewPanel v-else :key="identity" :overview="alarmOverview" />
  </section>
</template>
<script setup lang="ts">
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import { computed, toRef, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { titleKeys, type DeviceDetailDataKind, type DeviceDetailInfo } from '../shared'
import { useDeviceDetailWidget } from '../hooks/useDeviceDetailWidget'
import { useSummaryPresentation } from '../hooks/useSummaryPresentation'
import { useOverviewConfiguration } from '../hooks/useOverviewConfiguration'
import StatPanel from './StatPanel.vue'
import MessageTrendPanel from './MessageTrendPanel.vue'
import PropertiesPanel from './PropertiesPanel.vue'
import AlarmOverviewPanel from './AlarmOverviewPanel.vue'

const props = defineProps({ kind: { type: String as PropType<DeviceDetailDataKind>, required: true }, info: Object as PropType<DeviceDetailInfo>, isEdit: Boolean })
const { t } = useI18n()
const { config, deviceId, identity, summary, alarmOverview, properties, propertyMode, loading, error, retry } = useDeviceDetailWidget(props.kind, toRef(props, 'info'), toRef(props, 'isEdit'))
const { cards, totals, traffic, hasTrendActivity, option } = useSummaryPresentation(summary)
const { canConfigure, configureProperties, openProperties, openAlarms } = useOverviewConfiguration(deviceId, toRef(props, 'isEdit'))
const isMetric = computed(() => ['ActiveDuration', 'Upstream', 'Downstream', 'Traffic'].includes(props.kind))
const statCard = computed(() => cards.value[props.kind as keyof typeof cards.value])
const title = computed(() => config.value.title || t(titleKeys[props.kind]))
const hasData = computed(() => (
  props.kind === 'Properties'
    ? properties.value.length > 0
    : props.kind === 'RecentAlarms'
      ? alarmOverview.value.currentTotal !== undefined || alarmOverview.value.current.length > 0
      : Boolean(summary.value)
))
const showFullError = computed(() => error.value && !hasData.value)
const showInlineError = computed(() => error.value && hasData.value)
</script>
<style scoped>
/* 遵循 No-Nested-Card 规范：主白瓷岛内用柔和浅灰分区替代硬框白卡，暗色模式补极细内边。 */
.device-detail-widget {
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-sizing: border-box;
  width: 100%;
  height: 100%;
  min-height: 0;
  padding: 14px 16px;
  border: 0;
  border-radius: var(--r-5, 14px);
  background: var(--shell-surface-subtle, #f7f8fa);
  color: var(--shell-ink-1, #1f2329);
  container: device-detail-widget / inline-size;
  overflow: hidden;
}
:global(:root[data-theme-style="dark"]) .device-detail-widget {
  box-shadow: inset 0 0 0 1px var(--shell-border);
}
.device-detail-widget > :last-child { flex: 1; min-height: 0; }
.device-detail-widget header {
  flex-shrink: 0;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.widget-title-group {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.device-detail-widget h3 {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin: 0;
  color: var(--shell-ink-1, #1f2329);
  font-size: 14.5px;
  font-weight: 600;
  line-height: 1.35;
}
.widget-badge {
  display: inline-flex;
  align-items: center;
  height: 20px;
  padding: 0 8px;
  border-radius: var(--r-pill, 999px);
  background: var(--shell-control-bg, #f2f3f5);
  color: var(--shell-ink-2, #4e5969);
  font-size: 11.5px;
  font-weight: 500;
  white-space: nowrap;
}
.widget-head-meta {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  color: var(--shell-ink-muted, #8f959e);
  font-size: 12px;
}
.widget-link-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--jet-theme-primary, #1677ff);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: color 160ms cubic-bezier(0.23, 1, 0.32, 1);
}
.widget-link-btn:hover { color: var(--jet-theme-primary-hover, #4096ff); }
.widget-link-btn:focus-visible { outline: 2px solid var(--shell-input-focus-border, #1677ff); outline-offset: 2px; border-radius: 4px; }
.widget-inline-retry {
  height: 22px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--r-pill, 999px);
  background: var(--shell-status-error-bg, #ffece8);
  color: var(--shell-status-error-ink, #cb2634);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
}
.widget-pill-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  height: 30px;
  padding: 0 12px;
  border: 0;
  border-radius: var(--r-pill, 999px);
  background: var(--shell-control-bg, #f2f3f5);
  color: var(--shell-ink-1, #1f2329);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background-color 160ms cubic-bezier(0.23, 1, 0.32, 1), transform 120ms cubic-bezier(0.23, 1, 0.32, 1);
}
.widget-pill-btn:hover { background: var(--shell-control-hover, #e5e6eb); }
.widget-pill-btn:active { transform: scale(0.97); }
.widget-pill-btn:focus-visible { outline: 2px solid var(--shell-input-focus-border, #1677ff); outline-offset: 2px; }
.device-detail-widget.is-metric { overflow: auto; }
.widget-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 0;
  text-align: center;
  color: var(--shell-ink-2, #4e5969);
  font-size: 13px;
}
.widget-state p { margin: 0; }
.widget-skeleton {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  height: 100%;
}
.widget-skeleton--metric { gap: 8px; }
.widget-skeleton__bar {
  display: block;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--shell-control-bg, #f2f3f5) 25%, var(--shell-surface-solid, #ffffff) 50%, var(--shell-control-bg, #f2f3f5) 75%);
  background-size: 200% 100%;
  animation: widget-shimmer 1.4s ease infinite;
}
.widget-skeleton__bar--sm { width: 38%; height: 12px; }
.widget-skeleton__bar--lg { width: 64%; height: 22px; }
.widget-skeleton__bar--md { width: 88%; height: 48px; }
@keyframes widget-shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}
@media (prefers-reduced-motion: reduce) {
  .widget-link-btn,
  .widget-pill-btn,
  .widget-skeleton__bar { transition: none; animation: none; }
}
</style>
