<template>
  <a-drawer :width="850" :maskClosable="true" open @close="emits('close')" :closable="false">
    <div class="drawer">
      <div style="margin-bottom: 12px">
        <a-button type="link" @click="onClick(data.cardId)" size="small" style="padding: 0">
          <j-ellipsis>{{ data.cardId || '--' }}</j-ellipsis>
        </a-button>
      </div>
      <div class="items">
        <div class="item">
          <span style="color: #777777">ICCD</span>
          <j-ellipsis>{{ data.iccId || '--' }}</j-ellipsis>
        </div>
        <div class="item">
          <span style="color: #777777"> {{ $t('Detail.index.427958-3') }}</span>
          <a-button type="link" size="small" style="padding: 0" @click="onDeviceClick(data.deviceId)">
            <j-ellipsis>{{ data.deviceName || '--' }}</j-ellipsis>
          </a-button>
        </div>
      </div>
      <pro-search
          :columns="columns"
          type="simple"
          @search="handleSearch"
          style="padding: 0"
      />
      <div class="table-content">
        <j-pro-table
            v-if="data.cardId"
            :columns="columns"
            :request="queryPositionRecord"
            :defaultParams="{
              sorts: [{ name: 'locationTime', order: 'desc' }],
              terms: [
                  {
                    column: 'cardId',
                    value: data.cardId,
                    termType: 'eq'
                  }
              ]
            }"
            :params="params"
            mode="CARD"
            :gridColumns="[1]"
            style="padding: 0; margin: 0"
        >
          <template #card="item">
            <div class="_items-box">
              <div class="_items">
                <div>
                  <AIcon class="icon" type="EnvironmentOutlined"/>
                  <span style="color: #7f7f7f; margin-left: 8px">{{ $t('RealtimePositioning.index.390590-4') }}</span>
                </div>
                <j-ellipsis>{{ item.latitude != null ? `${item.longitude},${item.latitude}` : $t('comm.table.empty-2') }}</j-ellipsis>
              </div>
              <div class="_items">
                <div>
                  <AIcon class="icon" type="FileSearchOutlined"/>
                  <span style="color: #7f7f7f; margin-left: 8px">{{ $t('RealtimePositioning.index.390590-5') }}</span>
                </div>
                <j-ellipsis>{{ item.location || $t('comm.table.empty-2') }}</j-ellipsis>
              </div>
              <div class="_items">
                <div>
                  <AIcon class="icon" type="ClockCircleOutlined"/>
                  <span style="color: #7f7f7f; margin-left: 8px">{{ $t('RealtimePositioning.index.390590-6') }}</span>
                </div>
                <j-ellipsis>{{
                    item.locationTime ? dayjs(item.locationTime).format('YYYY-MM-DD HH:mm:ss') : $t('comm.table.empty-2')
                  }}
                </j-ellipsis>
              </div>
            </div>
          </template>
        </j-pro-table>
      </div>
    </div>
  </a-drawer>
</template>

<script setup lang="ts">

import { useIotCardLocationHistory, IotCardLocationHistoryProps, type IotCardLocationHistoryEvents } from './useIotCardLocationHistory'
const props = defineProps(IotCardLocationHistoryProps)
const emits = defineEmits(['close'])
const { queryPositionRecord, dayjs, $t, params, columns, handleSearch, onClick, onDeviceClick } = useIotCardLocationHistory(props, emits)

</script>

<style lang="less" scoped src="./IotCardLocationHistory.less"></style>
