<template>
  <section class="trace-evidence">
    <div class="trace-evidence__identity">Trace ID <a-typography-text :copyable="{ text: traceId }"><code>{{ traceId }}</code></a-typography-text></div>
    <a-alert v-if="history && tab?.state.status !== 'empty'" type="info" show-icon :message="t('Tracing.history.source')" :description="historyDescription" />
    <a-empty v-if="history && tab?.state.status === 'empty'" :description="historyDescription" />
    <TraceTabPanel v-else-if="tab" :tab="tab" :nodes="[]" :active="active" :log-access="false" :node-access="false"
      @refresh="refresh()" @select="select" @retry-edge="key => retryEdge(tab!.key, key)" />
    <div v-if="history && history.loaded < history.total" class="trace-evidence__more">
      <span>{{ t('Tracing.history.progress', { loaded: history.loaded, total: history.total }) }}</span>
      <a-button :loading="history.loadingMore" @click="loadMore">{{ t(history.moreError ? 'Tracing.history.retryMore' : 'Tracing.history.loadMore') }}</a-button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import TraceTabPanel from '../../views/link/Tracing/TraceTabPanel.vue'
import { useTraceEvidence } from './useTraceEvidence'

const props = withDefaults(defineProps<{ traceId: string; active?: boolean; proxyNodeId?: string; deviceId?: string }>(), { active: true })
const { t } = useI18n()
const { tab, history, refresh, loadMore, retryEdge, select } = useTraceEvidence(toRef(props, 'traceId'), toRef(props, 'active'), toRef(props, 'proxyNodeId'), toRef(props, 'deviceId'))
const historyDescription = computed(() => {
  const status = tab.value?.state.status
  const key = status === 'empty' ? history.value?.savingEnabled === false ? 'disabled' : 'empty'
    : status === 'unsupported' ? 'unavailable' : status === 'forbidden' ? 'forbidden' : status === 'error' ? 'failed'
    : status === 'loading' ? 'loading' : 'partial'
  return t(`Tracing.history.${key}`)
})
</script>
<style scoped>
.trace-evidence { min-width: 0; }
.trace-evidence__identity { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin-bottom: var(--space-3); color: var(--jet-theme-text-secondary); }
.trace-evidence__identity code { overflow-wrap: anywhere; }
.trace-evidence > :deep(.ant-alert) { margin-bottom: var(--space-3); }
.trace-evidence__more { display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center; margin-top: var(--space-3); }
</style>
