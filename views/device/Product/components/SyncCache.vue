<template>
  <!-- 同步缓存确认弹窗 -->
  <a-modal
    v-model:open="syncCacheVisible"
    title="同步缓存"
    ok-text="开始"
    @ok="handleSyncCache"
    @cancel="emit('close')"
  >
    <p>缓存丢失导致产品底层数据与配置异常，可能导致设备数据无法正常上报，请点击「开始」按钮刷新数据</p>
  </a-modal>

  <!-- 同步进度弹窗 -->
  <a-modal
    v-model:open="syncProgressVisible"
    title="同步进度"
    :closable="false"
    :maskClosable="false"
  >
    <div style="text-align: center;">
      <a-progress :percent="syncProgress" :status="syncCompleted ? 'success' : 'active'" />
      <p style="margin-top: 16px;">{{ syncProgressText }}</p>
    </div>
    <template #footer>
      <a-button v-if="syncCompleted" type="primary" @click="handleSyncProgressClose">
        完成
      </a-button>
    </template>
  </a-modal>
</template>

<script setup lang="ts">
import { useProductCacheSync, type ProductCacheSyncProps } from './useProductCacheSync'
const props = defineProps<ProductCacheSyncProps>()
const emit = defineEmits<{ close: []; success: []; 'update:visible': [value: boolean] }>()
const { syncCacheVisible, syncProgressVisible, syncProgress, syncCompleted, syncProgressText,
  handleSyncCache, handleSyncProgressClose } = useProductCacheSync(props, emit)
</script>
