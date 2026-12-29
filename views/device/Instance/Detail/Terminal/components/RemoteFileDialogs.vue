<template>
    <a-modal
      :open="model.previewOpen" @update:open="model.setPreviewOpen($event)"
      :title="model.previewTitle"
      :footer="null"
      width="920px"
      @cancel="model.closePreview"
    >
      <a-spin :spinning="model.previewLoading" class="file-manager-panel__preview-spin">
        <div v-if="model.previewMode === 'image'" class="file-manager-panel__preview file-manager-panel__preview--image">
          <img :src="model.previewImageUrl" :alt="model.previewRecord?.name || 'preview'" class="file-manager-panel__preview-image" />
        </div>
        <pre v-else-if="model.previewMode === 'text'" class="file-manager-panel__preview file-manager-panel__preview-text">{{ model.previewText }}</pre>
        <CloudEmpty v-else :description="$t('Terminal.index.remote-167')" class="file-manager-panel__preview-empty" />
      </a-spin>
    </a-modal>

    <a-modal
      :open="model.createDirOpen" @update:open="model.setCreateDirOpen($event)"
      :title="$t('Terminal.index.remote-122')"
      :confirm-loading="model.submitting"
      @ok="model.submitCreateDir"
      @cancel="model.resetCreateDir"
    >
      <a-form layout="vertical">
        <a-form-item :label="$t('Terminal.index.remote-123')">
          <a-input :value="model.createDirName" @update:value="model.setCreateDirName($event)" :placeholder="$t('Terminal.index.remote-123')" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal
      :open="model.renameOpen" @update:open="model.setRenameOpen($event)"
      :title="$t('Terminal.index.remote-124')"
      :confirm-loading="model.submitting"
      @ok="model.submitRename"
      @cancel="model.resetRename"
    >
      <a-form layout="vertical">
        <a-form-item :label="$t('Terminal.index.remote-125')">
          <a-input :value="model.renameName" @update:value="model.setRenameName($event)" :placeholder="$t('Terminal.index.remote-125')" />
        </a-form-item>
      </a-form>
    </a-modal>
</template>
<script setup lang="ts">
import type {UnwrapNestedRefs} from 'vue'
import {useI18n} from 'vue-i18n'
import type {useFileManagerPanel} from './useFileManagerPanel'
defineProps<{model:Readonly<UnwrapNestedRefs<ReturnType<typeof useFileManagerPanel>>>}>()
const {t:$t}=useI18n()
</script>
<style scoped src="./FileManagerPanel.less"></style>
