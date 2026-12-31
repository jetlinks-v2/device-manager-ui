<template>
  <span
    v-if="loading"
    class="plugin-runtime-loading"
    role="status"
    :aria-label="t('pluginRuntime.loadingState')"
  >
    <a-skeleton-input active size="small" />
  </span>
  <span v-else class="plugin-runtime-status">
    <StatusTag :status="tagStatus" :bordered="false" class="plugin-runtime-status__pill">
      <template #icon>
        <AIcon :type="icon" aria-hidden="true" />
      </template>
      {{ t(`pluginRuntime.${status.state}`) }}
    </StatusTag>
    <span v-if="status.ready" class="plugin-runtime-count">
      {{ t('pluginRuntime.effectiveNodes', { count: status.ready }) }}
    </span>
    <a-tooltip v-if="status.uncertain" :title="t('pluginRuntime.incomplete')">
      <AIcon class="plugin-runtime-status__uncertain" type="ClockCircleOutlined" />
    </a-tooltip>
  </span>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { StatusTag, type StatusTagStatus } from '@jetlinks-web-core/components'
import type { pluginAvailability } from './runtimeState'

const props = defineProps<{
  status: ReturnType<typeof pluginAvailability>
  loading?: boolean
}>()

const { t } = useI18n()

const icon = computed(() => ({
  available: 'CheckCircleOutlined',
  partial: 'ExclamationCircleOutlined',
  pending: 'LoadingOutlined',
  unavailable: 'CloseCircleOutlined',
  unknown: 'QuestionCircleOutlined',
  previous: 'HistoryOutlined',
})[props.status.state])

const tagStatus = computed<StatusTagStatus>(() => ({
  available: 'success',
  partial: 'warning',
  previous: 'warning',
  unavailable: 'error',
  pending: 'processing',
  unknown: 'default',
} as const)[props.status.state])
</script>

<style scoped lang="less">
.plugin-runtime-status {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
  max-width: 100%;
  font-size: var(--fs-12);
  line-height: 1.5;
}

.plugin-runtime-status__pill {
  flex: none;
  white-space: nowrap;
}

.plugin-runtime-count {
  min-width: 0;
  overflow: hidden;
  color: var(--text-color-muted);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.plugin-runtime-status__uncertain {
  flex: none;
  color: var(--text-color-muted);
  font-size: var(--fs-12);
}

.plugin-runtime-loading {
  display: inline-flex;
  align-items: center;
  width: 7.5rem;
  height: 1.5rem;
  overflow: hidden;
  border-radius: var(--r-pill);
}
</style>
