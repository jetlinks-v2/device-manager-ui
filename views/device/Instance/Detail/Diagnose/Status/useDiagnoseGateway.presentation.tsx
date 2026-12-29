/** @jsxImportSource vue */
import DiagnosticHint from './DiagnosticHint'
import { Button } from 'ant-design-vue'
import PermissionButton from '@jetlinks-web-core/components/PermissionButton'
import i18n from '@jetlinks-web-core/locales'

export function renderGatewayConfigurationWarning({
  inspectConfiguration,
  confirmConfiguration,
}: {
  inspectConfiguration: () => unknown
  confirmConfiguration: () => unknown
}) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-16')}
          <Button type="link" style={{ padding: 0 }} onClick={inspectConfiguration}>
            {i18n.global.t('Status.index.565893-17')}
          </Button>
          {i18n.global.t('Status.index.565893-18')}
          <PermissionButton
            type="link"
            style={{ padding: 0 }}
            popConfirm={{
              title: i18n.global.t('Status.index.565893-19'),
              onConfirm: confirmConfiguration,
            }}
          >
            {i18n.global.t('Status.index.565893-20')}
          </PermissionButton>
        </span>
      </DiagnosticHint>
    </div>
  )
}
export function renderInactiveGateway({ activateGateway }: { activateGateway: () => unknown }) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-21')}
          <PermissionButton
            hasPermission="link/AccessConfig:action"
            type="link"
            style={{ padding: 0 }}
            popConfirm={{
              title: i18n.global.t('Status.index.565893-5'),
              onConfirm: activateGateway,
            }}
          >
            {i18n.global.t('Status.index.565893-7')}
          </PermissionButton>
        </span>
      </DiagnosticHint>
    </div>
  )
}
export function renderCachedGatewayConfigurationWarning({
  inspectConfiguration,
  confirmConfiguration,
}: {
  inspectConfiguration: () => unknown
  confirmConfiguration: () => unknown
}) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-16')}
          <Button type="link" style={{ padding: 0 }} onClick={inspectConfiguration}>
            {i18n.global.t('Status.index.565893-17')}
          </Button>
          {i18n.global.t('Status.index.565893-18')}
          <PermissionButton
            type="link"
            style={{ padding: 0 }}
            popConfirm={{
              title: i18n.global.t('Status.index.565893-20'),
              onConfirm: confirmConfiguration,
            }}
          >
            {i18n.global.t('Status.index.565893-20')}
          </PermissionButton>
        </span>
      </DiagnosticHint>
    </div>
  )
}
export function renderInactiveCachedGateway({ activateGateway }: { activateGateway: () => unknown }) {
  return (
    <div>
      <DiagnosticHint>
        <span>
          {i18n.global.t('Status.index.565893-21')}
          <PermissionButton
            hasPermission="link/AccessConfig:action"
            type="link"
            style={{ padding: 0 }}
            popConfirm={{
              title: i18n.global.t('Status.index.565893-5'),
              onConfirm: activateGateway,
            }}
          >
            {i18n.global.t('Status.index.565893-7')}
          </PermissionButton>
        </span>
      </DiagnosticHint>
    </div>
  )
}
