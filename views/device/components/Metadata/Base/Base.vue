<template>
  <div class="metadata-base">
    <a-alert v-if="saveError" type="error" show-icon :message="saveError" class="metadata-save-error" />
    <a-alert v-if="!context.readonly && !context.canAdd && target==='device'" type="info" show-icon :message="$t('Base.Base.640395-7')"><template #action><a-button type="link" @click="jumpProduct">{{ $t('Base.Base.640395-8') }}</a-button></template></a-alert>
    <ThingModelEditor ref="editor" v-model:data-source="dataSource" :columns="columns" :context="context" @save="save()">
      <template #toolbar>
        <Import v-if="context.canAdd && type==='properties'" :target="target" :metadata="dataSource" :permission="permission" @ok="importMetadata" />
        <j-permission-button v-if="!context.readonly" type="primary" :has-permission="permission" :loading="loading" :disabled="!authorized" aria-keyshortcuts="Control+s Meta+s" :title="$t('ThingModelEditor.saveShortcut')" @click="save()">{{ $t('Base.Base.640395-6') }}</j-permission-button>
      </template>
      <template #source-settings="{record}"><Source v-if="!context.readonly && type==='properties' && record.expands.source==='rule'" v-model:value="record.expands" :is-product="!!record.expands.isProduct" :target="context.target" :record="record" inline hide-select :disabled="!!record.expands.isProduct" /></template>
      <template #actions="{record}">
        <OtherSetting v-model:value="record.expands" :type="['functions','events'].includes(type)?'object':record.valueType?.type" :id="record.id" :name="record.name" :metadata-type="type" :is-product="record.expands?.isProduct" :target="target" :record="record" :readonly="context.readonly" :key-property-readonly="record.expands?.isProduct && target==='device'" :disabled="!context.readonly && (!authorized || record.expands?.isProduct && !['int','long','float','double'].includes(record.valueType?.type))" />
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
const { dataSource, editor, loading, saveError, context, columns, authorized, save, importMetadata, jumpProduct } =
  useModelEditor(props)
</script>
<style scoped>
.metadata-base { min-width:0; }
.metadata-save-error { margin-bottom:12px; }
</style>
