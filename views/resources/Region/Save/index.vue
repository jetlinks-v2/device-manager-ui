<template>
  <a-modal
    :maskClosable="false"
    :width="650"
    :open="true"
    :title="mode === 'edit' ? $t('Save.index.968210-0') : $t('Save.index.968210-1')"
    :confirmLoading="loading"
    @ok="handleSave"
    @cancel="() => { handleCancel() }"
  >
    <div style="margin-top: 0.625rem">
      <a-form :layout="'vertical'" ref="formRef" :model="modelRef">
        <a-form-item name="parentId" :label="$t('Save.index.968210-2')">
          <a-tree-select
            showSearch
            allowClear
            v-model:value="modelRef.parentId"
            :loadData="onLoadData"
            :placeholder="$t('Save.index.968210-3')"
            :tree-data="areaList"
            :field-names="{
              children: 'children',
              label: 'title',
              value: 'id',
            }"
            tree-node-filter-prop="title"
            @change="treeSelect"
          />
        </a-form-item>
        <a-form-item :label="$t('Save.index.968210-4')">
          <RadioButton
            v-model:value="modelRef.properties.type"
            :options="[
              {
                label: $t('Save.index.968210-5'),
                value: 'builtin'
              },
              {
                label: $t('Save.index.968210-6'),
                value: 'custom'
              },
            ]"
            @select="typeChange"
          />
        </a-form-item>
        <template v-if="modelRef.properties.type === 'builtin'">
          <a-form-item name="code" :rules="[{ required: true, message: $t('Region.builtin.select') }]">
            <BuildIn
              v-model:value="modelRef.code"
              v-model:name="modelRef.name"
              @update:catalogLevel="modelRef.properties.catalogLevel = $event"
              v-model:sync="modelRef.properties.sync"
              v-model:syncAll="modelRef.properties.syncAll"
              :areaTree="areaTree" :loading="builtin.builtinLoading.value" :failed="builtin.builtinFailed.value"
              :initializing="builtin.builtinInitializing.value" @retry="builtin.loadBuiltin" @initialize="builtin.initializeBuiltin"
            />
          </a-form-item>
        </template>
        <a-form-item
            :label="$t('Save.index.968210-7')"
            name="name"
            required
            :rules="[
              {
                required: true,
                message: $t('Save.index.968210-8'),
              },
              {
                max: 64,
                message: $t('Save.index.968210-9'),
              },
              // {
              //   validator: vailName,
              //   trigger: 'blur',
              // },
            ]"
          >
            <I18nTextField
              v-model:value="modelRef.name" v-model:i18n-messages="modelRef.i18nMessages"
              field="name" :label="$t('Save.index.968210-7')" :i18n-max-length="64"
              :placeholder="$t('Save.index.968210-8')"
            />
          </a-form-item>
        <template v-if="modelRef.properties.type === 'custom'">
          <a-form-item
            :label="$t('Save.index.968210-10')"
            name="code"
            required
            :rules="[
              {
                required: true,
                message: $t('Save.index.968210-11'),
              },
                // {
                //     validator: vailCode,
                //     trigger: 'blur',
                // },
            ]"
          >
            <a-input
              v-model:value="modelRef.code"
              style="width: 100%"
              :placeholder="$t('Save.index.968210-11')"
            />
          </a-form-item>
          <a-form-item
            :label="$t('Save.index.968210-12')"
          >
            <RadioButton
              v-model:value="modelRef.properties.partition"
              :options="[
              {
                label: $t('Save.index.968210-13'),
                value: 'none'
              },
              {
                label: $t('Save.index.968210-14'),
                value: 'manual'
              },
              {
                label: 'GeoJson',
                value: 'geoJson'
              },
            ]"
              @select="typeChange"
            />
          </a-form-item>
          <div v-if="modelRef.properties.partition === 'manual'">
            <a-button v-if="!modelRef.geoJson" type="link" style="padding: 0" @click="showEditMap(false)">{{ $t('Save.index.968210-15') }}</a-button>
            <template v-else>
              <a-space>
                <span>{{ $t('Save.index.968210-16') }}</span>
                <a-button type="link" style="padding: 0" @click="showEditMap(true)">{{ $t('Save.index.968210-17') }}</a-button>
              </a-space>
            </template>
          </div>
          <div v-else-if="modelRef.properties.partition === 'geoJson'">
            <a-button v-if="!modelRef.geoJson" type="link" style="padding: 0" @click="geoJsonVisible = true">{{ $t('Save.index.968210-18') }}</a-button>
            <template v-else>
              <a-space>
                <span>{{ $t('Save.index.968210-19') }}</span>
                <a-button type="link" style="padding: 0" @click="geoJsonVisible = true">{{ $t('Save.index.968210-17') }}</a-button>
              </a-space>
            </template>
          </div>
        </template>
        <a-form-item :label="$t('Region.description')" name="description">
          <I18nTextField v-model:value="modelRef.description" v-model:i18n-messages="modelRef.i18nMessages" field="description" :label="$t('Region.description')" textarea :i18n-max-length="255" :maxlength="255" />
        </a-form-item>
        <WeatherLocationField v-if="weatherLocations.available.value"
          v-model:value="modelRef.properties.weatherLocationId" :locations="weatherLocations.locations.value"
          v-model:query="modelRef.properties.weatherQuery" :coordinate-enabled="weatherLocations.available.value"
          :name-lookup-enabled="weatherLocations.nameQueryEnabled.value"
          :loading="weatherLocations.loading.value" :failed="weatherLocations.failed.value" @retry="weatherLocations.load"
        />
      </a-form>

      <GeoJsonModal
        v-if="geoJsonVisible"
        :value="modelRef.geoJson"
        @cancel="geoJsonVisible = false"
        @ok="updateGeoJson"
      />
    </div>
  </a-modal>
</template>

<script lang="ts" setup>
import { I18nTextField } from '@jetlinks-web-core/components'
import type { useArea } from '../hooks'
import BuildIn from './BuildIn.vue';
import RadioButton from '@jetlinks-web-core/components/CardSelect/RadioButton.vue'
import GeoJsonModal from './GeoJsonModal.vue'
import WeatherLocationField from '../weather/WeatherLocationField.vue'
import type { PropType } from 'vue'
import type { TreeSelectProps } from 'ant-design-vue'
import { useRegionSave } from './useRegionSave'
defineOptions({ name: 'RegionSave' })
const props = defineProps({
  data: {
    type: Object,
    default: () => ({}),
  },
  treeData: {
    type: Array,
    default: () => []
  },
  areaTree: {
    type: Array as PropType<NonNullable<TreeSelectProps['treeData']>>,
    default: () => []
  },
  builtin: {
    type: Object as PropType<ReturnType<typeof useArea>>,
    required: true,
  },
  mode: {
    type: String as PropType<'add' | 'edit'>,
    default: 'add',
  },
});
const emit = defineEmits(['close', 'save'])
onMounted(() => { if (!props.areaTree.length) props.builtin.loadBuiltin() })
const { areaList, loading, geoJsonVisible, formRef, modelRef, updateGeoJson, handleCancel, typeChange, showEditMap, onLoadData, treeSelect, handleSave, weatherLocations } = useRegionSave(props, emit)
</script>
