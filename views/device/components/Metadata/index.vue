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
        <a-tabs
            class="metadataNav"
            :tab-bar-style="{margin:'0 0 8px'}"
            :activeKey="tabActiveKey"
            destroyInactiveTabPane
            type="card"
            @change="tabsChange"
        >
            <a-tab-pane v-for="section in sections" :key="section.key" :tab="$t(section.labelKey)">
                <BaseMetadata :target="type" :type="section.key" :permission="updatePermission" :readonly="readonly">
                    <template v-if="type==='product' && !readonly" #import-options>
                        <a-menu-item :disabled="!updatePermission" @click="visible=true"><AIcon type="ImportOutlined" />{{ $t('ThingModelEditor.importModel') }}</a-menu-item>
                    </template>
                    <template v-if="!readonly" #more-options>
                        <a-menu-item :disabled="!updatePermission" @click="cat=true"><AIcon type="CodeOutlined" />{{ $t('Metadata.index.838029-4') }}</a-menu-item>
                        <a-menu-item v-if="showReset" :disabled="!updatePermission" @click="confirmResetMetadata"><AIcon type="ReloadOutlined" />{{ $t('Metadata.index.838029-2') }}</a-menu-item>
                    </template>
                </BaseMetadata>
            </a-tab-pane>
        </a-tabs>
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
import { deleteMetadata } from '../../../../api/instance.js';
import { message, Modal } from 'ant-design-vue';
import { useInstanceStore } from '../../../../store/instance';
import Import from './Import/index.vue';
import Cat from './Cat/index.vue';
import BaseMetadata from './Base/Base.vue';
import { useMetadataStore } from '../../../../store/metadata';
import { EventEmitter } from '@jetlinks-web/utils';
import { useAuthStore } from '@jetlinks-web-core/store';
import { isEqual } from 'lodash-es';
import { useI18n } from 'vue-i18n';

defineOptions({ name: 'Metadata' })

const { t: $t } = useI18n();

const instanceStore = useInstanceStore();
const metadataStore = useMetadataStore();
const authStore = useAuthStore();
interface Props {
    type: 'product' | 'device';
    independentMetadata?: boolean;
    /**
     * 资源中心详情不沿用旧菜单权限码时传入最终更新权限；未传入则保持旧页面行为。
     */
    updatePermission?: string | string[] | boolean;
}
const props = defineProps<Props>();
const sections = [
    { key: 'properties', labelKey: 'Metadata.index.838029-6' },
    { key: 'functions', labelKey: 'Metadata.index.838029-7' },
    { key: 'events', labelKey: 'Metadata.index.838029-8' },
    { key: 'tags', labelKey: 'Metadata.index.838029-9' },
];

const permission = computed(() =>
    props.type === 'device' ? 'device/Instance' : 'device/Product',
);
// j-permission-button 的共享 Hook 只监听权限码本身，不会在菜单异步加载后重新计算。
// 这里将最终权限解析为响应式布尔值，既复用真实菜单授权，也能随权限仓库更新刷新按钮状态。
const updatePermission = computed(() => {
    const code = props.updatePermission ?? `${permission.value}:update`;
    return typeof code === 'boolean' ? code : authStore.hasPermission(code);
});
const readonly = computed(() => !updatePermission.value);
const visible = ref(false);
const cat = ref(false);
const tabActiveKey = ref('properties');
const metadataRef = ref()

provide('_metadataType', props.type);

const showReset = computed(() => {
    if (props.type === 'device' && instanceStore.current.productMetadata) {
        const proMetadata = JSON.parse(
            instanceStore.current.productMetadata || '{}',
        );
        const _metadata = JSON.parse(instanceStore.current.metadata || '{}');
        return !isEqual(_metadata, proMetadata);
    }

    return false;
});

// 重置物模型
const resetMetadata = () => {
    // 嵌入其他资产详情时路由参数不同，操作对象以当前设备实例为准。
    const id = instanceStore.current.id;
    const response = deleteMetadata(id as string);
    response.then((resp) => {
        if (resp.status === 200) {
            message.info($t('Metadata.index.838029-10'));
            instanceStore.refresh(id as string).then(() => {
                metadataStore.set('importMetadata', true);
                EventEmitter.emit('MetadataChanged', { type: 'device', id });
            });
        }
    });
    return response
};

const confirmResetMetadata = () => Modal.confirm({
    title: $t('Metadata.index.838029-0'),
    content: $t('Metadata.index.838029-1'),
    getContainer: () => metadataRef.value?.ownerDocument.fullscreenElement || document.body,
    onOk: resetMetadata,
});

const tabsChange = (e: string) => {
    EventEmitter.emit('MetadataTabs', () => {
        tabActiveKey.value = e;
    });
};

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
            font-size: 13px;
            color: rgba(0, 0, 0, 0.8);
            white-space: normal;
        }
    }
}
</style>
