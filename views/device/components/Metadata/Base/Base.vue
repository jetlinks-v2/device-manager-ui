<template>
  <div class="metadata-base">
    <a-alert v-if="saveError" type="error" show-icon :message="saveError" class="metadata-save-error" data-editor-dismiss-ignore="true">
      <template #action>
        <div class="metadata-save-error__actions">
          <a-button type="link" size="small" :loading="loading" @click="save()">{{ $t('ThingModelEditor.retrySave') }}</a-button>
          <a-button type="text" size="small" @click="dismissSaveError">{{ $t('IotDeviceDetail.common.close') }}</a-button>
        </div>
      </template>
    </a-alert>
    <a-alert v-if="!context.readonly && !context.canAdd && target==='device'" type="info" show-icon :message="$t('Base.Base.640395-7')" class="metadata-save-notice"><template #action><a-button type="default" size="small" class="shell-compact-action" @click="jumpProduct">{{ $t('Base.Base.640395-8') }}</a-button></template></a-alert>
    <ThingModelEditor ref="editor" v-model:data-source="dataSource" :columns="columns" :context="context" :saving="loading" :save-status="saveStatus" @change="markEdited" @save="save()">
      <template v-if="!context.readonly && (context.canAdd && type==='properties' || $slots['import-options'])" #import-options>
        <Import v-if="context.canAdd && type==='properties'" :target="target" :metadata="dataSource" :permission="permission" @ok="importMetadata">
          <template #trigger="{open,disabled}"><a-menu-item :disabled="disabled || !authorized || loading" @click="open"><AIcon type="FileExcelOutlined" /><span>{{ $t('ThingModelEditor.importProperties') }}<small class="model-menu-note">Excel / CSV</small></span></a-menu-item></template>
        </Import>
        <slot name="import-options" />
      </template>
      <template v-if="$slots['more-options']" #more-options><slot name="more-options" /></template>
      <template #primary-action>
        <a-button v-if="!context.readonly && dirty && !loading" type="text" class="metadata-discard-action" @click="confirmDiscard">{{ $t('ThingModelEditor.discardChanges') }}</a-button>
        <j-permission-button v-if="!context.readonly" type="primary" :has-permission="permission" :loading="loading" :disabled="!authorized" aria-keyshortcuts="Control+s Meta+s" :title="$t('ThingModelEditor.saveShortcut')" @click="save()"><span>{{ saveStatus === 'error' ? $t('ThingModelEditor.retrySave') : $t('Base.Base.640395-6') }}</span><span v-if="!loading && saveStatus !== 'error'" class="metadata-save-kbd" aria-hidden="true">{{ shortcutHint }}</span></j-permission-button>
      </template>
      <template #source-settings="{record}"><div v-if="!context.readonly && type==='properties' && record.expands.source==='rule'" class="model-rule-settings"><span>{{ $t('ThingModelEditor.ruleSettings') }}</span><Source v-model:value="record.expands" :is-product="!!record.expands.isProduct" :target="context.target" :record="record" inline hide-select :disabled="!!record.expands.isProduct || loading" /></div></template>
      <template #extension-settings="{record,editable,actionsTarget,statusTarget,identifierEditing,onExtensionEditing,register,saving}">
        <OtherSetting inline :definition-readonly="!editable" :identifier-editing="identifierEditing" :actions-target="actionsTarget" :status-target="statusTarget" :on-extension-editing="onExtensionEditing" :register="register" :register-device-metrics="registerDeviceMetrics" :saving="saving" v-model:value="record.expands" :type="['functions','events'].includes(type)?'object':record.valueType?.type" :id="record.id" :name="record.name" :metadata-type="type" :is-product="record.expands?.isProduct" :target="target" :record="record" :readonly="context.readonly" :key-property-readonly="record.expands?.isProduct && target==='device'">{{ $t('ThingModelEditor.extraSettings') }}</OtherSetting>
      </template>
    </ThingModelEditor>
  </div>
</template>
<script setup lang="ts">
import ThingModelEditor from '../../../../../components/ThingModelEditor/index.vue'
import { OtherSetting, Source } from './components'
import { Import } from './components/Import'
import { useModelEditor, type ModelEditorProps } from './hooks/useModelEditor'
defineOptions({ name: 'MetadataBase' })
const props = withDefaults(defineProps<ModelEditorProps>(), { target: 'product', type: 'properties', readonly: false })
const shortcutHint = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/i.test(navigator.platform || navigator.userAgent) ? '⌘S' : 'Ctrl+S'
const { dataSource, editor, loading, saveError, saveStatus, dirty, context, columns, authorized, save, confirmDiscard, dismissSaveError, markEdited, registerDeviceMetrics, importMetadata, jumpProduct } =
  useModelEditor(props)
</script>
<style scoped>
.metadata-base { min-width:0; }
.metadata-save-error,.metadata-save-notice { margin-bottom:10px; border-radius:12px; }
.metadata-save-error__actions { display:inline-flex; align-items:center; gap:4px; }
.metadata-discard-action { color:var(--text-color-secondary,#5d5d5d); }
.metadata-save-kbd { display:inline-flex; align-items:center; margin-inline-start:6px; padding:1px 5px; border-radius:5px; background:rgb(255 255 255 / 0.16); color:rgb(255 255 255 / 0.88); font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace; font-size:10px; line-height:1.3; }
.model-menu-note {display:block;padding-inline-start:22px;font-size:12px;color:var(--text-color-muted,#8f8f8f)}
.model-rule-settings {display:flex;align-items:center;gap:8px;min-height:32px;margin-top:8px;font-size:12px;color:var(--text-color-secondary,#5d5d5d)}
</style>
