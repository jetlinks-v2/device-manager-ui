<template>
  <div class="parsing">
    <div v-if="initializing" class="parsing-loading">
      <a-spin size="large" :tip="$t('IotDeviceDetail.parsing.loading')" />
    </div>
    <template v-else>
      <div class="parsing-type-bar">
        <div class="parsing-type-bar__left">
          <a-radio-group :value="ruleType" :disabled="reloading || saving" button-style="solid" @update:value="value => onRuleTypeMenuClick({ key: value })">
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
            <a-button v-if="ruleType === 'javascript' && scriptCodecRef?.readOnly" size="small" type="primary" :disabled="reloading" @click="scriptCodecRef?.beginEdit()">{{ $t('IotDeviceDetail.common.edit') }}</a-button>
            <a-button v-if="ruleType === 'javascript' && scriptCodecRef && !scriptCodecRef.readOnly" size="small" :loading="scriptCodecRef.resettingConfig" :disabled="saving || reloading" @click="scriptCodecRef.resetDeviceCodec()">{{ $t('deviceDetailOptimization.restore') }}</a-button>
            <a-button
              v-if="ruleType === 'modbus' || (scriptCodecRef && !scriptCodecRef.readOnly)"
              size="small"
              type="primary"
              :loading="saving"
              :disabled="reloading || (ruleType === 'javascript' && scriptCodecRef?.saveDisabled)"
              @click="save"
            >
              <template #icon>
                <SaveOutlined />
              </template>
              {{ $t('IotDeviceDetail.parsing.saveConfig') }}
            </a-button>
          </a-space>
        </div>
      </div>

      <div class="parsing-body">
        <IotDeviceScriptTransparentCodec
          v-if="ruleType === 'javascript'"
          ref="scriptCodecRef"
          :device="device"
          :product-id="productId"
          :codec="codecState"
          @updated="loadDeviceCodec"
        />
        <FullPage v-else class="parsing-modbus" :padding="0">
          <ModbusMapping
            ref="modbusMappingRef"
            :thing-id="device.id"
            :product-id="productId"
          />
        </FullPage>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { FullPage } from '@jetlinks-web-core/layout'
import { SaveOutlined } from '@ant-design/icons-vue'
import { ReloadOutlined } from '@ant-design/icons-vue'
import ModbusMapping from '@device-manager-ui/views/device/list/components/common/ModbusMapping.vue'
import IotDeviceScriptTransparentCodec from './IotDeviceScriptTransparentCodec.vue'
import { useIotDeviceParsingTab, IotDeviceParsingTabProps } from './useIotDeviceParsingTab'
const props = defineProps(IotDeviceParsingTabProps)

const { confirmLeave, $t, modbusMappingRef, scriptCodecRef, reloading, initializing, ruleType, codecState, saving, codecMenuItems, currentTypeDesc, loadDeviceCodec, reload, save, onRuleTypeMenuClick } = useIotDeviceParsingTab(props)
defineExpose({ confirmLeave })
</script>

<style scoped lang="less" src="./IotDeviceParsingTab.less"></style>
