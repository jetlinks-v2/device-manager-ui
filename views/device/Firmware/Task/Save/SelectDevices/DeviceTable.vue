<template>
  <pro-search
      :columns="columns"
      :target="'firmware-search-select-device' + props.type"
      @search="handleSearch"
      style="padding: 0"
  />
  <div style="flex: 1; min-height: 0">
    <j-pro-table
        ref="tableRef"
        mode="TABLE"
        :columns="columns"
        :request="tableRequest"
        :defaultParams="defaultParams"
        :params="params"
        :bodyStyle="{padding: 0}"
        :rowSelection="type=== 'Self' ? {
          selectedRowKeys: _selectedRowKeys,
          onSelect: onSelectChange,
          onSelectAll: onSelectAllChange,
          onChange: onChange,
      } : false"
    >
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
        <span>{{ slotProps.firmwareInfo?.version || $t('comm.table.empty-2') }}</span>
      </template>
      <template #registerTime="slotProps">
        <span>{{slotProps.registerTime ? dayjs(slotProps.registerTime).format('YYYY-MM-DD HH:mm:ss') : $t('comm.table.empty-2') }}</span>
      </template>
    </j-pro-table>
  </div>
</template>

<script setup lang="ts">

import { useFirmwareDeviceSelectionTable, FirmwareDeviceSelectionTableProps, type FirmwareDeviceSelectionTableEvents } from './useFirmwareDeviceSelectionTable'
const props = defineProps(FirmwareDeviceSelectionTableProps)
const emit = defineEmits(['update:modelValue', 'change'])
const { tableRequest, dayjs, $t, params, _selectedRowKeys, tableRef, search, defaultParams, statusMap, columns, onSelectChange, onSelectAllChange, onChange, handleSearch, onSave } = useFirmwareDeviceSelectionTable(props, emit)
defineExpose({ onSave })
</script>

<style lang="less" scoped src="./FirmwareDeviceSelectionTable.less"></style>
