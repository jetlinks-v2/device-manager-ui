<template>
  <a-skeleton v-if="loading || initializing" active :paragraph="{ rows: 1 }" />
  <a-alert v-else-if="!areaTree.length" :type="failed ? 'warning' : 'info'" :message="$t(failed ? 'Region.builtin.failed' : 'Region.builtin.empty')">
    <template #action>
      <a-space>
        <a-button type="link" @click="$emit('retry')">{{ $t('Region.weather.retry') }}</a-button>
        <j-permission-button hasPermission="system/Region:add" @click="$emit('initialize')">{{ $t('Region.builtin.load') }}</j-permission-button>
      </a-space>
    </template>
  </a-alert>
  <a-tree-select v-else
      showSearch
      :placeholder="$t('Region.builtin.select')"
      :tree-data="areaTree"
      :value="_value ? { value: _value, label: name ? `${name} | ${_value}` : _value } : undefined"
      label-in-value
      :field-names="{
            label: 'name',
            value: 'code'
        }"
      tree-node-filter-prop="name"
      @select="onSelect"
  >
    <template #title="{ name, code }">
      <span v-if="code">{{ name }} | {{ code }}</span>
      <span v-else>{{ props.name ? `${props.name} | ${_value}` : _value }}</span>
    </template>
  </a-tree-select>
  <a-form-item-rest>
  <a-space v-if="areaTree.length" size="middle" align="top" style="margin-top: 0.5rem;">
    <a-switch
        v-model:checked="mySync"
        @change="onCheckChange"
    ></a-switch>
    <div>
      <div>
        {{ $t('Save.BuildIn.317807-1') }}
      </div>
      <a-radio-group v-if="mySync" v-model:value="radioValue" size="small" style="margin-top: 0.3125rem;" @change="onRadioChange">
        <a-radio-button :value="false">{{ $t('Save.BuildIn.317807-3') }}</a-radio-button>
        <a-radio-button :value="true">{{ $t('Save.BuildIn.317807-4') }}</a-radio-button>
      </a-radio-group>
    </div>
  </a-space>
  </a-form-item-rest>
</template>

<script lang="ts" setup>
import { ref, watch } from 'vue';
import type { PropType } from 'vue';
import type { TreeSelectProps } from 'ant-design-vue';
import { useI18n } from 'vue-i18n';

const { t: $t } = useI18n();
const props = defineProps({
  loading: Boolean,
  failed: Boolean,
  initializing: Boolean,
  value: {
    type: String,
    default: '',
  },
  name: {
    type: String,
    default: '',
  },
  children: {
    type: Array,
    default: () => [],
  },
  areaTree: {
    type: Array as PropType<NonNullable<TreeSelectProps['treeData']>>,
    default: () => [],
  },
  sync: {
    type: Boolean,
    default: true
  },
  syncAll: {
    type: Boolean,
    default: false,
  }
});

const emits = defineEmits(['update:value', 'update:name', 'update:catalogLevel', 'update:children', 'update:sync', 'update:syncAll', 'retry', 'initialize']);

const features = ref<any>({});
const _value = ref<string>();
const mySync = ref<boolean>(props.sync);
const radioValue = ref<boolean>(props.syncAll);


const findChildren = (data: any, code: string) => {
  let children: any[] = []

  data.some((item: any) => {
    if (item.code === code) {
      children = item.children
      return true
    }

    if (item.children) {
      children = findChildren(item.children, code)
      return !!children.length
    }

    return false
  })

  return children
}

const onCheckChange = (e: any) => {
  emits('update:sync', e)
  if (!e) {
    radioValue.value = false
    emits('update:syncAll', radioValue.value)
  }
};

const onRadioChange = (e: any) => {
  emits('update:syncAll', e.target.value)
};

const getObj = (node: any): any => {
  const _children = (node?.children || []).map((item: any) => {
    return {
      code: item.code,
      name: item.name,
      parentId: item.parentId,
    };
  });
  return {
    code: node.code,
    name: node.name,
    parentId: node.parentId,
    children: _children,
  };
};

const onSelect = (_val: unknown, node: any) => {

  _value.value = node.code;

  emits('update:name', node.name);
  emits('update:catalogLevel', node.level);
  emits('update:value', node.code);
};


watch(
    () => props.value,
    () => {
      if (props.value) {
        _value.value = props.value as string
      } else {
        _value.value = undefined;
      }
    },
    {
      deep: true,
      immediate: true,
    },
);

watch(() => props.sync, () => {
  mySync.value = props.sync
}, { immediate: true})
</script>
