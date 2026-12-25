import type { ProductItem } from "../views/device/Product/typings";
import { defineStore } from "pinia";
import { detail as queryProductDetail, queryDetailList, getDeviceNumber } from '../api/product'
import { encodeQuery } from "@jetlinks-web-core/utils";

export type ProductDetailLoadResult = 'found' | 'not-found' | 'error'

function isNotFoundReason(reason: unknown): boolean {
  const err = reason as { status?: number; response?: { status?: number } } | null | undefined
  return err?.status === 404 || err?.response?.status === 404
}

export const useProductStore = defineStore({
  id: 'product',
  state: () => ({
    current: {} as ProductItem,
    detail: {} as ProductItem,
    tabActiveKey: 'Info',
    detailRequest: 0,
  }),
  actions: {
    setCurrent(current: ProductItem) {
      this.detailRequest = (this.detailRequest || 0) + 1
      this.current = current
      this.detail = current
    },
    async getDetail(id: string): Promise<ProductDetailLoadResult> {
      const request = this.detailRequest = (this.detailRequest || 0) + 1
      if (!id) {
        this.current = {} as ProductItem
        this.detail = {} as ProductItem
        return 'not-found'
      }
      // 聚合详情提供 features，产品直查补齐品牌、型号及其 i18n 前缀字段。
      const [productSettled, detailSettled] = await Promise.allSettled([
        queryProductDetail(id),
        queryDetailList({
          pageSize: 1,
          terms: [
            {
              column: 'id',
              value: id,
            },
          ],
        }),
      ])
      const productResp = productSettled.status === 'fulfilled' ? productSettled.value : undefined
      const detailResp = detailSettled.status === 'fulfilled' ? detailSettled.value : undefined
      const productNotFound =
        (productSettled.status === 'rejected' && isNotFoundReason(productSettled.reason)) ||
        productResp?.status === 404
      const detailOk = Boolean(detailResp && detailResp.status === 200 && detailResp.success !== false)
      const productOk = Boolean(productResp && productResp.status === 200 && productResp.success !== false)
      const detailRow = detailOk ? detailResp?.result?.data?.[0] : undefined
      const productRow = productOk && productResp?.result && typeof productResp.result === 'object'
        ? productResp.result
        : undefined
      const hasDetailRow = Boolean(detailRow && typeof detailRow === 'object' && Object.keys(detailRow).length > 0)
      const hasProductRow = Boolean(productRow && Object.keys(productRow).length > 0)

      if (productNotFound && !hasDetailRow) {
        if (request === this.detailRequest) {
          this.current = {} as ProductItem
          this.detail = {} as ProductItem
        }
        return 'not-found'
      }
      if (!detailOk || !productOk) {
        return 'error'
      }
      if (!hasDetailRow && !hasProductRow) {
        if (request === this.detailRequest) {
          this.current = {} as ProductItem
          this.detail = {} as ProductItem
        }
        return 'not-found'
      }

      const next = {
        ...(hasDetailRow ? detailRow : {}),
        ...(hasProductRow ? productRow : {}),
      } as ProductItem
      if (!next.id) {
        if (request === this.detailRequest) {
          this.current = {} as ProductItem
          this.detail = {} as ProductItem
        }
        return 'not-found'
      }

      if (request === this.detailRequest) {
        const preservedCount = this.current.id === next.id ? this.current.count : undefined
        this.current = preservedCount !== undefined && next.count === undefined
          ? { ...next, count: preservedCount }
          : { ...next }
        this.detail = { ...next }
      }
      return 'found'
    },
    async refresh(id: string): Promise<ProductDetailLoadResult> {
      const result = await this.getDetail(id)
      if (result !== 'found' || this.current.id !== id) return result
      const request = this.detailRequest
      try {
        const res = await getDeviceNumber(encodeQuery({ terms: { productId: id } }))
        if (request === this.detailRequest && this.current.id === id && res.status === 200 && res.success !== false) {
          this.current.count = res.result
        }
      } catch {
        // 关联设备数读取失败不隐藏已经取得的产品。
      }
      return result
    },
    setTabActiveKey(key: string) {
      this.tabActiveKey = key
    },
    reSet() {
      this.detailRequest = (this.detailRequest || 0) + 1
      this.current = {} as ProductItem
      this.detail = {} as ProductItem
    }
  }
})
