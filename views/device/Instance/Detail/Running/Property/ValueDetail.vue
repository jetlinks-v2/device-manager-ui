<template>
    <a-modal
        :maskClosable="false"
        width="600px"
        :open="true"
        :title="$t('Event.index.277611-0')"
        :okText="$t('Save.index.912481-0')"
        :cancelText="$t('Save.index.912481-1')"
        @ok="emit('close')"
        @cancel="emit('close')"
    >
        <template v-if="['.jpg', '.png', '.jpeg'].includes(type)">
            <a-image :src="getFileReadUrl(fileValue)" />
        </template>
        <template v-else-if="['.flv', '.m3u8', '.mp4'].includes(type)">
            <div style="height: 300px">
              <Player :url="fileValue" autoplay :live="false" />
            </div>
        </template>
        <template v-else>
            <JsonViewer
                :expand-depth="5"
                :value="viewerValue"
            />
        </template>
    </a-modal>
</template>

<script lang="ts" setup>
import { getFileReadUrl } from '@jetlinks-web-core/services/file-address'
import { JsonViewer } from 'vue3-json-viewer'
import { usePropertyValueDetail } from './usePropertyValueDetail'
import type { PropertyValueRecord } from './usePropertyValueDisplay'
const props = withDefaults(defineProps<{ type?: string; value?: PropertyValueRecord }>(), { type: '', value: () => ({}) })
const emit = defineEmits(['close'])
const { fileValue, viewerValue } = usePropertyValueDetail(props)
</script>

<style lang="less" scoped>
</style>
