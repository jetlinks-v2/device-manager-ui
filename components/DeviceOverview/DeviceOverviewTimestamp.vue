<template>
  <a-tooltip :title="description" :trigger="['hover', 'focus']">
    <time class="overview-timestamp" tabindex="0" :datetime="display?.datetime" :aria-label="description">
      <AIcon type="ClockCircleOutlined" aria-hidden="true" />{{ display?.short ?? '--' }}
    </time>
  </a-tooltip>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { deviceOverviewTimestamp } from './deviceOverviewTimestamp'
const props = defineProps<{ value?: number | string; label: string }>()
const { t } = useI18n()
const display = computed(() => deviceOverviewTimestamp(props.value))
const description = computed(() => `${props.label} · ${display.value?.full ?? t('comm.table.empty-2')}`)
</script>
<style scoped>
.overview-timestamp { display:inline-flex; align-items:center; gap:var(--space-1); width:fit-content; max-width:100%; color:var(--jet-theme-text-secondary); font-size:var(--fs-12); font-variant-numeric:tabular-nums; }
.overview-timestamp:focus-visible { outline:2px solid var(--jet-theme-primary); outline-offset:2px; }
</style>
