<template>

  <DefineEmptyCreateAction1>
    <a-upload
      :show-upload-list="false"
      :before-upload="handleBeforeUpload"
      :disabled="!online || uploading || !displayPath"
      multiple
    >
      <a-button size="small" :loading="uploading" :disabled="!online || !displayPath">
        <template #icon>
          <AIcon type="UploadOutlined" />
        </template>
        {{ $t('Terminal.index.remote-106') }}
      </a-button>
    </a-upload>
  </DefineEmptyCreateAction1>
  <DefineEmptyCreateAction2>
    <a-button
      size="small"
      :disabled="!online || loading || !displayPath"
      @click="openCreateDir"
    >
      <template #icon>
        <AIcon type="FolderAddOutlined" />
      </template>
      {{ $t('Terminal.index.remote-107') }}
    </a-button>
  </DefineEmptyCreateAction2>
  <div v-bind="$attrs" class="file-manager-panel">
    <div class="file-manager-panel__header">
      <div class="file-manager-panel__title-row">
        <div class="file-manager-panel__title-main">
          <AIcon type="FolderOpenOutlined" class="file-manager-panel__title-icon" />
          <span class="file-manager-panel__title">{{ $t('Terminal.index.remote-99') }}</span>
          <a-tooltip :title="$t('Terminal.index.remote-100')">
            <AIcon type="QuestionCircleOutlined" class="file-manager-panel__title-help" />
          </a-tooltip>
        </div>
      </div>
    </div>

    <a-alert
      v-if="!online"
      class="file-manager-panel__offline"
      type="warning"
      show-icon
      :message="$t('Terminal.index.remote-101')"
    />

    <div class="file-manager-panel__workspace">
      <RemoteFileToolbar :model="model"><template #actions><EmptyCreateButtonAction1 /><EmptyCreateButtonAction2 /></template></RemoteFileToolbar>

      <div
        ref="contentRef"
        class="file-manager-panel__content"
        :class="{ 'is-drag-active': dragActive }"
        @click="closeContentMenu"
        @dragenter.prevent="handleDragEnter"
        @dragover.prevent="handleDragOver"
        @dragleave.prevent="handleDragLeave"
        @drop.prevent="handleDropUpload"
        @contextmenu.prevent="handleContentContextMenu"
      >
        <a-spin :spinning="loading" class="file-manager-panel__spin">
          <RemoteFileTable v-if="fileList.length" :model="model" />

          <CloudEmpty v-else :description="$t('Terminal.index.remote-121')" class="file-manager-panel__empty" :search="emptyCreateSearch" :search-name="$t('device.data.751276-10')">
            <template #image>
              <AIcon type="InboxOutlined" class="file-manager-panel__empty-icon" />
            </template>

            <a-space><EmptyCreateButtonAction1 /><EmptyCreateButtonAction2 /></a-space>
          </CloudEmpty>
        </a-spin>

        <div v-if="dragActive" class="file-manager-panel__drop-mask">
          <AIcon type="InboxOutlined" class="file-manager-panel__drop-icon" />
          <div class="file-manager-panel__drop-title">{{ $t('Terminal.index.remote-158') }}</div>
          <div class="file-manager-panel__drop-path" :title="displayPath || '-'">{{ displayPath || '-' }}</div>
        </div>

        <div
          v-if="contentMenuVisible"
          class="file-manager-panel__context-menu"
          :style="{ left: `${contentMenuPosition.x}px`, top: `${contentMenuPosition.y}px` }"
          @click.stop
        >
          <button type="button" class="file-manager-panel__context-item" @click="runContentMenuAction(refreshFileList)">
            <AIcon type="ReloadOutlined" />
            <span>{{ $t('Terminal.index.remote-103') }}</span>
          </button>
          <button
            type="button"
            class="file-manager-panel__context-item"
            :disabled="!displayPath || !online"
            @click="runContentMenuAction(openCreateDir)"
          >
            <AIcon type="FolderAddOutlined" />
            <span>{{ $t('Terminal.index.remote-107') }}</span>
          </button>
          <button
            type="button"
            class="file-manager-panel__context-item"
            :disabled="!fileList.length"
            @click="runContentMenuAction(selectAllRecords)"
          >
            <AIcon type="CheckSquareOutlined" />
            <span>{{ $t('Terminal.index.remote-165') }}</span>
          </button>
          <button
            type="button"
            class="file-manager-panel__context-item"
            :disabled="!selectedRecords.length"
            @click="runContentMenuAction(clearSelection)"
          >
            <AIcon type="CloseCircleOutlined" />
            <span>{{ $t('Terminal.index.remote-170') }}</span>
          </button>
        </div>
      </div>

      <div class="file-manager-panel__status-bar">
        <div class="file-manager-panel__status-meta">
          <span>{{ $t('Terminal.index.remote-155') }} {{ fileList.length }}</span>
          <span>{{ $t('Terminal.index.remote-115') }} {{ directoryCount }}</span>
          <span>{{ $t('Terminal.index.remote-116') }} {{ fileCount }}</span>
        </div>
        <div v-if="selectedRecords.length" class="file-manager-panel__status-selection">
          <span class="file-manager-panel__status-selection-text">
            {{ $t('Terminal.index.remote-164', { count: selectedRecords.length }) }}
          </span>
          <a-button type="link" size="small" :disabled="!fileList.length" @click="selectAllRecords">
            {{ $t('Terminal.index.remote-165') }}
          </a-button>
          <a-button type="link" size="small" :disabled="!selectedFileRecords.length || downloading" @click="downloadSelectedRecords">
            {{ $t('Terminal.index.remote-168') }}
          </a-button>
          <a-button type="link" size="small" danger :disabled="!selectedWritableRecords.length" @click="confirmDeleteSelected">
            {{ $t('Terminal.index.remote-169') }}
          </a-button>
          <a-button type="link" size="small" @click="clearSelection">
            {{ $t('Terminal.index.remote-170') }}
          </a-button>
        </div>
        <span v-else class="file-manager-panel__status-tip">{{ $t('Terminal.index.remote-157') }}</span>
      </div>
    </div>

    <RemoteFileDialogs :model="model" />
  </div>
</template>

<script setup lang="ts">
import {reactive} from 'vue'
import RemoteFileDialogs from './RemoteFileDialogs.vue'
import RemoteFileToolbar from './RemoteFileToolbar.vue'
import RemoteFileTable from './RemoteFileTable.vue'

import { useFileManagerPanel, FileManagerPanelProps } from './useFileManagerPanel'
const props = defineProps<FileManagerPanelProps>()

const view = useFileManagerPanel(props)
const { emptyCreateSearch, $t, loading, uploading, submitting, dragActive, previewOpen, previewLoading, previewMode, previewText, previewImageUrl, previewRecord, workingDirectory, activePath, selectedPaths, searchText, fileList, contentRef, contentMenuVisible, contentMenuPosition, uploadCurrentName, uploadCurrentIndex, uploadTotalCount, uploadProgressPercent, downloading, downloadCurrentName, downloadCurrentIndex, downloadTotalCount, downloadProgressPercent, createDirOpen, createDirName, renameOpen, renameName, sortField, sortOrder, displayPath, directoryCount, fileCount, previewTitle, selectedRecords, selectedFileRecords, selectedWritableRecords, uploadProcessing, downloadProcessing, downloadSizeText, selectAllChecked, selectAllIndeterminate, canGoUp, pathSegments, formatBytes, formatTime, getFileKind, isPreviewable, formatPermissionTriplet, getPermissionTooltip, displayFileList, toggleSort, closeContentMenu, closePreview, refreshFileList, openPath, toggleRecordSelection, handleRecordClick, selectAllRecords, toggleSelectAll, clearSelection, enterDirectory, handleItemDoubleClick, handleRecordContextMenu, goUp, goHome, cancelDownload, downloadRecord, downloadSelectedRecords, openPreviewFromCard, cancelUpload, handleBeforeUpload, handleDragEnter, handleDragOver, handleDragLeave, handleDropUpload, openCreateDir, resetCreateDir, submitCreateDir, openRename, resetRename, submitRename, confirmDelete, confirmDeleteSelected, handleContentContextMenu, runContentMenuAction, DefineEmptyCreateAction1, EmptyCreateButtonAction1, DefineEmptyCreateAction2, EmptyCreateButtonAction2 } = view
const model = reactive(view)
</script>

<style scoped lang="less" src="./FileManagerPanel.less"></style>
