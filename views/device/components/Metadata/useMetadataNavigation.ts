import { computed, provide, ref } from 'vue'
import { deleteMetadata } from '../../../../api/instance.js'
import { message, Modal } from 'ant-design-vue'
import { useInstanceStore } from '../../../../store/instance'
import { useMetadataStore } from '../../../../store/metadata'
import { EventEmitter } from '@jetlinks-web/utils'
import { useAuthStore } from '@jetlinks-web-core/store'
import { isEqual } from 'lodash-es'
import { useI18n } from 'vue-i18n'

export interface Props {
    type: 'product' | 'device';
    deviceId?: string;
    independentMetadata?: boolean;
    /** 受控导航由宿主更新路由，通过既有路由守卫确认后再切换。 */
    activeKey?: string;
    navigationVariant?: 'surface' | 'line';
    /**
     * 资源中心详情不沿用旧菜单权限码时传入最终更新权限；未传入则保持旧页面行为。
     */
    updatePermission?: string | string[] | boolean;
}

/** 管理物模型页签确认、权限与重置操作，组件只组合编辑器。 */
export function useMetadataNavigation(props: Props, emit: (event: 'update:activeKey', key: string) => void) {
const { t: $t } = useI18n();

const instanceStore = useInstanceStore();
const metadataStore = useMetadataStore();
const authStore = useAuthStore();
const sections = [
    { key: 'properties', labelKey: 'Metadata.index.838029-6', icon: 'ProfileOutlined' },
    { key: 'functions', labelKey: 'Metadata.index.838029-7', icon: 'FunctionOutlined' },
    { key: 'events', labelKey: 'Metadata.index.838029-8', icon: 'ThunderboltOutlined' },
    { key: 'tags', labelKey: 'Metadata.index.838029-9', icon: 'TagsOutlined' },
] as const;

const permission = computed(() =>
    props.type === 'device' ? 'device/Instance' : 'device/Product',
);
// j-permission-button 的共享 Hook 只监听权限码本身，不会在菜单异步加载后重新计算。
// 这里将最终权限解析为响应式布尔值，既复用真实菜单授权，也能随权限仓库更新刷新按钮状态。
const updatePermission = computed(() => {
    const code = props.updatePermission ?? `${permission.value}:update`;
    return typeof code === 'boolean' ? code : authStore.hasPermission(code);
});
// 产品和设备均按编辑权限开放物模型，环境不再强制只读。
const readonly = computed(() => !updatePermission.value);
const visible = ref(false);
const cat = ref(false);
const localTabKey = ref('properties');
const tabActiveKey = computed(() => props.activeKey ?? localTabKey.value);
const metadataRef = ref<HTMLElement>()

provide('_metadataType', props.type);
provide('_metadataExpectedDeviceId', computed(() => props.deviceId));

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
const resetting = ref(false)
const resetMetadata = async () => {
    if (resetting.value || !updatePermission.value) return
    const owner = instanceStore.current, id = owner.id
    if (!id || (props.type === 'device' && props.deviceId && props.deviceId !== id)) return
    resetting.value = true
    try {
        const resp = await deleteMetadata(id)
        if (resp.status !== 200) return
        message.info($t('Metadata.index.838029-10'))
        // 重置已落库。若共享实例已交接，只通知原设备重核，不触发新编辑器导入。
        try {
            const refreshed = await instanceStore.refresh(id, owner)
            if (refreshed !== false && instanceStore.current.id === id) metadataStore.set('importMetadata', true)
        } finally {
            EventEmitter.emit('MetadataChanged', { type: 'device', id })
        }
    } finally { resetting.value = false }
};
const confirmResetMetadata = () => Modal.confirm({
    title: $t('Metadata.index.838029-0'),
    content: $t('Metadata.index.838029-1'),
    getContainer: () => { const element = metadataRef.value?.ownerDocument.fullscreenElement; return element instanceof HTMLElement ? element : document.body },
    onOk: resetMetadata,
});

const tabsChange = (e: string) => {
    if (props.activeKey !== undefined) {
        emit('update:activeKey', e);
        return;
    }
    EventEmitter.emit('MetadataTabs', () => {
        localTabKey.value = e;
    });
};


return { $t: $t, sections, updatePermission, readonly, visible, cat, tabActiveKey, metadataRef, showReset, confirmResetMetadata, tabsChange }
}
