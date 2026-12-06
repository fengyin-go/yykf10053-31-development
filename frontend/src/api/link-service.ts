import { listRows, saveRows } from '@/data/local-store'
import type { ActionResult, EntryRow } from '@/data/types'
import {
  appendEvidence as domainAppendEvidence,
  createClaimSlip,
  locateAlarms,
  missionTodos,
  setReviewState as domainSetReviewState,
  signSlipContinueOriginal,
  suspendSlip,
  tracebackByAlarm,
  tracebackByComm,
  timeBasisFromLoose,
  type CheckSlip,
  type CommContact,
  type LinkState,
  type LocateResult,
  type ReviewItem,
  type TrialQuery,
} from '@/domain/alarm-link'
import { linkSnapshot, loadLinkState, resetLinkState, saveLinkState } from '@/data/link-store'

/** 视图读取整份联动状态（深拷贝，Vue 可安全持有）。 */
export function getLinkSnapshot(): LinkState {
  return linkSnapshot()
}

export function queryAlarmWindow(query: TrialQuery): LocateResult {
  return locateAlarms(loadLinkState(), query)
}

export function getMissionTodos() {
  return missionTodos(loadLinkState())
}

export function getCommTraceback(commCode: string) {
  return tracebackByComm(loadLinkState(), commCode)
}

export function getAlarmTraceback(code: string) {
  return tracebackByAlarm(loadLinkState(), code)
}

function persistAndSync(state: LinkState): void {
  saveLinkState(state)
  syncEntriesToLedger(state)
}

/**
 * 任务与通讯两个入口同步记录实际确认的联络和后续办理：
 * 把核对联状态回写到通用台账的 mission / comm 行（额外字段 + 联动徽标），
 * 通用工作台据此显示「联动核对」列与任务待办状态。
 */
export function syncEntriesToLedger(state: LinkState = loadLinkState()): void {
  const todos = missionTodos(state)

  const missionRows = listRows('mission')
  let missionChanged = false
  for (const row of missionRows) {
    const code = String(row['任务编号'] ?? '').trim()
    const todo = todos.find((item) => item.code === code)
    const slip = state.slips.find(
      (item) =>
        item.initialClaim.alarmCode === code ||
        item.signature?.adoptedAlarmCode === code ||
        item.candidateCodes.includes(code),
    )
    if (!todo && !slip) continue
    row.linkState = todo?.stateLabel ?? slip?.status ?? ''
    row['核对联编号'] = slip?.slipNo ?? ''
    row['联动办理'] = todo?.detail ?? ''
    if (slip?.signature?.adoptedAlarmCode === code) {
      row['采用出动号'] = slip.signature.adoptedAlarmCode
      row['联络确认'] = `已实签采用 ${slip.signature.adoptedAlarmCode}（${slip.signature.signedAt}）`
    } else if (slip) {
      row['联络确认'] = `${slip.status}（初领 ${slip.initialClaim.alarmCode}）`
    }
    missionChanged = true
  }
  if (missionChanged) saveRows('mission', missionRows)

  const commRows = listRows('comm')
  let commChanged = false
  for (const row of commRows) {
    const commCode = String(row['通讯编号'] ?? '').trim()
    const slip = state.slips.find((item) => item.commCode === commCode)
    if (!slip) continue
    row.linkState = slip.signature
      ? `核对联已实签·采用 ${slip.signature.adoptedAlarmCode}`
      : slip.status
    row['核对联编号'] = slip.slipNo
    row['初领出动号'] = slip.initialClaim.alarmCode
    row['采用出动号'] = slip.signature?.adoptedAlarmCode ?? ''
    row['联络确认'] = slip.signature
      ? `值守员按同一摘要实签 ${slip.signature.signedAt}`
      : `${slip.status}，等待值守员按同一摘要确认`
    commChanged = true
  }
  if (commChanged) saveRows('comm', commRows)
}

/** 值守员按同一个摘要确认：带旧证据按原号继续并实签。 */
export function signSlipWithOriginal(slipId: string, signer?: string): ActionResult {
  const state = loadLinkState()
  const result = signSlipContinueOriginal(state, slipId, { signer })
  if (result.ok) persistAndSync(state)
  return result
}

/** 挂起核对联，等待值班组补证 / 明确区别信息。 */
export function suspendCheckSlip(slipId: string, note?: string, operator?: string): ActionResult {
  const state = loadLinkState()
  const result = suspendSlip(state, slipId, { note, operator })
  if (result.ok) persistAndSync(state)
  return result
}

/** 登记补证（已签联也可追加，仅留痕，不重算摘要）。 */
export function addSlipEvidence(
  slipId: string,
  input: { title: string; content: string; candidateCodes?: string[]; source?: string },
): ActionResult {
  const state = loadLinkState()
  const result = domainAppendEvidence(state, slipId, input)
  if (result.ok) persistAndSync(state)
  return result
}

/** 通讯待复核清单状态流转。 */
export function updateReviewItem(itemId: string, next: ReviewItem['state'], note?: string): ActionResult {
  const state = loadLinkState()
  const result = domainSetReviewState(state, itemId, next, note)
  if (result.ok) persistAndSync(state)
  return result
}

/** 从通用通讯台账行发起认领，建立新的核对联。 */
export function claimCommFromLedger(input: {
  commCode: string
  alarmCode: string
  claimedBy?: string
  permissionNo?: string
}): ActionResult & { slipId?: string } {
  const state = loadLinkState()
  const commRow: EntryRow | undefined = listRows('comm').find(
    (row) => String(row['通讯编号'] ?? '').trim() === input.commCode.trim(),
  )
  const alarm = state.alarms.find((item) => item.code === input.alarmCode.trim())
  if (!commRow) return { ok: false, message: `通讯台账中找不到 ${input.commCode}` }
  if (!alarm) return { ok: false, message: `报警档案中找不到出动号 ${input.alarmCode}` }

  const contact: CommContact =
    state.contacts.find((item) => item.commCode === input.commCode) ??
    {
      commCode: input.commCode,
      counterpart: String(commRow['通话对象'] ?? ''),
      commTime: timeBasisFromLoose(String(commRow['通讯时间'] ?? ''), '通讯记录字段'),
      summary: String(commRow['通话摘要'] ?? ''),
      rawExcerpt: String(commRow['通话摘要'] ?? ''),
      recorder: String(commRow['负责人'] ?? ''),
    }
  if (!state.contacts.some((item) => item.commCode === contact.commCode)) {
    state.contacts.push(contact)
  }
  const result = createClaimSlip(state, {
    comm: contact,
    alarm,
    claimedBy: input.claimedBy,
    permissionNo: input.permissionNo,
  })
  if (result.ok && result.slipId) persistAndSync(state)
  return result
}

/** 恢复场景初始数据，并把联动字段重新同步到台账。 */
export function resetAlarmScenario(): LinkState {
  const state = resetLinkState()
  syncEntriesToLedger(state)
  return linkSnapshot()
}

/** 供页面在初始化时确保台账联动字段与当前状态一致。 */
export function ensureLedgerSync(): void {
  syncEntriesToLedger(loadLinkState())
}

export type { CheckSlip, LinkState, ReviewItem }
