<template>
  <div class="network-endpoints-cell">
    <template v-if="summary.primary">
      <span v-if="summary.primary.prefix" class="network-endpoints-cell__badge">
        {{ summary.primary.prefix }}
      </span>
      <a-tooltip :title="summary.primary.address">
        <span class="network-endpoints-cell__address">{{ summary.primary.address }}</span>
      </a-tooltip>

      <a-popover
        v-if="summary.extraCount > 0"
        :trigger="['hover', 'focus', 'click']"
        placement="bottomLeft"
        overlay-class-name="network-endpoints-popover"
      >
        <template #content>
          <div class="network-endpoints-popover__inner">
            <div class="network-endpoints-popover__head">
              <div class="network-endpoints-popover__title">
                <span>{{ $t('Type.network.allEndpoints') }}</span>
                <span class="network-endpoints-popover__count">
                  ({{ $t('Type.network.nodesCount', [summary.all.length]) }})
                </span>
              </div>
              <a-button
                type="link"
                size="small"
                class="network-endpoints-popover__copy-all"
                @click.stop="handleCopyAll"
              >
                {{ $t('Type.network.copyAll') }}
              </a-button>
            </div>
            <div class="network-endpoints-popover__list">
              <div
                v-for="(entry, index) in summary.all"
                :key="`${entry.nodeLabel}-${entry.address}-${index}`"
                class="network-endpoints-popover__row"
              >
                <div class="network-endpoints-popover__info">
                  <div class="network-endpoints-popover__meta">
                    <span v-if="entry.prefix" class="network-endpoints-cell__badge">
                      {{ entry.prefix }}
                    </span>
                    <span v-if="entry.secure" class="network-endpoints-cell__badge is-tls">
                      TLS
                    </span>
                    <span class="network-endpoints-popover__node" :title="entry.nodeLabel">
                      {{ entry.nodeLabel }}
                    </span>
                  </div>
                  <div class="network-endpoints-popover__addr">{{ entry.address }}</div>
                </div>
                <a-tooltip :title="$t('Type.network.copyEndpoint')">
                  <button
                    type="button"
                    class="network-endpoints-popover__copy"
                    :aria-label="$t('Type.network.copyEndpoint')"
                    @click.stop="emit('copy', entry.address)"
                  >
                    <AIcon type="CopyOutlined" />
                  </button>
                </a-tooltip>
              </div>
            </div>
          </div>
        </template>
        <button
          type="button"
          class="network-endpoints-cell__more"
          :aria-label="$t('Type.network.viewAllEndpoints')"
          @click.stop
        >
          +{{ summary.extraCount }}
        </button>
      </a-popover>

      <a-tooltip :title="$t('Type.network.copyEndpoint')">
        <button
          type="button"
          class="network-endpoints-cell__copy"
          :aria-label="$t('Type.network.copyEndpoint')"
          @click.stop="emit('copy', summary.primary.address)"
        >
          <AIcon type="CopyOutlined" />
        </button>
      </a-tooltip>
    </template>
    <span v-else class="network-endpoints-cell__empty">—</span>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { NetworkEndpointSummary } from '../networkPresentation'

defineOptions({ name: 'NetworkEndpointsCell' })

const props = defineProps<{
  summary: NetworkEndpointSummary
}>()

const emit = defineEmits<{
  (e: 'copy', address: string): void
  (e: 'copy-all', addresses: string[]): void
}>()

const { t: $t } = useI18n()

const handleCopyAll = () => {
  const addresses = props.summary.all.map((entry) => entry.address).filter(Boolean)
  if (addresses.length) {
    emit('copy-all', addresses)
  }
}
</script>

<style scoped lang="less">
.network-endpoints-cell {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-width: 0;
}

.network-endpoints-cell__badge {
  display: inline-flex;
  align-items: center;
  flex: none;
  padding: 0 var(--space-2);
  border-radius: var(--r-2);
  background: var(--bg-control);
  color: var(--text-color-secondary);
  font-size: var(--fs-12);
  font-weight: 500;
  line-height: 1.5;
  white-space: nowrap;

  &.is-tls {
    background: var(--success-bg);
    color: var(--success);
  }
}

.network-endpoints-cell__address {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  font-variant-numeric: tabular-nums;
  color: var(--text-color);
}

.network-endpoints-cell__more {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  height: 22px;
  padding: 0 var(--space-2);
  border: 1px solid transparent;
  border-radius: var(--r-2);
  background: var(--bg-control);
  color: var(--text-color-secondary);
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out),
    border-color var(--duration-fast) var(--ease-out);

  &:hover,
  &:focus-visible {
    background: var(--color-link-soft);
    color: var(--color-link-hover);
    border-color: var(--color-link-border);
  }
}

.network-endpoints-cell__copy {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--r-2);
  background: transparent;
  color: var(--text-color-muted);
  cursor: pointer;
  opacity: 0;
  transition:
    opacity var(--duration-fast) var(--ease-out),
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);

  &:hover,
  &:focus-visible {
    opacity: 1;
    background: var(--color-link-soft);
    color: var(--color-link-hover);
  }
}

.network-endpoints-cell:hover .network-endpoints-cell__copy,
.network-endpoints-cell:focus-within .network-endpoints-cell__copy {
  opacity: 1;
}

.network-endpoints-cell__empty {
  color: var(--text-color-disabled);
}

.network-endpoints-popover__inner {
  width: min(360px, calc(100vw - 48px));
}

.network-endpoints-popover__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-bottom: var(--space-2);
  border-bottom: 1px solid var(--line);
}

.network-endpoints-popover__title {
  display: inline-flex;
  align-items: center;
  gap: var(--space-1);
  font-size: var(--fs-13);
  font-weight: 600;
  color: var(--text-color);
}

.network-endpoints-popover__count {
  font-size: var(--fs-12);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--text-color-muted);
}

.network-endpoints-popover__copy-all {
  padding: 0 var(--space-1);
  height: auto;
  font-size: var(--fs-12);
}

.network-endpoints-popover__list {
  max-height: 240px;
  margin-top: var(--space-2);
  overflow-y: auto;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.network-endpoints-popover__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding: var(--space-2);
  border-radius: var(--r-4);
  transition: background-color var(--duration-fast) var(--ease-out);

  &:hover {
    background: var(--bg-hover);
  }
}

.network-endpoints-popover__info {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
}

.network-endpoints-popover__meta {
  display: flex;
  align-items: center;
  gap: var(--space-1);
  flex-wrap: wrap;
}

.network-endpoints-popover__node {
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  color: var(--text-color-muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.network-endpoints-popover__addr {
  font-family: var(--font-mono);
  font-size: var(--fs-12);
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  color: var(--text-color);
  word-break: break-all;
}

.network-endpoints-popover__copy {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  width: 28px;
  height: 28px;
  padding: 0;
  border: 0;
  border-radius: var(--r-3);
  background: transparent;
  color: var(--text-color-muted);
  cursor: pointer;
  transition:
    background-color var(--duration-fast) var(--ease-out),
    color var(--duration-fast) var(--ease-out);

  &:hover,
  &:focus-visible {
    background: var(--color-link-soft);
    color: var(--color-link-hover);
  }
}
</style>
