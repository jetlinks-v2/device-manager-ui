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
                            <InklingDeviceItem v-for="item in deviceList" :key="item.id"
                                :item="item" :selected="checkKeys.includes(item.id)"
                                :disabled="disabledKeys.includes(item.id)" @select="deviceClick" />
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
import InklingDeviceItem from './InklingDeviceItem.vue'
import { useInklingDevice, type InklingDeviceProps, type InklingDeviceEmit } from './useInklingDevice'

defineOptions({ name: 'InklingDevice' })
const props = withDefaults(defineProps<InklingDeviceProps>(), { multiple: false, type: 'device' })
const emit = defineEmits<InklingDeviceEmit>()
const { spinning, deviceSpinning, error, retry, deviceList, disabledKeys, checkKeys, showPage,
    columns, pageData, checkAll, checkChange, deviceClick, handleSearch, pageChange } = useInklingDevice(props, emit)
</script>

<style scoped lang="less" src="./inkling-device.less"></style>
