<template>
          <div v-if="model.fileList.length" class="file-manager-panel__list">
            <div class="file-manager-panel__list-head">
              <div class="file-manager-panel__list-cell file-manager-panel__list-cell--select">
                <a-checkbox
                  :checked="model.selectAllChecked"
                  :indeterminate="model.selectAllIndeterminate"
                  @change="(e) => model.toggleSelectAll(e.target.checked)"
                />
              </div>
              <div class="file-manager-panel__list-cell file-manager-panel__list-cell--name">
                <button
                  type="button"
                  class="file-manager-panel__sort-btn"
                  :class="{ 'is-active': model.sortField === 'name' }"
                  @click="model.toggleSort('name')"
                >
                  <span>{{ $t('Terminal.index.remote-109') }}</span>
                  <span class="file-manager-panel__sort-icons">
                    <AIcon
                      type="CaretUpFilled"
                      :class="{ 'is-active': model.sortField === 'name' && model.sortOrder === 'asc' }"
                    />
                    <AIcon
                      type="CaretDownFilled"
                      :class="{ 'is-active': model.sortField === 'name' && model.sortOrder === 'desc' }"
                    />
                  </span>
                </button>
              </div>
              <div class="file-manager-panel__list-cell file-manager-panel__list-cell--kind">
                <button
                  type="button"
                  class="file-manager-panel__sort-btn"
                  :class="{ 'is-active': model.sortField === 'kind' }"
                  @click="model.toggleSort('kind')"
                >
                  <span>{{ $t('Terminal.index.remote-110') }}</span>
                  <span class="file-manager-panel__sort-icons">
                    <AIcon
                      type="CaretUpFilled"
                      :class="{ 'is-active': model.sortField === 'kind' && model.sortOrder === 'asc' }"
                    />
                    <AIcon
                      type="CaretDownFilled"
                      :class="{ 'is-active': model.sortField === 'kind' && model.sortOrder === 'desc' }"
                    />
                  </span>
                </button>
              </div>
              <div class="file-manager-panel__list-cell file-manager-panel__list-cell--time">
                <button
                  type="button"
                  class="file-manager-panel__sort-btn"
                  :class="{ 'is-active': model.sortField === 'modifyTime' }"
                  @click="model.toggleSort('modifyTime')"
                >
                  <span>{{ $t('Terminal.index.remote-112') }}</span>
                  <span class="file-manager-panel__sort-icons">
                    <AIcon
                      type="CaretUpFilled"
                      :class="{ 'is-active': model.sortField === 'modifyTime' && model.sortOrder === 'asc' }"
                    />
                    <AIcon
                      type="CaretDownFilled"
                      :class="{ 'is-active': model.sortField === 'modifyTime' && model.sortOrder === 'desc' }"
                    />
                  </span>
                </button>
              </div>
              <div class="file-manager-panel__list-cell file-manager-panel__list-cell--size">
                <button
                  type="button"
                  class="file-manager-panel__sort-btn file-manager-panel__sort-btn--align-end"
                  :class="{ 'is-active': model.sortField === 'size' }"
                  @click="model.toggleSort('size')"
                >
                  <span>{{ $t('Terminal.index.remote-111') }}</span>
                  <span class="file-manager-panel__sort-icons">
                    <AIcon
                      type="CaretUpFilled"
                      :class="{ 'is-active': model.sortField === 'size' && model.sortOrder === 'asc' }"
                    />
                    <AIcon
                      type="CaretDownFilled"
                      :class="{ 'is-active': model.sortField === 'size' && model.sortOrder === 'desc' }"
                    />
                  </span>
                </button>
              </div>
              <div class="file-manager-panel__list-cell file-manager-panel__list-cell--permission">
                {{ $t('Terminal.index.remote-113') }}
              </div>
              <div class="file-manager-panel__list-cell file-manager-panel__list-cell--actions">
                {{ $t('Terminal.index.remote-114') }}
              </div>
            </div>

            <a-dropdown
              v-for="record in model.displayFileList"
              :key="record.path"
              :trigger="['contextmenu']"
              placement="bottomLeft"
            >
              <article
                class="file-manager-panel__row"
                :class="{
                  'is-active': model.activePath === record.path,
                  'is-selected': model.selectedPaths.includes(record.path),
                  'is-directory': record.directory,
                }"
                @click="model.handleRecordClick(record, $event)"
                @dblclick="model.handleItemDoubleClick(record)"
                @contextmenu.prevent="model.handleRecordContextMenu(record)"
              >
                <div class="file-manager-panel__row-cell file-manager-panel__row-cell--select">
                  <a-checkbox
                    :checked="model.selectedPaths.includes(record.path)"
                    @click.stop
                    @change="(e) => model.toggleRecordSelection(record, e.target.checked)"
                  />
                </div>
                <div class="file-manager-panel__row-cell file-manager-panel__row-cell--name">
                  <span
                    class="file-manager-panel__row-icon"
                    :class="{ 'is-directory': record.directory }"
                  >
                    <AIcon :type="record.directory ? 'FolderFilled' : 'FileOutlined'" />
                  </span>
                  <span class="file-manager-panel__row-name" :title="record.name">
                    {{ record.name }}
                  </span>
                </div>
                <div
                  class="file-manager-panel__row-cell file-manager-panel__row-cell--kind"
                  :title="model.getFileKind(record)"
                >
                  {{ model.getFileKind(record) }}
                </div>
                <div
                  class="file-manager-panel__row-cell file-manager-panel__row-cell--time"
                  :title="model.formatTime(record.modifyTime)"
                >
                  {{ model.formatTime(record.modifyTime) }}
                </div>
                <div class="file-manager-panel__row-cell file-manager-panel__row-cell--size">
                  {{ record.directory ? '-' : model.formatBytes(record.size) }}
                </div>
                <div
                  class="file-manager-panel__row-cell file-manager-panel__row-cell--permission"
                  :title="model.getPermissionTooltip(record)"
                >
                  <span
                    class="file-manager-panel__row-permission-badge"
                    :class="{ 'is-write': record.canWrite }"
                  >
                    {{ record.canWrite ? $t('Terminal.index.remote-160') : $t('Terminal.index.remote-137') }}
                  </span>
                  <span class="file-manager-panel__row-permission-code">
                    {{ model.formatPermissionTriplet(record) }}
                  </span>
                </div>
                <div class="file-manager-panel__row-cell file-manager-panel__row-cell--actions">
                  <a-tooltip v-if="record.directory" :title="$t('Terminal.index.remote-117')">
                    <button
                      type="button"
                      class="file-manager-panel__action-btn"
                      @click.stop="model.enterDirectory(record)"
                    >
                      <AIcon type="FolderOpenOutlined" />
                    </button>
                  </a-tooltip>
                  <a-tooltip v-if="model.isPreviewable(record)" :title="$t('Terminal.index.remote-162')">
                    <button
                      type="button"
                      class="file-manager-panel__action-btn"
                      @click.stop="model.openPreviewFromCard(record)"
                    >
                      <AIcon type="EyeOutlined" />
                    </button>
                  </a-tooltip>
                  <a-tooltip v-if="!record.directory" :title="$t('Terminal.index.remote-118')">
                    <button
                      type="button"
                      class="file-manager-panel__action-btn"
                      :disabled="model.downloading"
                      @click.stop="model.downloadRecord(record)"
                    >
                      <AIcon type="DownloadOutlined" />
                    </button>
                  </a-tooltip>
                </div>
              </article>

              <template #overlay>
                <a-menu>
                  <a-menu-item v-if="record.directory" @click="model.enterDirectory(record)">
                    <AIcon type="FolderOpenOutlined" />
                    <span>{{ $t('Terminal.index.remote-117') }}</span>
                  </a-menu-item>
                  <a-menu-item
                    v-else-if="model.isPreviewable(record)"
                    @click="model.openPreviewFromCard(record)"
                  >
                    <AIcon type="EyeOutlined" />
                    <span>{{ $t('Terminal.index.remote-162') }}</span>
                  </a-menu-item>
                  <a-menu-item v-if="!record.directory" :disabled="model.downloading" @click="model.downloadRecord(record)">
                    <AIcon type="DownloadOutlined" />
                    <span>{{ $t('Terminal.index.remote-118') }}</span>
                  </a-menu-item>
                  <a-menu-item :disabled="!record.canWrite" @click="model.openRename(record)">
                    <AIcon type="EditOutlined" />
                    <span>{{ $t('Terminal.index.remote-119') }}</span>
                  </a-menu-item>
                  <a-menu-item :disabled="!record.canWrite" @click="model.confirmDelete(record)">
                    <AIcon type="DeleteOutlined" />
                    <span>{{ $t('Terminal.index.remote-120') }}</span>
                  </a-menu-item>
                </a-menu>
              </template>
            </a-dropdown>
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
