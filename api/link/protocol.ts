import { request } from '@jetlinks-web/core'

type RequestConfig = Record<string, any>

/**
 * 当前环境支持的协议注册方式（jar / local / marketplace 等），用于前端过滤类型选项。
 * 返回结构：result 为字符串数组，如 ["jar","local","marketplace"]
 */
export const getProtocolProviders = (config?: RequestConfig) =>
    request.get(`/protocol/providers`, undefined, config);

export const save = (data: Record<string, any>) => request.post(`/protocol`, data);

/** 更新协议：PUT /protocol/{id}，请求体需包含 id 及待更新字段 */
export const update = (id: string, data: Record<string, any>) =>
    request.put(`/protocol/${encodeURIComponent(id)}`, data);

/** 查询协议详情：GET /protocol/{id} */
export const detail = (id: string, config?: RequestConfig) =>
    request.get(`/protocol/${encodeURIComponent(id)}`, undefined, config);

export const list = (data: Record<string, any>, config?: RequestConfig) =>
    request.post(`/protocol/_query`, data, config);

export const remove = (id: string) =>
    request.remove(`/protocol/${encodeURIComponent(id)}`);

export const querySystemApi = (data: Record<string, any>, config?: RequestConfig) =>
    request.post(`/system/config/scopes`, data, config);

/**
 * POST /marketplace/capabilities/{type}/{capId}/installed
 * body: 资源 id 列表（可为空数组）
 */
export const listInstalledMarketplaceResources = (
    type: string,
    capId: string,
    resourceIds: string[],
    config?: RequestConfig,
) =>
    request.post(
        `/marketplace/capabilities/${encodeURIComponent(type)}/${encodeURIComponent(capId)}/installed`,
        resourceIds,
        config,
    );
