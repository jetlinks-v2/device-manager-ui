<template>
  <section class="device-communication-evidence">
    <a-skeleton v-if="status === 'loading'" active :paragraph="{ rows: 4 }" />
    <a-alert v-if="!saved && history" type="info" show-icon :message="t('DeviceCommunicationEvidence.history')" :description="historyDescription" />
    <div v-if="groups.length && active" class="device-communication-evidence__list">
      <TraceChainList :key="`${deviceId}:${traceId}`" :trace-groups="groups" :device-id="deviceId"
        :received-total="count" read-only />
    </div>
    <a-empty v-else-if="status !== 'loading'" :description="emptyDescription" />
    <a-button v-if="!saved && status === 'error'" @click="refresh">{{ t('DeviceCommunicationEvidence.retry') }}</a-button>
    <a-button v-if="!saved && history && history.loaded < history.total" :loading="history.loadingMore" @click="loadMore">
      {{ t(history.moreError ? 'Tracing.history.retryMore' : 'Tracing.history.loadMore') }}
    </a-button>
  </section>
</template>
<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import TraceChainList from '../../views/device/Instance/Detail/DeviceAccess/TraceChainList.vue'
import { useTraceEvidence } from '../TraceEvidence/useTraceEvidence'
import { communicationGroups, type CommunicationSpan } from './communicationSpans'

/** spans已提供时只读快照，包含空数组；不读取当前Trace或设备历史，也不订阅实时消息。 */
const props = withDefaults(defineProps<{ deviceId: string; traceId: string; active?: boolean; proxyNodeId?: string; spans?: CommunicationSpan[] }>(), { active: true })
const { t } = useI18n()
const saved = computed(() => props.spans !== undefined)
const { tab, history, refresh, loadMore } = useTraceEvidence(toRef(props, 'traceId'), computed(() => props.active && !saved.value), toRef(props, 'proxyNodeId'), toRef(props, 'deviceId'), true)
const groups = computed(() => communicationGroups(props.spans ?? tab.value?.data ?? [], props.deviceId, props.traceId, !saved.value && !!history.value))
const count = computed(() => groups.value.reduce((total, group) => total + group.events.length, 0))
const status = computed(() => saved.value ? 'ready' : tab.value?.state.status || 'empty')
const emptyDescription = computed(() => t(`DeviceCommunicationEvidence.${status.value === 'forbidden' ? 'forbidden' : status.value === 'unsupported' ? 'unavailable' : status.value === 'error' ? 'failed' : saved.value ? 'notSaved' : 'empty'}`))
const historyDescription = computed(() => t(`Tracing.history.${status.value === 'unsupported' ? 'unavailable' : status.value === 'forbidden' ? 'forbidden' : status.value === 'error' ? 'failed' : status.value === 'loading' ? 'loading' : history.value?.savingEnabled === false ? 'disabled' : history.value?.total ? 'partial' : 'empty'}`))
</script>
<style scoped>
.device-communication-evidence { min-width: 0; }
.device-communication-evidence__list { height: min(580px, 68vh); min-height: 240px; }
.device-communication-evidence > :deep(.ant-alert) { margin-bottom: var(--space-3); }
</style>
