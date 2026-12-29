<template>
    <ConditionFilter
        v-model="filterTerms"
        :fields="filterFields"
        :common-fields="commonFilterFields"
        :placeholder="$t('IotDeviceList.filter.conditionPlaceholder')"
        @change="handleSearch"
    />
    <JProTable
        ref="deviceAlarm"
        :class="{ 'product-invalid-table': props.type === 'product' }"
        :columns="columns"
        mode="TABLE"
        :request="queryInvalidRows"
        :bodyStyle="props.type === 'product' ? { padding: 0 } : undefined"
        :defaultParams="{ sorts: [{ name: 'createTime', order: 'desc' }] }"
        :params="tableParams"
    >
        <template #createTime="slotProps">
            {{ dayjs(slotProps.createTime).format('YYYY-MM-DD HH:mm:ss') }}
        </template>
        <template #thingName="slotProps">
            <j-ellipsis>
                {{ $t('Invalid.index.031367-0') }}
                <span
                    class="deviceId"
                     @click="() => gotoDevice(slotProps.thingId)"
                    >{{ slotProps.thingName }}</span
                ></j-ellipsis
            >
        </template>
    </JProTable>
</template>

<script setup lang="ts">
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import { useDeviceInvalidData, DeviceInvalidDataProps } from './useDeviceInvalidData'
const props = defineProps(DeviceInvalidDataProps)

const { dayjs, $t, columns, filterFields, commonFilterFields, filterTerms, tableParams, queryInvalidRows, gotoDevice, handleSearch, deviceAlarm } = useDeviceInvalidData(props)
</script>
<style lang="less" scoped src="./DeviceInvalidData.less"></style>
