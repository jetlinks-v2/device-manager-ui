import { renderCTWingConfigurationWarning, renderMissingCTWingConfiguration } from './useDiagnoseCTWing.presentation'
import { renderInactiveDevice } from './useDiagnoseDevice.presentation'
import {
  renderMissingDeviceAuthentication,
  renderDeviceAuthenticationWarning,
} from './useDiagnoseDeviceAuthConfig.presentation'
import {
  renderGatewayConfigurationWarning,
  renderInactiveGateway,
  renderCachedGatewayConfigurationWarning,
  renderInactiveCachedGateway,
} from './useDiagnoseGateway.presentation'
import { renderUnhealthyNetwork, renderUnavailableNetwork } from './useDiagnoseNetwork.presentation'
import {
  renderOfflineAdvice,
  renderNetworkAddresses,
  renderConfiguredProtocolRoutes,
  renderMissingProtocolRoutes,
  renderParentMediaAddress,
  renderMediaAddress,
  renderCloudConfigurationAdvice,
  renderCloudRegistrationAdvice,
} from './useDiagnoseNetworkOtherConfig.presentation'
import { renderOneNetConfigurationWarning, renderMissingOneNetConfiguration } from './useDiagnoseOnenet.presentation'
import {
  renderMissingParentDevice,
  renderInactiveParentDevice,
  renderOfflineParentDevice,
} from './useDiagnoseParentDevice.presentation'
import { renderInactiveProduct } from './useDiagnoseProduct.presentation'
import {
  renderMissingProductAuthentication,
  renderProductAuthenticationWarning,
} from './useDiagnoseProductAuthConfig.presentation'
import { renderBoundInactiveParentDevice, renderBoundOfflineParentDevice } from './useDiagnosticRecovery.presentation'
export const diagnosticPresentations = {
  renderCTWingConfigurationWarning,
  renderMissingCTWingConfiguration,
  renderInactiveDevice,
  renderMissingDeviceAuthentication,
  renderDeviceAuthenticationWarning,
  renderGatewayConfigurationWarning,
  renderInactiveGateway,
  renderCachedGatewayConfigurationWarning,
  renderInactiveCachedGateway,
  renderUnhealthyNetwork,
  renderUnavailableNetwork,
  renderOfflineAdvice,
  renderNetworkAddresses,
  renderConfiguredProtocolRoutes,
  renderMissingProtocolRoutes,
  renderParentMediaAddress,
  renderMediaAddress,
  renderCloudConfigurationAdvice,
  renderCloudRegistrationAdvice,
  renderOneNetConfigurationWarning,
  renderMissingOneNetConfiguration,
  renderMissingParentDevice,
  renderInactiveParentDevice,
  renderOfflineParentDevice,
  renderInactiveProduct,
  renderMissingProductAuthentication,
  renderProductAuthenticationWarning,
  renderBoundInactiveParentDevice,
  renderBoundOfflineParentDevice,
}
export type DiagnosticPresentations = typeof diagnosticPresentations
