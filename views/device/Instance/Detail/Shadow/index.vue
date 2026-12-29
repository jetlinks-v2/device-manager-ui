<template>
    <a-alert v-if="error" :message="error" type="error" show-icon />
    <div class="top">
        <j-permission-button :hasPermission="true" type="text" @click="copyText" :tooltip="{
            title: $t('Shadow.index.897708-0'),
        }">
                <AIcon type="CopyOutlined" />
        </j-permission-button>
        <j-permission-button :hasPermission="true" type="text" :loading="loading" @click="getShadows" :tooltip="{
            title: $t('Shadow.index.897708-1'),
        }">
                <AIcon type="ReloadOutlined" />
        </j-permission-button>
    </div>
    <JsonViewer :value="data" style="background-color: #fafafa" :expanded="true" :expandDepth="10" deep="4"></JsonViewer>
</template>

<script setup lang="ts">
import 'vue3-json-viewer/dist/index.css'
import { JsonViewer } from 'vue3-json-viewer'
import { useDeviceShadow } from './useDeviceShadow'
defineOptions({ name: 'Shadow' })
const { data, loading, error, getShadows, copyText } = useDeviceShadow()
</script>

<style scoped lang="less">
.top {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 6px;
}
</style>
