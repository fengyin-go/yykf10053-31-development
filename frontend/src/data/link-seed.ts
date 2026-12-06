import type { LinkState } from '@/domain/alarm-link'

/**
 * 验收场景种子（S11：报警时刻定位 / 通讯出动核对联）。
 *
 * 时间锚点（全部按登记依据保存，不依赖浏览器当前时区）：
 * - M31：手机显示 00:15，报警终端戳带明确偏移 +08:00
 *        => 绝对时刻 2026-12-04T16:15:00Z。
 * - 通讯 COMM-20261205-01：原通讯时间 00:19（+08:00），摘要只提到前后相邻路段。
 * - M32：旧事件，墙面时刻 00:22，只有手抄日志、没有可信偏移；迟到补证把它
 *        放进同一夜班交班范围（2026-12-04 23:00 – 2026-12-05 01:00，+08:00），
 *        但补证不能证明那条联络专属 M31 或 M32。
 * - 核对联 HDL-20261205-01 已由通讯归档按原号 M31 初领，尚未实签；
 *   迟到补证已作为补证候选挂在联上，等待值守员按同一个摘要确认。
 */
export function buildSeedLinkState(): LinkState {
  return {
    version: 1,
    alarms: [
      {
        code: 'M31',
        name: '青石桥东侧匝道冒烟报警',
        type: '道路报警·疑似车辆火情',
        location: '青石桥东侧匝道至青石桥西岸路段之间',
        segments: ['青石桥东侧匝道', '青石桥西岸路段'],
        time: {
          wall: '2026-12-05 00:15',
          precision: 'minute',
          basis: 'explicit-offset',
          offsetMinutes: 480,
          offsetLabel: '+08:00',
          offsetSource: '报警终端时间戳随报警单携带明确时区偏移 +08:00',
          offsetTrusted: true,
          epochMs: Date.UTC(2026, 11, 4, 16, 15, 0),
          basisNote: '登记时刻 2026-12-05 00:15（UTC+08:00），偏移依据明确；手机换时区后仍按此依据显示 00:15',
        },
        verified: true,
        verifyNote: '指挥中心报警台已回拨报警人并核对调度录音，M31 报警真实存在',
        shiftRange: { startWall: '2026-12-04 23:00', endWall: '2026-12-05 01:00', offsetMinutes: 480 },
        owner: '夜班一组',
        note: '手机显示 00:15 的 M31；核对登记时刻与明确偏移后可作为试算定位的可信锚点。',
      },
      {
        code: 'M32',
        name: '青石桥西岸旧时刻补登报警',
        type: '道路报警·旧事件补登',
        location: '青石桥西岸路段至北环路桥相邻路段',
        segments: ['青石桥西岸路段', '北环路桥', '青石桥西岸路段'],
        time: {
          wall: '2026-12-05 00:22',
          precision: 'minute',
          basis: 'wall-only',
          offsetMinutes: null,
          offsetLabel: null,
          offsetSource: '旧值班纸质日志手抄墙面时刻，旧设备未记录时区，未见任何偏移依据',
          offsetTrusted: false,
          epochMs: null,
          basisNote: '仅有墙面时刻 2026-12-05 00:22，来源为手抄旧日志，无法确认绝对时刻与偏移',
        },
        verified: true,
        verifyNote: '报警台另有同一时段受理记录与出警单，M32 报警同样真实存在、可独立查询',
        shiftRange: { startWall: '2026-12-04 23:00', endWall: '2026-12-05 01:00', offsetMinutes: 480 },
        owner: '夜班二组',
        note: '没见偏移依据的 M32 留待核；迟到补证只把它放进同一交班范围，不能带走 M31 已有的联络。',
      },
    ],
    contacts: [
      {
        commCode: 'COMM-20261205-01',
        counterpart: '119 报警人（道路巡查手机）',
        commTime: {
          wall: '2026-12-05 00:19',
          precision: 'minute',
          basis: 'explicit-offset',
          offsetMinutes: 480,
          offsetLabel: '+08:00',
          offsetSource: '通讯录音系统时间戳（机房时钟，时区 +08:00）',
          offsetTrusted: true,
          epochMs: Date.UTC(2026, 11, 4, 16, 19, 0),
          basisNote: '原通讯时间 2026-12-05 00:19（UTC+08:00），介于 M31 的 00:15 与 M32 墙面 00:22 之间',
        },
        summary:
          '报警人称在青石桥西岸前后相邻路段看到浓烟：先提到东侧匝道口，随后又说在西桥面上，通话只描述前后相邻的路段，未给出可专属到单一报警的位置或标识。',
        rawExcerpt:
          '“……就青石桥这一带，西岸前后那段，我先说的匝道口，烟是从桥那边过来的……两段挨着，我也说不清算哪头……”（原始通话节选，未提及门牌号、桩号或唯一路口）',
        recorder: '通讯值守员 林岚',
      },
    ],
    evidences: [
      {
        id: 'ev-e01',
        kind: 'late-supplement',
        title: '夜班值班组交班核对单（迟到补证）',
        arrivedAt: '2026-12-06 09:40（UTC+08:00）',
        source: '12月4日夜班值班组（值班长 周屿）',
        content:
          '交班核对单载明：2026-12-04 夜班交班范围为 23:00 至次日 01:00（UTC+08:00）；M31、M32 均在本班处置序列内，M31 有终端时间戳 00:15（+08:00），M32 仅存手抄墙面时刻 00:22、未附时区偏移。该单只能证明两起报警同属一个交班范围，不能证明 00:19 那条联络专属于 M31 或 M32。',
        candidateCodes: ['M32'],
        shiftRange: { startWall: '2026-12-04 23:00', endWall: '2026-12-05 01:00', offsetMinutes: 480 },
        provesExclusive: false,
      },
    ],
    slips: [
      {
        id: 'slip-hdl-20261205-01',
        slipNo: 'HDL-20261205-01',
        commCode: 'COMM-20261205-01',
        commTimeWall: '2026-12-05 00:19',
        status: '已初领待实签',
        initialClaim: {
          alarmCode: 'M31',
          claimedAt: '2026-12-05 08:05（UTC+08:00）',
          claimedBy: '通讯归档岗 陈默',
          channel: '通讯记录归档 → 报警时刻定位（手机换时区后按登记偏移核对）→ 通讯出动核对联初领',
          reason:
            '手机端显示 M31 为 00:15，登记时刻带明确偏移 +08:00，与原通讯时间 00:19 相邻；归档时按原出动号 M31 领取该联络并建立核对联。',
          permissionNo: 'XK-M31-20261205',
          permissionNote: '原出动许可 XK-M31-20261205 签发给 M31 夜班出动；实签时按原号继续认领即可核对原许可是否可沿用。',
        },
        evidenceIds: ['ev-e01'],
        candidateCodes: ['M31', 'M32'],
        openItems: [
          {
            id: 'oi-offset',
            category: '时间依据',
            text: 'M32 缺少可信时区偏移依据（仅有墙面时刻 00:22），需值班组提供报警终端戳或调度台受理记录，才能按绝对时刻与 M31 区分',
            state: 'open',
          },
          {
            id: 'oi-segment',
            category: '归属区别',
            text: '联络原始内容只提到青石桥东侧匝道与西岸等前后相邻路段，需补证指明可专属到 M31 或 M32 的桩号、路口或通话定位',
            state: 'open',
          },
          {
            id: 'oi-shift',
            category: '交班范围',
            text: '需值班组书面确认 M31、M32 在 23:00–次日01:00 交班范围内的先后顺序与各自处置边界',
            state: 'open',
          },
        ],
        signature: null,
        timeline: [
          {
            at: '2026-12-05 08:05（UTC+08:00）',
            kind: '初领',
            text: '通讯归档已领取 COMM-20261205-01，最初领取出动号 M31（原许可 XK-M31-20261205）',
          },
          {
            at: '2026-12-06 09:40（UTC+08:00）',
            kind: '补证',
            text: '收到夜班值班组交班核对单（ev-e01）：M32 因同属 23:00–01:00 交班范围进入补证候选；补证不能排除原联络与 M32 的关联',
          },
        ],
        createdAt: '2026-12-05 08:05（UTC+08:00）',
        updatedAt: '2026-12-06 09:40（UTC+08:00）',
      },
    ],
    reviewItems: [
      {
        id: 'rv-m32',
        alarmCode: 'M32',
        wall: '2026-12-05 00:22',
        reason: '旧时刻来源不可确认：纸质手抄墙面时间，无明确时区偏移，无法换算绝对时刻参与精确定位',
        source: '旧值班日志 / 夜班交班核对单 ev-e01',
        state: '待复核',
        createdAt: '2026-12-06 09:45（UTC+08:00）',
        updatedAt: '2026-12-06 09:45（UTC+08:00）',
        notes: [
          {
            at: '2026-12-06 09:45（UTC+08:00）',
            text: '按规则写入通讯待复核清单；M32 不带走已被 M31 初领的 COMM-20261205-01。',
          },
        ],
      },
    ],
  }
}
