<template>
  <a-modal
    :open="open"
    :title="$t('IotDeviceChildren.bind.title')"
    width="min(960px, calc(100vw - 48px))"
    :mask-closable="false"
    :closable="!confirmLoading"
    :cancel-button-props="{ disabled: confirmLoading }"
    destroy-on-close
    :ok-text="$t('IotDeviceChildren.bind.ok')"
    :cancel-text="$t('IotDeviceChildren.unbind.cancel')"
    :confirm-loading="confirmLoading"
    @ok="emit('ok')"
    @cancel="emit('cancel')"
  >
    <div class="children-bind__filters">
      <a-input
        :value="filters.id"
        allow-clear
        :placeholder="$t('IotDeviceChildren.bind.idPlaceholder')"
        @update:value="(value) => updateFilter('id', String(value ?? ''))"
        @press-enter="emit('search')"
      />
      <a-input
        :value="filters.name"
        allow-clear
        :placeholder="$t('IotDeviceChildren.bind.namePlaceholder')"
        @update:value="(value) => updateFilter('name', String(value ?? ''))"
        @press-enter="emit('search')"
      />
      <a-select
        :value="filters.productId"
        allow-clear
        show-search
        option-filter-prop="label"
        :placeholder="$t('IotDeviceChildren.bind.productPlaceholder')"
        :options="productOptions"
        @update:value="(value) => updateFilter('productId', value ? String(value) : undefined)"
      />
      <a-space>
        <a-button type="primary" @click="emit('search')">{{ $t('IotDeviceChildren.bind.search') }}</a-button>
        <a-button @click="emit('reset')">{{ $t('IotDeviceChildren.bind.reset') }}</a-button>
      </a-space>
    </div>
    <a-table
      :columns="columns"
      :data-source="rows"
      :loading="listLoading"
      :pagination="false"
      :row-key="(record) => record.id"
      :row-selection="rowSelection"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'state'">
          <a-badge :status="stateStatus(record.stateValue)" :text="record.stateText" />
        </template>
        <template v-else-if="column.key === 'registryTime'">
          {{ formatTime(record.registryTime) }}
        </template>
      </template>
      <template #emptyText>
        <div class="children-bind__empty">
          <template v-if="listLoading" />
          <a-alert v-else-if="loadError" type="error" show-icon :message="loadError">
            <template #action>
              <a-button size="small" @click="emit('retry')">{{ $t('UnifiedDeviceList.retry') }}</a-button>
            </template>
          </a-alert>
          <CloudEmpty v-else :search="hasSearch" :description="$t('IotDeviceChildren.bind.empty')" />
        </div>
      </template>
    </a-table>
    <footer v-if="pagination.total > 0" class="children-bind__pagination">
      <CorePagination
        :current="pagination.current"
        :page-size="pagination.pageSize"
        :total="pagination.total"
        @change="(page, size) => emit('page-change', page, size)"
      />
    </footer>
  </a-modal>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { CorePagination } from '@jetlinks-web-core/components'

defineOptions({ name: 'IotDeviceChildrenBindModal' })

const props = defineProps<{
  open: boolean
  confirmLoading: boolean
  listLoading: boolean
  loadError: string
  hasSearch: boolean
  filters: { id: string; name: string; productId?: string }
  productOptions: Array<{ label: string; value: string }>
  columns: any[]
  rows: any[]
  rowSelection: Record<string, any>
  pagination: { current: number; pageSize: number; total: number }
  stateStatus: (state: string) => any
  formatTime: (value?: string) => string
}>()

const emit = defineEmits<{
  'update:filters': [filters: { id: string; name: string; productId?: string }]
  ok: []
  cancel: []
  search: []
  reset: []
  retry: []
  'page-change': [page: number, size: number]
}>()

const { t: $t } = useI18n()

function updateFilter<K extends 'id' | 'name' | 'productId'>(key: K, value: { id: string; name: string; productId?: string }[K]) {
  emit('update:filters', { ...props.filters, [key]: value })
}
</script>

<style scoped lang="less">
.children-bind__filters {
  display: grid;
  grid-template-columns: repeat(3, minmax(10rem, 1fr)) auto;
  gap: 0.75rem;
  align-items: center;
  margin-bottom: 0.75rem;
}

.children-bind__empty {
  padding: var(--space-3) 0;
}

.children-bind__pagination {
  display: flex;
  justify-content: flex-end;
  margin-top: var(--space-3);
}

@media (max-width: 61.25rem) {
  .children-bind__filters {
    grid-template-columns: 1fr;
  }
}
</style>
