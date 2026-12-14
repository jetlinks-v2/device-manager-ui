<template>
  <article class="alarm-rule" :class="{ 'is-selected': selected }">
    <button class="alarm-rule__select" type="button" :disabled="!row.id" :aria-pressed="selected" @click="emit('select', row)">
      <span class="alarm-rule__icon" aria-hidden="true">
        <AIcon type="AlertOutlined" />
      </span>
      <span class="alarm-rule__content">
        <strong class="alarm-rule__name" :title="row.name">{{ row.name }}</strong>
        <a-tooltip :title="summary"><span class="alarm-rule__summary">{{ summary }}</span></a-tooltip>
        <span class="alarm-rule__badges">
          <StatusTag :text="stateLabel" :status="activeCount ? 'error' : 'disabled'" />
          <StatusTag :text="levelLabel" :status="levelStatus" />
          <StatusTag v-if="ruleState" :text="ruleState" status="disabled" />
        </span>
      </span>
    </button>
    <a-dropdown v-if="!readonly && (canEdit || canRemove || stateAction)" :trigger="['click']" placement="bottomRight" :disabled="busy">
      <a-button class="alarm-rule__more" type="text" size="small" :disabled="busy"
                :aria-label="$t('DeviceAlarm.action.more', { name: row.name })" @click.stop>
        <AIcon type="MoreOutlined" />
      </a-button>
      <template #overlay>
        <a-menu>
          <a-menu-item v-if="canEdit" key="edit" @click="emit('edit', row)">
            <AIcon type="FormOutlined" aria-hidden="true" />
            {{ $t('DeviceAlarm.action.edit') }}
          </a-menu-item>
          <a-menu-item v-if="stateAction" key="toggle" @click="emit('toggle', row)">
            <AIcon :type="stateAction === 'enable' ? 'PlayCircleOutlined' : 'PauseCircleOutlined'" aria-hidden="true" />
            {{ $t(`DeviceAlarm.metric.${stateAction}`) }}
          </a-menu-item>
          <a-menu-item v-if="canRemove" key="remove" danger @click="emit('remove', row)">
            <AIcon type="DeleteOutlined" aria-hidden="true" />
            {{ $t('DeviceAlarm.action.delete') }}
          </a-menu-item>
        </a-menu>
      </template>
    </a-dropdown>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import { ruleSummary } from '../workspaceUtils'
import type { AlarmLevelOption, DeviceAlarmRow } from '../types'

const props = defineProps<{
  row: DeviceAlarmRow
  selected: boolean
  levels: AlarmLevelOption[]
  activeCount?: number
  canEdit?: boolean
  canRemove?: boolean
  readonly?: boolean
  busy?: boolean
  summaryText?: string
  ruleState?: string
  stateAction?: 'enable' | 'disable'
}>()
const emit = defineEmits<{
  (event: 'select' | 'edit' | 'remove' | 'toggle', row: DeviceAlarmRow): void
}>()
const { t: $t } = useI18n()
const levelLabel = computed(() => props.levels.find(level => level.value === props.row.level)?.label || String(props.row.level))
const levelStatus = computed(() => props.row.level === 1 ? 'error' : props.row.level <= 3 ? 'warning' : 'info')
const stateLabel = computed(() => props.activeCount === undefined ? $t('DeviceAlarm.workspace.unknown')
  : props.activeCount > 0 ? $t('DeviceAlarm.workspace.warningCount', { count: props.activeCount }) : $t('DeviceAlarm.workspace.normal'))
const summary = computed(() => props.summaryText || ruleSummary(props.row, $t))
</script>

<style scoped lang="less">
.alarm-rule {
  position: relative;
  min-width: 0;
  margin-bottom: 0.875rem;
  border: 1px solid var(--jet-theme-border-color-1);
  border-radius: var(--r-1);
  background: var(--jet-theme-bg-container);
  transition: border-color 0.2s ease, background-color 0.2s ease;
  &:hover { border-color: var(--jet-theme-primary-3); }
  &.is-selected { border-color: var(--jet-theme-primary); background: var(--jet-theme-primary-soft); }
  &:hover .alarm-rule__more, &:focus-within .alarm-rule__more { opacity: 1; pointer-events: auto; }
}
.alarm-rule__select {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: var(--space-3);
  width: 100%;
  padding: 0.875rem;
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: var(--jet-theme-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  &:focus-visible { outline: 2px solid var(--jet-theme-primary); outline-offset: -2px; }
  &:disabled { cursor: default; }
}
.alarm-rule__icon {
  display: grid;
  place-items: center;
  width: 1.5rem;
  height: 1.5rem;
  color: var(--jet-theme-primary);
  font-size: var(--fs-18);
}
.alarm-rule__content { display: grid; min-width: 0; gap: var(--space-1); }
.alarm-rule__name {
  overflow: hidden;
  padding-right: 1.25rem;
  font-size: var(--fs-14);
  font-weight: 600;
  line-height: 1.25rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.alarm-rule__summary {
  display: block;
  overflow: hidden;
  color: var(--jet-theme-text-secondary);
  font-size: var(--fs-12);
  line-height: 1.125rem;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.alarm-rule__badges { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-2); margin-top: var(--space-1); }
// 嵌套一层提高特异性，确保紧凑尺寸覆盖 StatusTag 自身的 .status-tag[data-v-*] 规则。
.alarm-rule .alarm-rule__badges :deep(.status-tag) { min-height: 1.25rem; padding: 0 var(--space-2); font-size: var(--fs-12); }
.alarm-rule__more {
  position: absolute;
  top: var(--space-2);
  right: var(--space-2);
  z-index: 1;
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  color: var(--jet-theme-text-secondary);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.2s ease;
}
@media (hover: none) { .alarm-rule__more { opacity: 1; pointer-events: auto; } }
</style>
