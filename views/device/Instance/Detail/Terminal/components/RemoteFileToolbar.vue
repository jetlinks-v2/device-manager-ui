<template>
      <div class="file-manager-panel__chrome">
        <div class="file-manager-panel__chrome-row">
          <div class="file-manager-panel__nav">
            <a-button size="small" :loading="model.loading" :disabled="!model.online" @click="model.refreshFileList">
              <template #icon>
                <AIcon type="ReloadOutlined" />
              </template>
            </a-button>
            <a-button size="small" :disabled="!model.online || !model.canGoUp || model.loading" @click="model.goUp">
              <template #icon>
                <AIcon type="ArrowUpOutlined" />
              </template>
            </a-button>
            <a-button size="small" :disabled="!model.online || !model.workingDirectory || model.loading" @click="model.goHome">
              <template #icon>
                <AIcon type="HomeOutlined" />
              </template>
            </a-button>
          </div>

          <div class="file-manager-panel__address">
            <span class="file-manager-panel__address-label">{{ $t('Terminal.index.remote-102') }}</span>
            <div class="file-manager-panel__breadcrumbs">
              <template v-if="model.pathSegments.length">
                <template v-for="(segment, index) in model.pathSegments" :key="segment.path">
                  <button
                    type="button"
                    class="file-manager-panel__crumb"
                    :class="{ 'is-current': index === model.pathSegments.length - 1 }"
                    @click="model.openPath(segment.path)"
                  >
                    {{ segment.label }}
                  </button>
                  <span
                    v-if="index < model.pathSegments.length - 1"
                    class="file-manager-panel__crumb-separator"
                  >
                    &gt;
                  </span>
                </template>
              </template>
              <span v-else class="file-manager-panel__crumb-empty">-</span>
            </div>
          </div>

          <div class="file-manager-panel__toolbar-actions">
            <slot name="actions" />
          </div>

          <a-input-search
            :value="model.searchText" @update:value="model.setSearchText($event)"
            class="file-manager-panel__search"
            allow-clear
            :placeholder="$t('Terminal.index.remote-108')"
            @search="model.refreshFileList"
          />
        </div>

        <div v-if="model.uploading" class="file-manager-panel__upload-strip">
          <div class="file-manager-panel__upload-meta">
            <span class="file-manager-panel__upload-title">
              <AIcon type="CloudUploadOutlined" />
              <span>{{ $t('Terminal.index.remote-173', { current: model.uploadCurrentIndex, total: model.uploadTotalCount }) }}</span>
            </span>
            <span
              v-if="model.uploadCurrentName"
              class="file-manager-panel__upload-name"
              :title="model.uploadCurrentName"
            >
              {{ model.uploadCurrentName }}
            </span>
          </div>
          <a-progress
            class="file-manager-panel__upload-progress"
            :percent="model.uploadProgressPercent"
            :show-info="false"
            size="small"
            status="active"
          />
          <span
            class="file-manager-panel__upload-percent"
            :class="{ 'is-processing': model.uploadProcessing }"
          >
            <template v-if="model.uploadProcessing">
              <AIcon type="LoadingOutlined" />
              <span>{{ $t('Terminal.index.remote-176') }}</span>
            </template>
            <template v-else>{{ model.uploadProgressPercent }}%</template>
          </span>
          <a-button type="link" size="small" danger @click="model.cancelUpload()">
            {{ $t('Terminal.index.remote-43') }}
          </a-button>
        </div>

        <div v-if="model.downloading" class="file-manager-panel__upload-strip file-manager-panel__upload-strip--download">
          <div class="file-manager-panel__upload-meta">
            <span class="file-manager-panel__upload-title">
              <AIcon type="DownloadOutlined" />
              <span>{{ $t('Terminal.index.remote-177', { current: model.downloadCurrentIndex, total: model.downloadTotalCount }) }}</span>
            </span>
            <span
              v-if="model.downloadCurrentName"
              class="file-manager-panel__upload-name"
              :title="model.downloadCurrentName"
            >
              {{ model.downloadCurrentName }}
            </span>
          </div>
          <a-progress
            class="file-manager-panel__upload-progress"
            :percent="model.downloadProgressPercent"
            :show-info="false"
            size="small"
            status="active"
          />
          <span class="file-manager-panel__upload-size">{{ model.downloadSizeText }}</span>
          <span
            class="file-manager-panel__upload-percent"
            :class="{ 'is-processing': model.downloadProcessing }"
          >
            <template v-if="model.downloadProcessing">
              <AIcon type="LoadingOutlined" />
              <span>{{ $t('Terminal.index.remote-176') }}</span>
            </template>
            <template v-else>{{ model.downloadProgressPercent }}%</template>
          </span>
          <a-button type="link" size="small" danger @click="model.cancelDownload()">
            {{ $t('Terminal.index.remote-43') }}
          </a-button>
        </div>
      </div>

</template>
<script setup lang="ts">
import type {UnwrapNestedRefs} from 'vue'
import {useI18n} from 'vue-i18n'
import type {useFileManagerPanel} from './useFileManagerPanel'
defineProps<{model:Readonly<UnwrapNestedRefs<ReturnType<typeof useFileManagerPanel>>>}>()
const {t:$t}=useI18n()
</script>
<style scoped src="./FileManagerPanel.less"></style>
