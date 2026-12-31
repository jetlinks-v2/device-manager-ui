<template>
  <a-select
    :value="host"
    :options="options"
    :placeholder="$t('Detail.LocalAddressSelect.884081-0')"
    allow-clear
    show-search
    :disabled="shareCluster || disabled"
    @change="changeHost"
  />
</template>

<script lang="ts" setup>
import { onBeforeUnmount, ref, watch } from 'vue'
import { cloneDeep } from 'lodash-es'
import { storeToRefs } from 'pinia'
import { resourceClustersById } from '../../../../api/link/type'
import { useTypeStore } from '../../../../store/type'

defineOptions({ name: 'LocalAddressSelect' })

const _typeStore = useTypeStore()
const { resourcesClusters } = storeToRefs(_typeStore)

const props = defineProps({
  value: {
    type: String,
    default: undefined,
  },
  shareCluster: {
    type: Boolean,
    default: true,
  },
  disabled: {
    type: Boolean,
    default: false,
  },
  serverId: {
    type: String,
    default: undefined,
  },
  clusterTagFilter: {
    type: Array as () => Array<Record<string, any>>,
    default: () => [],
  },
  clusters: {
    type: Array as () => Array<Record<string, any>>,
    default: () => [],
  },
})

const emit = defineEmits<{
  (e: 'update:value', value: string | undefined): void
  (e: 'change', value: string | undefined): void
  (e: 'valueChange', value: string | undefined): void
}>()

const host = ref<string | undefined>(props.value)
const options = ref<Array<{ label: string; value: string }>>([])

let requestGeneration = 0
let controller: AbortController | undefined

const resolveMatchedServerId = (): string | undefined => {
  if (!Array.isArray(props.clusters) || !Array.isArray(props.clusterTagFilter)) {
    return props.serverId
  }
  const matched = props.clusters.find((item) => {
    const tags = item?.tags
    if (!tags || typeof tags !== 'object') return false
    return props.clusterTagFilter.some(
      (tag) => tag?.column && tags[tag.column] === tag.value,
    )
  })
  return matched?.id || props.serverId
}

const buildHostOptions = (list: any[] | undefined) => {
  const checked = Array.isArray(list) ? list[0] : undefined
  if (!checked?.host) return []
  return [{ value: checked.host, label: checked.host }]
}

const getResourcesClustersById = async (id: string) => {
  const cached = resourcesClusters.value?.[id]
  if (cached) {
    options.value = buildHostOptions(cached)
    emit('valueChange', props.value)
    return
  }

  const currentGen = ++requestGeneration
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller

  try {
    const resp: any = await resourceClustersById(id, { signal })
    if (currentGen !== requestGeneration || signal.aborted) return
    if (resp?.status === 200 || resp?.success) {
      options.value = buildHostOptions(resp.result)
      const nextResources = cloneDeep(resourcesClusters.value || {})
      nextResources[id] = resp.result
      _typeStore.setResourcesClusters(nextResources)
      emit('valueChange', props.value)
    } else {
      options.value = []
    }
  } catch {
    if (currentGen === requestGeneration && !signal.aborted) {
      options.value = []
    }
  }
}

watch(
  () => props.value,
  (val) => {
    host.value = val
    emit('valueChange', val)
  },
  { immediate: true },
)

watch(
  () => [props.shareCluster, props.serverId, props.clusterTagFilter, props.clusters],
  () => {
    const matchedId = resolveMatchedServerId()
    if (matchedId) {
      void getResourcesClustersById(matchedId)
    } else {
      options.value = []
    }
  },
  { deep: true, immediate: true },
)

const changeHost = (nextValue: string | undefined) => {
  host.value = nextValue
  emit('update:value', nextValue)
  emit('change', nextValue)
}

onBeforeUnmount(() => {
  requestGeneration++
  controller?.abort()
})
</script>
