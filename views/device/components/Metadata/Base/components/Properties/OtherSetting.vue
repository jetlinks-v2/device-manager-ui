<template>
  <div :class="{'metadata-settings-inline':inline}">
    <j-permission-button
      key='setting'
      :disabled='disabled'
      :has-permission='hasPermission'
      :tooltip='tooltip'
      type='text'
      size='middle'
      class='metadata-setting-action'
      :aria-expanded="inline ? modalVisible : undefined"
      @click='modalVisible = !modalVisible'
    >
      <AIcon :type="inline ? modalVisible ? 'DownOutlined' : 'RightOutlined' : 'EditOutlined'" />
      <slot>{{ $t('Properties.OtherSetting.237457-18') }}</slot>
    </j-permission-button>
  <component :is="inline ? 'section' : Modal" v-if="!disabled && (!inline || modalVisible)" v-model:open="modalVisible" :width="inline ? undefined : 760" :mask-closable="false"
    :title="inline ? undefined : $t('deviceDetailOptimization.configureProperty', { name: name || id })"
    :get-container="modalContainer" @ok="apply" @cancel="cancel">

      <a-spin :spinning="loading">
      <a-alert v-if="error" type="error" show-icon :message="error"><template #action><a-button type="text" @click="visible ? apply() : load()">{{ $t('ThingModelEditor.retry') }}</a-button></template></a-alert>

      <div class='metadata-settings-content' v-if='showContent'>
        <a-collapse v-model:activeKey='activeKey' v-if='visible'>
          <a-collapse-panel
            v-if="!(props.isProduct && target === 'device')"
            v-for='(item, index) in config'
            :key="'store_' + index"
          >
            <template #header>
              {{ item.name }}
              <a-tooltip
                v-if='item.description'
                :title='item.description'
              >
                <AIcon
                  type='InfoCircleOutlined'
                  class="metadata-setting-help"
                  tabindex="0"
                  :aria-label="item.description"
                />
              </a-tooltip>
            </template>
            <div class="metadata-setting-fields">
              <div v-for="(record,index) in item.properties" :key="record.property" class="metadata-setting-field">
                <label :for="`${settingId}-${record.property}`">{{ record.name || record.property }}<a-tooltip v-if="record.description" :title="record.description"><AIcon type="InfoCircleOutlined" class="metadata-setting-help" tabindex="0" :aria-label="record.description" /></a-tooltip></label>
                <div class="metadata-setting-value">
                  <span v-if="readonly">{{ settingValue(item, index) }}</span>
                  <template v-else>
                  <a-tooltip
                    v-if='_disabled(record.property)'
                    color='#ffffff'
                    :get-popup-container='popContainer'
                    :arrowPointAtCenter='true'
                    placement='topRight'
                  >
                    <template #title>
                      <div style='color: #1A1A1A; padding: 12px'>
                        {{ $t('Properties.OtherSetting.237457-0') }}
                        <div style='display: flex; flex-wrap: wrap; gap: 4px 8px; margin-top: 8px'>
                          <div
                            style='background-color: #F0F0F0; padding: 4px 8px; border-radius: 4px;color: #777777;'
                            v-for='item in conflictData' :key='item'>
                            {{ item }}
                          </div>
                        </div>
                      </div>
                    </template>
                    <div
                      class='table-form-error-target'
                    ></div>
                  </a-tooltip>
                  <div
                    style='position: relative; min-width: 0'
                    :class="{
                                            'edit-table-form-has-error':
                                                _disabled(record.property),
                                        }"
                  >
                    <Editable v-if="inline && record.type?.type === 'enum'" v-model:value="configValue[record.property]" type="select" :component-props="{id:`${settingId}-${record.property}`,'aria-label':record.name || record.property,options:getOptions(item,index).map(option=>({...option,value:record.property==='storageType'?String(option.value):option.value})),disabled:_disabled(record.property),defaultOpen:true,placeholder:$t('ThingModelEditor.chooseSetting',{name:record.name || record.property})}">
                      <template v-if="record.property==='storageType'" #option="{label,value:storageType}"><span>{{ label }}<span v-if="['direct','ignore'].includes(storageType)" @mousedown.prevent.stop><DocumentHelp code="device/Product" :help-key="`metadata.storage.${storageType}`" /></span></span></template>
                    </Editable>
                    <a-select
                      v-else-if="record.property === 'storageType' && record.type?.type === 'enum'"
                      v-model:value="configValue[record.property]"
                      :id="`${settingId}-${record.property}`"
                      :aria-label="record.name || record.property"
                      :bordered="!inline"
                      :placeholder="$t('ThingModelEditor.chooseSetting',{name:record.name || record.property})"
                      style="width: 100%"
                      :options="getOptions(item, index).map(option => ({ ...option, value: String(option.value) }))"
                      :disabled="_disabled(record.property)"
                      :dropdownStyle="{ zIndex: 1071 }"
                      :getPopupContainer="(node) => tableWrapperRef || node"
                    >
                      <template #option="{ label, value: storageType }">
                        {{ label }}
                        <span v-if="['direct', 'ignore'].includes(storageType)" @mousedown.prevent.stop>
                          <DocumentHelp code="device/Product" :help-key="`metadata.storage.${storageType}`" />
                        </span>
                      </template>
                    </a-select>
                    <j-value-item
                      v-else
                      style='width: 100%'
                      v-model:modelValue='
                                                configValue[record.property]
                                            '
                      :id="`${settingId}-${record.property}`"
                      :aria-label="record.name || record.property"
                      :itemType='
                                                item.properties[index].type
                                                    ?.type
                                            '

                      :extraProps="{
                                                dropdownStyle: {
                                                    zIndex: 1071,
                                                },
                                                popupStyle: {
                                                    zIndex: 1071,
                                                },
                                                disabled: _disabled(record.property),
                                                bordered: !inline,
                                                placeholder: $t('ThingModelEditor.chooseSetting',{name:record.name || record.property}),
                                                getPopupContainer: (node: HTMLElement) => tableWrapperRef || node
                                            }"
                      :options='getOptions(item, index)'
                    />
                  </div>
                  </template>
                </div>
              </div>
            </div>
          </a-collapse-panel>
          <a-collapse-panel
            key='metrics'
            v-if='showMetrics'
          >
            <template #header>
              {{ $t('Properties.OtherSetting.237457-1') }}
              <DocumentHelp code="device/Product" help-key="metadata.metrics" />
            </template>
            <Metrics
              ref='metricsRef'
              :options='booleanOptions'
              :type='props.type'
              :value='metrics'
              :readonly='readonly'
            />
          </a-collapse-panel>
          <a-collapse-panel
            key='overview'
            v-if='showKeyProperty && !inline'
            :header="$t('Properties.OtherSetting.237457-35')"
          >
            <span v-if="readonly">{{ $t('Properties.OtherSetting.237457-36') }}: {{ $t(configValue.isKeyMetric ? 'Properties.OtherSetting.237457-23' : 'Properties.OtherSetting.237457-22') }}</span>
            <CardItem
              v-else
              v-model:value='configValue.isKeyMetric'
              :disabled='keyPropertyReadonly'
              :title="$t('Properties.OtherSetting.237457-36')"
              :tip="$t('Properties.OtherSetting.237457-37')"
            />
          </a-collapse-panel>
        </a-collapse>
      </div>
      <div v-else style='padding-top: 24px'>
        <j-empty :description="$t(!id || !type ? 'ThingModelEditor.extraRequiresType' : 'ThingModelEditor.noExtraSettings')" />
      </div>
      </a-spin>

    <footer v-if="inline && !readonly && showContent" class="metadata-settings-footer"><a-button type="text" :disabled="saving" @click="cancel">{{ $t('IotDeviceDetail.common.cancel') }}</a-button><a-button type="text" :loading="saving" :disabled="loading || !visible" @click="apply"><AIcon type="CheckOutlined" />{{ $t('ThingModelEditor.applySettings') }}</a-button></footer>

    <template v-if="readonly" #footer><a-button @click="cancel">{{ $t('IotDeviceDetail.common.close') }}</a-button></template>
  </component>
  </div>
</template>

<script setup lang='ts'>
import DocumentHelp from '@jetlinks-web-core/components/DocumentHelp'
import Metrics from './Metrics/Metrics.vue'
import { useI18n } from 'vue-i18n'
import CardItem from './components/CardItem.vue'
import { usePropertyOtherSettings } from './usePropertyOtherSettings'
import { Modal } from 'ant-design-vue'
import { useId } from 'vue'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'

defineOptions({ name: 'OtherSetting' })
const { t: $t } = useI18n()
const settingId = `metadata-setting-${useId()}`
const emit = defineEmits(['update:value', 'save'])

const props = defineProps({
  inline: { type: Boolean, default: false },
  value: {
    type: Object,
    default: () => ({})
  },
  type: {
    type: String,
    default: undefined
  },
  disabled: {
    type: Boolean,
    default: false
  },
  readonly: { type: Boolean, default: false },
  id: {
    type: String,
    default: undefined
  },
  name: {
    type: String,
    default: undefined
  },
  record: {
    type: Object,
    default: () => ({})
  },
  hasPermission: String,
  tooltip: Object,
  metadataType: {
    type: String,
    default: 'properties'
  },
  target: String,
  isProduct: {
    type: Boolean,
    default: false
  },
  keyPropertyReadonly: {
    type: Boolean,
    default: false
  }
})

const { modalContainer, modalVisible, apply, cancel, load, loading, saving, error, showContent, activeKey, visible, config, _disabled, popContainer,
  conflictData, configValue, tableWrapperRef, getOptions, settingValue, showMetrics, metricsRef, booleanOptions, metrics, showKeyProperty } = usePropertyOtherSettings(props, emit)
</script>

<style scoped lang='less'>
.metadata-settings-content { max-height: 65vh; overflow-y: auto; }
.metadata-settings-inline {border-top:1px solid var(--line,#e8e8e8);padding:4px 12px 8px;min-width:0}
.metadata-settings-inline > .metadata-setting-action {width:100%;justify-content:flex-start;color:var(--ink-2,#595959);font-size:12px;font-weight:500}
.metadata-settings-inline .metadata-settings-content {max-height:none;overflow:visible}
.metadata-settings-inline :deep(.ant-collapse) {border:0;background:none}
.metadata-settings-inline :deep(.ant-collapse-item) {border-bottom:1px solid var(--line,#e8e8e8)}
.metadata-settings-inline :deep(.ant-collapse-header) {padding:8px 0;font-size:12px;font-weight:500}
.metadata-settings-inline :deep(.ant-collapse-content) {border:0;background:none}
.metadata-settings-inline :deep(.ant-collapse-content-box) {padding:0 0 8px}
.metadata-setting-fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:8px 16px}
.metadata-setting-field {min-width:0}
.metadata-setting-field > label {display:flex;align-items:center;gap:4px;min-height:24px;font-size:12px;color:var(--ink-2,#595959)}
.metadata-setting-value {min-width:0;font-size:14px;line-height:32px}
.metadata-setting-help {font-size:14px;color:var(--ink-3,#8c8c8c);margin-inline-start:4px}
.metadata-settings-footer {display:flex;justify-content:flex-end;gap:4px;margin-top:8px}
.metadata-settings-footer :deep(.ant-btn) {height:32px}
.metadata-settings-footer :deep(.ant-btn:last-child) {color:var(--jet-theme-primary,#1677ff)}
.extra-tip {
  padding: 8px;
  background-color: rgba(#000, 0.05);
}

.metadata-setting-action {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  padding-inline: var(--space-1);
  color: var(--jet-theme-primary);
  font-size: var(--fs-14);
  :deep(.anticon + span) { margin-inline-start: 0; }
}

.extra-title {
  font-size: 16px;
  margin: 12px 0;
}

.extra-check-group {
  :deep(.j-card-item) {
    padding: 12px 14px !important;
  }
}

.table-form-error-target {
  position: absolute;
  right: 2px;
  top: 0;
  border: 16px solid transparent;
  border-top-color: @error-color;
  border-right-width: 0;
  border-bottom-width: 0;
}
</style>
