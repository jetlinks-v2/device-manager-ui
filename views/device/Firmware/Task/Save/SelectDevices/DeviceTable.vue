<template>
  <div class="device-selection-table__search">
    <ConditionFilter
      :columns="columns"
      @search="handleSearch"
    />
  </div>
  <a-alert
    v-if="loadError"
    class="device-selection-table__alert"
    type="error"
    show-icon
    :message="$t('Firmware.device.loadFailed')"
  >
    <template #action>
      <a-button size="small" @click="handleRetry">
        {{ $t('Product.directory.retry') }}
      </a-button>
    </template>
  </a-alert>
  <div class="device-selection-table__body">
    <j-pro-table
      ref="tableRef"
      mode="TABLE"
      row-key="id"
      :columns="columns"
      :request="tableRequest"
      :defaultParams="defaultParams"
      :params="params"
      :scroll="{ x: 900 }"
      :bodyStyle="{ padding: 0, background: 'transparent' }"
      :rowSelection="type === 'Self' ? {
        selectedRowKeys: _selectedRowKeys,
        onSelect: onSelectChange,
        onSelectAll: onSelectAllChange,
        onChange: onChange,
      } : undefined"
      @request-error="handleRequestError"
    >
      <template #productId="slotProps">
        <span>{{ slotProps.productName || $t('comm.table.empty-2') }}</span>
      </template>
      <template #state="slotProps">
        <a-badge
          :text="slotProps.state?.text || slotProps.state?.value || $t('comm.table.empty-2')"
          :status="statusMap.get(slotProps.state?.value)"
        />
      </template>
      <template #version="slotProps">
        <span>{{ slotProps.firmwareInfo?.version || $t('comm.table.empty-2') }}</span>
      </template>
      <template #registerTime="slotProps">
        <span class="device-selection-table__tabular">{{ formatTime(slotProps.registerTime) }}</span>
      </template>
    </j-pro-table>
  </div>
</template>

<script setup lang="ts">
import { useFirmwareDeviceSelectionTable, FirmwareDeviceSelectionTableProps } from './useFirmwareDeviceSelectionTable'

defineOptions({ name: 'FirmwareDeviceSelectionTable' })

const props = defineProps(FirmwareDeviceSelectionTableProps)
const emit = defineEmits(['update:modelValue', 'change'])
const {
  tableRequest,
  $t,
  params,
  _selectedRowKeys,
  tableRef,
  loadError,
  defaultParams,
  statusMap,
  columns,
  onSelectChange,
  onSelectAllChange,
  onChange,
  handleSearch,
  handleRequestError,
  handleRetry,
  formatTime,
  onSave,
} = useFirmwareDeviceSelectionTable(props, emit)

defineExpose({ onSave })
</script>

<style lang="less" scoped src="./FirmwareDeviceSelectionTable.less"></style>
