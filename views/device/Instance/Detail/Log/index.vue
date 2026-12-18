<template>
    <pro-search
        :columns="columns"
        target="device-instance-log"
        @search="handleSearch"
        class="device-log-search"
        :saveButton='false'
    />
    <JProTable
        ref="instanceRefLog"
        :columns="columns"
        :request="queryRecords"
        mode="TABLE"
        :defaultParams="{ sorts: [{ name: 'timestamp', order: 'desc' }] }"
        :params="params"
        :bodyStyle="{ padding: 0 , minHeight: 'auto' }"
    >
        <template #type="slotProps">
            {{ slotProps?.type?.text }}
        </template>
        <template #content="slotProps">
           <j-ellipsis style="width:calc(100% - 20px)">{{ slotProps?.content }}</j-ellipsis>
        </template>
        <template #timestamp="slotProps">
            {{
                slotProps.timestamp
                    ? dayjs(slotProps.timestamp).format('YYYY-MM-DD HH:mm:ss')
                    : ''
            }}
        </template>
        <template #action="slotProps">
            <a-space :size="16">
                <template
                    v-for="i in getActions(slotProps)"
                    :key="i.key"
                >
                    <a-button
                        @click="i.onClick"
                        type="link"
                        style="padding: 0px"
                    >
                        <template #icon><AIcon :type="i.icon" /></template>
                    </a-button>
                </template>
            </a-space>
        </template>
    </JProTable>
</template>

<script setup lang="ts">
import {useDeviceSystemLogs} from './useDeviceSystemLogs'
const {$t,columns,params,queryRecords,getActions,handleSearch,dayjs}=useDeviceSystemLogs()
</script>

<style lang="less" scoped>
.device-log-search {
    padding: 0;
}
</style>
