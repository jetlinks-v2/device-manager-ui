<template><DocumentWorkspace v-if="target.id" :key="target.id" :target="target" :read-only="readOnly" /></template>
<script setup lang="ts">
import { computed } from 'vue'
import { isProjectRuntime } from '@jetlinks-web-core/utils/project-runtime'
import { isPrivateDeployment } from '@jetlinks-web-core/utils/deployment'
import { useProductStore } from '@device-manager-ui/store/product'
import type { DocumentTarget } from '@device-manager-ui/api/deviceDocuments'
import DocumentWorkspace from '../../../Instance/Detail/DeviceDocument/DocumentWorkspace.vue'
defineOptions({ inheritAttrs: false })
const product = useProductStore()
const readOnly = computed(() => isProjectRuntime() && !isPrivateDeployment())
const target = computed<DocumentTarget>(() => ({ kind: 'product', id: product.current.id }))
</script>
