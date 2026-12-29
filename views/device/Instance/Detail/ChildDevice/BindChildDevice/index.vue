<!-- 绑定设备 -->
<template>
    <a-modal
        :maskClosable="false"
        width="1000px"
        :open="true"
        :title="title"
        :okText="$t('Save.index.912481-0')"
        :cancelText="$t('Save.index.912481-1')"
        @ok="handleOk"
        @cancel="handleCancel"
        :confirmLoading="btnLoading"
    >
        <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')" />
    <div class="bind-child-content">
            <ConditionFilter
                :columns="columns"
                @search="handleSearch"
            />
            <JProTable
                ref="bindDeviceRef"
                :columns="columns"
                :request="query"
                mode="TABLE"
                :defaultParams="{
                    sorts: [{ name: 'createTime', order: 'desc' }],
                    terms: [
                        {
                            terms: [
                                {
                                    column: 'parentId$isnull',
                                    value: '',
                                    type: 'or',
                                },
                                //     {
                                //         column: 'parentId$not',
                                //         value: detail.id,
                                //         type: 'or',
                                //     },
                            ],
                        },
                        {
                            terms: [
                                {
                                    column: 'id$not',
                                    value: parentIds.join(','),
                                    type: 'and',
                                },
                            ],
                            type: 'and',
                        },
                        {
                            terms: [
                                {
                                    termType: 'eq',
                                    column: 'deviceType',
                                    value: 'childrenDevice',
                                },
                            ],
                            type: 'and',
                        },
                    ],
                }"
                :rowSelection="{
                    selectedRowKeys: _selectedRowKeys,
                    onSelect: onSelectChange,
                    onSelectAll: selectAll,
                    onSelectNone: () => (_selectedRowKeys = []),
                }"
                :params="params"
            >
                <template #registryTime="slotProps">
                    {{
                        slotProps.registryTime
                            ? dayjs(slotProps.registryTime).format(
                                  'YYYY-MM-DD HH:mm:ss',
                              )
                            : $t('comm.table.empty-2')
                    }}
                </template>
                <template #state="slotProps">
                    <a-badge
                        :text="slotProps.state.text"
                        :status="statusMap.get(slotProps.state.value)"
                    />
                </template>
            </JProTable>
        </div>
    </a-modal>
</template>

<script setup lang="ts">
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import { useDeviceChildBinding, DeviceChildBindingProps, type DeviceChildBindingEvents } from './useDeviceChildBinding'
const props = defineProps(DeviceChildBindingProps)
const emit = defineEmits(['change'])
const { failed, query, dayjs, $t, detail, bindDeviceRef, params, _selectedRowKeys, btnLoading, statusMap, columns, handleSearch, onSelectChange, selectAll, handleOk, handleCancel } = useDeviceChildBinding(props, emit)
defineOptions({ name: 'BindChildDevice' })
</script>

<style scoped lang="less" src="./DeviceChildBinding.less"></style>
