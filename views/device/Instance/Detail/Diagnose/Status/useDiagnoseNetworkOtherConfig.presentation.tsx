/** @jsxImportSource vue */
import { unref } from 'vue'
import { Badge, Button } from 'ant-design-vue'
import { urlMap } from './util'
import { map } from 'lodash-es'
import i18n from '@jetlinks-web-core/locales'
import type { Ref } from 'vue'
import type { DiagnosticGateway } from './diagnostic.types'
export function renderOfflineAdvice({}: {}) {
  return <Badge status="default" text={i18n.global.t('Status.index.565893-55')} />
}
export function renderNetworkAddresses({ gateway }: { gateway: Readonly<Ref<DiagnosticGateway>> }) {
  return (
    <Badge
      status="default"
      style={{ wordBreak: 'break-all' }}
      text={
        (unref(gateway)?.channelInfo?.addresses || []).length > 1 ? (
          <>
            {i18n.global.t('Status.index.565893-56')}
            <div class="serverItem">
              {(unref(gateway)?.channelInfo?.addresses || []).map((i: { health?: number; address?: string }) => (
                <span style={{ marginLeft: 15 }} key={i.address}>
                  <Badge color={i.health === -1 ? 'red' : 'green'} />
                  {i.address}
                </span>
              ))}
            </div>
          </>
        ) : (
          <>
            {i18n.global.t('Status.index.565893-57')}
            {(unref(gateway)?.channelInfo?.addresses || []).map((i: { health?: number; address?: string }) => (
              <span style={{ marginLeft: 15 }} key={i.address}>
                <Badge color={i.health === -1 ? 'red' : 'green'} />
                {i.address}
              </span>
            ))}
          </>
        )
      }
    />
  )
}
export function renderConfiguredProtocolRoutes({
  openAccessConfiguration,
  device,
}: {
  openAccessConfiguration: () => unknown
  device: Readonly<Ref<{ accessProvider?: string }>>
}) {
  return (
    <Badge
      status="default"
      style={{ wordBreak: 'break-all' }}
      text={
        <span>
          {i18n.global.t('Status.index.565893-58')}
          <Button type="link" style={{ padding: 0 }} onClick={openAccessConfiguration}>
            {i18n.global.t('Status.index.565893-59')}
          </Button>
          {i18n.global.t('Status.index.565893-60', [urlMap.get(unref(device)?.accessProvider) || ''])}
        </span>
      }
    />
  )
}
export function renderMissingProtocolRoutes({ device }: { device: Readonly<Ref<{ accessProvider?: string }>> }) {
  return (
    <Badge
      status="default"
      style={{ wordBreak: 'break-all' }}
      text={<span>{i18n.global.t('Status.index.565893-61', [urlMap.get(unref(device)?.accessProvider) || ''])}</span>}
    />
  )
}
export function renderParentMediaAddress({ address }: { address: { health?: number; address?: string } }) {
  return (
    <Badge
      status="default"
      style={{ wordBreak: 'break-all' }}
      text={
        <span>
          {i18n.global.t('Status.index.565893-62', [' '])}
          <span style={{ marginLeft: 15 }}>
            <Badge color={address.health === -1 ? 'red' : 'green'} />
            {address.address}
          </span>
        </span>
      }
    />
  )
}
export function renderMediaAddress({ address }: { address: { health?: number; address?: string } }) {
  return (
    <Badge
      status="default"
      style={{ wordBreak: 'break-all' }}
      text={
        <span>
          {i18n.global.t('Status.index.565893-62', [' '])}
          <span style={{ marginLeft: 15 }}>
            <Badge color={address.health === -1 ? 'red' : 'green'} />
            {address.address}
          </span>
        </span>
      }
    />
  )
}
export function renderCloudConfigurationAdvice({}: {}) {
  return <Badge status="default" style={{ wordBreak: 'break-all' }} text={i18n.global.t('Status.index.565893-63')} />
}
export function renderCloudRegistrationAdvice({}: {}) {
  return <Badge status="default" text={i18n.global.t('Status.index.565893-64')} />
}
