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

    <JProTable
      ref="tableRef"
      class="product-invalid-data__table"
      mode="TABLE"
      row-key="id"
      :columns="columns"
      :request="queryRows"
      :params="tableParams"
      :alert-show="false"
      :body-style="{ padding: 0, background: 'transparent' }"
      @request-error="handleRequestError"
    >
      <template #createTime="record">
        <time class="tabular-nums">{{ record.createTime }}</time>
      </template>
      <template #thingName="record">
        <a-tooltip :title="record.thingName">
          <span class="product-invalid-data__ellipsis">{{ record.thingName }}</span>
        </a-tooltip>
      </template>
      <template #description="record">
        <a-tooltip :title="record.description">
          <span class="product-invalid-data__ellipsis">{{ record.description }}</span>
        </a-tooltip>
      </template>
      <template #value="record">
        <a-tooltip :title="record.value">
          <code class="product-invalid-data__ellipsis">{{ record.value }}</code>
        </a-tooltip>
      </template>
      <template #paginationRender="{ total, pageSize, current, onChange }">
        <CorePagination
          :current="current"
          :page-size="pageSize"
          :total="total"
          :total-known="totalKnown"
          @change="onChange"
        />
      </template>
      <template #emptyText>
        <div>
          <CloudEmpty
            v-if="loadedSuccessfully && !failed"
            :search="hasSubmittedFilters"
            :description="$t('IotDeviceDetail.invalidData.empty')"
          />
        </div>
      </template>
    </JProTable>
  </section>
</template>

<script setup lang="ts">
import { CorePagination } from '@jetlinks-web-core/components'
import { useProductInvalidData } from '../hooks/useProductInvalidData'

const {
  $t, tableRef, failed, loadedSuccessfully, totalKnown, columns, tableParams,
  filters, hasSubmittedFilters, queryRows, handleRequestError, search, resetSearch, loadRows,
} = useProductInvalidData()
</script>

<style scoped lang="less">
.product-invalid-data { display: grid; gap: 0.875rem; }
.product-invalid-data__filters { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; }
.product-invalid-data__input { width: 15rem; }
.product-invalid-data__table { min-width: 0; }
.product-invalid-data__table time, .product-invalid-data__table code { color: var(--jet-theme-text); }
.tabular-nums { font-variant-numeric: tabular-nums; }
.product-invalid-data__ellipsis { display: inline-block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; vertical-align: bottom; white-space: nowrap; }
@media (max-width: 53.75rem) {
  .product-invalid-data__filters { align-items: stretch; flex-direction: column; }
  .product-invalid-data__input { width: 100%; }
}
</style>
