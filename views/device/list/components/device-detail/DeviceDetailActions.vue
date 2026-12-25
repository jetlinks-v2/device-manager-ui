<template>
  <DetailActionPopupBoundary>
    <div class="device-detail-actions">
      <template v-if="compact">
        <DetailActionMenu
          :items="menuItems"
          :trigger-label="$t('IotDeviceDetail.header.manage')"
          :trigger-aria-label="$t('IotDeviceDetail.header.manageDevice')"
          :disabled="!!busyAction"
          @select="handleSelect"
        >
          <template v-if="$slots.more" #before-items="{ close }">
            <slot name="more" :close="close" />
          </template>
        </DetailActionMenu>
      </template>
      <template v-else>
        <j-permission-button
          v-if="editMode !== 'hidden'"
          :has-permission="permissions.update"
          type="default"
          :disabled="!!busyAction"
          :loading="busyAction === 'edit'"
          @click="emit('edit')"
        >
          <template #icon>
            <AIcon :type="editMode === 'settings' ? 'SettingOutlined' : 'EditOutlined'" aria-hidden="true" />
          </template>
          {{ $t(editMode === 'settings' ? 'IotDeviceDetail.header.accessSettings' : 'IotDeviceDetail.detail.edit') }}
        </j-permission-button>
        <j-permission-button
          :has-permission="permissions.action"
          type="default"
          :disabled="!!busyAction"
          :loading="busyAction === 'toggle'"
          :pop-confirm="{
            title: $t(disabled ? 'IotDeviceList.confirm.enableOne' : 'IotDeviceList.confirm.disableOne', { name }),
            onConfirm: () => emit('toggle'),
          }"
        >
          <template #icon>
            <AIcon :type="disabled ? 'CheckCircleOutlined' : 'StopOutlined'" aria-hidden="true" />
          </template>
          {{ $t(disabled ? 'IotDeviceDetail.detail.enable' : 'IotDeviceDetail.detail.disable') }}
        </j-permission-button>
        <j-permission-button
          :has-permission="permissions.delete"
          type="default"
          danger
          :disabled="!disabled || !!busyAction"
          :loading="busyAction === 'delete'"
          :tooltip="!disabled ? { title: $t('IotDeviceDetail.detail.disableBeforeDelete') } : null"
          :pop-confirm="{
            title: $t('IotDeviceList.confirm.deleteOne', { name }),
            onConfirm: () => emit('delete'),
          }"
        >
          <template #icon>
            <AIcon type="DeleteOutlined" aria-hidden="true" />
          </template>
          {{ $t('IotDeviceDetail.detail.delete') }}
        </j-permission-button>
        <slot name="more" />
      </template>
    </div>
  </DetailActionPopupBoundary>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DetailActionMenu, type DetailActionMenuItem } from '@jetlinks-web-core/components'
import DetailActionPopupBoundary from '../../../components/DetailActionPopupBoundary.vue'

defineOptions({ name: 'DeviceDetailActions' })

// 设备与网关共用展示和确认交互；权限计算、请求及刷新由各自宿主负责。
const props = defineProps<{
  name: string
  disabled: boolean
  permissions: { update: boolean; action: boolean; delete: boolean }
  busyAction: 'edit' | 'toggle' | 'delete' | ''
  compact?: boolean
  /** 默认保留旧编辑入口；分区已接管资料编辑时隐藏，专属配置使用设置语义。 */
  editMode?: 'default' | 'settings' | 'hidden'
}>()

const emit = defineEmits<{
  (event: 'edit'): void
  (event: 'toggle'): void
  (event: 'delete'): void
}>()
const { t: $t } = useI18n()

const menuItems = computed<DetailActionMenuItem[]>(() => [
  {
    key: 'edit',
    label: $t(props.editMode === 'settings' ? 'IotDeviceDetail.header.accessSettings' : 'IotDeviceDetail.detail.edit'),
    icon: props.editMode === 'settings' ? 'SettingOutlined' : 'EditOutlined',
    permission: props.permissions.update,
    disabled: Boolean(props.busyAction),
    loading: props.busyAction === 'edit',
    hidden: props.editMode === 'hidden',
  },
  {
    key: 'toggle',
    label: $t(props.disabled ? 'IotDeviceDetail.detail.enable' : 'IotDeviceDetail.detail.disable'),
    icon: props.disabled ? 'CheckCircleOutlined' : 'StopOutlined',
    permission: props.permissions.action,
    disabled: Boolean(props.busyAction),
    loading: props.busyAction === 'toggle',
    separated: props.editMode !== 'hidden',
    popConfirm: {
      title: $t(props.disabled ? 'IotDeviceList.confirm.enableOne' : 'IotDeviceList.confirm.disableOne', { name: props.name }),
      onConfirm: () => emit('toggle'),
    },
  },
  {
    key: 'delete',
    label: $t('IotDeviceDetail.detail.delete'),
    icon: 'DeleteOutlined',
    permission: props.permissions.delete,
    danger: true,
    disabled: !props.disabled || Boolean(props.busyAction),
    loading: props.busyAction === 'delete',
    tooltip: !props.disabled ? $t('IotDeviceDetail.detail.disableBeforeDelete') : undefined,
    separated: true,
    popConfirm: {
      title: $t('IotDeviceList.confirm.deleteOne', { name: props.name }),
      onConfirm: () => emit('delete'),
    },
  },
])

function handleSelect(key: string) {
  if (key === 'edit') emit('edit')
}
</script>

<style scoped lang="less">
.device-detail-actions {
  display: inline-flex;
  flex: 0 0 auto;
  flex-wrap: wrap;
  max-width: 100%;
  align-items: center;
  gap: var(--space-2);
}
</style>
