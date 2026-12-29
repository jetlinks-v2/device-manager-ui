<template>
  <a-drawer :mask-closable="false" :title="$t('Cat.index.300353-0')" width="700" v-model:open="_visible" destroy-on-close @close="close">
    <template #extra>
      <a-space>
        <a-button type="primary" @click="handleExport">
          {{ $t('Cat.index.300353-1') }}
        </a-button>
      </a-space>
    </template>
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <a-spin :spinning="loading">
      <div class="cat-content">
        <p class="cat-tip">
          {{ $t('Cat.index.300353-2') }}
          {{ $t('Cat.index.300353-3') }}
          {{ $t('Cat.index.300353-4') }}
        </p>
      </div>
      <a-tabs @change="handleConvertMetadata" destroy-inactive-tab-pane>
        <a-tab-pane v-for="item in codecs" :key="item.id" :tab="item.name">
          <div class="cat-panel">
            <monaco-editor v-model="monacoValue" lang="javascript" style="height: 100%" theme="vs"></monaco-editor>
          </div>
        </a-tab-pane>
      </a-tabs>
    </a-spin>
  </a-drawer>
</template>
<script setup lang="ts">
import { useMetadataText } from './useMetadataText'
defineOptions({ name: 'Cat' })
const props = defineProps<{ visible: boolean; type: 'product' | 'device' }>()
const emit = defineEmits<{ 'update:visible': [value: boolean] }>()
const { $t, _visible, loading, error, monacoValue, codecs, close, handleExport, handleConvertMetadata } = useMetadataText(props, emit)
</script>
<style scoped lang="less">
.cat-content {
  background: #F6F6F6;

  .cat-tip {
    padding: 10px;
    color: rgba(0, 0, 0, 0.55);
  }
}

.cat-panel {
  border: 1px solid #eeeeee;
  height: 670px;
  width: 650px;
}
</style>
