<template>
  <a-modal
    open
    :title="t('Product.index.660348-41')"
    :closable="!running"
    :keyboard="!running"
    :mask-closable="!running"
    @cancel="close"
  >
    <a-skeleton v-if="phase === 'counting'" active :title="false" :paragraph="{ rows: 2 }" />
    <a-alert v-else-if="phase === 'countError'" type="error" show-icon :message="t('Product.cache.countError')" />
    <template v-else-if="phase === 'ready'">
      <p v-if="total">{{ t('Product.cache.confirm', { count: total }) }}</p>
      <p v-else>{{ t('Product.cache.empty') }}</p>
    </template>
    <div v-else ref="progressPanel" tabindex="-1" aria-live="polite">
      <a-progress :percent="progress" :status="running ? 'active' : phase === 'success' ? 'success' : 'exception'" />
      <p>{{ t(`Product.cache.${phase}`, { succeeded, failed, total }) }}</p>
    </div>
    <template #footer>
      <a-button v-if="!running" :type="finished ? 'primary' : 'default'" @click="close">
        {{ t(finished ? 'Product.cache.close' : 'Product.directory.cancel') }}
      </a-button>
      <a-button v-if="phase === 'countError'" type="primary" @click="loadCount">
        {{ t('Product.directory.retry') }}
      </a-button>
      <template v-else-if="phase === 'ready' && total">
        <j-permission-button type="primary" :has-permission="canSync" @click="handleSyncCache">
          {{ t('Product.cache.start') }}
        </j-permission-button>
      </template>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useProductCacheSync, type ProductCacheSyncProps } from './useProductCacheSync'
const props = defineProps<ProductCacheSyncProps>()
const emit = defineEmits<{ close: []; success: []; incomplete: [] }>()
const { t } = useI18n()
const { canSync, phase, total, succeeded, failed, running, finished, progress, loadCount, handleSyncCache } =
  useProductCacheSync(props, emit)
// 开始按钮离开 DOM 后将焦点留在弹窗内，结果出现后仍可按 Esc 关闭。
const progressPanel = ref<HTMLElement>()
watch(progressPanel, panel => panel?.focus(), { flush: 'post' })
function close() {
  if (!running.value) emit('close')
}
</script>
