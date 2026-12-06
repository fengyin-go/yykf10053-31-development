/**
 * 报警时刻定位 + 通讯出动核对联 —— 纯领域逻辑（不依赖 Vue / localStorage）。
 *
 * 时间规则（业务硬约束）：
 * 1. 每条旧报警都带「时间依据」：有明确偏移的，按 墙面时刻 + 偏移 换算成绝对时刻；
 *    没有可信偏移的旧事件 absoluteMs = null，只能按墙面时刻粗匹配并单独排序。
 * 2. 手机当前时区只用于「本机折算展示」和试算输入的参考偏移，绝不会回写或重新解释
 *    记录里登记的墙面时刻与偏移依据。
 * 3. 核对联一旦实签，摘要快照、最初领取号、实际采用号全部冻结；后续补证只留痕，
 *    不重算已签摘要。
 */

export type ActionResult = { ok: boolean; message: string }

/** 一条记录的时间依据。 */
export interface TimeBasis {
  /** 原始墙面时刻，统一形如 'YYYY-MM-DD HH:mm'（记录原样，不随时区变化）。 */
  wall: string
  /** 时间精度：分钟 / 仅日期。 */
  precision: 'minute' | 'date'
  /** 依据类型：带明确偏移 / 只有墙面时刻。 */
  basis: 'explicit-offset' | 'wall-only'
  /** 偏移分钟数（东正西负，如 +08:00 => 480）；无可信偏移时为 null。 */
  offsetMinutes: number | null
  /** 偏移展示，如 '+08:00'。 */
  offsetLabel: string | null
  /** 偏移依据来源（报警终端戳、调度台记录、手抄日志等）。 */
  offsetSource: string
  /** 偏移是否可信、可用于绝对时刻定位。 */
  offsetTrusted: boolean
  /** 由墙面时刻 + 明确偏移换算出的绝对时刻（epoch ms）；wall-only 为 null。 */
  epochMs: number | null
  /** 给值守员看的时间依据说明。 */
  basisNote: string
}

/** 一段试算 / 交班范围（墙面起止 + 该范围采用的偏移）。 */
export interface TrialRange {
  startWall: string
  endWall: string
  offsetMinutes: number
}

/** 报警（出动）记录，M31 / M32 等。 */
export interface AlarmRecord {
  /** 出动号 / 报警编号，如 M31。 */
  code: string
  name: string
  type: string
  location: string
  /** 原始内容提到的相邻路段。 */
  segments: string[]
  time: TimeBasis
  /** 报警是否经核实真实存在。 */
  verified: boolean
  verifyNote: string
  /** 迟到补证 / 值班表给出的交班范围（可能只覆盖墙面时段，不提供绝对偏移）。 */
  shiftRange?: TrialRange
  owner: string
  note: string
}

/** 通讯联络记录（摘要原始内容只描述相邻路段）。 */
export interface CommContact {
  commCode: string
  counterpart: string
  commTime: TimeBasis
  /** 通讯摘要（核对联引用的「同一个摘要」）。 */
  summary: string
  /** 原始通话内容摘录。 */
  rawExcerpt: string
  recorder: string
}

/** 补证材料。 */
export interface EvidenceRecord {
  id: string
  kind: 'late-supplement' | 'duty-confirmation' | 'offset-proof' | 'other'
  title: string
  /** 到达 / 登记时间（展示字符串）。 */
  arrivedAt: string
  source: string
  content: string
  /** 补证指向的候选报警号。 */
  candidateCodes: string[]
  /** 补证主张的交班范围。 */
  shiftRange?: TrialRange
  /** 补证能否证明该联络专属于某一起报警。 */
  provesExclusive: boolean
}

/** 手机试算时段查询条件。 */
export interface TrialQuery {
  /** datetime-local 值 'YYYY-MM-DDTHH:mm'（也接受空格分隔）。 */
  startWall: string
  endWall: string
  /** 试算采用的参考偏移（分钟）。 */
  offsetMinutes: number
  keyword?: string
}

export type TimeGroup = 'trusted' | 'undetermined'
export type CandidateRole = 'initial' | 'supplement' | 'plain'

export interface CandidateEvaluation {
  alarm: AlarmRecord
  role: CandidateRole
  /** 有可信绝对时刻且落在试算绝对窗口内。 */
  inTrialWindow: boolean
  /** 无偏移旧事件按墙面时刻与试算墙面时段粗匹配。 */
  wallOverlap: boolean
  /** 落在补证 / 值班表给出的交班范围内。 */
  inShiftRange: boolean
  timeGroup: TimeGroup
  /** 绝对时刻（可能为 null）。 */
  absoluteMs: number | null
  /** 距试算窗口中心的分钟数（用于排序）。 */
  distanceToCenterMinutes: number | null
  matchReasons: string[]
}

export interface LocateResult {
  windowMs: { start: number; end: number; center: number } | null
  trusted: CandidateEvaluation[]
  undetermined: CandidateEvaluation[]
  total: number
}

export type OpenItemState = 'open' | 'deferred' | 'closed'

export interface OpenItem {
  id: string
  category: '时间依据' | '归属区别' | '交班范围' | '其他'
  text: string
  state: OpenItemState
  resolution?: string
}

/** 最初领取记录（初领）。 */
export interface InitialClaim {
  alarmCode: string
  claimedAt: string
  claimedBy: string
  channel: string
  reason: string
  /** 原出动许可号。 */
  permissionNo: string
  permissionNote: string
}

/** 值守员实签记录（冻结快照）。 */
export interface SignatureRecord {
  signedAt: string
  signer: string
  decision: 'continue-original'
  /** 实际采用的出动号。 */
  adoptedAlarmCode: string
  /** 最初领取的出动号（留档对照）。 */
  initialAlarmCode: string
  permissionNo: string
  /** 按原号继续认领 => 原许可是否可沿用。 */
  permissionDecision: '沿用原许可'
  permissionContinuable: boolean
  /** 签署时的通讯摘要快照，之后不重算。 */
  summarySnapshot: string
  commCode: string
  commTimeWall: string
  adoptedTimeWall: string
  adoptedOffsetLabel: string
  note: string
}

export type SlipStatus = '已初领待实签' | '已挂起待补证' | '已签确认'

export interface TimelineEvent {
  at: string
  kind: '初领' | '补证' | '挂起' | '实签' | '留痕'
  text: string
}

/** 通讯出动核对联：保存初领、补证候选、未结事项与实签。 */
export interface CheckSlip {
  id: string
  slipNo: string
  commCode: string
  commTimeWall: string
  status: SlipStatus
  initialClaim: InitialClaim
  evidenceIds: string[]
  /** 候选报警号，第一个为初领号。 */
  candidateCodes: string[]
  openItems: OpenItem[]
  signature: SignatureRecord | null
  timeline: TimelineEvent[]
  createdAt: string
  updatedAt: string
}

/** 通讯待复核清单条目（来源不确定的旧时刻）。 */
export interface ReviewItem {
  id: string
  alarmCode: string
  wall: string
  reason: string
  source: string
  state: '待复核' | '复核中' | '已补偏移依据' | '维持待核'
  createdAt: string
  updatedAt: string
  notes: { at: string; text: string }[]
}

export interface LinkState {
  version: number
  alarms: AlarmRecord[]
  contacts: CommContact[]
  evidences: EvidenceRecord[]
  slips: CheckSlip[]
  reviewItems: ReviewItem[]
}

/* ------------------------------------------------------------------ */
/* 时间工具                                                            */
/* ------------------------------------------------------------------ */

export interface WallParts {
  year: number
  month: number // 1-12
  day: number
  hour: number
  minute: number
  second: number
}

/** 解析 'YYYY-MM-DD HH:mm' / 'YYYY-MM-DDTHH:mm' / 仅日期。 */
export function parseWallParts(wall: string): WallParts | null {
  const text = String(wall ?? '').trim().replace('T', ' ')
  const match = text.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  )
  if (!match) return null
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: match[4] ? Number(match[4]) : 0,
    minute: match[5] ? Number(match[5]) : 0,
    second: match[6] ? Number(match[6]) : 0,
  }
}

/** 墙面时刻 + 偏移 -> epoch ms。 */
export function wallToEpochMs(wall: string, offsetMinutes: number): number | null {
  const p = parseWallParts(wall)
  if (!p) return null
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - offsetMinutes * 60_000
}

/** epoch ms -> 指定偏移下的墙面字符串 'YYYY-MM-DD HH:mm'。 */
export function epochToOffsetWall(epochMs: number, offsetMinutes: number): string {
  const shifted = new Date(epochMs + offsetMinutes * 60_000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(
    shifted.getUTCDate(),
  )} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}`
}

/** 偏移分钟 -> '+08:00' / '-05:30'。 */
export function formatOffsetLabel(offsetMinutes: number): string {
  const sign = offsetMinutes >= 0 ? '+' : '-'
  const abs = Math.abs(offsetMinutes)
  return `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

/** 解析 '+08:00' / '+0800' / 'UTC+8' / 数字分钟。 */
export function parseOffsetValue(value: string | number | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (/^-?\d+$/.test(value.trim())) return Number(value)
  const match = String(value).match(/([+-])(\d{1,2})(?::?(\d{2}))?/)
  if (!match) return null
  const hours = Number(match[2])
  const minutes = match[3] ? Number(match[3]) : 0
  const total = hours * 60 + minutes
  return match[1] === '-' ? -total : total
}

/** 浏览器当前时区相对 UTC 的偏移分钟（东正西负），可按指定时刻取 DST 偏移。 */
export function phoneOffsetMinutes(at: Date | number = new Date()): number {
  const date = typeof at === 'number' ? new Date(at) : at
  return -date.getTimezoneOffset()
}

export function detectTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '未知时区'
  } catch {
    return '未知时区'
  }
}

/** 把绝对时刻按手机当前时区折算成展示墙面时间（仅展示，不改写记录）。 */
export function formatPhoneWall(epochMs: number, at: Date | number = Date.now()): string {
  return epochToOffsetWall(epochMs, phoneOffsetMinutes(at))
}

/** 当前时间的展示戳（带本机偏移），用于动作留痕。 */
export function nowStamp(): string {
  const epoch = Date.now()
  const offset = phoneOffsetMinutes(epoch)
  return `${epochToOffsetWall(epoch, offset)}（UTC${formatOffsetLabel(offset)}）`
}

/** 宽松地把外部登记的时间字符串整理成 TimeBasis（用于通用模块发起的认领）。 */
export function timeBasisFromLoose(raw: string, source = '任务/通讯登记字段'): TimeBasis {
  const text = String(raw ?? '').trim()
  const offsetMatch = text.match(/(?:UTC|GMT|时区|偏移)?\s*([+-]\d{1,2}:\d{2}|[+-]\d{4})/)
  const offsetMinutes = offsetMatch ? parseOffsetValue(offsetMatch[1]) : null
  const wallParts = parseWallParts(text.replace(/[（(].*?[)）]/g, ' '))
  const wall = wallParts
    ? `${wallParts.year}-${String(wallParts.month).padStart(2, '0')}-${String(wallParts.day).padStart(2, '0')} ${String(
        wallParts.hour,
      ).padStart(2, '0')}:${String(wallParts.minute).padStart(2, '0')}`
    : text
  const dateOnly = !!wallParts && !/\d{1,2}:\d{2}/.test(text.replace(/[（(].*?[)）]/g, ' '))
  if (offsetMinutes !== null) {
    const epoch = wallParts ? wallToEpochMs(wall, offsetMinutes) : null
    return {
      wall,
      precision: dateOnly ? 'date' : 'minute',
      basis: 'explicit-offset',
      offsetMinutes,
      offsetLabel: formatOffsetLabel(offsetMinutes),
      offsetSource: `${source}（字段中带有偏移）`,
      offsetTrusted: true,
      epochMs: epoch,
      basisNote: `登记时刻 ${wall}，带明确偏移 ${formatOffsetLabel(offsetMinutes)}`,
    }
  }
  return {
    wall,
    precision: dateOnly ? 'date' : 'minute',
    basis: 'wall-only',
    offsetMinutes: null,
    offsetLabel: null,
    offsetSource: `${source}，未见偏移依据`,
    offsetTrusted: false,
    epochMs: null,
    basisNote: `仅登记墙面时刻 ${wall}，没有可信时区偏移，绝对时刻待确认`,
  }
}

/* ------------------------------------------------------------------ */
/* 试算定位                                                            */
/* ------------------------------------------------------------------ */

export interface WindowMs {
  start: number
  end: number
  center: number
}

/** 试算墙面区间 + 试算偏移 -> 绝对窗口；处理跨午夜（end 早于 start 时视为次日）。 */
export function trialWindowMs(query: TrialQuery): WindowMs | null {
  const start = wallToEpochMs(query.startWall, query.offsetMinutes)
  let end = wallToEpochMs(query.endWall, query.offsetMinutes)
  if (start === null || end === null) return null
  if (end < start) end += 24 * 60 * 60 * 1000
  return { start, end, center: Math.round((start + end) / 2) }
}

/** 无偏移旧事件：只用墙面钟点做朴素区间比较（跨午夜自动 +1 天）。 */
function naiveWallInWindow(wall: string, query: TrialQuery): boolean {
  const point = wallToEpochMs(wall, 0)
  let start = wallToEpochMs(query.startWall, 0)
  let end = wallToEpochMs(query.endWall, 0)
  if (point === null || start === null || end === null) return false
  if (end < start) end += 24 * 60 * 60 * 1000
  // 记录日期可能与窗口起止相差一天（旧事件跨日补登），按钟点循环匹配。
  const day = 24 * 60 * 60 * 1000
  for (const candidate of [point, point + day, point - day]) {
    if (candidate >= start && candidate <= end) return true
  }
  return false
}

function inRange(epoch: number, range: TrialRange): boolean {
  const start = wallToEpochMs(range.startWall, range.offsetMinutes)
  let end = wallToEpochMs(range.endWall, range.offsetMinutes)
  if (start === null || end === null) return false
  if (end < start) end += 24 * 60 * 60 * 1000
  return epoch >= start && epoch <= end
}

function keywordHit(alarm: AlarmRecord, keyword: string): boolean {
  const haystack = [
    alarm.code,
    alarm.name,
    alarm.type,
    alarm.location,
    alarm.owner,
    alarm.note,
    alarm.verifyNote,
    alarm.time.wall,
    alarm.time.basisNote,
    ...alarm.segments,
  ]
    .join(' ')
    .toLowerCase()
  return keyword.split(/\s+/).filter(Boolean).every((token) => haystack.includes(token))
}

export function roleForAlarm(state: LinkState, code: string): CandidateRole {
  const asInitial = state.slips.some((slip) => slip.initialClaim.alarmCode === code)
  if (asInitial) return 'initial'
  const asCandidate =
    state.slips.some((slip) => slip.candidateCodes.includes(code)) ||
    state.evidences.some((ev) => ev.candidateCodes.includes(code))
  return asCandidate ? 'supplement' : 'plain'
}

export function evaluateAlarm(
  alarm: AlarmRecord,
  state: LinkState,
  query: TrialQuery,
  window: WindowMs | null,
): CandidateEvaluation {
  const reasons: string[] = []
  const absoluteMs = alarm.time.epochMs
  let inTrialWindow = false
  let wallOverlap = false
  let inShiftRange = false
  let distanceToCenterMinutes: number | null = null

  if (absoluteMs !== null && window) {
    inTrialWindow = absoluteMs >= window.start && absoluteMs <= window.end
    distanceToCenterMinutes = Math.round(Math.abs(absoluteMs - window.center) / 60_000)
    if (inTrialWindow) {
      reasons.push(
        `按登记偏移 ${alarm.time.offsetLabel ?? ''} 换算的绝对时刻落在试算时段内（距窗口中心约 ${distanceToCenterMinutes} 分钟）`,
      )
    }
  } else if (absoluteMs === null) {
    wallOverlap = naiveWallInWindow(alarm.time.wall, query)
    if (wallOverlap) {
      reasons.push('无可信偏移，按登记墙面时刻与试算墙面时段粗匹配，绝对时刻不可确认')
    }
  }

  if (alarm.shiftRange && absoluteMs !== null) {
    inShiftRange = inRange(absoluteMs, alarm.shiftRange)
  } else if (alarm.shiftRange) {
    // 没有绝对时刻时，交班范围也只能按墙面时段朴素判断。
    inShiftRange = naiveWallInWindow(
      alarm.time.wall,
      { startWall: alarm.shiftRange.startWall, endWall: alarm.shiftRange.endWall, offsetMinutes: alarm.shiftRange.offsetMinutes },
    )
  }
  if (inShiftRange) {
    reasons.push(
      `迟到补证 / 值班依据将其列入同一交班范围 ${alarm.shiftRange?.startWall.slice(5)}–${alarm.shiftRange?.endWall.slice(5)}（UTC${formatOffsetLabel(
        alarm.shiftRange?.offsetMinutes ?? 480,
      )}）`,
    )
  }
  if (alarm.verified) reasons.push('报警台已核实，两起原始报警均真实存在、独立可查')

  return {
    alarm,
    role: roleForAlarm(state, alarm.code),
    inTrialWindow,
    wallOverlap,
    inShiftRange,
    timeGroup: absoluteMs !== null && alarm.time.offsetTrusted ? 'trusted' : 'undetermined',
    absoluteMs,
    distanceToCenterMinutes,
    matchReasons: reasons,
  }
}

/** 手机按试算时段查询、筛选并定位报警；可信与旧时刻两组分别排序。 */
export function locateAlarms(state: LinkState, query: TrialQuery): LocateResult {
  const window = trialWindowMs(query)
  const keyword = (query.keyword ?? '').trim().toLowerCase()
  const evaluations = state.alarms
    .map((alarm) => evaluateAlarm(alarm, state, query, window))
    .filter((item) => (keyword ? keywordHit(item.alarm, keyword) : true))

  const trusted = evaluations
    .filter((item) => item.timeGroup === 'trusted' && item.inTrialWindow)
    .sort((a, b) => (a.distanceToCenterMinutes ?? 0) - (b.distanceToCenterMinutes ?? 0) || (a.absoluteMs ?? 0) - (b.absoluteMs ?? 0))

  const undetermined = evaluations
    .filter((item) => item.timeGroup === 'undetermined' && (item.wallOverlap || item.inShiftRange))
    .sort((a, b) => {
      const wa = parseWallParts(a.alarm.time.wall)
      const wb = parseWallParts(b.alarm.time.wall)
      return (
        Date.UTC(wa?.year ?? 0, (wa?.month ?? 1) - 1, wa?.day ?? 1, wa?.hour ?? 0, wa?.minute ?? 0) -
        Date.UTC(wb?.year ?? 0, (wb?.month ?? 1) - 1, wb?.day ?? 1, wb?.hour ?? 0, wb?.minute ?? 0)
      )
    })

  return { windowMs: window, trusted, undetermined, total: trusted.length + undetermined.length }
}

/* ------------------------------------------------------------------ */
/* 核对联状态流转                                                      */
/* ------------------------------------------------------------------ */

export function findSlip(state: LinkState, ref: string): CheckSlip | undefined {
  const key = String(ref ?? '').trim()
  return state.slips.find(
    (slip) => slip.id === key || slip.slipNo === key || slip.commCode === key,
  )
}

export function standardOpenItems(codes: string[]): OpenItem[] {
  const hasUndetermined = codes.includes('M32')
  const items: OpenItem[] = [
    {
      id: 'oi-offset',
      category: '时间依据',
      text: hasUndetermined
        ? 'M32 缺少可信时区偏移依据（仅有墙面时刻 00:22），需值班组提供报警终端戳或调度台受理记录'
        : '候选旧事件缺少可信时区偏移依据，需补充绝对时刻来源',
      state: 'open',
    },
    {
      id: 'oi-segment',
      category: '归属区别',
      text: '联络原始内容只提到前后相邻路段，需补证指明可专属到某一起报警的路段、定位或通话标识',
      state: 'open',
    },
    {
      id: 'oi-shift',
      category: '交班范围',
      text: '需值班组书面确认两起报警是否同属一个交班范围及先后顺序（试算交班 23:00–次日01:00）',
      state: 'open',
    },
  ]
  return items
}

function touch(slip: CheckSlip): void {
  slip.updatedAt = nowStamp()
}

function addTimeline(slip: CheckSlip, kind: TimelineEvent['kind'], text: string, at?: string): void {
  slip.timeline.push({ at: at ?? nowStamp(), kind, text })
}

/** 建立初领核对联（通用认领入口；场景种子已带一条 M31 初领联）。 */
export function createClaimSlip(
  state: LinkState,
  input: { comm: CommContact; alarm: AlarmRecord; claimedBy?: string; channel?: string; permissionNo?: string },
): ActionResult & { slipId?: string } {
  const existing = state.slips.find((slip) => slip.commCode === input.comm.commCode && slip.status !== '已签确认')
  if (existing) {
    return { ok: false, message: `该通讯已有未结清的核对联 ${existing.slipNo}，请重开核对联办理` }
  }
  const seq = state.slips.length + 1
  const slipNo = `HDL-${input.comm.commCode.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '')}-${String(seq).padStart(2, '0')}`
  const at = nowStamp()
  const slip: CheckSlip = {
    id: `slip-${Date.now()}-${seq}`,
    slipNo,
    commCode: input.comm.commCode,
    commTimeWall: input.comm.commTime.wall,
    status: '已初领待实签',
    initialClaim: {
      alarmCode: input.alarm.code,
      claimedAt: at,
      claimedBy: input.claimedBy?.trim() || '通讯归档岗',
      channel: input.channel?.trim() || '报警时刻定位 → 通讯出动核对联认领',
      reason: `按试算时段定位到 ${input.alarm.code}（登记 ${input.alarm.time.wall}${
        input.alarm.time.offsetLabel ? ` ${input.alarm.time.offsetLabel}` : '，偏移待核'
      }），与原通讯时间 ${input.comm.commTime.wall} 相邻，先按原出动号初领`,
      permissionNo: input.permissionNo?.trim() || `XK-${input.alarm.code}-${new Date().getFullYear()}`,
      permissionNote: `原出动许可登记给 ${input.alarm.code}；实签时确认是否可沿用`,
    },
    evidenceIds: [],
    candidateCodes: [input.alarm.code],
    openItems: standardOpenItems([input.alarm.code]),
    signature: null,
    timeline: [{ at, kind: '初领', text: `通讯 ${input.comm.commCode} 最初领取出动号 ${input.alarm.code}` }],
    createdAt: at,
    updatedAt: at,
  }
  state.slips.push(slip)
  return { ok: true, message: `已建立核对联 ${slipNo}，初领 ${input.alarm.code}，等待值守员实签`, slipId: slip.id }
}

/**
 * 值守员按同一个摘要确认：带旧证据、按最初领取的原号继续认领并实签。
 * 实签后摘要与采用号冻结，不会被后续补证重算。
 */
export function signSlipContinueOriginal(
  state: LinkState,
  slipId: string,
  opts: { signer?: string; note?: string } = {},
): ActionResult {
  const slip = findSlip(state, slipId)
  if (!slip) return { ok: false, message: '没有找到对应的通讯出动核对联' }
  if (slip.status === '已签确认' || slip.signature) {
    return { ok: false, message: '核对联已实签：摘要快照与实际采用出动号已冻结，不会重算' }
  }
  const contact = state.contacts.find((item) => item.commCode === slip.commCode)
  const initialAlarm = state.alarms.find((alarm) => alarm.code === slip.initialClaim.alarmCode)
  const at = nowStamp()
  const signer = opts.signer?.trim() || '值守员（值班长）'
  const signature: SignatureRecord = {
    signedAt: at,
    signer,
    decision: 'continue-original',
    adoptedAlarmCode: slip.initialClaim.alarmCode,
    initialAlarmCode: slip.initialClaim.alarmCode,
    permissionNo: slip.initialClaim.permissionNo,
    permissionDecision: '沿用原许可',
    permissionContinuable: true,
    summarySnapshot: contact?.summary ?? '（通讯摘要缺失，按核对联原摘要留档）',
    commCode: slip.commCode,
    commTimeWall: slip.commTimeWall,
    adoptedTimeWall: initialAlarm?.time.wall ?? slip.initialClaim.alarmCode,
    adoptedOffsetLabel: initialAlarm?.time.offsetLabel ?? '偏移待核',
    note:
      opts.note?.trim() ||
      `两个候选都符合报警范围时，值守员按同一个摘要确认：带原有时间依据与旧证据继续办理，按原号 ${slip.initialClaim.alarmCode} 认领，原出动许可可沿用；M32 无可信偏移，不带走本联络，另列通讯待复核清单。`,
  }
  slip.signature = signature
  slip.status = '已签确认'
  for (const item of slip.openItems) {
    if (item.state === 'open') {
      item.state = 'deferred'
      item.resolution =
        '值守员已按同一摘要决定沿用初领原号实签；该区别信息继续由值班组补证并在通讯待复核清单跟踪，不改变本联已签结论。'
    }
  }
  addTimeline(
    slip,
    '实签',
    `值守员 ${signer} 按同一摘要实签：最初领取 ${signature.initialAlarmCode} → 实际采用 ${signature.adoptedAlarmCode}，原许可 ${signature.permissionNo} 沿用`,
    at,
  )
  touch(slip)

  // M32 类无偏移旧事件始终留在通讯待复核清单，不因 M31 实签而被带走。
  const review = state.reviewItems.find((item) => item.alarmCode === 'M32')
  if (review) {
    review.updatedAt = at
    review.notes.push({
      at,
      text: `核对联 ${slip.slipNo} 已按 M31 实签采用；M32 未被该联络认领，偏移依据仍缺，继续待核。`,
    })
  }
  return {
    ok: true,
    message: `核对联 ${slip.slipNo} 已实签：最初领取与实际采用均为 ${signature.adoptedAlarmCode}，摘要已冻结`,
  }
}

/** 挂起核对联，等待值班组补充区别信息。 */
export function suspendSlip(
  state: LinkState,
  slipId: string,
  opts: { note?: string; operator?: string } = {},
): ActionResult {
  const slip = findSlip(state, slipId)
  if (!slip) return { ok: false, message: '没有找到对应的通讯出动核对联' }
  if (slip.status === '已签确认' || slip.signature) {
    return { ok: false, message: '核对联已实签，不能再挂起；已签摘要不会被重算' }
  }
  if (slip.openItems.length === 0) slip.openItems = standardOpenItems(slip.candidateCodes)
  slip.status = '已挂起待补证'
  const missing = slip.openItems.filter((item) => item.state === 'open').map((item) => item.text)
  addTimeline(
    slip,
    '挂起',
    `${opts.operator?.trim() || '值守员'} 挂起核对联，等待值班组补证。需明确：${missing.join('；') || '候选归属区别信息'}${
      opts.note?.trim() ? `；备注：${opts.note.trim()}` : ''
    }`,
  )
  touch(slip)
  return { ok: true, message: `核对联 ${slip.slipNo} 已挂起，未结事项已列明等待的区别信息` }
}

/** 登记补证留痕；已签联也可追加，但绝不改动签名与摘要快照。 */
export function appendEvidence(
  state: LinkState,
  slipId: string,
  input: { title: string; content: string; candidateCodes?: string[]; source?: string; provesExclusive?: boolean },
): ActionResult {
  const slip = findSlip(state, slipId)
  if (!slip) return { ok: false, message: '没有找到对应的通讯出动核对联' }
  const at = nowStamp()
  const codes = (input.candidateCodes ?? []).map((code) => code.trim()).filter(Boolean)
  const evidence: EvidenceRecord = {
    id: `ev-${Date.now()}`,
    kind: 'other',
    title: input.title.trim() || '值班组补证',
    arrivedAt: at,
    source: input.source?.trim() || '值班组',
    content: input.content.trim(),
    candidateCodes: codes,
    provesExclusive: false,
  }
  state.evidences.push(evidence)
  slip.evidenceIds.push(evidence.id)
  for (const code of codes) {
    if (!slip.candidateCodes.includes(code)) slip.candidateCodes.push(code)
  }
  addTimeline(
    slip,
    '补证',
    `新增补证「${evidence.title}」候选 ${codes.join('、') || '（无指定）'}：${evidence.content}`,
    at,
  )
  if (slip.signature) {
    addTimeline(slip, '留痕', '核对联已签：本次补证仅留痕，不重算已签摘要与采用出动号', at)
  }
  touch(slip)
  return { ok: true, message: `补证已登记到 ${slip.slipNo}${slip.signature ? '（已签摘要保持冻结）' : ''}` }
}

/** 更新通讯待复核清单条目状态。 */
export function setReviewState(
  state: LinkState,
  itemId: string,
  next: ReviewItem['state'],
  note?: string,
): ActionResult {
  const item = state.reviewItems.find((entry) => entry.id === itemId)
  if (!item) return { ok: false, message: '没有找到待复核条目' }
  item.state = next
  item.updatedAt = nowStamp()
  if (note?.trim()) item.notes.push({ at: item.updatedAt, text: note.trim() })
  return { ok: true, message: `待复核条目 ${item.alarmCode} 状态更新为「${next}」` }
}

/* ------------------------------------------------------------------ */
/* 派生视图：任务待办 / 回查                                            */
/* ------------------------------------------------------------------ */

export interface MissionTodo {
  code: string
  title: string
  timeText: string
  timeTrusted: boolean
  state: 'done' | 'active' | 'waiting'
  stateLabel: string
  detail: string
  slipNo?: string
  slipStatus?: SlipStatus
}

/** 任务待办依据核对联办理状态更新。 */
export function missionTodos(state: LinkState): MissionTodo[] {
  return state.alarms.map((alarm) => {
    const slip = state.slips.find(
      (item) =>
        item.initialClaim.alarmCode === alarm.code ||
        item.signature?.adoptedAlarmCode === alarm.code ||
        item.candidateCodes.includes(alarm.code),
    )
    const review = state.reviewItems.find((item) => item.alarmCode === alarm.code)
    const timeText = `${alarm.time.wall}${alarm.time.offsetLabel ? ` ${alarm.time.offsetLabel}` : '（无偏移依据）'}`

    if (slip?.signature?.adoptedAlarmCode === alarm.code) {
      return {
        code: alarm.code,
        title: `${alarm.code} 报警后续办理`,
        timeText,
        timeTrusted: alarm.time.offsetTrusted,
        state: 'done',
        stateLabel: `通讯核对已实签·采用 ${alarm.code}`,
        detail: `核对联 ${slip.slipNo} 已按 ${alarm.code} 实签（最初领取 ${slip.signature.initialAlarmCode} → 实际采用 ${slip.signature.adoptedAlarmCode}），原许可 ${slip.signature.permissionNo} 沿用，任务可继续后续办理。`,
        slipNo: slip.slipNo,
        slipStatus: slip.status,
      }
    }
    if (slip?.status === '已挂起待补证') {
      return {
        code: alarm.code,
        title: `${alarm.code} 报警核对挂起`,
        timeText,
        timeTrusted: alarm.time.offsetTrusted,
        state: 'waiting',
        stateLabel: '挂起·等值班组补证',
        detail: `核对联 ${slip.slipNo} 已挂起，等待时间偏移 / 路段归属 / 交班范围三类区别信息。`,
        slipNo: slip.slipNo,
        slipStatus: slip.status,
      }
    }
    if (slip?.initialClaim.alarmCode === alarm.code) {
      return {
        code: alarm.code,
        title: `${alarm.code} 通讯认领待实签`,
        timeText,
        timeTrusted: alarm.time.offsetTrusted,
        state: 'active',
        stateLabel: '通讯已初领·待值守实签',
        detail: `通讯 ${slip.commCode} 已按原号 ${alarm.code} 初领（核对联 ${slip.slipNo}），值守员需按同一摘要确认：带旧证据继续或挂起补证。`,
        slipNo: slip.slipNo,
        slipStatus: slip.status,
      }
    }
    if (review) {
      return {
        code: alarm.code,
        title: `${alarm.code} 旧时刻待复核`,
        timeText,
        timeTrusted: alarm.time.offsetTrusted,
        state: 'waiting',
        stateLabel: review.state,
        detail: `${review.reason}；补证仅证明与 M31 同处交班范围，不能排除原联络归属 M31，${alarm.code} 不带走 M31 已有的联络。`,
      }
    }
    return {
      code: alarm.code,
      title: `${alarm.code} 报警待定位`,
      timeText,
      timeTrusted: alarm.time.offsetTrusted,
      state: 'active',
      stateLabel: '待定位',
      detail: alarm.note || '可在试算时段中查询并定位。',
    }
  })
}

export interface TracebackChainNode {
  label: string
  value: string
}

export interface CommTraceback {
  comm: CommContact | undefined
  slip: CheckSlip | undefined
  chain: TracebackChainNode[]
}

/** 已经认领的联络：按采用时的报警依据与原通讯时间回查。 */
export function tracebackByComm(state: LinkState, commCode: string): CommTraceback {
  const comm = state.contacts.find((item) => item.commCode === commCode)
  const slip = state.slips.find((item) => item.commCode === commCode)
  const chain: TracebackChainNode[] = []
  if (comm) {
    chain.push({
      label: '原通讯时间',
      value: `${comm.commTime.wall}${comm.commTime.offsetLabel ? ` ${comm.commTime.offsetLabel}` : '（偏移待核）'}`,
    })
  }
  if (slip) {
    chain.push({ label: '最初领取出动号', value: slip.initialClaim.alarmCode })
    const initialAlarm = state.alarms.find((a) => a.code === slip.initialClaim.alarmCode)
    chain.push({
      label: '初领时报警依据',
      value: initialAlarm
        ? `${initialAlarm.time.wall}${initialAlarm.time.offsetLabel ? ` ${initialAlarm.time.offsetLabel}` : '（无偏移）'} · ${initialAlarm.time.offsetSource}`
        : '报警记录缺失',
    })
    if (slip.signature) {
      chain.push({ label: '实签时间', value: slip.signature.signedAt })
      chain.push({ label: '实际采用出动号', value: slip.signature.adoptedAlarmCode })
      const adopted = state.alarms.find((a) => a.code === slip.signature?.adoptedAlarmCode)
      chain.push({
        label: '采用时报警时刻依据',
        value: adopted
          ? `${adopted.time.wall}${adopted.time.offsetLabel ? ` ${adopted.time.offsetLabel}` : '（无偏移）'}（绝对时刻 ${
              adopted.time.epochMs ? new Date(adopted.time.epochMs).toISOString() : '不可换算'
            }）`
          : '报警记录缺失',
      })
      chain.push({ label: '原许可结论', value: `${slip.signature.permissionNo}：${slip.signature.permissionDecision}` })
    } else {
      chain.push({ label: '实签状态', value: `尚未实签（${slip.status}）` })
    }
  }
  return { comm, slip, chain }
}

export interface AlarmTraceback {
  alarm: AlarmRecord
  slips: CheckSlip[]
  review: ReviewItem | undefined
}

/** 按出动号独立回查原始报警及其核对联。 */
export function tracebackByAlarm(state: LinkState, code: string): AlarmTraceback | null {
  const alarm = state.alarms.find((item) => item.code.trim().toUpperCase() === code.trim().toUpperCase())
  if (!alarm) return null
  const slips = state.slips.filter(
    (slip) =>
      slip.initialClaim.alarmCode === alarm.code ||
      slip.signature?.adoptedAlarmCode === alarm.code ||
      slip.candidateCodes.includes(alarm.code),
  )
  const review = state.reviewItems.find((item) => item.alarmCode === alarm.code)
  return { alarm, slips, review }
}
