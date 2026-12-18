<template>
  <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')" />
  <a-alert :message="$t('Save.SelectDevices.386303-18', [deviceCount])"/>
  <pro-search
      :columns="columns"
      @search="handleSearch"
      type="simple"
      style="padding: 0; margin: 16px 0"
  />
  <j-pro-table
      mode="TABLE"
      type="TREE"
      class="pro-table__no-padding"
      :columns="columns"
      :request="getTreeData_api"
      :bodyStyle="{padding: 0}"
      :params="params"
      :alertShow="false"
      :height="300"
      :defaultParams="{
        paging: false,
        sort: [
          { name: 'sortIndex', order: 'asc' },
          { name: 'createTime', order: 'desc' }
        ]
      }"
      :rowSelection="{
        selectedRowKeys: _selectedRowKeys,
        onChange: onChange,
        type: 'radio'
    }"
  />
</template>

<script setup lang="ts">

import { useFirmwareOrganizationDevices, FirmwareOrganizationDevicesProps } from './useFirmwareOrganizationDevices'
const props = defineProps(FirmwareOrganizationDevicesProps)

const { failed, loading, getTreeData_api, $t, columns, _selectedRowKeys, deviceCount, params, handleSearch, onChange, onSave } = useFirmwareOrganizationDevices(props)
defineExpose({onSave})
</script>

<style lang="less" scoped src="./FirmwareOrganizationDevices.less"></style>
