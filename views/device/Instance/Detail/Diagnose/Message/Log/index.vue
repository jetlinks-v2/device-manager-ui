<template>
    <div class="log-item" :key="data.id">
        <div class="log-card">
            <div class="log-icon" @click="visible = !visible">
                <AIcon :type="visible ? 'DownOutlined' : 'RightOutlined'" />
            </div>
            <div class="log-box">
                <div class="log-header">
                    <div class="log-title">
                        <a-tag color="error">ERROR</a-tag>
                        {{ operationMap.get(data.operation) }}
                    </div>
                    <div class="log-time">
                        {{ dayjs(data.endTime).format('YYYY-MM-DD HH:mm:ss') }}
                    </div>
                </div>
                <div className="log-editor" v-if="visible">
                    <a-textarea
                        autoSize
                        :bordered="false"
                        :value="data?.detail"
                    />
                </div>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">

import { useDeviceDiagnosisLog, DeviceLogsProps } from './useDeviceDiagnosisLog'
const props = defineProps(DeviceLogsProps)

const { dayjs,operationMap, visible } = useDeviceDiagnosisLog(props)
</script>

<style lang="less" scoped src="./DeviceLogs.less"></style>
