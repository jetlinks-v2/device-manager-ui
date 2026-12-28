<template>
  <div class="parsing">
    <a-alert v-if="error" type="error" :message="error" show-icon>
      <template #action
        ><a-button size="small" @click="retry">{{ t('LatestValue.help.retry') }}</a-button></template
      >
    </a-alert>
    <div v-else-if="parsingInitializing" class="parsing-loading-wrap">
      <a-spin size="large" :tip="t('ModbusMapping.ui.loadingConfig')" />
    </div>
    <template v-else>
      <div class="parsing-type-bar">
        <div class="parsing-type-bar-left">
          <a-dropdown v-if="parsingCodecMenuItems.length > (ruleType ? 1 : 0)" trigger="click" placement="bottomLeft">
            <button type="button" class="parsing-type-trigger">
              <span class="parsing-type-trigger-text">{{ currentTypeLabel }}</span>
              <AIcon type="DownOutlined" class="parsing-type-trigger-caret" />
            </button>
            <template #overlay>
              <a-menu :selected-keys="ruleType ? [ruleType] : []" class="parsing-type-menu" @click="onRuleTypeMenuClick">
                <a-menu-item v-for="opt in parsingCodecMenuItems" :key="opt.ruleKey">
                  {{ opt.label }}
                </a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
          <div v-else class="parsing-type-trigger parsing-type-trigger-static">
            <span class="parsing-type-trigger-text">{{ currentTypeLabel }}</span>
          </div>
          <span class="parsing-type-desc">{{ currentTypeDesc }}</span>
        </div>
        <div class="parsing-type-bar-actions">
          <a-space :size="8">
            <j-permission-button
              size="small"
              hasPermission="device/Instance:update"
              :loading="parsingReloading"
              @click="onTopReload"
            >
              <ReloadOutlined />
              {{ t('ModbusMapping.ui.reload') }}
            </j-permission-button>
            <j-permission-button
              size="small"
              type="primary"
              hasPermission="device/Instance:update"
              :disabled="!ruleType || parsingReloading || (ruleType === 'javascript' ? scriptCodecRef?.readOnly : modbusMappingRef?.saveDisabled)"
              :loading="ruleType === 'javascript' ? scriptCodecRef?.savingConfig : modbusMappingRef?.saving"
              @click="ruleType === 'javascript' ? onScriptSave() : onModbusSave()"
            >
              <SaveOutlined />
              {{ t('ModbusMapping.ui.save') }}
            </j-permission-button>
          </a-space>
        </div>
      </div>

      <div class="parsing-body">
        <UnavailableDeviceCodec v-if="!ruleType" :codec="codecState" />
        <ScriptTransparentCodec
          v-else-if="ruleType === 'javascript'"
          ref="scriptCodecRef"
          :codec="codecState?.provider === 'jsr223' ? codecState : null"
          @updated="getDeviceCode"
          @restored="retry"
        />
        <div v-else-if="ruleType === 'modbus'" class="parsing-modbus-fill">
          <ModbusMapping
            ref="modbusMappingRef"
            :thing-id="instanceStore.current?.id"
            :product-id="instanceStore.current?.productId"
          />
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import UnavailableDeviceCodec from '../../../components/UnavailableDeviceCodec.vue'
import ModbusMapping from './ModbusMapping.vue'
import ScriptTransparentCodec from './ScriptTransparentCodec.vue'
defineOptions({ name: 'Parsing' })
import { useDeviceParsingPage } from './useDeviceParsingPage'

const {
  error,
  retry,
  instanceStore,
  t,
  modbusMappingRef,
  scriptCodecRef,
  parsingReloading,
  parsingInitializing,
  onTopReload,
  onModbusSave,
  onScriptSave,
  ruleType,
  codecState,
  parsingCodecMenuItems,
  currentTypeLabel,
  currentTypeDesc,
  onRuleTypeMenuClick,
  getDeviceCode,
} = useDeviceParsingPage()
</script>

<style scoped lang="less" src="./DeviceParsingPage.less"></style>
