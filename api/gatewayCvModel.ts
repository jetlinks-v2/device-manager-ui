import { request } from '@jetlinks-web/core'

interface GatewayModelCommand {
  thingType: string
  thingId: string
  requestId: string
  commandId: string
  params: Record<string, unknown>
}

const edgeProxyPath = (gatewayId: string) => `/edge/device/${encodeURIComponent(gatewayId)}/_`
const modelUpgradePath = (gatewayId: string, modelId: string) =>
  `/ai/edge/gateway/${encodeURIComponent(gatewayId)}/model/${encodeURIComponent(modelId)}`

/** 运行时视觉模型请求保留当前项目上下文与边端代理，不额外获取运营端凭据。 */
export const gatewayCvModelApi = {
  queryModels: (gatewayId: string, data: Record<string, unknown>): Promise<unknown> =>
    request.post(`${edgeProxyPath(gatewayId)}/ai/model/detail/_query`, data),
  updateModelState: (gatewayId: string, modelId: string, action: 'enable' | 'disable'): Promise<unknown> =>
    request.post(`${edgeProxyPath(gatewayId)}/ai/model/${encodeURIComponent(modelId)}/${action}`, {}, { timeout: 120_000 }),
  checkModelUpgrade: (gatewayId: string, modelId: string): Promise<unknown> =>
    request.post(`${modelUpgradePath(gatewayId, modelId)}/_check-upgrade`, {}, { timeout: 120_000 }),
  upgradeModel: (gatewayId: string, modelId: string): Promise<unknown> =>
    request.post(`${modelUpgradePath(gatewayId, modelId)}/_upgrade`, {}, { timeout: 120_000 }),
  executeModelCommands: (commands: GatewayModelCommand[], stream: boolean): Promise<unknown> =>
    request.post(`/edge/command/_batch?stream=${stream}`, commands),
  queryModelTasks: (gatewayId: string, data: Record<string, unknown>): Promise<unknown> =>
    request.post(`${edgeProxyPath(gatewayId)}/ai/task/detail/_query/no-paging`, data),
}
