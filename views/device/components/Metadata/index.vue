<template>
    <div class="device-detail-metadata" ref="metadataRef" style="position: relative">
        <!-- <div class="tips">-->
        <!--        <a-tooltip :title="instanceStore.detail?.independentMetadata && type === 'device'-->
        <!--        ? '该设备已脱离产品物模型，修改产品物模型对该设备无影响'-->
        <!--        : '设备会默认继承产品的物模型，修改设备物模型后将脱离产品物模型'">-->
        <!--          <div class="ellipsis" style='color: #999;'>-->
        <!--            <AIcon type="InfoCircleOutlined" style="margin-right: 3px" />-->
        <!--            {{-->
        <!--              instanceStore.detail?.independentMetadata && type === 'device'-->
        <!--                ? '该设备已脱离产品物模型，修改产品物模型对该设备无影响'-->
        <!--                : '设备会默认继承产品的物模型，修改设备物模型后将脱离产品物模型'-->
        <!--            }}-->
        <!--          </div>-->
        <!--        </a-tooltip> -->
        <!-- </div> -->
        <DeviceDetailTabs
            class="metadataNav"
            :activeKey="tabActiveKey"
            :variant="navigationVariant"
            :tab-bar-style="{margin:'0 0 8px'}"
            destroyInactiveTabPane

            @change="tabsChange"
        >
            <a-tab-pane v-for="section in sections" :key="section.key">
                <template #tab>
                    <AIcon :type="section.icon" aria-hidden="true" /><span>{{ $t(section.labelKey) }}</span>
                    <DocumentHelp code="device/Product" :help-key="`metadata.tabs.${section.key}`" />
                </template>
                <BaseMetadata
                    v-if="section.key === tabActiveKey"
                    :target="type"
                    :type="section.key"
                    :permission="updatePermission"
                    :readonly="readonly"
                >
                    <template v-if="type==='product' && !readonly" #import-options>
                        <a-menu-item :disabled="!updatePermission" @click="visible=true"><AIcon type="ImportOutlined" />{{ $t('ThingModelEditor.importModel') }}</a-menu-item>
                    </template>
                    <template v-if="!readonly" #more-options>
                        <a-menu-item :disabled="!updatePermission" @click="cat=true"><AIcon type="CodeOutlined" />{{ $t('Metadata.index.838029-4') }}</a-menu-item>
                        <a-menu-item v-if="showReset" :disabled="!updatePermission" @click="confirmResetMetadata"><AIcon type="ReloadOutlined" />{{ $t('Metadata.index.838029-2') }}</a-menu-item>
                    </template>
                </BaseMetadata>
            </a-tab-pane>
            <slot name="extra-tabs" />
        </DeviceDetailTabs>
        <Import
            v-if="visible"
            v-model:visible="visible"
            :type="type"
            @close="visible = false"
        />
        <Cat v-if="cat" v-model:visible="cat" @close="cat = false" :type="type" />
    </div>
</template>
<script setup lang="ts">
import DeviceDetailTabs from '@device-manager-ui/views/device/components/DeviceDetailTabs.vue'
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import Import from './Import/index.vue'
import Cat from './Cat/index.vue'
import BaseMetadata from './Base/Base.vue'
import { useMetadataNavigation, type Props } from './useMetadataNavigation'
defineOptions({ name: 'Metadata' })
const props = defineProps<Props>()
const emit = defineEmits<{ 'update:activeKey': [key: string] }>()
const { $t, sections, updatePermission, readonly, visible, cat, tabActiveKey, metadataRef, showReset,
  confirmResetMetadata, tabsChange } = useMetadataNavigation(props, emit)
</script>
<style scoped lang="less">
.device-detail-metadata {
    .tips {
        // width: calc(100% - 670px);
        position: absolute;
        top: 12px;
        z-index: 1;
        margin-left: 420px;
        font-weight: 100;
    }

    .metadataNav {
        :deep(.ant-card-body) {
            padding: 0;
        }
    }
    .center-extra-content {
        display: flex;
        align-items: center;
        min-width: 0;
        padding-inline: var(--space-1);
        overflow: hidden;

        /* Tooltip 内的文本节点不携带当前组件的 scoped 标记。 */
        :deep(.desc) {
            width: 100%;
            min-width: 0;
            font-size: var(--fs-12);
            color: var(--jet-theme-text-secondary);
            white-space: normal;
        }
    }
}
</style>
