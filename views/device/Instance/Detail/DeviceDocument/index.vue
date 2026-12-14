<template><DocumentWorkspace v-if="target.id" :key="target.id" :target="target" /></template>
<script setup lang="ts">
import { computed } from 'vue'
import { useInstanceStore } from '@device-manager-ui/store/instance'
import type { DocumentTarget } from '@device-manager-ui/api/deviceDocuments'
import DocumentWorkspace from './DocumentWorkspace.vue'
const instance = useInstanceStore()
const target = computed<DocumentTarget>(() => ({ kind: 'instance', id: instance.current.id, productId: instance.current.productId }))
</script>
