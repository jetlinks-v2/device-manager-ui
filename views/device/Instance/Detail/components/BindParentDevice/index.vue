<!-- 绑定设备 -->
<template>
    <a-modal
        :maskClosable="false"
        width="1000px"
        :open="true"
        :title="$t('BindParentDevice.index.692574-0')"
        :okText="$t('Save.index.912481-0')"
        :cancelText="$t('Save.index.912481-1')"
        @ok="handleOk"
        @cancel="handleCancel"
        :confirmLoading="btnLoading"
    >
        <a-alert v-if="failed" type="error" show-icon :message="$t('Save.index.912481-23')" />
        <pro-search
            :columns="columns"
            target="child-device-bind"
            type="simple"
            @search="handleSearch"
        />
        <JProTable
            ref="bindDeviceRef"
            :columns="columns"
            :request="query"
            mode="TABLE"
            :bodyStyle="{ padding: '0 0 0 24px' }"
            :defaultParams="defaultParams"
            :rowSelection="{
                selectedRowKeys: _selectedRowKeys,
                onChange: onSelectChange,
            }"
            :params="params"
        >
            <template #registryTime="slotProps">
                {{
                    slotProps.registryTime
                        ? dayjs(slotProps.registryTime).format(
                              'YYYY-MM-DD HH:mm:ss',
                          )
                        : ''
                }}
            </template>
            <template #state="slotProps">
                <a-badge
                    :text="slotProps.state.text"
                    :status="statusMap.get(slotProps.state.value)"
                />
            </template>
        </JProTable>
    </a-modal>
</template>

<script setup lang="ts">

import { useDeviceParentBinding, DeviceParentBindingProps, type DeviceParentBindingEvents } from './useDeviceParentBinding'
const props = defineProps(DeviceParentBindingProps)
const emit = defineEmits(['cancel', 'ok'])
const { failed, query, dayjs, $t, bindDeviceRef, params, _selectedRowKeys, btnLoading, statusMap, defaultParams, columns, handleSearch, onSelectChange, handleOk, handleCancel } = useDeviceParentBinding(props, emit)

</script>

<style scoped lang="less" src="./DeviceParentBinding.less"></style>
