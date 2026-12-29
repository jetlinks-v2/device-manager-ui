<template>
  <a-modal
    :open="visible"
    :mask-closable="false"
    width="min(720px, calc(100vw - 48px))"
    destroy-on-close
    :body-style="{ maxHeight: 'calc(100dvh - 11rem)', overflowY: 'auto', overscrollBehavior: 'contain' }"
    :confirm-loading="loading"
    :ok-button-props="{ disabled: !canSubmit }"
    :closable="!loading"
    :cancel-button-props="{ disabled: loading }"
    @ok="confirm"
    @cancel="!loading && emit('update:visible', false)"
  >
    <template #title>
      <div class="dialog-title">
        <span class="dialog-icon"><AIcon :type="draft.id ? 'EditOutlined' : 'PlusOutlined'" /></span>
        {{ $t(draft.id ? 'components.EditDialog.375810-14' : 'components.EditDialog.375810-15') }}
      </div>
    </template>
    <a-alert v-if="typesError" type="error" show-icon :message="$t('Relationship.typesFailed')">
      <template #action>
        <a-button size="small" @click="emit('retryTypes')">{{ $t('Relationship.retry') }}</a-button>
      </template>
    </a-alert>
    <a-alert v-if="saveError" type="error" show-icon :message="saveError" />
    <a-form ref="formRef" :model="draft" :disabled="loading" layout="vertical">
      <a-form-item
        name="relation"
        :label="$t('components.EditDialog.375810-0')"
        :rules="[
          { required: true, message: $t('components.EditDialog.375810-1') },
          { max: 64, message: $t('components.EditDialog.375810-2') },
          { validator: checkRelation, trigger: 'change' },
        ]"
      >
        <a-input
          v-model:value="draft.relation"
          :placeholder="$t('components.EditDialog.375810-1')"
          :disabled="!!draft.id || loading"
        />
      </a-form-item>

      <a-row :gutter="24">
        <a-col :span="12">
          <a-form-item
            name="objectType"
            :label="$t('components.EditDialog.375810-3')"
            :rules="[{ required: true, message: $t('components.EditDialog.375810-4') }]"
          >
            <a-select
              :loading="typesLoading"
              v-model:value="draft.objectType"
              :disabled="!!draft.id || loading"
              @change="draft.targetType = undefined"
              :placeholder="$t('components.EditDialog.375810-4')"
            >
              <a-select-option
                v-for="item in relationTypes"
                :value="item.id"
                :key="item.id"
              >
                {{ item.i18nName || item.name }}
              </a-select-option>
            </a-select>
          </a-form-item>
        </a-col>
        <a-col :span="12">
          <a-form-item
            name="targetType"
            :label="$t('components.EditDialog.375810-5')"
            :rules="[{ required: true, message: $t('components.EditDialog.375810-6') }]"
          >
            <a-select
              :loading="typesLoading"
              v-model:value="draft.targetType"
              :disabled="!!draft.id || loading"
              @change="validateIdentifier"
              :placeholder="$t('components.EditDialog.375810-6')"
            >
              <a-select-option
                v-for="item in beRelationTypes"
                :value="item.id"
                :key="item.id"
              >
                {{ item.i18nName || item.name }}
              </a-select-option>
            </a-select>
          </a-form-item>
        </a-col>
      </a-row>
      <a-form-item
        :label="$t('components.EditDialog.375810-7')"
        name="name"
        :rules="[
          { required: true, message: $t('components.EditDialog.375810-8') },
          { max: 64, message: $t('components.EditDialog.375810-2') },
          { validator: validateName, trigger: 'blur' }
        ]"
      >
        <a-input
          v-model:value="draft.name"
          :placeholder="$t('components.EditDialog.375810-8')"
        />
        <span class="example">{{ $t('components.EditDialog.375810-9') }}</span>
      </a-form-item>

      <a-form-item
        :label="$t('components.EditDialog.375810-10')"
        name="reverseName"
        :rules="[
          { required: true, message: $t('components.EditDialog.375810-8') },
          { max: 64, message: $t('components.EditDialog.375810-2') },
          { validator: validateName, trigger: 'blur' }
        ]"
      >
        <a-input
          v-model:value="draft.reverseName"
          :placeholder="$t('components.EditDialog.375810-8')"
        />
        <span class="example">{{ $t('components.EditDialog.375810-11') }}</span>
      </a-form-item>
      <a-form-item name="description" :label="$t('components.EditDialog.375810-12')">
        <a-textarea
          v-model:value="draft.description"
          :placeholder="$t('components.EditDialog.375810-13')"
          show-count
          :maxlength="200"
        />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
import { computed, onDeactivated, onScopeDispose, reactive, ref } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { useI18n } from 'vue-i18n'
import { usePermission } from '@jetlinks-web-core/hooks'
import { onlyMessage } from '@jetlinks-web-core/utils'
import { addRelation_api, editRelation_api, validateField } from '@device-manager-ui/api/system/relationship'
import type { RelationDraft } from '../typing'
import type { RelationType } from '../hooks/useRelationTypes'

defineOptions({ name: 'RelationshipEditDialog' })

const { t: $t } = useI18n()
const emit = defineEmits<{ refresh: []; 'update:visible': [visible: boolean]; retryTypes: [] }>()
const props = defineProps<{
  visible: boolean
  data: RelationDraft
  relationTypes: RelationType[]
  beRelationTypes: RelationType[]
  typesLoading: boolean
  typesError: boolean
}>()

const draft = reactive({ ...props.data })
const formRef = ref<FormInstance>()
const loading = ref(false)
const saveError = ref('')
const { hasPerm } = usePermission(draft.id ? 'system/Relationship:update' : 'system/Relationship:add')
const canSubmit = computed(() => hasPerm.value && !props.typesLoading && !props.typesError)
let active = true
onScopeDispose(() => { active = false })
onDeactivated(() => {
  active = false
  emit('update:visible', false)
})

async function checkUnique() {
  const { relation, objectType, targetType } = draft
  if (draft.id || !relation || !objectType || !targetType) return
  const fallback = $t('Relationship.validationFailed')
  try {
    const res = await validateField({ relation, objectType, targetType })
    if (!res?.success || res.status !== 200) return Promise.reject(res?.message || fallback)
    if (!res.result?.passed) return Promise.reject(res.result?.reason || fallback)
  } catch {
    return Promise.reject(fallback)
  }
}

async function checkRelation(_rule: Rule, value?: string) {
  if (!value) return
  if (!/^[0-9a-zA-Z_-]+$/.test(value)) throw new Error($t('components.EditDialog.375810-17'))
  return checkUnique()
}

function validateIdentifier() {
  if (draft.relation) void formRef.value?.validateFields(['relation']).catch(() => undefined)
}

async function validateName(_rule: Rule, value?: string) {
  if (value && draft.reverseName === draft.name) throw new Error($t('components.EditDialog.375810-18'))
}

async function confirm() {
  if (!active || loading.value || !canSubmit.value || !formRef.value) return
  loading.value = true
  saveError.value = ''
  try {
    const values = await formRef.value.validate().catch(() => undefined)
    if (!values || !active || !props.visible || !canSubmit.value) return
    const { id, relation, name, reverseName, description, objectType, targetType } = draft
    const save = id ? editRelation_api : addRelation_api
    const res = await save({
      id, relation, name, reverseName, description, objectType, targetType,
      objectTypeName: props.relationTypes.find(item => item.id === objectType)?.name ?? draft.objectTypeName,
      targetTypeName: props.beRelationTypes.find(item => item.id === targetType)?.name ?? draft.targetTypeName,
    })
    if (!active) return
    if (!res?.success || res.status !== 200) {
      saveError.value = res?.message || $t('Relationship.saveFailed')
      return
    }
    onlyMessage($t('components.EditDialog.375810-16'))
    emit('refresh')
    emit('update:visible', false)
  } catch {
    if (active) saveError.value = $t('Relationship.saveFailed')
  } finally {
    loading.value = false
  }
}
</script>

<style scoped lang="less">
.dialog-title {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}

.dialog-icon {
  display: grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: var(--r-2);
  background: var(--primary-color-1);
  color: var(--primary-color);
}

.example {
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
}
</style>
