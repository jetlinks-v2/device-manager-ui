<template>
  <section class="invalid-tab" :aria-label="$t('IotDeviceDetail.invalidData.aria')">
    <ConditionFilter
      v-model="filterTerms"
      :fields="filterFields"
      :common-fields="filterCommonFields"
      :placeholder="$t('IotDeviceList.filter.conditionPlaceholder')"
      @change="handleSearch"
    />

    <a-table
      class="invalid-table"
      :columns="columns"
      :data-source="rows"
      :loading="loading"
      :pagination="false"
      :row-key="(record) => record.id"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'createTime'">
          <time>{{ record.createTime }}</time>
        </template>
        <template v-else-if="column.key === 'description'">
          <a-tooltip :title="record.description">
            <span class="invalid-table__ellipsis">{{ record.description }}</span>
          </a-tooltip>
        </template>
        <template v-else-if="column.key === 'value'">
          <a-tooltip :title="record.value">
            <code class="invalid-table__ellipsis">{{ record.value }}</code>
          </a-tooltip>
        </template>
      </template>
      <template #emptyText>
        <div class="invalid-table__empty">
          <template v-if="loading" />
          <a-alert v-else-if="loadError" type="error" show-icon :message="loadError">
            <template #action>
              <a-button size="small" @click="retry">{{ $t('UnifiedDeviceList.retry') }}</a-button>
            </template>
          </a-alert>
          <CloudEmpty v-else :search="hasSearch" :description="$t('IotDeviceDetail.invalidData.empty')" />
        </div>
      </template>
    </a-table>

    <footer v-if="total > 0" class="invalid-tab__pagination">
      <CorePagination
        :current="pageCurrent"
        :page-size="pageSize"
        :total="total"
        :total-known="totalKnown"
        @change="onPageChange"
      />
    </footer>
  </section>
</template>

<script setup lang="ts">
import type { PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import { CorePagination } from '@jetlinks-web-core/components'
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import { useIotDeviceInvalidData } from '../../hooks/useIotDeviceInvalidData'
import type { IotDevice } from '../../types'

defineOptions({ name: 'IotDeviceInvalidDataTab' })

const props = defineProps({
  device: {
    type: Object as PropType<IotDevice>,
    required: true,
  },
})

const { t: $t } = useI18n()
const {
  columns,
  filterCommonFields,
  filterFields,
  filterTerms,
  handleSearch,
  hasSearch,
  loadError,
  loading,
  onPageChange,
  pageCurrent,
  pageSize,
  retry,
  rows,
  total,
  totalKnown,
} = useIotDeviceInvalidData(() => props.device)
</script>

<style scoped lang="less">
.invalid-tab {
  display: grid;
  gap: 0.875rem;
}

.invalid-table {
  min-width: 0;
}

.invalid-table time,
.invalid-table code {
  color: var(--jet-theme-text);
}

.invalid-table__ellipsis {
  display: inline-block;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  vertical-align: bottom;
  white-space: nowrap;
}

.invalid-table__empty {
  padding: var(--space-3) 0;
}

.invalid-tab__pagination {
  display: flex;
  justify-content: flex-end;
}
</style>
