<template>
  <section class="product-invalid-data" :aria-label="$t('IotDeviceDetail.invalidData.aria')">
    <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')">
      <template #action><a-button size="small" @click="loadRows">{{ $t('Product.directory.retry') }}</a-button></template>
    </a-alert>
    <div class="product-invalid-data__filters">
      <a-range-picker
        v-model:value="filters.createTime"
        show-time
        format="YYYY-MM-DD HH:mm:ss"
        value-format="YYYY-MM-DD HH:mm:ss"
        @change="search"
      />
      <a-input
        v-model:value="filters.thingName"
        class="product-invalid-data__input"
        :placeholder="$t('Invalid.index.031367-4')"
        allow-clear
        @press-enter="search"
      />
      <a-input
        v-model:value="filters.value"
        class="product-invalid-data__input"
        :placeholder="$t('IotDeviceDetail.invalidData.valuePlaceholder')"
        allow-clear
        @press-enter="search"
      />
      <a-space>
        <a-button type="primary" @click="search">{{ $t('IotDeviceDetail.common.search') }}</a-button>
        <a-button @click="resetSearch">{{ $t('IotDeviceDetail.common.reset') }}</a-button>
      </a-space>
    </div>

    <a-table
      class="product-invalid-data__table"
      :columns="columns"
      :data-source="rows"
      :loading="loading"
      :pagination="pagination"
      :row-key="(record) => record.id"
      @change="onTableChange"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'createTime'">
          <time>{{ record.createTime }}</time>
        </template>
        <template v-else-if="column.key === 'thingName'">
          <span class="product-invalid-data__ellipsis">{{ record.thingName }}</span>
        </template>
        <template v-else-if="column.key === 'description'">
          <a-tooltip :title="record.description">
            <span class="product-invalid-data__ellipsis">{{ record.description }}</span>
          </a-tooltip>
        </template>
        <template v-else-if="column.key === 'value'">
          <a-tooltip :title="record.value">
            <code class="product-invalid-data__ellipsis">{{ record.value }}</code>
          </a-tooltip>
        </template>
      </template>
      <template #emptyText>
        <CloudEmpty :description="$t('IotDeviceDetail.invalidData.empty')" />
      </template>
    </a-table>
  </section>
</template>

<script setup lang="ts">

import { useProductInvalidData } from '../hooks/useProductInvalidData'
const { $t, failed, loading, rows, columns, pagination, filters, search, resetSearch, onTableChange, loadRows } = useProductInvalidData()
</script>

<style scoped>
.product-invalid-data { display: grid; gap: 0.875rem; }
.product-invalid-data__filters { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; }
.product-invalid-data__input { width: 15rem; }
.product-invalid-data__table { min-width: 0; }
.product-invalid-data__table time, .product-invalid-data__table code { color: var(--jet-theme-text); }
.product-invalid-data__ellipsis { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; white-space: nowrap; }
@media (max-width: 53.75rem) {
  .product-invalid-data__filters { align-items: stretch; flex-direction: column; }
  .product-invalid-data__input { width: 100%; }
}
</style>
