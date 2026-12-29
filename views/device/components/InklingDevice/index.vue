<template>
    <div class="inkling-device">
        <a-spin :spinning="spinning || (!deviceList.length && deviceSpinning)">
            <div class="search-box">
                <div class="search-warp">
                    <ConditionFilter
                        v-if="!spinning"
                        :columns="columns"
                        @search="handleSearch"
                        class="device-inkling"
                    />
                </div>
                <div class="multiple" v-if="multiple">
                    <a-checkbox :checked="checkAll" @change="checkChange">{{ $t('InklingDevice.index.743184-0') }}</a-checkbox>
                </div>
            </div>
            <a-alert v-if="error" type="error" :message="error" show-icon>
                <template #action><a-button size="small" @click="retry">{{ $t('LatestValue.help.retry') }}</a-button></template>
            </a-alert>
            <div class="device-list-warp">
                <j-scrollbar v-if="deviceList.length">
                    <a-spin :spinning="deviceSpinning">
                        <div class="device-list-items">
                            <!-- 两类禁用都阻止点击；只有已绑定项提示占用并隐藏勾选，保留已映射行的高亮。 -->
                            <a-tooltip
                                v-for="item in deviceList"
                                :key="item.id"
                                :title="disabledKeys.includes(item.id) ? $t('InklingDevice.index.743184-1') : undefined"
                            >
                                <div
                                    :class="['device-list-item', {
                                        active: checkKeys.includes(item.id),
                                        disabled: disabledKeys.includes(item.id) || item.disabled,
                                    }]"
                                    @click="deviceClick(item)"
                                >
                                    <div class="item-title">
                                        <span class="title-name"><j-ellipsis>{{ item.name }}</j-ellipsis></span>
                                        <span class="title-id"><j-ellipsis>({{ item.id }})</j-ellipsis></span>
                                    </div>
                                    <a-icon v-if="checkKeys.includes(item.id) && !disabledKeys.includes(item.id)" type="CheckOutlined" />
                                </div>
                            </a-tooltip>
                        </div>
                    </a-spin>
                </j-scrollbar>
                <j-empty
                    v-else
                    :description="$t('InklingDevice.index.743184-2')"
                    style="padding-top: 24px"
                />
            </div>
            <div v-if="showPage" class="device-list-pagination">
                <a-pagination
                    size="default"
                    :total="pageData.total"
                    :current="pageData.pageIndex + 1"
                    :pageSize="pageData.pageSize"
                    :show-total="
                        (total, range) => $t('InklingDevice.index.743184-3', [range[0], range[1], total])
                    "
                    @change="pageChange"
                />
            </div>
        </a-spin>
    </div>
</template>

<script setup lang="ts">
import ConditionFilter from '@jetlinks-web-core/components/ConditionFilter'
import { useInklingDevice, type InklingDeviceProps, type InklingDeviceEmit } from './useInklingDevice'

// accessId 划定选择范围。映射单选按 value 回显字符串 ID，导入多选通过 change 交付跨页完整行数组。
// 列表项保持在滚动区内，原有深选择器依赖 .device-list-item 与 .item-title 的父子结构。
defineOptions({ name: 'InklingDevice' })
const props = withDefaults(defineProps<InklingDeviceProps>(), { multiple: false, type: 'device' })
const emit = defineEmits<InklingDeviceEmit>()
const { spinning, deviceSpinning, error, retry, deviceList, disabledKeys, checkKeys, showPage,
    columns, pageData, checkAll, checkChange, deviceClick, handleSearch, pageChange } = useInklingDevice(props, emit)
</script>

<style scoped lang="less" src="./inkling-device.less"></style>
