<template>
    <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="queryFirmwareList">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
    <div class="firmwareContainer" v-if="firmwareList?.length">
        <div v-for="i in firmwareList" class="firmwareBox">
            <CardBox
                :showStatus="false"
                :value="i"
                @click="() => showTask(i.id)"
                v-bind="i"
            >
                <template #content>
                    <div class="cardContent">
                        <div class="firmwareHead">
                            <j-ellipsis style="width: 200px">
                                {{ i.name }}
                            </j-ellipsis>
                        </div>
                        <div class="firmwareDes">
                            <j-ellipsis style="width: 200px">{{
                                i.description
                            }}</j-ellipsis>
                        </div>
                        <div class="firmwareFoot">
                            <div>
                                <span class="firmwareFootTitle">{{ $t('Firmware.index.751928-0') }}</span
                                >{{ i.signMethod }}
                            </div>
                            <div>
                                <span class="firmwareFootTitle">{{ $t('Firmware.index.751928-1') }}</span
                                >{{
                                    dayjs(i.createTime).format(
                                        'YYYY-MM-DD HH:mm:ss',
                                    )
                                }}
                            </div>
                        </div>
                        <div class="version">
                            <j-ellipsis style="max-width: 100px">
                                V {{ i.version }}
                            </j-ellipsis>
                        </div>
                    </div>
                    <!-- <div class="mask">查看升级任务</div> -->
                </template>
            </CardBox>
        </div>
    </div>
    <JEmpty v-else></JEmpty>
    <Task
        v-if="visibleTask"
        :firmwareId="firmwareId"
        :product-id="productId"
        :type="type"
        showPosition="detail"
        :deviceId="props.type === 'device' ? current.id : undefined"
        @close-drawer="visibleTask = false"
    />
</template>

<script setup lang="ts">
import Task from '../../../Firmware/Task/index.vue';
import { useDeviceFirmware, DeviceFirmwareProps } from './useDeviceFirmware'
const props = defineProps(DeviceFirmwareProps)

const { dayjs, productId, loading, failed, queryFirmwareList, current, firmwareList, firmwareId, visibleTask, showTask } = useDeviceFirmware(props)
</script>
<style lang="less" scoped src="./DeviceFirmware.less"></style>
