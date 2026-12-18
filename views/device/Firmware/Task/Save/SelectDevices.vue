<template>
    <a-input
        :placeholder="$t('Save.SelectDevices.386303-0')"
        :value="checkLable"
        :disabled="true"
    >
        <template #addonAfter>
            <AIcon
                :class="data.view ? 'disabled' : ''"
                type="EditOutlined"
                @click="onVisible"
            />
        </template>
    </a-input>
    <a-modal
        v-if="visible"
        :title="$t('Save.SelectDevices.386303-1')"
        :ok-text="$t('Save.SelectDevices.386303-2')"
        :cancel-text="$t('Save.SelectDevices.386303-3')"
        :open="true"
        width="80%"
        @cancel="handleCancel"
        @ok="handleOk"
    >
        <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="loadChoices">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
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
    </a-modal>
</template>
<script setup lang="ts">

import { useFirmwareDevicePicker, FirmwareDevicePickerProps, type FirmwareDevicePickerEvents } from './useFirmwareDevicePicker'
const props = defineProps(FirmwareDevicePickerProps)
const emit = defineEmits(['update:modelValue', 'change'])
const { failed, loading, loadChoices, queryDetailList, dayjs, $t, params, visible, _selectedRowKeys, state, checkAllData, checkLable, defaultParams, statusMap, columns, onCheckAllChange, onSelectChange, onSelectAllChange, onChange, handleOk, onVisible, handleCancel, handleSearch } = useFirmwareDevicePicker(props, emit)
defineOptions({ name: 'SelectDevicesPage' })
</script>

<style lang="less" scoped src="./FirmwareDevicePicker.less"></style>
