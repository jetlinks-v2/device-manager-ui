<template>
  <a-card class="monitor-card" :bordered="false" :body-style="{ padding: '0' }">
    <header class="monitor-card__header"><h3>{{ title }}</h3><slot name="controls" /></header>
    <div class="monitor-card__body">
      <div v-if="state.loading" class="monitor-card__state"><a-spin /></div>
      <div v-else-if="state.error" class="monitor-card__state" role="alert">
        <CloudEmpty :description="$t('components.SystemMonitor.loadError')">
          <a-button @click="$emit('retry')">{{ $t('components.SystemMonitor.retry') }}</a-button>
        </CloudEmpty>
      </div>
      <div v-else-if="state.empty" class="monitor-card__state"><CloudEmpty :description="$t('components.SystemMonitor.empty')" /></div>
      <div v-else class="monitor-card__content"><slot /></div>
      <slot name="footer" />
    </div>
  </a-card>
</template>
<script setup lang="ts">
import CloudEmpty from '@jetlinks-web-core/components/CloudEmpty/index.vue'
import type { PropType } from 'vue'
import type { MonitorState } from '../types'
defineProps({ title: { type: String, required: true }, state: { type: Object as PropType<MonitorState>, required: true } })
defineEmits<{ retry: [] }>()
</script>
<style scoped lang="less">
.monitor-card {
  height: 100%;
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--shell-border);
  border-radius: var(--r-5);
  background-color: var(--shell-surface-solid);
  box-shadow: none;
}

.monitor-card :deep(.ant-card-body) {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: transparent;
}

.monitor-card :deep(.ant-card-body::before),
.monitor-card :deep(.ant-card-body::after) {
  display: none;
}

.monitor-card__header {
  display: flex;
  flex: none;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
  box-sizing: border-box;
  min-width: 0;
  min-height: 3.5rem;
  padding: var(--space-3) var(--space-4);
  border-bottom: 1px solid var(--shell-border);
}

.monitor-card__header h3 {
  margin: 0;
  color: var(--shell-ink-1);
  font-size: var(--fs-15);
  font-weight: 600;
  line-height: 1.375rem;
}

.monitor-card__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: var(--space-3);
  box-sizing: border-box;
  min-width: 0;
  min-height: 0;
  padding: var(--space-4);
  overflow: auto;
}

.monitor-card__state {
  display: grid;
  flex: 1;
  place-items: center;
  min-height: 80px;
}

.monitor-card__content {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
}
</style>
