<template>
  <a-modal
    open centered
    :mask-closable="false"
    width="min(720px, calc(100vw - 48px))"
    destroy-on-close
    :ok-button-props="{ disabled: !ready || !canSave }"
    :title="t(mode === 'edit' ? 'Save.index.968210-0' : 'Save.index.968210-1')"
    :ok-text="t('Region.edit.save')"
    :confirm-loading="loading"
    :body-style="{ maxHeight: 'calc(100dvh - 11rem)', overflowY: 'auto', overscrollBehavior: 'contain' }"
    :closable="!loading"
    :cancel-button-props="{ disabled: loading }"
    @ok="handleSave"
    @cancel="handleCancel"
  >
    <a-skeleton v-if="detailLoading" active />
    <a-alert v-else-if="detailFailed" type="error" show-icon :message="t('Region.layout.detailUnavailable')">
      <template #action>
        <a-button size="small" @click="emit('retry')">{{ t('Region.weather.retry') }}</a-button>
      </template>
    </a-alert>
    <a-form v-else-if="ready" ref="formRef" scroll-to-first-error class="region-form" layout="vertical" :model="modelRef" :disabled="loading || !canSave">
      <a-form-item name="parentId" :label="t('Save.index.968210-2')" class="half">
        <a-tree-select
          show-search allow-clear label-in-value
          :value="parentValue"
          :disabled="loading || parentRestricted"
          :tree-data="parentOpen ? areaList : []"
          tree-node-filter-prop="title"
          :placeholder="t('Region.edit.root')"
          @dropdown-visible-change="parentOpen = $event"
          @change="changeParent"
        />
      </a-form-item>

      <a-form-item v-if="changingSource" class="half" :label="t('Region.edit.source')">
        <a-radio-group :value="modelRef.properties.type" @change="changeSource($event.target.value)">
          <a-radio-button value="builtin">{{ t('Save.index.968210-5') }}</a-radio-button>
          <a-radio-button value="custom">{{ t('Region.edit.custom') }}</a-radio-button>
        </a-radio-group>
      </a-form-item>

      <a-form-item v-if="changingSource && isBuiltin" name="code" :label="t('Region.edit.division')"
        :rules="[{ required: true, message: t('Region.builtin.select') }]">
        <BuildIn v-model:value="modelRef.code" :name="builtinName" :catalog="builtin" @select="selectBuiltin" />
      </a-form-item>
      <a-form-item v-if="changingSource && !isBuiltin" name="code" :label="t('Save.index.968210-10')"
        :rules="[{ required: true, whitespace: true, message: t('Save.index.968210-11') }]">
        <a-input v-model:value="modelRef.code" :maxlength="16" :placeholder="t('Save.index.968210-11')" />
      </a-form-item>

      <a-form-item name="name" :class="{ half: !changingSource }" :label="t('Save.index.968210-7')" :rules="[
        { required: true, whitespace: true, message: t('Save.index.968210-8') },
        { max: 64, message: t('Save.index.968210-9') },
      ]">
        <I18nTextField v-model:value="modelRef.name" :disabled="loading" v-model:i18n-messages="modelRef.i18nMessages"
          field="name" :label="t('Save.index.968210-7')" :i18n-max-length="64" :placeholder="t('Save.index.968210-8')" />
      </a-form-item>

      <div v-if="!changingSource" class="summary">
        <span>{{ t(isBuiltin ? 'Region.edit.division' : 'Region.edit.source') }}</span>
        <span class="summary-value">{{ isBuiltin ? builtinName : t('Region.edit.custom') }} · {{ modelRef.code }}</span>
        <a-button type="link" size="small" @click="changingSource = true">{{ t('Region.edit.change') }}</a-button>
      </div>

      <a-form-item name="fullName" :label="t('Region.edit.fullName')" :tooltip="t('Region.edit.fullNameHelp')">
        <a-input v-model:value="modelRef.fullName" allow-clear :placeholder="t('Region.edit.autoFullName')" />
      </a-form-item>

      <a-form-item v-if="!isBuiltin" :label="t('Save.index.968210-12')">
        <a-space wrap>
          <a-radio-group v-model:value="modelRef.properties.partition">
            <a-radio-button value="none">{{ t('Save.index.968210-13') }}</a-radio-button>
            <a-radio-button value="manual" :disabled="!canDraw" :title="canDraw ? undefined : t('Region.edit.drawUnavailable')">
              {{ t('Region.edit.draw') }}
            </a-radio-button>
            <a-radio-button value="geoJson">GeoJSON</a-radio-button>
          </a-radio-group>
          <a-button v-if="modelRef.properties.partition === 'manual'" type="link" :disabled="!canDraw"
            :title="canDraw ? undefined : t('Region.edit.drawUnavailable')" @click="showEditMap">
            {{ t(modelRef.geoJson ? 'Save.index.968210-17' : 'Region.edit.startDraw') }}
          </a-button>
          <a-button v-if="modelRef.properties.partition === 'geoJson'" type="link" @click="geoJsonVisible = true">
            {{ t(modelRef.geoJson ? 'Save.index.968210-17' : 'Region.edit.enterGeoJson') }}
          </a-button>
        </a-space>
      </a-form-item>

      <a-form-item :label="t('Region.description')" name="description">
        <I18nTextField v-model:value="modelRef.description" :disabled="loading" v-model:i18n-messages="modelRef.i18nMessages"
          field="description" :label="t('Region.description')" textarea :i18n-max-length="255" :maxlength="255" />
      </a-form-item>

      <div v-if="canImport" class="summary">
        <span>{{ t('Region.edit.children') }}</span>
        <a-select v-model:value="scope" class="scope" :aria-label="t('Region.edit.children')">
          <a-select-option value="none">{{ t('Region.edit.none') }}</a-select-option>
          <a-select-option value="direct">{{ t('Region.edit.direct') }}</a-select-option>
          <a-select-option value="all">{{ t('Region.edit.all') }}</a-select-option>
        </a-select>
      </div>
      <span v-if="scope !== 'none'" class="hint">{{ t('Region.edit.importHint') }}</span>

      <template v-if="weatherLocations.available.value || weatherLocations.failed.value">
        <div class="summary">
          <span>{{ t('Region.weather.location') }}</span>
          <span class="summary-value">{{ weatherLocations.failed.value ? t('Region.weather.unavailable') : weatherSummary }}</span>
          <a-button type="link" size="small" :aria-expanded="weatherOpen" @click="weatherOpen = !weatherOpen">
            {{ t(weatherOpen ? 'Region.edit.collapse' : 'Region.edit.configure') }}
          </a-button>
        </div>
        <WeatherLocationField v-show="weatherOpen" v-model:value="modelRef.properties.weatherLocationId"
          v-model:query="modelRef.properties.weatherQuery" :locations="weatherLocations.locations.value"
          :coordinate-enabled="weatherLocations.coordinateQueryEnabled.value"
          :name-lookup-enabled="weatherLocations.nameQueryEnabled.value"
          :loading="weatherLocations.loading.value" :failed="weatherLocations.failed.value" @retry="weatherLocations.load" />
      </template>
      <a-alert v-if="saveError" type="error" :message="saveError" />
    </a-form>
    <GeoJsonModal v-if="geoJsonVisible" :value="modelRef.geoJson" @cancel="geoJsonVisible = false" @ok="updateGeoJson" />
  </a-modal>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSystemStore } from '@jetlinks-web-core/store/system'
import { I18nTextField } from '@jetlinks-web-core/components'
import type { RegionDirectoryRow } from '@device-manager-ui/api/geo/region'
import type { RegionForm, useArea } from '../hooks'
import BuildIn from './BuildIn.vue'
import GeoJsonModal from './GeoJsonModal.vue'
import WeatherLocationField from '../weather/WeatherLocationField.vue'
import { useRegionSave, type DirectoryNode } from './useRegionSave'

defineOptions({ name: 'RegionSave' })
const props = defineProps<{
  data: Partial<RegionForm> & { state?: RegionDirectoryRow['state'] }
  treeData: DirectoryNode[]
  builtin: ReturnType<typeof useArea>
  mode: 'add' | 'edit'
  detailLoading: boolean
  detailFailed: boolean
  canSave: boolean
}>()
const emit = defineEmits<{ (event: 'close' | 'save' | 'retry'): void }>()
const ready = computed(() => !props.detailLoading && !props.detailFailed && (props.mode === 'add' || !!props.data.id))
const { t } = useI18n()
const system = useSystemStore()
const canDraw = computed(() => !!system.systemInfo.amap?.apiKey)
const { areaList, parentOpen, parentRestricted, parentValue, changeParent, loading, saveError, geoJsonVisible, formRef, modelRef,
  updateGeoJson, handleCancel, changeSource, isBuiltin, changingSource, builtinName, scope, selectBuiltin,
  showEditMap, handleSave, weatherLocations, weatherSummary, weatherOpen, canImport } = useRegionSave(props, emit)
</script>

<style scoped lang="less">
.region-form {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
  padding-block: var(--space-3) var(--space-1);
}

.region-form > * {
  grid-column: 1 / -1;
  min-width: 0;
  margin-bottom: 0;
}

.region-form > .half {
  grid-column: span 1;
}

.summary {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}

.summary-value {
  flex: 1;
  min-width: 0;
  text-align: end;
  overflow-wrap: anywhere;
  color: var(--text-color-secondary);
}

.scope {
  margin-inline-start: auto;
  min-width: 45%;
}

.hint {
  font-size: var(--fs-12);
  color: var(--text-color-secondary);
}

@media (max-width: 640px) {
  .region-form > .half {
    grid-column: 1 / -1;
  }
}
</style>
