<template>
  <a-alert
    v-if="failed"
    class="org-devices__alert"
    type="error"
    show-icon
    :message="$t('Firmware.device.loadFailed')"
  >
    <template #action>
      <a-button size="small" @click="retryCount">
        {{ $t('Product.directory.retry') }}
      </a-button>
    </template>
  </a-alert>
  <a-alert
    v-else-if="loading"
    class="org-devices__alert"
    type="info"
    show-icon
    :message="$t('Firmware.device.loadingCount')"
  />
  <a-alert
    v-else-if="deviceCount !== undefined"
    class="org-devices__alert"
    type="info"
    show-icon
    :message="$t('Save.SelectDevices.386303-18', [deviceCount])"
  />
  <div class="org-devices__search">
    <ConditionFilter
      :columns="columns"
      @search="handleSearch"
    />
  </div>
  <div class="org-devices__table">
    <j-pro-table
      ref="tableRef"
      mode="TABLE"
      type="TREE"
      row-key="id"
      class="pro-table__no-padding"
      :columns="columns"
      :request="getTreeData_api"
      :bodyStyle="{ padding: 0, background: 'transparent' }"
      :params="params"
      :alertShow="false"
      :scroll="{ x: 560, y: 280 }"
      :defaultParams="{
        paging: false,
        sort: [
          { name: 'sortIndex', order: 'asc' },
          { name: 'createTime', order: 'desc' },
        ],
      }"
      :rowSelection="{
        selectedRowKeys: _selectedRowKeys,
        onChange: onChange,
        type: 'radio',
      }"
      @request-error="handleTreeError"
    />
  </div>
</template>

<script setup lang="ts">
import { useFirmwareOrganizationDevices, FirmwareOrganizationDevicesProps } from './useFirmwareOrganizationDevices'

defineOptions({ name: 'FirmwareOrganizationDevices' })

const props = defineProps(FirmwareOrganizationDevicesProps)
const {
  failed,
  loading,
  getTreeData_api,
  $t,
  columns,
  _selectedRowKeys,
  deviceCount,
  params,
  tableRef,
  handleSearch,
  handleTreeError,
  onChange,
  retryCount,
  onSave,
} = useFirmwareOrganizationDevices(props)

defineExpose({ onSave })
</script>

<style lang="less" scoped src="./FirmwareOrganizationDevices.less"></style>
