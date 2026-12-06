import type { LinkState } from '@/domain/alarm-link'

import { buildSeedLinkState } from './link-seed'

// 报警时刻定位 / 通讯出动核对联的独立持久化键。
// 与通用台账的 'rescue-logger:entries' 分开，避免影响其它模块的种子合并。
const LINK_STORAGE_KEY = 'rescue-logger:alarm-link-v1'

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function readStorage(): LinkState {
  const fallback = buildSeedLinkState()
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback
  }
  const raw = window.localStorage.getItem(LINK_STORAGE_KEY)
  if (!raw) {
    window.localStorage.setItem(LINK_STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
  try {
    const parsed = JSON.parse(raw) as Partial<LinkState>
    // 简单的向前兼容：缺集合时用种子补齐。
    return {
      version: 1,
      alarms: Array.isArray(parsed.alarms) ? parsed.alarms : fallback.alarms,
      contacts: Array.isArray(parsed.contacts) ? parsed.contacts : fallback.contacts,
      evidences: Array.isArray(parsed.evidences) ? parsed.evidences : fallback.evidences,
      slips: Array.isArray(parsed.slips) ? parsed.slips : fallback.slips,
      reviewItems: Array.isArray(parsed.reviewItems) ? parsed.reviewItems : fallback.reviewItems,
    }
  } catch {
    window.localStorage.setItem(LINK_STORAGE_KEY, JSON.stringify(fallback))
    return fallback
  }
}

let cache: LinkState | null = null

export function loadLinkState(): LinkState {
  if (cache === null) {
    cache = readStorage()
  }
  return cache
}

/** 给视图用的深拷贝快照，避免直接改缓存。 */
export function linkSnapshot(): LinkState {
  return clone(loadLinkState())
}

export function saveLinkState(state: LinkState): void {
  cache = state
  if (typeof window !== 'undefined' && window.localStorage) {
    window.localStorage.setItem(LINK_STORAGE_KEY, JSON.stringify(state))
  }
}

/** 恢复验收场景初始数据（同时清掉缓存）。 */
export function resetLinkState(): LinkState {
  const state = buildSeedLinkState()
  saveLinkState(state)
  return clone(state)
}

export function linkStorageKey(): string {
  return LINK_STORAGE_KEY
}
