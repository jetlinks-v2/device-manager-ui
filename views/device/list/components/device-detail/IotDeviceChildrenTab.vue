<template>
  <DefineEmptyCreateAction1>
    <j-permission-button
      v-if="canCreateChild"
      type="primary"
      :has-permission="canAddChild"
      @click="openCreate"
    >
      <template #icon>
        <AIcon type="PlusOutlined" aria-hidden="true" />
      </template>
      {{ $t('IotDeviceChildren.create.button') }}
    </j-permission-button>
  </DefineEmptyCreateAction1>
  <DefineEmptyCreateAction2>
    <j-permission-button
      type="default"
      :has-permission="canUpdateChild"
      @click="openBind"
    >
      <template #icon>
        <AIcon type="LinkOutlined" aria-hidden="true" />
      </template>
      {{ $t('IotDeviceChildren.bind.button') }}
    </j-permission-button>
  </DefineEmptyCreateAction2>
  <section v-bind="$attrs" class="children-tab">
    <header class="children-tab__head">
      <span class="children-tab__summary">{{ $t('IotDeviceChildren.summary', { total: pagination.total }) }}</span>
      <a-space>
        <EmptyCreateButtonAction1 v-if="canCreateChild" />
        <EmptyCreateButtonAction2 />
        <j-permission-button
          danger
          :has-permission="canUpdateChild"
          :disabled="!selectedRowKeys.length"
          :pop-confirm="{
            title: $t('IotDeviceChildren.unbind.confirmBatch'),
            okText: $t('IotDeviceChildren.unbind.ok'),
            cancelText: $t('IotDeviceChildren.unbind.cancel'),
            onConfirm: unbindSelected,
          }"
        >
          <template #icon>
            <AIcon type="DisconnectOutlined" aria-hidden="true" />
          </template>
          {{ $t('IotDeviceChildren.unbind.batch') }}
        </j-permission-button>
      </a-space>
    </header>

    <IotDeviceAssetSearchBar
      :filter-fields="filterFields"
      :common-filter-fields="commonFilterFields"
      :filter-terms="filterTerms"
      :placeholder="$t('IotDeviceChildren.filter.conditionPlaceholder')"
      @update:filter-terms="handleFilterTermsUpdate"
      @search="handleFilterSearch"
    />

    <a-table
      class="children-table"
      :columns="columns"
      :data-source="rows"
      :loading="loading"
      :pagination="false"
      :row-key="(record) => record.id"
      :row-selection="rowSelection"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'id'">
          <a-button type="link" class="children-table__id" @click="viewChild(record)">
            {{ record.id }}
          </a-button>
        </template>
        <template v-else-if="column.key === 'state'">
          <a-badge :status="stateStatus(record.stateValue)" :text="record.stateText" />
        </template>
        <template v-else-if="column.key === 'registryTime'">
          {{ formatTime(record.registryTime) }}
        </template>
        <template v-else-if="column.key === 'describe'">
          <a-tooltip :title="record.describe || '--'">
            <span class="children-table__ellipsis">{{ record.describe || '--' }}</span>
          </a-tooltip>
        </template>
        <template v-else-if="column.key === 'action'">
          <a-space :size="12">
            <a-tooltip :title="$t('IotDeviceChildren.action.view')">
              <a-button type="default" size="small" class="children-icon-btn shell-compact-action" :aria-label="$t('IotDeviceChildren.action.view')" @click="viewChild(record)">
                <template #icon>
                  <AIcon type="EyeOutlined" aria-hidden="true" />
                </template>
              </a-button>
            </a-tooltip>
            <j-permission-button
              type="default"
              size="small"
              class="children-icon-btn shell-compact-action"
              :has-permission="canActionChild"
              :aria-label="$t(isChildDisabled(record) ? 'IotDeviceChildren.action.enable' : 'IotDeviceChildren.action.disable')"
              :tooltip="{
                title: isChildDisabled(record)
                  ? $t('IotDeviceChildren.action.enable')
                  : $t('IotDeviceChildren.action.disable'),
              }"
              :loading="rowActionBusyId === record.id"
              :disabled="Boolean(rowActionBusyId) && rowActionBusyId !== record.id"
              @click="toggleChildEnabled(record)"
            >
              <template #icon>
                <AIcon
                  :type="isChildDisabled(record) ? 'CheckSquareOutlined' : 'StopOutlined'"
                  aria-hidden="true"
                />
              </template>
            </j-permission-button>
            <j-permission-button
              type="default"
              size="small"
              danger
              class="children-icon-btn shell-compact-action"
              :has-permission="canUpdateChild"
              :aria-label="$t('IotDeviceChildren.unbind.ok')"
              :tooltip="{ title: $t('IotDeviceChildren.unbind.ok') }"
              :pop-confirm="{
                title: $t('IotDeviceChildren.unbind.confirmOne'),
                okText: $t('IotDeviceChildren.unbind.ok'),
                cancelText: $t('IotDeviceChildren.unbind.cancel'),
                onConfirm: () => unbindOne(record),
              }"
            >
              <template #icon>
                <AIcon type="DisconnectOutlined" aria-hidden="true" />
              </template>
            </j-permission-button>
          </a-space>
        </template>
      </template>
      <template #emptyText>
        <div class="children-table__empty">
          <template v-if="loading" />
          <a-alert v-else-if="loadError" type="error" show-icon :message="loadError">
            <template #action>
              <a-button size="small" @click="refresh">{{ $t('UnifiedDeviceList.retry') }}</a-button>
            </template>
          </a-alert>
          <CloudEmpty
            v-else
            type="compact"
            :heading="$t('IotDeviceChildren.empty')"
            :search="hasSearch"
            :search-name="$t('Detail.index.957187-23')"
          >
            <a-space v-if="!hasSearch">
              <EmptyCreateButtonAction1 v-if="canCreateChild" />
              <EmptyCreateButtonAction2 />
            </a-space>
          </CloudEmpty>
        </div>
      </template>
    </a-table>

    <footer v-if="pagination.total > 0" class="children-tab__pagination">
      <CorePagination
        :current="pagination.current"
        :page-size="pagination.pageSize"
        :total="pagination.total"
        @change="onPageChange"
      />
    </footer>

    <IotDeviceChildrenBindModal
      :open="bindOpen"
      :confirm-loading="bindLoading"
      :list-loading="bindListLoading"
      :load-error="bindLoadError"
      :has-search="hasBindSearch"
      :filters="bindFilters"
      :product-options="productOptions"
      :columns="bindColumns"
      :rows="bindRows"
      :row-selection="bindRowSelection"
      :pagination="bindPagination"
      :state-status="stateStatus"
      :format-time="formatTime"
      @update:filters="onBindFiltersUpdate"
      @ok="bindSelected"
      @cancel="closeBind"
      @search="searchBindable"
      @reset="resetBindableSearch"
      @retry="loadBindableRows"
      @page-change="onBindPageChange"
    />

    <IotAddDeviceDrawer
      v-model:open="createOpen"
      :project-id="projectId"
      device-type="childrenDevice"
      :parent-id="props.device.id"
      @created="onChildDeviceCreated"
      @refresh="refresh"
    />
  </section>
</template>

<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import { CorePagination } from '@jetlinks-web-core/components'

import { computed, toRef, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'

import IotAddDeviceDrawer from '../IotAddDeviceDrawer.vue'
import IotDeviceAssetSearchBar from '../IotDeviceAssetSearchBar.vue'
import IotDeviceChildrenBindModal from './IotDeviceChildrenBindModal.vue'
import { useDeviceDetailPermissions } from '../../hooks/useDeviceDetailPermissions'
import { useIotDeviceChildren } from '../../hooks/useIotDeviceChildren'
import type { IotDevice } from '../../types'

defineOptions({ name: 'IotDeviceChildrenTab' })

const props = defineProps({
  device: { type: Object as PropType<IotDevice>, required: true },
})

const emit = defineEmits<{
  (event: 'count-change', count: number): void
}>()
const { t: $t } = useI18n()

const canDeviceAction = useDeviceDetailPermissions(toRef(props, 'device'))
const canAddChild = computed(() => canDeviceAction('add'))
const canUpdateChild = computed(() => canDeviceAction('update'))
const canActionChild = computed(() => canDeviceAction('enable'))

const {
  bindColumns,
  bindFilters,
  bindListLoading,
  bindLoadError,
  bindLoading,
  bindOpen,
  bindPagination,
  bindRows,
  bindRowSelection,
  bindSelected,
  canCreateChild,
  closeBind,
  columns,
  commonFilterFields,
  createOpen,
  filterFields,
  filterTerms,
  hasBindSearch,
  hasSearch,
  formatTime,
  handleFilterSearch,
  handleFilterTermsUpdate,
  isChildDisabled,
  loadBindableRows,
  loadError,
  loading,
  onBindPageChange,
  onChildDeviceCreated,
  onPageChange,
  openBind,
  openCreate,
  pagination,
  productOptions,
  projectId,
  refresh,
  resetBindableSearch,
  rowActionBusyId,
  rowSelection,
  rows,
  searchBindable,
  selectedRowKeys,
  stateStatus,
  toggleChildEnabled,
  unbindOne,
  unbindSelected,
  viewChild,
} = useIotDeviceChildren(props, (count) => emit('count-change', count))

defineExpose({
  refresh,
})

function onBindFiltersUpdate(next: { id: string; name: string; productId?: string }) {
  bindFilters.id = next.id
  bindFilters.name = next.name
  bindFilters.productId = next.productId
}

const [DefineEmptyCreateAction1, EmptyCreateButtonAction1] = createReusableTemplate()
const [DefineEmptyCreateAction2, EmptyCreateButtonAction2] = createReusableTemplate()
</script>

<style scoped lang="less" src="./IotDeviceChildrenTab.less"></style>
