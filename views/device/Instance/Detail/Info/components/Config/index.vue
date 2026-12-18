<template>
  <DefineActions>                <a-space class="config-actions">
                    <j-permission-button :disabled="busy"
                        type="link"
                        class="action-button"
                        @click="visible = true"
                        hasPermission="device/Instance:update"
                    >
                        <template #icon><AIcon type="EditOutlined" /></template>
                        {{ $t('Config.index.926765-1') }}
                    </j-permission-button>
                    <j-permission-button :disabled="busy"
                        type="link"
                        class="action-button"
                        v-if="instanceStore.detail.state?.value !== 'notActive'"
                        :popConfirm="{
                            title: $t('Config.index.926765-2'),
                            onConfirm: deployBtn,
                        }"
                        hasPermission="device/Instance:update"
                    >
                        <AIcon type="CheckOutlined" />{{ $t('Config.index.926765-3') }}<a-tooltip
                            :title="$t('Config.index.926765-4')"
                            ><AIcon type="QuestionCircleOutlined"
                        /></a-tooltip>
                    </j-permission-button>
                    <j-permission-button :disabled="busy"
                        type="link"
                        class="action-button"
                        v-if="instanceStore.detail.aloneConfiguration"
                        :popConfirm="{
                            title: $t('Config.index.926765-5'),
                            onConfirm: resetBtn,
                        }"
                        hasPermission="device/Instance:update"
                    >
                        <AIcon type="SyncOutlined" />{{ $t('Config.index.926765-6') }}<a-tooltip
                            :title="$t('Config.index.926765-7')"
                            ><AIcon type="QuestionCircleOutlined"
                        /></a-tooltip>
                    </j-permission-button>
                </a-space></DefineActions>
  <DefineBody><template v-if="access?.provider === 'composite-device-gateway'">
      <a-collapse v-model:active-key="activeKey">
        <a-collapse-panel v-for="gateway in gatewaysDetail" :key="gateway.id" :header="gateway.name">
          <template #extra>{{ providers.find(item => item.id === gateway.provider)?.description }}</template>
          <DeviceConfigurationGroups v-if="gateway.transportDetail?.allConfig?.length" :groups="gateway.transportDetail.allConfig" :values="instanceStore.current.configuration" :cached="instanceStore.current.cachedConfiguration" />
          <j-empty v-else :description="$t('Config.index.926765-11')" />
        </a-collapse-panel>
      </a-collapse>
    </template>
    <DeviceConfigurationGroups v-else :groups="config" :values="instanceStore.current.configuration" :cached="instanceStore.current.cachedConfiguration" /></DefineBody>
  <a-alert v-if="failed" type="error" show-icon :message="$t('Product.directory.loadFailed')"><template #action><a-button size="small" @click="load">{{ $t('Product.directory.retry') }}</a-button></template></a-alert>
  <a-skeleton v-if="loading && !config.length && !gatewaysDetail.length" active />
  <template v-if="config.length || gatewaysDetail.length">
    <a-card v-if="variant === 'card'" class="config-card" :bordered="true">
      <template #title><div class="card-title has-title-before"><div class="title-before" aria-hidden="true" /><span class="card-title__text">{{ $t('Config.index.926765-0') }}</span><ConfigActions /></div></template>
      <ConfigBody />
    </a-card>
    <a-list-item v-else class="access-list-item config-item">
      <a-list-item-meta>
        <template #title><div class="plain-item-head has-title-before"><div class="plain-item-head__left"><div class="title-before" aria-hidden="true" /><span class="plain-item-title">{{ $t('Config.index.926765-0') }}</span><ConfigActions /></div></div></template>
        <template #description><ConfigBody /></template>
      </a-list-item-meta>
    </a-list-item>
  </template>
  <Save v-if="visible" :config="config" :gateways-detail="gatewaysDetail" :access="access" @close="visible = false" @save="saveBtn" />
</template>
<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import Save from './Save.vue'
import DeviceConfigurationGroups from './DeviceConfigurationGroups.vue'
import { useDeviceConfiguration } from './useDeviceConfiguration'
withDefaults(defineProps<{ variant?: 'card' | 'item' }>(), { variant: 'card' })
const emit = defineEmits<{ saved: [] }>()
const [DefineActions, ConfigActions] = createReusableTemplate()
const [DefineBody, ConfigBody] = createReusableTemplate()
const { $t, instanceStore, visible, loading, failed, busy, config, activeKey, gatewaysDetail, access, providers, load, deployBtn, resetBtn, saveBtn } = useDeviceConfiguration(() => emit('saved'))
</script>
<style lang="less" scoped src="./deviceConfiguration.less"></style>
