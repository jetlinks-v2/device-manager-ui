<template>
  <a-drawer open @close="emits('close')" :width="1000" :title="$t('Detail.index.427958-29')">
    <pro-search
        :columns="columns"
        target="iot-card-management-sync-record-search"
        @search="handleSearch"
        style="padding: 0"
        type="simple"
    />
    <FullPage>
      <j-pro-table
          v-if="data.id"
          :columns="columns"
          :request="querySyncLog"
          :defaultParams="{
          sorts: [{ name: 'responseTime', order: 'desc' }]
        }"
          :params="params"
          mode="TABLE"
          style="padding: 0"
      >
<!--        <template #headerCell="{ column }">-->
<!--          <template v-if="column.key === 'usedFlow'">-->
<!--            {{$t('Detail.index.427958-11')}}-->
<!--            <a-tooltip :title="data.comboType?.value !== 'pool' ? $t('CardManagement.index.427944-84') : $t('CardManagement.index.427944-85')">-->
<!--              <AIcon-->
<!--                  type="ExclamationCircleOutlined"-->
<!--                  style="padding-left: 12px;"-->
<!--              />-->
<!--            </a-tooltip>-->
<!--          </template>-->
<!--        </template>-->
        <template #responseTime="slotProps">
          {{slotProps.responseTime ? dayjs(slotProps.responseTime).format('YYYY-MM-DD HH:mm:ss') : $t('comm.table.empty-2')}}
        </template>
        <template #source="slotProps">
          {{slotProps.source === 'manual' ? $t('CardManagement.index.427944-82') : $t('CardManagement.index.427944-83')}}
        </template>
        <template #flowPercentage="slotProps">
          {{slotProps.flowPercentage !== undefined ? `${slotProps.flowPercentage.toFixed(2)}%` : $t('comm.table.empty-2')}}
        </template>
        <template #usedFlow="slotProps">
          {{slotProps.usedFlow !== undefined ? `${slotProps.usedFlow.toFixed(2)}M` : $t('comm.table.empty-2')}}
        </template>
        <template #residualFlow="slotProps">
          {{slotProps.residualFlow !== undefined ? `${slotProps.residualFlow.toFixed(2)}M` : $t('comm.table.empty-2')}}
        </template>
        <template #poolResidualFlow="slotProps">
          {{slotProps.poolResidualFlow !== undefined ? `${slotProps.poolResidualFlow.toFixed(2)}M` : $t('comm.table.empty-2')}}
        </template>
        <template #poolTotalFlow="slotProps">
          {{slotProps.poolTotalFlow !== undefined ? `${slotProps.poolTotalFlow.toFixed(2)}M` : $t('comm.table.empty-2')}}
        </template>
        <template #totalFlow="slotProps">
          {{slotProps.totalFlow !== undefined ? `${slotProps.totalFlow.toFixed(2)}M` : $t('comm.table.empty-2')}}
        </template>
        <template #exceeded="slotProps">
          {{ ((slotProps.usedFlow || 0) - (slotProps.totalFlow || 0)) > 0 ? `${((slotProps.usedFlow || 0) - (slotProps.totalFlow || 0))}M` : $t('comm.table.empty-2') }}
        </template>
      </j-pro-table>
      <j-empty v-else/>
    </FullPage>
  </a-drawer>
</template>

<script setup lang="ts">

import { useIotCardSyncRecords, IotCardSyncRecordsProps, type IotCardSyncRecordsEvents } from './useIotCardSyncRecords'
const props = defineProps(IotCardSyncRecordsProps)
const emits = defineEmits(['close'])
const { querySyncLog, dayjs, $t, columns, params, handleSearch } = useIotCardSyncRecords(props, emits)

</script>

<style lang="less" scoped src="./IotCardSyncRecords.less"></style>
