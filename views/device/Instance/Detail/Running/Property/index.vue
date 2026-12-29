<template>
  <a-alert v-if="error" :message="error" type="error" show-icon><template #action><a-button @click="tableRef?.reload()">{{ $t('ThingModelEditor.retry') }}</a-button></template></a-alert>
  <a-spin :spinning='loading'>
    <JProTable
      ref='tableRef'
      :columns='columns'
      :request='query'
      modeValue='CARD'
      :params='_params'
      :gridColumns='[2, 4]'
      :bodyStyle="{ padding: '0 0 0 20px' }"
      :scroll='{y : 450}'
    >
      <template #headerLeftRender>
        <div class='property-header-filters'>
          <div v-if='showGroupSwitch' class='property-group-switch'>
            <a-radio-group
              v-model:value='_params.groupId'
              size='small'
              button-style='solid'
            >
              <a-radio-button
                v-for='item in groupOptions'
                :key='item.value'
                :value='item.value'
              >
                {{ item.label }}（{{ item.count }}）
              </a-radio-button>
            </a-radio-group>
          </div>
          <a-input-search
            :placeholder="$t('Save.index.912481-5')"
            style='width: 300px'
            @search='onSearch'
            v-model:value='value'
            :allowClear='true'
          />
        </div>
      </template>
      <template #card='slotProps'>
        <PropertyCard
          :data='{ ...slotProps, ...propertyValue[slotProps?.id] }'
          :actions='getActions(slotProps, metric)'
        />
      </template>
      <template #value='slotProps'>
        <ValueRender
          type='table'
          :data='slotProps'
          :value='propertyValue[slotProps?.id]'
        />
      </template>
      <template #time='slotProps'>
        {{ propertyValue[slotProps?.id]?.timeString || $t('comm.table.empty-2') }}
      </template>
      <template #action='slotProps'>
        <a-space :size='16'>
          <template v-for='i in getActions(slotProps, metric)' :key='i.key'>
            <a-tooltip v-bind='i.tooltip' v-if="i.key !== 'edit'">
              <a-button
                style='padding: 0'
                type='link'
                :disabled='i.disabled'
                @click='i.onClick && i.onClick(slotProps)'
              >
                <AIcon :type='i.icon' />
              </a-button>
            </a-tooltip>
            <j-permission-button
              :disabled='i.disabled'
              v-else
              :popConfirm='i.popConfirm'
              :tooltip='i.tooltip'
              @click='i.onClick && i.onClick(slotProps)'
              type='link'
              style='padding: 0px'
            >
              <template #icon>
                <AIcon :type='i.icon' />
              </template>
            </j-permission-button>
          </template>
        </a-space>
      </template>
    </JProTable>
  </a-spin>
  <Save v-if='editVisible' @close='editVisible = false' :data='currentInfo' />
  <Indicators
    v-if='indicatorVisible'
    @close='indicatorVisible = false'
    :data='currentInfo'
  />
  <Detail
    v-if='detailVisible'
    :data='currentInfo'
    @close='detailVisible = false'
  />
</template>

<script setup lang="ts">
import PropertyCard from './PropertyCard.vue'
import ValueRender from './ValueRender.vue'
import Save from './Save.vue'
import Detail from './Detail/index.vue'
import Indicators from './Indicators.vue'
import { useRuntimePropertyList } from './useRuntimePropertyList'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
const props = withDefaults(defineProps<{ data?: MetadataItem[] }>(), { data: () => [] })
const { columns, value, _params, tableRef, metric, currentInfo, editVisible, detailVisible, indicatorVisible,
  groupOptions, showGroupSwitch, query, getActions, onSearch, loading, error, propertyValue } = useRuntimePropertyList(props)
</script>

<style scoped lang='less'>
.property-header-filters {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 10px;
}

.property-group-switch {
  overflow-x: auto;
  padding-right: 16px;

  :deep(.ant-radio-group) {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  :deep(.ant-radio-button-wrapper) {
    border-inline-start-width: 1px;
    border-radius: 16px;
  }

  :deep(.ant-radio-button-wrapper:not(:first-child)) {
    &::before {
      display: none;
    }
  }
}
</style>
