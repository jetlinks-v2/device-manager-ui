<template>
  <div class="trend-controls">
    <div class="trend-controls__metric">
      <a-segmented class="trend-controls__switch" :value="view.activeMetric" :options="view.metricOptions" :disabled="view.disabled" @change="view.selectMetric" />
      <a-tooltip v-if="view.metricScope" :title="view.metricScope.tooltip">
        <span class="trend-controls__scope"><AIcon type="InfoCircleOutlined" /> {{ view.metricScope.label }}</span>
      </a-tooltip>
    </div>
    <div class="trend-controls__time">
      <a-popover :open="open" trigger="click" placement="bottomRight" @open-change="setOpen">
        <template #content>
          <div class="trend-time-panel" @keydown.esc.stop="setOpen(false)">
            <a-segmented class="trend-controls__switch trend-time-panel__shortcuts" :value="view.shortcut ?? ''" :options="shortcuts" :disabled="view.disabled" @change="selectShortcut" />
            <div class="trend-time-panel__label">{{ t('components.MonitorTrend.customRange') }}</div>
            <a-range-picker :value="draft ?? undefined" :disabled="view.disabled" :allow-clear="true"
              :show-time="{ format: 'HH:mm:ss' }" format="YYYY-MM-DD HH:mm:ss"
              :placeholder="[t('components.MonitorTrend.startTime'), t('components.MonitorTrend.endTime')]"
              :get-popup-container="rangeContainer" popup-class-name="system-monitor-range-dropdown" @change="setDraft">
              <template #suffixIcon><AIcon type="CalendarOutlined" /></template>
            </a-range-picker>
            <p v-if="error" class="trend-time-panel__error" role="alert">{{ error }}</p>
            <div class="trend-time-panel__actions">
              <a-button size="small" @click="setOpen(false)">{{ t('components.MonitorTrend.cancel') }}</a-button>
              <a-button type="primary" size="small" :disabled="view.disabled" @click="apply">{{ t('components.MonitorTrend.apply') }}</a-button>
            </div>
          </div>
        </template>
        <a-button class="trend-controls__range" type="text" :disabled="view.disabled"
          :aria-label="t('components.MonitorTrend.rangeFor', [view.title])" :aria-expanded="open" aria-haspopup="dialog" @keydown.esc="setOpen(false)">
          <AIcon type="CalendarOutlined" /> {{ label }}
        </a-button>
      </a-popover>
      <a-tooltip :title="t('components.MonitorRefresh.button')">
        <a-button class="trend-controls__refresh" type="text" :loading="view.loading" :disabled="view.disabled"
          :aria-label="t('components.MonitorTrend.refreshFor', [view.title])" @click="view.refresh">
          <template #icon><AIcon type="ReloadOutlined" /></template>
        </a-button>
      </a-tooltip>
    </div>
  </div>
</template>
<script setup lang="ts">
import type { PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TrendView } from '../types'
import { useTrendTimeControls } from '../hooks/useTrendTimeControls'
const props = defineProps({ view: { type: Object as PropType<TrendView>, required: true } })
const { t } = useI18n()
const { open, draft, error, shortcuts, label, setOpen, setDraft, selectShortcut, apply } = useTrendTimeControls(() => props.view)
// 日期选择面板挂在当前浮层内，选择日期不会被外层 Popover 当作外部点击。
const rangeContainer = (trigger: HTMLElement) => trigger.closest<HTMLElement>('.trend-time-panel') ?? trigger.parentElement!
</script>
<style scoped lang="less">
.trend-controls {
  display: flex;
  flex: 1 1 auto;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.trend-controls__metric {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.trend-controls__switch.ant-segmented {
  --jet-segmented-control-height: 1.875rem;
  max-width: 100%;
  padding: 3px;
  overflow-x: auto;
  border-radius: var(--r-pill);
  background: var(--shell-control-bg);

  :deep(.ant-segmented-item-label) {
    min-height: 1.5rem;
    padding-inline: var(--space-3);
    font-size: var(--fs-12);
    font-weight: 500;
    line-height: 1.5rem;
  }

  :deep(.ant-segmented-item-selected .ant-segmented-item-label) {
    font-weight: 600;
  }
}

.trend-controls__scope {
  color: var(--shell-ink-muted);
  font-size: var(--fs-12);
  white-space: nowrap;
  cursor: help;
}

.trend-controls__time {
  display: flex;
  flex: none;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.trend-controls__range.ant-btn.ant-btn-text:not(.ant-btn-dangerous):not(:disabled):not(.layout-floating-capsule):not(.project-layout__sider-collapse):not(.project-layout__brand-collapse) {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  height: 1.875rem;
  padding: 0 var(--space-3);
  border-radius: var(--r-pill);
  background: var(--shell-control-bg);
  color: var(--shell-ink-2);
  font-size: var(--fs-12);
  font-weight: 500;
  transition: background-color 150ms ease, color 150ms ease;

  &:hover,
  &[aria-expanded='true'] {
    background: var(--shell-accent-sky-bg);
    color: var(--shell-accent-sky-ink);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--shell-focus-ring);
  }
}

.trend-controls__refresh.ant-btn.ant-btn-icon-only {
  width: 1.875rem;
  height: 1.875rem;
  padding: 0;
  border-radius: var(--r-pill);
  color: var(--shell-btn-icon-ink);

  &:hover {
    background: var(--shell-control-hover);
    color: var(--shell-ink-1);
  }

  &:focus-visible {
    outline: none;
    box-shadow: var(--shell-focus-ring);
  }
}

.trend-time-panel {
  position: relative;
  width: min(360px, calc(100vw - 64px));
  color: var(--shell-ink-1);
}

.trend-time-panel__shortcuts {
  width: 100%;
}

.trend-time-panel__shortcuts :deep(.ant-segmented-group) {
  display: flex;
}

.trend-time-panel__shortcuts :deep(.ant-segmented-item) {
  flex: 1;
  text-align: center;
}

.trend-time-panel__label {
  margin: 12px 0 8px;
  color: var(--shell-ink-muted);
  font-size: var(--fs-12);
}

.trend-time-panel :deep(.ant-picker-range) {
  width: 100%;
}

.trend-time-panel__error {
  margin: 8px 0 0;
  color: var(--shell-status-error-ink);
  font-size: var(--fs-12);
}

.trend-time-panel__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 12px;
}
</style>
<style lang="less">
@media (max-width: 640px) {
  .system-monitor-range-dropdown .ant-picker-panel-container {
    max-width: calc(100vw - 32px);
    max-height: calc(100vh - 80px);
    overflow: auto;
  }

  .system-monitor-range-dropdown .ant-picker-datetime-panel {
    flex-direction: column;
  }

  .system-monitor-range-dropdown .ant-picker-time-panel {
    border-top: 1px solid var(--shell-border);
    border-left: 0;
  }

  .system-monitor-range-dropdown .ant-picker-time-panel-column {
    height: 144px;
  }

  .system-monitor-range-dropdown .ant-picker-panels {
    flex-wrap: wrap;
  }
}
</style>
