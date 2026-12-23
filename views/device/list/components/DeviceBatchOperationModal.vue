<template>
  <a-modal :open="true" :title="title" centered :mask-closable="false" @cancel="$emit('close')">
    <div class="device-batch">
      <p class="device-batch__scope">{{ model.target.scopeLabel }}</p>
      <template v-if="model.confirmStop">
        <a-alert type="warning" show-icon :message="t('DeviceBatch.stopHint')" />
      </template>
      <template v-else>
        <div v-if="model.phase === 'preparing'" role="status"><a-skeleton :paragraph="{ rows: 1 }" :title="false" active />{{ t('DeviceBatch.counting') }}</div>
        <template v-else-if="model.phase === 'ready'">
          <p class="device-batch__quantity">{{ t('DeviceBatch.expected', { count: number(model.expected) }) }}</p>
          <p v-if="model.target.action === 'delete' && model.target.ids && model.expected !== undefined && model.target.ids.length > model.expected" class="device-batch__hint">{{ t('DeviceBatch.skipDelete', { count: number(model.target.ids.length - model.expected) }) }}</p>
          <p v-if="model.expected === 0" class="device-batch__hint">{{ t('DeviceBatch.empty') }}</p>
          <p v-else class="device-batch__hint">{{ t(model.target.action === 'delete' ? 'DeviceBatch.deleteHint' : 'DeviceBatch.estimateHint') }}</p>
        </template>
        <template v-else-if="model.phase !== 'prepareError'">
          <p v-if="model.phase === 'running' && model.target.action === 'delete'" class="device-batch__quantity" role="status">{{ t('DeviceBatch.deleting', { count: number(model.expected) }) }}</p>
          <div v-else class="device-batch__progress" role="status" aria-live="polite">
            <strong>{{ t(model.phase === 'running' && model.expected ? 'DeviceBatch.processedOf' : 'DeviceBatch.processed', { count: number(model.processed), total: number(model.expected) }) }}</strong>
            <span v-if="percent !== undefined">{{ percent }}%</span>
          </div>
          <a-progress v-if="percent !== undefined" :percent="percent" :show-info="false" :status="model.phase === 'interrupted' ? 'exception' : model.phase === 'running' ? 'active' : 'normal'" />
          <p v-if="model.phase === 'running' && model.target.action !== 'delete'" class="device-batch__hint">{{ t('DeviceBatch.estimatedProgress') }}</p>
          <div class="device-batch__results">
            <span v-if="model.succeeded !== undefined">{{ t('DeviceBatch.succeeded', { count: number(model.succeeded) }) }}</span>
            <span v-if="model.failed !== undefined" :class="{ 'device-batch__failure': model.failed }">{{ t('DeviceBatch.failed', { count: number(model.failed) }) }}</span>
            <span v-if="model.remaining">{{ t(model.phase === 'interrupted' || model.phase === 'stopped' ? 'DeviceBatch.unconfirmed' : model.target.action === 'delete' ? 'DeviceBatch.notDeleted' : 'DeviceBatch.remaining', { count: number(model.remaining) }) }}</span>
          </div>
          <p v-if="model.lastFailure" class="device-batch__failure">{{ t('DeviceBatch.lastFailure', { reason: model.lastFailure }) }}</p>
        </template>
        <a-alert v-if="model.error" :type="model.phase === 'stopped' ? 'warning' : 'error'" show-icon :message="model.phase === 'prepareError' ? t('DeviceBatch.countFailed') : model.error" :description="model.phase === 'prepareError' ? model.error : undefined" />
        <p v-if="model.phase === 'interrupted' || model.phase === 'stopped'" class="device-batch__hint">{{ t('DeviceBatch.checkHint') }}</p>
      </template>
    </div>
    <template #footer>
      <template v-if="model.confirmStop">
        <a-button @click="$emit('continue')">{{ t('DeviceBatch.keepWaiting') }}</a-button>
        <a-button danger @click="$emit('stop')">{{ t('DeviceBatch.stopWaiting') }}</a-button>
      </template>
      <template v-else>
        <a-button v-if="model.phase === 'preparing' || model.phase === 'ready' || model.phase === 'prepareError'" @click="$emit('close')">{{ t('DeviceBatch.cancel') }}</a-button>
        <a-button v-if="model.phase === 'prepareError'" type="primary" @click="$emit('retry')">{{ t('DeviceBatch.retryCount') }}</a-button>
        <j-permission-button v-else-if="model.phase === 'ready' && model.expected" :has-permission="allowed" type="primary" :danger="model.target.action === 'delete'" @click="$emit('start')">{{ t(`DeviceBatch.start.${model.target.action}`, { count: number(model.expected) }) }}</j-permission-button>
        <a-button v-else-if="model.phase === 'running'" @click="$emit('close')">{{ t('DeviceBatch.stopWaiting') }}</a-button>
        <a-button v-else-if="model.phase === 'completed' || model.phase === 'interrupted' || model.phase === 'stopped'" type="primary" @click="$emit('close')">{{ t('DeviceBatch.closeAndRefresh') }}</a-button>
      </template>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DeviceBatchModel } from '../hooks/useDeviceBatchOperation'
const props = withDefaults(defineProps<{ model: DeviceBatchModel; allowed?: boolean }>(), { allowed: true })
defineEmits(['start', 'retry', 'close', 'stop', 'continue'])
const { t, locale } = useI18n()
const number = (value?: number) => value === undefined ? '—' : value.toLocaleString(locale.value)
const title = computed(() => {
  const model = props.model
  if (model.confirmStop) return t('DeviceBatch.stopTitle')
  if (model.phase === 'completed') return t(model.failed ? 'DeviceBatch.partial' : 'DeviceBatch.completed')
  if (model.phase === 'interrupted') return t('DeviceBatch.interrupted')
  if (model.phase === 'stopped') return t('DeviceBatch.stopped')
  return t(`DeviceBatch.title.${model.target.action}`)
})
const percent = computed(() => {
  const model = props.model
  if (model.target.action === 'delete' || model.phase === 'ready' || model.phase === 'preparing') return undefined
  if (model.phase === 'completed') return 100
  if (!model.expected || model.processed > model.expected) return undefined
  return Math.round(model.processed / model.expected * 100)
})
</script>

<style scoped lang="less">
.device-batch { display: grid; gap: var(--space-4); padding-block: var(--space-2); }
.device-batch p { margin: 0; }
.device-batch__scope, .device-batch__hint { color: var(--jet-theme-text-secondary); font-size: var(--fs-14); overflow-wrap: anywhere; }
.device-batch__quantity { font-size: var(--fs-16); font-weight: 600; }
.device-batch__progress { display: flex; align-items: baseline; justify-content: space-between; gap: var(--space-3); font-variant-numeric: tabular-nums; }
.device-batch__results { display: flex; gap: var(--space-4); flex-wrap: wrap; }
.device-batch__failure { color: var(--jet-theme-error); overflow-wrap: anywhere; }
</style>
