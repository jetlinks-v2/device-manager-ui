<template>
  <div>
    <pro-search
        :columns="columns"
        target="search-select-device"
        @search="handleSearch"
        type="simple"
    />
    <j-pro-table
        ref="tableRef"
        mode="TABLE"
        :columns="columns"
        :request="queryDetailList"
        :defaultParams="defaultParams"
        :rowSelection="{
                selectedRowKeys: _selectedRowKeys,
                onSelect: onSelectChange,
                onSelectAll: onSelectAllChange,
                onChange: onChange,
            }"
        :params="params"
    >
      <template #headerLeftRender>
        <a-checkbox
            v-if="checkAllData.length !== 0"
            :checked="state.checkAll"
            :indeterminate="state.indeterminate"
            @change="onCheckAllChange"
            style="margin-left: 8px"
        >
          {{ $t('Save.SelectDevices.386303-4') }}
        </a-checkbox>
      </template>
      <template #productId="slotProps">
        <span>{{ slotProps.productName }}</span>
      </template>
      <template #state="slotProps">
        <a-badge
            :text="slotProps.state?.text"
            :status="statusMap.get(slotProps.state?.value)"
        />
      </template>
      <template #version="slotProps">
        <span>{{ slotProps.firmwareInfo?.version || '' }}</span>
      </template>
      <template #registerTime="slotProps">
                <span>{{
                    dayjs(slotProps.registerTime).format('YYYY-MM-DD HH:mm:ss')
                  }}</span>
      </template>
    </j-pro-table>
  </div>
</template>

<script setup lang="ts">

import { useFirmwareCandidateDevices, FirmwareCandidateDevicesProps } from './useFirmwareCandidateDevices'
const props = defineProps(FirmwareCandidateDevicesProps)

const { queryDetailList, dayjs, $t, statusMap, columns, params, _selectedRowKeys, state, checkAllData, defaultParams, handleSearch, onCheckAllChange, onSelectChange, onSelectAllChange, onChange } = useFirmwareCandidateDevices(props)

</script>

<style lang="less" scoped src="./FirmwareCandidateDevices.less"></style>
