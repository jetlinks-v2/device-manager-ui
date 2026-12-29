<template>
  <section class="thing-model-view" :aria-label="$t('IotStandardModel.thingModel.aria')">
    <header v-if="displayTitle || description" class="thing-model-view__head">
      <div>
        <h3 v-if="displayTitle">{{ displayTitle }}</h3>
        <p v-if="description">{{ description }}</p>
      </div>
    </header>

    <a-tabs v-model:active-key="activeKind" class="thing-model-tabs">
      <a-tab-pane v-for="option in kindOptions" :key="option.key">
        <template #tab>
          <span class="thing-model-tabs__item">
            <AIcon v-if="showTabIcons" :type="option.icon || 'AppstoreOutlined'" aria-hidden="true" />
            {{ option.label }}
            <span class="thing-model-tabs__count">{{ option.count }}</span>
          </span>
        </template>
      </a-tab-pane>
    </a-tabs>

    <div v-if="activeRows.length" class="thing-model-list">
      <article v-for="row in activeRows" :key="row.id" class="thing-model-item">
        <div class="thing-model-item__head">
          <div>
            <strong>{{ row.name }}</strong>
            <p>{{ row.identifier }}</p>
          </div>
          <div class="thing-model-item__badges">
            <span v-for="badge in row.badges" :key="badge" class="thing-model-badge">{{ badge }}</span>
          </div>
        </div>

        <p class="thing-model-item__desc">{{ row.description || $t('IotStandardModel.common.noDescription') }}</p>

        <dl class="thing-model-item__meta">
          <div v-for="meta in row.meta" :key="meta.label">
            <dt>{{ meta.label }}</dt>
            <dd>{{ meta.value }}</dd>
          </div>
        </dl>

        <div v-if="row.extraItems.length" class="thing-model-item__extra">
          <strong>{{ $t('IotStandardModel.thingModel.extraConfig') }}</strong>
          <ul>
            <li v-for="item in row.extraItems" :key="item.identifier">
              <span>{{ item.name }}</span>
              <em>{{ item.identifier }}</em>
              <strong>{{ item.dataType }}</strong>
            </li>
          </ul>
        </div>
      </article>
    </div>

    <CloudEmpty v-else class="thing-model-empty" :description="$t('IotStandardModel.thingModel.empty', { kind: activeKindLabel })" />
  </section>
</template>

<script setup lang="ts">

import { useStandardThingModelView, StandardThingModelViewProps } from './useStandardThingModelView'
const props = withDefaults(defineProps<StandardThingModelViewProps>(), {
  description: '',
  defaultKind: 'properties',
  showTabIcons: true,
})

const { $t, activeKind, kindOptions, displayTitle, activeKindLabel, activeRows } = useStandardThingModelView(props)

</script>

<style scoped src="./StandardThingModelView.css"></style>
