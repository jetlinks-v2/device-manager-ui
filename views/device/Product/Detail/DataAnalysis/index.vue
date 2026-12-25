
<template>
    <div class="product-codec" :class="{ 'product-codec--modbus': modbusMode }">
        <div class="product-codec__toolbar">
          <div class="product-codec__type">
            <AIcon :type="modbusMode ? 'ApartmentOutlined' : 'CodeOutlined'" aria-hidden="true" />
            <Editable v-if="codecMenuItems.length > 1" :value="codec?.provider" type="select" :component-props="{ options: codecMenuItems, allowClear: false, disabled: !canUpdate || codecLoading || codecFailed || saving, 'aria-label': $t('deviceDetailOptimization.parsingConfiguration') }" @update:value="changeProvider(String($event))" />
            <strong v-else-if="codecMenuItems.length">{{ codecMenuItems[0].label }}</strong>
            <span v-show="modbusMode" ref="modbusToolbar" class="product-codec__mapping-toolbar" />
            <span v-if="!modbusMode">{{ typeDescription }}</span>
          </div>
          <div class="product-codec__actions">
            <span v-if="isDirty" class="product-codec__unsaved">{{ $t('deviceDetailOptimization.unsaved') }}</span>
            <a-button type="text" :loading="codecLoading" :disabled="saving" @click="reload"><AIcon type="ReloadOutlined" aria-hidden="true" />{{ $t('IotDeviceDetail.parsing.reload') }}</a-button>
            <j-permission-button v-if="codec?.provider" type="primary" has-permission="device/Product:update" :loading="saving" :disabled="saveDisabled" @click="save"><AIcon type="SaveOutlined" aria-hidden="true" />{{ $t('IotDeviceDetail.parsing.saveConfig') }}</j-permission-button>
          </div>
        </div>
        <a-skeleton v-if="codecLoading" active :paragraph="{ rows: 8 }" />
        <a-alert v-else-if="codecFailed" type="error" :message="$t('Product.codec.loadFailed')" show-icon>
            <template #action><a-button @click="getProductCode()">{{ $t('PropertyRules.retry') }}</a-button></template>
        </a-alert>
        <template v-else>
        <a-alert v-if="supportsFailed" type="error" :message="$t('Product.codec.loadFailed')" show-icon>
            <template #action><a-button @click="getProductCode()">{{ $t('PropertyRules.retry') }}</a-button></template>
        </a-alert>
        <a-alert v-if="codec?.provider && !providerAvailable" type="warning" :message="$t('Product.codec.providerUnavailable')" show-icon />
        <CloudEmpty v-if="!codec?.provider" :description="$t('Product.codec.noProviders')" />
        <ModbusMapping v-else-if="modbusMode" ref="modbusEditor" target="product" :product-id="productStore.current.id" :toolbar-target="modbusToolbar" />
        <template v-else>
        <section class="product-codec__script">
        <div class="top">
            <strong><AIcon :type="editorLanguage === 'javascript' ? 'CodeOutlined' : 'ControlOutlined'" aria-hidden="true" />{{ $t(editorLanguage === 'javascript' ? 'deviceDetailOptimization.script' : 'deviceDetailOptimization.parsingConfiguration') }}</strong>
            <div>
                <span class="product-codec__language">{{ editorLanguage === 'javascript' ? 'JavaScript (ECMAScript 5)' : codec?.provider || 'JSON' }}</span>
                <a-button type="text" :aria-label="$t('IotDeviceDetail.scriptCodec.fullscreen')" @click="toggle"><AIcon type="ExpandOutlined" /></a-button>
            </div>
        </div>
            <div class="edit" ref="el">
                <monaco-editor
                    :key="editorLanguage"
                    :language="editorLanguage"
                    :read-only="!canUpdate || !providerAvailable || saving"
                    :auto-format="false"
                    style="height: 100%"
                    theme="vs"
                    v-model:modelValue="editorValue"
                    :registrationTypescript="typescriptTip"
                    :init="editorInit"
                />
            </div>
        </section>
        <CodecDebugPanel v-model:topic="topic" v-model:url="url" v-model:payload="simulation"
            :state="{ mqtt: productStore.current.transportProtocol === 'MQTT', options: topicList, loading, disabled: isDisabled, canDebug: canUpdate && providerAvailable, result, success: resultSuccess, finishedAt: resultTime }"
            @debug="debug" />
        </template>
        </template>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref, inject } from 'vue'
import CodecDebugPanel from '../../../components/CodecDebugPanel.vue'
import { useProductDataAnalysis } from './useProductDataAnalysis'
import ModbusMapping from '../../../Instance/Detail/Parsing/ModbusMapping.vue'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import { productCodecSupportKey } from './useProductCodec'
defineOptions({ name: 'DataAnalysis' })
const { t: $t } = useI18n()
const modbusToolbar = ref<HTMLElement>()
const { canUpdate, productStore, codec, editorValue, editorLanguage, codecLoading, codecFailed, supportsFailed, providerAvailable, modbusMode, modbusEditor, getProductCode, reload, codecMenuItems, typeDescription, changeProvider, toggle, el, typescriptTip, editorInit, topicList, topic, url, simulation, resultSuccess, resultTime, result, loading, isDisabled, isDirty, saving, saveDisabled, debug, save } = useProductDataAnalysis(inject(productCodecSupportKey, undefined))
</script>

<style scoped lang="less" src="./index.less" />
