<template>
  <div class='event_container'>
    <a-alert v-if="error" :message="error" type="error" show-icon>
      <template #action><a-button size="small" @click="retry">{{ $t('device.detail.actions.retry') }}</a-button></template>
    </a-alert>
    <pro-search
      class='device-running-search'
      :columns='columns'
      target='device-instance-running-events'
      @search='handleSearch'
      type='simple'
      ref='searchRef'
    />
    <div style='min-height: 0; flex: 1;'>
      <JProTable
        ref='eventsRef'
        :columns='columns'
        :request='_getEventList'
        mode='TABLE'
        :params='params'
        :bodyStyle="{ padding: '0 0 0 24px' }"
        :scroll="{ x: 'max-content' }"
      >
        <template v-for='item in renderColumns' #[item.slotName]='slotProps'>
          <ValueRender
            :record='slotProps'
            :field='item.field'
          />
        </template>
        <template #timestamp='slotProps'>
          {{ dayjs(slotProps.timestamp).format('YYYY-MM-DD HH:mm:ss') }}
        </template>
        <template #action='slotProps'>
          <a-button type='link' @click='detail(slotProps)'>
            <AIcon type='SearchOutlined' />
          </a-button>
        </template>
      </JProTable>
    </div>
  </div>
  <a-modal
    :width='600'
    v-model:open='visible'
    :title="$t('Event.index.277611-0')"
    class='device-running-event-modal'
  >
    <JsonViewer
      :value='info'
      style='max-height: calc(100vh - 400px); overflow: auto'
    />
    <template #footer>
      <a-button type='primary' @click='visible = false'>{{ $t('Event.index.277611-1') }}</a-button>
    </template>
  </a-modal>
</template>

<script lang="ts" setup>
import dayjs from 'dayjs'
import { JsonViewer } from 'vue3-json-viewer'
import ValueRender from './ValueRender.vue'
import { useRuntimeEvents } from './useRuntimeEvents'
import type { MetadataItem } from '@jetlinks-web-core/components/Metadata/types'
const props = withDefaults(defineProps<{ data?: MetadataItem }>(), { data: () => ({}) })
const { searchRef, eventsRef, params, visible, info, columns, renderColumns, _getEventList,
  error, retry, handleSearch, detail } = useRuntimeEvents(props)
</script>

<style lang='less'>
.device-running-search {
  margin: 0 0 24px 0;
  padding-top: 0 !important;
  padding-bottom: 0 !important;
}

.device-running-event-modal {
  .ant-modal-body {
    padding: 0 20px;
  }
}

.event_container {
  height: 100%;
  display: flex;
  flex-direction: column;
}

.event_container {
  :deep(.ant-table-cell) {
    vertical-align: top;
  }
}
</style>
