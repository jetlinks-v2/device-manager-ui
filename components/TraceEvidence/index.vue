<template>
  <section class="trace-evidence">
    <div class="trace-evidence__identity">Trace ID <a-typography-text :copyable="{ text: traceId }"><code>{{ traceId }}</code></a-typography-text></div>
    <TraceTabPanel v-if="tab" :tab="tab" :nodes="[]" :active="active" :log-access="false" :node-access="false"
      @refresh="refresh()" @select="select" @retry-edge="key => retryEdge(tab!.key, key)" />
  </section>
</template>
<script setup lang="ts">
import { toRef } from 'vue'
import TraceTabPanel from '../../views/link/Tracing/TraceTabPanel.vue'
import { useTraceEvidence } from './useTraceEvidence'

const props = withDefaults(defineProps<{ traceId: string; active?: boolean; proxyNodeId?: string }>(), { active: true })
const { tab, refresh, retryEdge, select } = useTraceEvidence(toRef(props, 'traceId'), toRef(props, 'active'), toRef(props, 'proxyNodeId'))
</script>
<style scoped>
.trace-evidence { min-width: 0; }
.trace-evidence__identity { display: flex; flex-wrap: wrap; gap: var(--space-2); align-items: center; margin-bottom: var(--space-3); color: var(--jet-theme-text-secondary); }
.trace-evidence__identity code { overflow-wrap: anywhere; }
</style>
