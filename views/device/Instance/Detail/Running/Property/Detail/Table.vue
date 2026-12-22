<template>
  <div>
    <a-alert v-if="error" :message="error" type="error" show-icon>
      <template #action><a-button size="small" @click="reload">{{ $t('device.detail.actions.retry') }}</a-button></template>
    </a-alert>
    <pro-search type='simple' :columns='columns' @search='handleSearch'></pro-search>
    <a-table
        :columns='columns'
        :loading="loading"
        size='small'
        rowKey='id'
        :dataSource='dataSource?.data'
        @change='onChange'
        :pagination="{
                size: 'default',
                current: (dataSource?.pageIndex || 0) + 1,
                pageSize: dataSource?.pageSize || 12,
                showSizeChanger: true,
                showLessItems: true,
                total: dataSource?.total || 0,
                pageSizeOptions: ['12', '24', '48', '96'],
            }"
        :scroll='{y: 400}'
    >
      <template #bodyCell='{ column, record }'>
        <template v-if="column.key === 'timestamp'">
          {{ dayjs(record.timestamp).format('YYYY-MM-DD HH:mm:ss') }}
        </template>
        <template v-if="['value', 'numberValue', data?.id].includes(String(column.key))">
          <ValueRender type="table" :data="_props.data" :value="record" />
        </template>
        <template v-else-if="column.key === 'action'">
          <a-space>
            <a-button
                v-if="
                                showLoad ||
                                (!getType(record?.value) &&
                                    data?.valueType?.bodyType === 'base64')
                            "
                type='link'
                @click='_download(record)'
            >
              <AIcon type='DownloadOutlined'
              />
            </a-button>
            <a-button type='link' @click='showDetail(record)'
            >
              <AIcon type='SearchOutlined'
              />
            </a-button>
          </a-space>
        </template>
      </template>
    </a-table>
  </div>
  <a-modal
      :title="$t('Event.index.277611-0')"
      :open='visible'
      @ok='visible = false'
      @cancel='visible = false'
  >
    <div>{{ current?.propertyName }}</div>
    <JsonViewer
        v-if="
                data?.valueType?.type === 'object' ||
                data?.valueType?.type === 'array'
            "
        :expand-depth='5'
        :value='currentJson'
    />
    <a-textarea
        v-else-if="data?.valueType?.type === 'file'"
        :value='currentText'
        :rows='3'
    />
    <a-input v-else disabled :value='currentText' />
  </a-modal>
</template>

<script lang="ts" setup>
import dayjs from 'dayjs'
import { getType } from '../index'
import ValueRender from '../ValueRender.vue'
import { JsonViewer } from 'vue3-json-viewer'
import { usePropertyHistoryTable } from './usePropertyHistoryTable'
import type { HistoryProperty } from './propertyHistoryModel'
const _props = withDefaults(defineProps<{ data?: HistoryProperty; time?: number[] }>(), { data: () => ({}), time: () => [] })
const { dataSource, current, currentJson, currentText, visible, columns, showLoad, handleSearch, showDetail, onChange, _download,
  loading, error, reload } = usePropertyHistoryTable(_props)
</script>

<style lang='less' scoped>
:deep(.ant-pagination-item) {
  display: none !important;
}

:deep(.ant-pagination-jump-next) {
  display: none !important;
}

:deep(.ant-pagination-jump-prev) {
  display: none !important;
}

:deep(.JSearch-warp) {
  padding: 0 !important;
}
</style>
