<template>
  <div v-show="!inline || !disabled && (loading || error || showContent)" :class="{'metadata-settings-inline':inline}">
    <j-permission-button
      v-if="!inline"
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
      <a-alert v-if="error" type="error" show-icon><template #message>{{ $t(ready?'ThingModelEditor.settingsApplyFailed':'ThingModelEditor.settingsLoadFailed') }} <a-tooltip :title="error"><AIcon type="InfoCircleOutlined" class="metadata-setting-help" tabindex="0" :aria-label="error" /></a-tooltip></template><template #action><a-button type="text" @click="ready ? apply() : load()">{{ $t('ThingModelEditor.retry') }}</a-button></template></a-alert>

      <div class='metadata-settings-content' v-if='showContent'>
        <div v-if='visible' class="metadata-settings-sections">
          <section class="metadata-setting-section"
            v-if="!(props.isProduct && target === 'device')"
            v-for='(item, index) in config'
            :key="'store_' + index"
          >
            <h4 v-if="item.properties.length > 1">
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
            </h4>
            <div class="metadata-setting-fields">
              <div v-for="(record,index) in item.properties" :key="record.property" class="metadata-setting-field">
                <label :for="`${settingId}-${record.property}`">{{ record.name || record.property }}<a-tooltip v-if="record.description || item.properties.length===1 && item.description" :title="record.description || item.description"><AIcon type="InfoCircleOutlined" class="metadata-setting-help" tabindex="0" :aria-label="record.description || item.description" /></a-tooltip></label>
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
                    <BooleanSelect v-if="inline && record.type?.type === 'boolean'" inline allow-unset style="width:100%" v-model:value="configValue[record.property]" :placeholder="$t('ThingModelEditor.chooseSetting',{name:record.name || record.property})" :true-label="record.type.trueText" :false-label="record.type.falseText" :true-value="record.type.trueValue" :false-value="record.type.falseValue" :disabled="_disabled(record.property)" :aria-label="record.name || record.property" />
                    <Editable v-else-if="inline && ['enum','string','int','long','float','double'].includes(record.type?.type)" mode="form" style="width:100%" v-model:value="configValue[record.property]" :type="record.type?.type==='enum'?'select':['int','long','float','double'].includes(record.type?.type)?'number':'string'" :component-props="{id:`${settingId}-${record.property}`,'aria-label':record.name || record.property,options:getOptions(item,index).map(option=>({...option,value:record.property==='storageType'?String(option.value):option.value})),disabled:_disabled(record.property),...(['int','long'].includes(record.type?.type)?{precision:0}:{}),placeholder:$t(record.type?.type==='enum'?'ThingModelEditor.chooseSetting':'ThingModelEditor.enterSetting',{name:record.name || record.property})}">
                      <template #option="{label,value:choice,description}"><span class="metadata-setting-option"><SelectOption :label="label" :description="description" /><span v-if="record.property==='storageType' && ['direct','ignore'].includes(choice)" @mousedown.prevent.stop><DocumentHelp code="device/Product" :help-key="`metadata.storage.${choice}`" /></span></span></template>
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
          </section>
          <section class="metadata-setting-section"
            key='metrics'
            v-if='showMetrics'
          >
            <Metrics
              ref='metricsRef'
              :options='booleanOptions'
              :type='props.type'
              :value='metrics'
              :readonly='readonly'
            >
              <template v-if="readonly && canEditReferences" #actions><a-tooltip :title="$t('ThingModelEditor.deviceReferencesHelp')"><a-button type="text" size="small" :disabled="loading || !ready" @click="editReferences"><template #icon><AIcon type="EditOutlined" /></template>{{ $t('ThingModelEditor.editDeviceReferences') }}</a-button></a-tooltip></template>
            </Metrics>
          </section>
          <section class="metadata-setting-section"
            key='overview'
            v-if='showKeyProperty && !inline'
          >
            <h4>{{ $t('Properties.OtherSetting.237457-35') }}</h4>
            <span v-if="readonly">{{ $t('Properties.OtherSetting.237457-36') }}: {{ $t(configValue.isKeyMetric ? 'Properties.OtherSetting.237457-23' : 'Properties.OtherSetting.237457-22') }}</span>
            <CardItem
              v-else
              v-model:value='configValue.isKeyMetric'
              :disabled='keyPropertyReadonly'
              :title="$t('Properties.OtherSetting.237457-36')"
              :tip="$t('Properties.OtherSetting.237457-37')"
            />
          </section>
        </div>
      </div>
      <div v-else-if="!inline && !loading" style='padding-top: 24px'>
        <j-empty :description="$t(!id || !type ? 'ThingModelEditor.extraRequiresType' : 'ThingModelEditor.noExtraSettings')" />
      </div>
      </a-spin>

    <Teleport :to="actionsTarget || 'body'" :disabled="!actionsTarget">
      <div v-if="inline && !disabled && !readonly && showContent && (editingReferences || dirty || saving)" class="metadata-settings-footer"><a-button type="text" :disabled="saving" @click="cancel"><template #icon><AIcon type="UndoOutlined" /></template>{{ $t('deviceDetailOptimization.restore') }}</a-button><a-button type="text" class="metadata-apply-action" :loading="saving" :disabled="loading || !ready || !dirty" :aria-label="$t('ThingModelEditor.applySettings')" @click="apply"><template #icon><AIcon type="CheckOutlined" /></template>{{ $t('ThingModelEditor.applySettings') }}</a-button></div>
    </Teleport>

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
import { useId, type PropType } from 'vue'
import Editable from '@jetlinks-web-core/components/Editable/index.vue'
import SelectOption from '@jetlinks-web-core/components/SelectOption/index.vue'
import BooleanSelect from '../../../../../../../components/Metadata/components/BooleanSelect/index.vue'

defineOptions({ name: 'OtherSetting' })
const { t: $t } = useI18n()
const settingId = `metadata-setting-${useId()}`
const emit = defineEmits(['update:value', 'save'])

const props = defineProps({
  inline: { type: Boolean, default: false },
  identifierEditing: { type: Boolean, default: false },
  actionsTarget: Object as PropType<HTMLElement>,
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
  definitionReadonly: { type: Boolean, default: false },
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

const { readonly, canEditReferences, editingReferences, editReferences, modalContainer, modalVisible, apply, cancel, load, loading, saving, dirty, ready, error, showContent, visible, config, _disabled, popContainer,
  conflictData, configValue, tableWrapperRef, getOptions, settingValue, showMetrics, metricsRef, booleanOptions, metrics, showKeyProperty } = usePropertyOtherSettings(props, emit)
</script>

<style scoped lang='less'>
.metadata-settings-content { max-height: 65vh; overflow-y: auto; }
.metadata-settings-inline {border-top:1px solid var(--line,#e8e8e8);padding:8px 12px;min-width:0}
.metadata-settings-inline > .metadata-setting-action {width:100%;justify-content:flex-start;color:var(--ink-2,#595959);font-size:12px;font-weight:500}
.metadata-settings-inline .metadata-settings-content {max-height:none;overflow:visible}
.metadata-settings-sections {display:grid;gap:8px}
.metadata-setting-section {min-width:0}
.metadata-setting-section + .metadata-setting-section {padding-top:8px;border-top:1px solid var(--line,#e8e8e8)}
.metadata-setting-section > h4 {display:flex;align-items:center;gap:4px;margin:0 0 4px;font-size:12px;line-height:24px;font-weight:500;color:var(--ink-2,#595959)}
.metadata-setting-fields {display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:4px 16px}
.metadata-setting-field {display:grid;grid-template-columns:minmax(76px,100px) minmax(0,1fr);align-items:start;gap:8px;min-width:0}
.metadata-setting-field > label {display:flex;align-items:center;gap:4px;min-height:32px;font-size:12px;line-height:18px;color:var(--ink-2,#595959);overflow-wrap:anywhere}
.metadata-setting-value {min-width:0;font-size:14px;line-height:32px}
.metadata-setting-option {display:flex;align-items:center;gap:8px;min-width:0}
.metadata-setting-option > :first-child {flex:1;min-width:0}
.metadata-setting-help {flex:none;font-size:14px;color:var(--ink-3,#8c8c8c);margin-inline-start:2px}
.metadata-settings-footer {display:flex;flex-wrap:wrap;justify-content:flex-end;align-items:center;gap:6px;min-width:0}
.metadata-settings-footer :deep(.ant-btn) {height:28px}
.metadata-apply-action:not(:disabled) {color:var(--jet-theme-primary,#1677ff)}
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
