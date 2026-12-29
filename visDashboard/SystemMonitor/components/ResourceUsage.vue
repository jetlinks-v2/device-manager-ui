<template>
  <div class="resource-usage" :class="usageClass">
    <div class="resource-usage__percent">
      <a-progress v-if="available" :percent="percent" :show-info="false" :stroke-width="4" :stroke-color="strokeColor" />
      <strong :class="{ 'is-unavailable': !available }">{{ available ? `${percent!.toFixed(1)}%` : t('components.RealtimeResource.noData') }}</strong>
    </div>
    <small v-if="$slots.detail || detail || (used !== undefined && total !== undefined)">
      <slot name="detail">{{ detail || `${formatMemorySize(used)} / ${formatMemorySize(total)}` }}</slot>
    </small>
  </div>
</template>
<script lang="ts" setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatMemorySize } from '../utils/monitorData'

defineOptions({ name: 'ResourceUsage' })

const props = defineProps({
  percent: { type: Number, default: undefined },
  used: { type: Number, default: undefined },
  total: { type: Number, default: undefined },
  detail: { type: String, default: '' },
})
const { t } = useI18n()
const available = computed(() => props.percent !== undefined && Number.isFinite(props.percent))
const usageClass = computed(() => !available.value ? '' : props.percent! >= 85 ? 'is-high' : props.percent! >= 70 ? 'is-elevated' : '')
const strokeColor = computed(() => !available.value ? undefined
  : props.percent! >= 85 ? 'var(--shell-status-error-ink)'
    : props.percent! >= 70 ? 'var(--shell-status-warning-ink)' : 'var(--shell-status-info-ink)')
</script>
<style scoped lang="less">
.resource-usage { min-width: 0; max-width: 160px; margin-left: auto; }
.resource-usage__percent { display: flex; align-items: center; justify-content: flex-end; gap: 8px; min-width: 0; line-height: 20px; }
.resource-usage__percent :deep(.ant-progress) { flex: 1; min-width: 20px; margin: 0; line-height: 1; }
.resource-usage__percent :deep(.ant-progress-inner) { background-color: var(--shell-control-bg); }
.resource-usage strong { flex: none; min-width: 3rem; color: var(--shell-ink-1); text-align: right; font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; }
.resource-usage small { display: block; margin-top: 4px; color: var(--shell-ink-muted); font-size: var(--fs-12); line-height: 18px; font-variant-numeric: tabular-nums; text-align: right; overflow-wrap: anywhere; }
.resource-usage.is-elevated strong { color: var(--shell-status-warning-ink); }
.resource-usage.is-high strong { color: var(--shell-status-error-ink); }
.resource-usage strong.is-unavailable { color: var(--shell-ink-muted); font-size: var(--fs-12); font-weight: 400; }
</style>
