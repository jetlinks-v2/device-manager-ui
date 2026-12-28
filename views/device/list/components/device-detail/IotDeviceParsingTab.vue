<template>
  <div class="parsing">
    <div v-if="initializing" class="parsing-loading">
      <a-spin size="large" :tip="$t('IotDeviceDetail.parsing.loading')" />
    </div>
    <a-alert v-else-if="failed" type="error" :message="$t('Product.codec.loadFailed')" show-icon>
      <template #action><a-button @click="reload">{{ $t('PropertyRules.retry') }}</a-button></template>
    </a-alert>
    <template v-else>
      <div class="parsing-type-bar">
        <div class="parsing-type-bar__left">
          <a-radio-group v-if="codecMenuItems.length" :value="ruleType ?? ''" :disabled="reloading || saving" button-style="solid" @update:value="value => onRuleTypeMenuClick({ key: value })">
            <a-radio-button v-for="option in codecMenuItems" :key="option.ruleKey" :value="option.ruleKey">{{ option.label }}</a-radio-button>
          </a-radio-group>
          <span class="parsing-type-desc">{{ currentTypeDesc }}</span>
        </div>
        <div class="parsing-type-bar__actions">
          <a-space :size="8">
            <span v-if="ruleType === 'javascript' && scriptCodecRef?.isDirty" class="parsing-unsaved">{{ $t('deviceDetailOptimization.unsaved') }}</span>
            <a-button size="small" :loading="reloading" :disabled="saving || scriptCodecRef?.resettingConfig" @click="reload">
              <template #icon>
                <ReloadOutlined />
              </template>
              {{ $t('IotDeviceDetail.parsing.reload') }}
            </a-button>
            <j-permission-button
              v-if="ruleType === 'javascript' && scriptCodecRef?.readOnly"
              size="small"
              type="primary"
              :has-permission="canUpdateDevice"
              :disabled="reloading"
              @click="scriptCodecRef?.beginEdit()"
            >
              {{ $t('IotDeviceDetail.common.edit') }}
            </j-permission-button>
            <j-permission-button
              v-if="ruleType === 'javascript' && scriptCodecRef && !scriptCodecRef.readOnly"
              size="small"
              :has-permission="canUpdateDevice"
              :loading="scriptCodecRef.resettingConfig"
              :disabled="saving || reloading"
              @click="scriptCodecRef.resetDeviceCodec()"
            >
              {{ $t('deviceDetailOptimization.restore') }}
            </j-permission-button>
            <j-permission-button
              v-if="ruleType === 'modbus' || (scriptCodecRef && !scriptCodecRef.readOnly)"
              size="small"
              type="primary"
              :has-permission="canUpdateDevice"
              :loading="saving"
              :disabled="reloading || (ruleType === 'javascript' ? scriptCodecRef?.saveDisabled : modbusMappingRef?.saveDisabled)"
              @click="save"
            >
              <template #icon>
                <SaveOutlined />
              </template>
              {{ $t('IotDeviceDetail.parsing.saveConfig') }}
            </j-permission-button>
          </a-space>
        </div>
      </div>

      <div class="parsing-body">
        <UnavailableDeviceCodec v-if="!ruleType" :codec="codecState" />
        <IotDeviceScriptTransparentCodec
          v-else-if="ruleType === 'javascript'"
          ref="scriptCodecRef"
          :device="device"
          :product-id="productId"
          :codec="codecState?.provider === 'jsr223' ? codecState : null"
          @updated="loadDeviceCodec()"
        />
        <FullPage v-else class="parsing-modbus" :padding="0">
          <ModbusMapping
            ref="modbusMappingRef"
            :thing-id="device.id"
            :initial-device-codec="initialDeviceCodec"
            :product-id="productId"
          />
        </FullPage>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
// 设备接入按支持的解析器挂载唯一编辑器。保存与重载由会话协调，接入页切出前通过公开 ref 确认草稿。
import { computed, toRef } from 'vue'
import { FullPage } from '@jetlinks-web-core/layout'
import { SaveOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import UnavailableDeviceCodec from '../../../components/UnavailableDeviceCodec.vue'
import ModbusMapping from '@device-manager-ui/views/device/Instance/Detail/Parsing/ModbusMapping.vue'
import IotDeviceScriptTransparentCodec from './IotDeviceScriptTransparentCodec.vue'
import { useDeviceDetailPermissions } from '../../hooks/useDeviceDetailPermissions'
import { useIotDeviceParsingTab, IotDeviceParsingTabProps } from './useIotDeviceParsingTab'
const props = defineProps(IotDeviceParsingTabProps)
const canDeviceAction = useDeviceDetailPermissions(toRef(props, 'device'))
const canUpdateDevice = computed(() => canDeviceAction('update'))

const {
  confirmLeave, $t, modbusMappingRef, scriptCodecRef, reloading, initializing, failed, ruleType,
  codecState, initialDeviceCodec, saving, codecMenuItems, currentTypeDesc,
  loadDeviceCodec, reload, save, onRuleTypeMenuClick,
} = useIotDeviceParsingTab(props)
defineExpose({ confirmLeave })
</script>

<style scoped lang="less" src="./IotDeviceParsingTab.less"></style>
