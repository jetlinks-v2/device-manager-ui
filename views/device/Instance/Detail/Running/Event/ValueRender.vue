<template>
  <a-alert v-if="error" :message="error" type="error" show-icon />
  <div class='event-value-render'>
    <template v-if='isFile'>
      <div class='event-file'>
        <img class='event-file-icon' :src='fileIcon' alt='' />
        <div class='event-file-content'>
          <j-ellipsis>
            {{ fileName }}
          </j-ellipsis>
          <a-space :size='4' class='event-file-actions'>
            <a-tooltip v-if='isImageFile' :title="$t('Product.index.660348-12')">
              <a-button type='link' size='small' :loading="pendingAction === 'preview'" :disabled="!!pendingAction" @click.stop='openPreview'>
                <AIcon type='EyeOutlined' />
              </a-button>
            </a-tooltip>
            <a-tooltip :title="$t('Product.index.660348-12')">
              <a-button type='link' size='small' :loading="pendingAction === 'open'" :disabled="!!pendingAction" @click.stop='openInNewPage'>
                <AIcon type='ExportOutlined' />
              </a-button>
            </a-tooltip>
          </a-space>
        </div>
      </div>
    </template>
    <template v-else-if='isEnumLike'>
      <a-tag :color='tagColor'>
        {{ displayText }}
      </a-tag>
    </template>
    <template v-else-if='isComplexValue'>
      <div class='event-value-complex' @click='openDetail'>
        <j-ellipsis>
          {{ displayText }}
        </j-ellipsis>
        <a-button type='link' size='small'>
          {{ $t('Product.index.660348-12') }}
        </a-button>
      </div>
    </template>
    <template v-else>
      <div class='event-value-text'>
        <j-ellipsis>
          {{ displayText }}
        </j-ellipsis>
      </div>
    </template>
  </div>

  <a-modal
    v-model:open='previewVisible'
    :title='modalTitle'
    :footer='null'
    :width='previewType === "video" ? 880 : 720'
    destroyOnClose
  >
    <div class='event-value-preview'>
      <img
        v-if='previewType === "image"'
        class='event-preview-image'
        :src='getFileReadUrl(previewSrc)'
        alt=''
      />
      <video
        v-else-if='previewType === "video"'
        class='event-preview-video'
        :src='getFileReadUrl(previewSrc)'
        controls
      />
      <iframe
        v-else-if='previewType === "pdf"'
        class='event-preview-pdf'
        :src='getFileReadUrl(previewSrc)'
      />
      <JsonViewer
        v-else-if='previewType === "json"'
        :value='viewerValue'
        :expand-depth='5'
      />
      <pre v-else class='event-preview-text'>{{ detailText }}</pre>
    </div>
  </a-modal>
</template>

<script setup lang="ts">
import { getFileReadUrl } from '@jetlinks-web-core/services/file-address'
import { JsonViewer } from 'vue3-json-viewer'
import { useEventValueDisplay, type EventValueProps } from './useEventValueDisplay'
import { useEventValuePreview } from './useEventValuePreview'
const props = withDefaults(defineProps<EventValueProps>(), { record: () => ({}), field: () => ({}) })
const display = useEventValueDisplay(props)
const { viewerValue, displayText, fileName, isEnumLike, isComplexValue, isFile, fileIcon, isImageFile,
  tagColor, detailText, modalTitle } = display
const { previewVisible, previewSrc, previewType, pendingAction, error, openPreview, openInNewPage,
  openDetail } = useEventValuePreview(display)
</script>

<style scoped lang="less">
.event-value-render {
  width: 100%;
  min-width: 0;
}

.event-value-text {
  width: 100%;
  min-width: 0;
}

.event-value-complex {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-width: 0;
  cursor: pointer;
}

.event-file {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.event-file-icon {
  width: 28px;
  height: 28px;
  object-fit: contain;
  flex-shrink: 0;
}

.event-file-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  min-width: 0;
}

.event-file-actions {
  flex-shrink: 0;
}

.event-value-preview {
  max-height: calc(100vh - 240px);
  overflow: auto;
}

.event-preview-image,
.event-preview-video,
.event-preview-pdf {
  width: 100%;
  min-height: 360px;
}

.event-preview-text {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-word;
}
</style>
