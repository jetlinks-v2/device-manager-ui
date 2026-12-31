<template>
  <section class="add-device-library">
    <a-input
      v-model:value="keyword"
      class="add-device-library__search"
      allow-clear
      :placeholder="$t('IotDeviceList.add.librarySearch')"
      @press-enter="handleKeywordSearch(keyword)"
      @change="handleKeywordChange"
    >
      <template #prefix>
        <button
          type="button"
          class="add-device-library__search-btn"
          :aria-label="$t('IotDeviceList.add.librarySearch')"
          @click="handleKeywordSearch(keyword)"
        >
          <AIcon type="SearchOutlined" aria-hidden="true" />
        </button>
      </template>
    </a-input>
    <div class="add-device-library__body" :class="{ 'has-tag-panel': showTagPanel }">
      <aside
        v-if="showTagPanel"
        class="add-device-library__tag-panel"
        :aria-label="$t('IotDeviceList.add.libraryTagFilter')"
      >
        <div v-if="tagLoading" class="add-device-library__tag-loading">
          <a-spin size="small" />
          <span>{{ $t('IotDeviceList.add.libraryTagLoading') }}</span>
        </div>
        <template v-else>
          <IotAddDeviceLibraryTagFilterRow
            v-for="group in visibleTagFilterGroups"
            :key="group.id"
            :group="group"
            :active-tag-ids="activeTagIds"
            @toggle-tag="toggleTagFilter"
          />
          <a-button
            v-if="hasHiddenTagFilterGroups"
            class="add-device-library__tag-panel-toggle"
            type="link"
            size="small"
            @click="tagGroupsExpanded = !tagGroupsExpanded"
          >
            {{ tagGroupsExpanded ? $t('IotDeviceList.add.libraryTagCollapseGroups') : $t('IotDeviceList.add.libraryTagExpandGroups') }}
            <AIcon :type="tagGroupsExpanded ? 'UpOutlined' : 'DownOutlined'" />
          </a-button>
          <a-button
            v-if="hasActiveTagFilter"
            class="add-device-library__tag-clear"
            type="link"
            size="small"
            @click="clearTagFilters"
          >
            {{ $t('IotDeviceList.add.libraryTagClear') }}
          </a-button>
        </template>
      </aside>

      <div class="add-device-library__content">
        <!-- 当前 ProTable 的 CARD 模式仅展示内部请求 loading，受控数据由外层 Spin 承载。 -->
        <a-spin :spinning="loading">
          <j-pro-table
            class="add-device-library__table"
            mode="CARD"
            type="PAGE"
            row-key="id"
            :data-source="templates"
            :grid-columns="[2, 2, 2, 2]"
            :no-pagination="total <= pageSize"
            :alert-show="false"
            :body-style="{ padding: 0 }"
            :scroll="false"
          >
            <template #card="template">
              <IotAddDeviceLibraryCard
                :template="template"
                image-source="external"
                compact-meta
                :selected="template.id === selectedTemplateKey"
                :disabled="isTemplateDisabled(template)"
                class="add-device-library__template-card"
                @select="$emit('select-template', $event)"
              />
            </template>
            <template #emptyText>
              <CloudEmpty
                class="add-device-library__empty"
                :description="$t('IotDeviceList.add.libraryEmpty')"
              />
            </template>
            <template #paginationRender>
              <CorePagination
                :current="pageIndex + 1"
                :page-size="pageSize"
                :total="total"
                :disabled="loading"
                :show-size-changer="false"
                @change="(page) => changePage(page - 1)"
              />
            </template>
          </j-pro-table>
        </a-spin>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { CorePagination } from '@jetlinks-web-core/components'
import {
  type IotDeviceLibraryTagGroup,
  type IotDeviceProductTemplate,
} from '@device-manager-ui/api/device'
import IotAddDeviceLibraryCard from './IotAddDeviceLibraryCard.vue'
import IotAddDeviceLibraryTagFilterRow from './IotAddDeviceLibraryTagFilterRow.vue'

import { useDeviceLibrarySelection, type DeviceLibrarySelectionQuery } from '../hooks/device-library/useDeviceLibrarySelection'

const props = defineProps({
  templates: { type: Array as PropType<IotDeviceProductTemplate[]>, required: true },
  selectedTemplateKey: { type: String, required: true },
  selectableDeviceType: { type: String, default: '' },
  tagFilterGroups: { type: Array as PropType<IotDeviceLibraryTagGroup[]>, default: () => [] },
  total: { type: Number, default: 0 },
  pageIndex: { type: Number, default: 0 },
  pageSize: { type: Number, default: 6 },
  loading: { type: Boolean, default: false },
  tagLoading: { type: Boolean, default: false },
})

const emit = defineEmits<{
  (e: 'select-template', templateId: string): void
  (e: 'query-change', query: DeviceLibrarySelectionQuery): void
}>()

const { t: $t } = useI18n()

const {
  keyword, activeTagIds, tagGroupsExpanded, showTagPanel, hasActiveTagFilter,
  visibleTagFilterGroups, hasHiddenTagFilterGroups, handleKeywordSearch,
  handleKeywordChange, toggleTagFilter, clearTagFilters, changePage, isTemplateDisabled,
} = useDeviceLibrarySelection(props, (query) => emit('query-change', query))
</script>

<style scoped src="./IotAddDeviceDrawer.css"></style>
