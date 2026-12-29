<template>
  <article class="alarm-rule" :class="{ 'is-selected': selected }">
    <button
      class="alarm-rule__select"
      type="button"
      :disabled="!row.id"
      :aria-pressed="selected"
      @click="emit('select', row)"
    >
      <span class="alarm-rule__top">
        <strong class="alarm-rule__name" :title="row.name">{{ row.name }}</strong>
        <span
          class="alarm-rule__count"
          :class="{
            'is-alert': Boolean(activeCount && activeCount > 0),
            'is-zero': activeCount === 0,
          }"
          :title="stateLabel"
        >
          <span v-if="activeCount && activeCount > 0" class="alarm-rule__dot" aria-hidden="true" />
          <span>{{ countText }}</span>
        </span>
      </span>
      <span class="alarm-rule__bottom">
        <a-tooltip :title="summary"><span class="alarm-rule__summary">{{ summary }}</span></a-tooltip>
        <span class="alarm-rule__tags">
          <StatusTag :text="levelLabel" :status="levelStatus" :bordered="false" />
          <StatusTag v-if="ruleState" :text="ruleState" status="disabled" :bordered="false" />
        </span>
      </span>
    </button>
    <div v-if="!readonly" class="alarm-rule__more">
      <TableActions>
        <template #trigger="{ open }">
          <a-tooltip :title="$t('DeviceAlarm.action.more', { name: row.name })">
            <a-button
              class="alarm-rule__more-btn"
              type="text"
              size="small"
              :disabled="busy"
              :aria-expanded="open"
              :aria-label="$t('DeviceAlarm.action.more', { name: row.name })"
            >
              <AIcon type="MoreOutlined" />
            </a-button>
          </a-tooltip>
        </template>
        <TableActionsItem>
          <j-permission-button
            type="text"
            has-permission="iot-user/device/alarm:update"
            :disabled="busy || editDisabled"
            @click="emit('edit', row)"
          >
            <template #icon><AIcon type="FormOutlined" aria-hidden="true" /></template>
            {{ $t('DeviceAlarm.action.edit') }}
          </j-permission-button>
        </TableActionsItem>
        <TableActionsItem v-if="stateAction">
          <j-permission-button
            type="text"
            has-permission="iot-user/device/alarm:update"
            :disabled="busy"
            @click="emit('toggle', row)"
          >
            <template #icon><AIcon :type="stateAction === 'enable' ? 'PlayCircleOutlined' : 'PauseCircleOutlined'" aria-hidden="true" /></template>
            {{ $t(`DeviceAlarm.metric.${stateAction}`) }}
          </j-permission-button>
        </TableActionsItem>
        <TableActionsItem separated>
          <j-permission-button
            type="text"
            danger
            has-permission="iot-user/device/alarm:delete"
            :disabled="busy || removeDisabled"
            @click="emit('remove', row)"
          >
            <template #icon><AIcon type="DeleteOutlined" aria-hidden="true" /></template>
            {{ $t('DeviceAlarm.action.delete') }}
          </j-permission-button>
        </TableActionsItem>
      </TableActions>
    </div>
  </article>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { TableActions, TableActionsItem } from '@jetlinks-web-core/components'
import StatusTag from '@jetlinks-web-core/components/StatusTag/index.vue'
import { ruleSummary } from '../workspaceUtils'
import type { AlarmLevelOption, DeviceAlarmRow } from '../types'

const props = defineProps<{
  row: DeviceAlarmRow
  selected: boolean
  levels: AlarmLevelOption[]
  activeCount?: number
  editDisabled?: boolean
  removeDisabled?: boolean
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
const stateLabel = computed(() => props.activeCount === undefined
  ? $t('DeviceAlarm.workspace.unknown')
  : props.activeCount > 0 ? $t('DeviceAlarm.workspace.warningCount', { count: props.activeCount }) : $t('DeviceAlarm.workspace.normal'))
const countText = computed(() => props.activeCount === undefined ? '—' : String(props.activeCount))
const summary = computed(() => props.summaryText || ruleSummary(props.row, $t))
</script>

<style scoped lang="less">
.alarm-rule {
  position: relative;
  min-width: 0;
  margin-bottom: var(--space-1);
  border: 0;
  border-radius: var(--r-5);
  background: transparent;
  transition: background-color var(--duration-fast) var(--ease-out);

  &:hover {
    background: var(--shell-surface-hover, var(--bg-hover));
  }

  &.is-selected {
    background: var(--shell-tree-selected-bg, var(--bg-hover));
  }

  &:hover .alarm-rule__more,
  &:focus-within .alarm-rule__more,
  &:has(.alarm-rule__more-btn[aria-expanded='true']) .alarm-rule__more {
    opacity: 1;
    pointer-events: auto;
  }

  @media (hover: hover) {
    &:has(.alarm-rule__more):hover .alarm-rule__count,
    &:has(.alarm-rule__more):focus-within .alarm-rule__count,
    &:has(.alarm-rule__more-btn[aria-expanded='true']) .alarm-rule__count {
      opacity: 0;
    }
  }

  &.is-selected .alarm-rule__name {
    font-weight: 600;
  }
}

.alarm-rule__select {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 0;
  border-radius: inherit;
  background: transparent;
  color: var(--text-color);
  font: inherit;
  text-align: left;
  cursor: pointer;

  &:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: -2px;
  }

  &:disabled {
    cursor: default;
  }
}

.alarm-rule__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
}

.alarm-rule__name {
  overflow: hidden;
  font-size: var(--fs-13);
  font-weight: 500;
  line-height: 1.4;
  color: var(--text-color);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.alarm-rule__count {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
  color: var(--text-color-secondary);
  transition: opacity var(--duration-fast) var(--ease-out);

  &.is-alert {
    color: var(--shell-status-error-ink, var(--danger));
    font-weight: 600;
  }

  &.is-zero {
    color: var(--text-color-disabled);
  }
}

.alarm-rule__dot {
  width: 6px;
  height: 6px;
  border-radius: var(--r-pill);
  background: var(--danger);
}

.alarm-rule__bottom {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  min-width: 0;
}

.alarm-rule__summary {
  display: block;
  flex: 1 1 0;
  min-width: 0;
  overflow: hidden;
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.alarm-rule__tags {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
}

.alarm-rule .alarm-rule__tags :deep(.status-tag) {
  min-height: 1.125rem;
  padding: 0 var(--space-2);
  font-size: var(--fs-12);
}

.alarm-rule__more {
  position: absolute;
  top: 6px;
  right: 6px;
  z-index: 1;
  opacity: 0;
  pointer-events: none;
  transition: opacity var(--duration-fast) var(--ease-out);
}

.alarm-rule__more-btn {
  width: 1.5rem;
  height: 1.5rem;
  padding: 0;
  border-radius: var(--r-pill);
  background: var(--bg);
  color: var(--text-color-secondary);
  box-shadow: var(--shadow-2);
}

@media (hover: none) {
  .alarm-rule:has(.alarm-rule__more) .alarm-rule__select {
    padding-inline-end: calc(var(--space-3) + 1.75rem);
  }

  .alarm-rule__more {
    opacity: 1;
    pointer-events: auto;
  }
}
</style>
