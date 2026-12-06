<template>
  <section class="page locate-page" data-testid="alarm-locate-page">
    <header class="page-head locate-head">
      <div class="locate-title">
        <h2>报警时刻定位</h2>
        <p class="page-desc">
          手机按试算时段查询、筛选和定位报警记录，供通讯记录认领对应联络。旧记录保留登记时的时间依据，
          <strong>手机当前时区不会重新解释旧记录</strong>。
        </p>
      </div>
      <div class="page-actions locate-head-actions">
        <div class="phone-chip" data-testid="phone-zone" :title="`浏览器时区：${phoneZone}`">
          <span class="phone-chip-dot" aria-hidden="true"></span>
          <span class="phone-chip-text">手机时区 {{ phoneZone }} · 折算 UTC{{ formatOffsetLabel(phoneOffset) }}</span>
          <label class="phone-offset-pick">
            <span class="sr-only">模拟手机时区偏移</span>
            <select v-model.number="phoneOffset" data-testid="phone-offset-select" aria-label="模拟手机时区偏移">
              <option v-for="opt in offsetOptions" :key="opt" :value="opt">UTC{{ formatOffsetLabel(opt) }}</option>
            </select>
          </label>
        </div>
        <button class="btn ghost" data-testid="reset-scenario" type="button" @click="confirmReset = true">
          恢复场景初始数据
        </button>
        <span v-if="confirmReset" class="reset-confirm" data-testid="reset-confirm">
          <button class="btn primary small" data-testid="reset-confirm-yes" type="button" @click="doReset">确认重置</button>
          <button class="btn ghost small" type="button" @click="confirmReset = false">取消</button>
        </span>
      </div>
    </header>

    <div v-if="notice" class="notice-bar" :class="notice.ok ? 'notice-ok' : 'notice-err'" data-testid="page-notice">
      {{ notice.message }}
      <button class="link" type="button" aria-label="关闭提示" @click="notice = null">×</button>
    </div>

    <!-- 试算时段查询 -->
    <form class="trial-panel" data-testid="trial-panel" @submit.prevent="runQuery">
      <div class="trial-title">试算时段查询 · 手机定位报警</div>
      <div class="trial-fields">
        <label class="trial-field">
          <span>试算开始（墙面时刻）</span>
          <input v-model="trial.start" type="datetime-local" data-testid="trial-start" />
        </label>
        <label class="trial-field">
          <span>试算结束（墙面时刻）</span>
          <input v-model="trial.end" type="datetime-local" data-testid="trial-end" />
        </label>
        <label class="trial-field trial-offset-field">
          <span>试算偏移</span>
          <select v-model.number="trial.offset" data-testid="trial-offset">
            <option v-for="opt in offsetOptions" :key="opt" :value="opt">UTC{{ formatOffsetLabel(opt) }}</option>
          </select>
        </label>
        <label class="trial-field trial-keyword-field">
          <span>筛选（编号 / 路段 / 地点）</span>
          <input v-model="keyword" data-testid="candidate-keyword" placeholder="如 M31、青石桥、匝道、西岸" />
        </label>
        <button class="btn primary trial-query-btn" data-testid="trial-query" type="submit">查询定位</button>
      </div>
      <div class="trial-presets">
        <button class="btn small" data-testid="preset-m31-0015" type="button" @click="applyM31Preset">
          围绕手机显示 00:15 试算（00:00–00:30 · +08:00）
        </button>
        <button class="btn small" data-testid="preset-shift" type="button" @click="applyShiftPreset">
          同一交班范围（12-04 23:00 – 12-05 01:00）
        </button>
        <button class="btn small" data-testid="use-phone-offset" type="button" @click="usePhoneOffset">
          试算偏移采用手机当前值
        </button>
        <button class="btn ghost small" data-testid="trial-reset" type="button" @click="resetTrial">重置试算条件</button>
      </div>
      <p class="trial-rule">
        定位规则：带明确偏移的报警按「登记墙面时刻 + 明确偏移」换算绝对时刻后比较；没有可信偏移依据的旧事件
        不做绝对换算，按墙面时刻粗匹配并进入下方「单独排序」组。换手机时区不会改写 M31 等旧记录的登记依据。
      </p>
    </form>

    <p class="locate-summary" data-testid="locate-summary">{{ summaryText }}</p>

    <div class="locate-grid">
      <div class="locate-main">
        <!-- 可信时间依据候选 -->
        <section class="result-group" data-testid="group-trusted">
          <h3>可信时间依据 · 按绝对时刻定位</h3>
          <div v-if="result.trusted.length" class="candidate-list">
            <article
              v-for="candidate in result.trusted"
              :key="candidate.alarm.code"
              class="candidate-card trusted-card"
              :class="{ flash: highlightCode === candidate.alarm.code }"
              :id="`candidate-card-${candidate.alarm.code}`"
              :data-testid="`candidate-${candidate.alarm.code}`"
              :data-code="candidate.alarm.code"
            >
              <div class="candidate-head">
                <span class="alarm-code" data-testid="candidate-code">{{ candidate.alarm.code }}</span>
                <span class="badge badge-ok">偏移依据明确</span>
                <span class="badge badge-verify">真实报警已核实</span>
                <span class="candidate-role">{{ roleText(candidate.role) }}</span>
              </div>
              <div class="candidate-time-line">
                <div class="time-block">
                  <span class="time-label">登记显示（原始墙面）</span>
                  <strong class="wall-time" :data-testid="`alarm-wall-${candidate.alarm.code}`">
                    {{ candidate.alarm.time.wall.slice(11) }}
                    <small>{{ candidate.alarm.time.wall.slice(0, 10) }}</small>
                  </strong>
                </div>
                <div class="time-block">
                  <span class="time-label">明确偏移</span>
                  <strong class="offset-time" :data-testid="`alarm-offset-${candidate.alarm.code}`">
                    {{ candidate.alarm.time.offsetLabel }}
                    <small>{{ candidate.alarm.time.offsetSource }}</small>
                  </strong>
                </div>
                <div class="time-block">
                  <span class="time-label">绝对时刻</span>
                  <strong class="epoch-time" :data-testid="`alarm-epoch-${candidate.alarm.code}`">
                    {{ candidate.absoluteMs ? new Date(candidate.absoluteMs).toISOString() : '不可换算' }}
                  </strong>
                </div>
                <div class="time-block">
                  <span class="time-label">按手机当前时区折算（仅展示）</span>
                  <strong class="phone-time" :data-testid="`alarm-phone-${candidate.alarm.code}`">
                    {{ candidate.absoluteMs ? phoneDisplay(candidate.absoluteMs) : '—' }}
                  </strong>
                </div>
              </div>
              <p class="candidate-name">{{ candidate.alarm.name }} · {{ candidate.alarm.type }}</p>
              <p class="candidate-location">📍 {{ candidate.alarm.location }}</p>
              <p class="segment-line">相邻路段：<span v-for="(seg, i) in candidate.alarm.segments" :key="seg" class="segment-tag">{{ seg }}<template v-if="i < candidate.alarm.segments.length - 1"> / </template></span></p>
              <ul class="reason-list">
                <li v-for="reason in candidate.matchReasons" :key="reason">{{ reason }}</li>
              </ul>
              <div class="candidate-actions">
                <button class="btn primary small" :data-testid="`open-slip-for-${candidate.alarm.code}`" type="button" @click="openSlipForAlarm(candidate.alarm.code)">
                  打开通讯核对联
                </button>
                <button class="btn small" :data-testid="`locate-alarm-${candidate.alarm.code}`" type="button" @click="focusCandidate(candidate.alarm.code)">
                  定位高亮
                </button>
                <button class="btn ghost small" :data-testid="`alarm-detail-open-${candidate.alarm.code}`" type="button" @click="openAlarm(candidate.alarm.code)">
                  查看原始报警
                </button>
              </div>
            </article>
          </div>
          <p v-else class="group-empty">当前试算时段没有命中带明确偏移的报警，可放宽时段或切换到交班范围预设。</p>
        </section>

        <!-- 旧时刻单独排序组 -->
        <section class="result-group old-group" data-testid="group-undetermined">
          <h3>绝对时刻无法确认的旧事件 · 单独排序</h3>
          <p class="group-hint">这组记录没有可信偏移依据，不参与绝对时刻排序，仅按登记墙面时刻排列；来源不确定的旧时刻同时写入通讯待复核清单。</p>
          <div v-if="result.undetermined.length" class="candidate-list">
            <article
              v-for="candidate in result.undetermined"
              :key="candidate.alarm.code"
              class="candidate-card old-card"
              :class="{ flash: highlightCode === candidate.alarm.code }"
              :id="`candidate-card-${candidate.alarm.code}`"
              :data-testid="`candidate-${candidate.alarm.code}`"
              :data-code="candidate.alarm.code"
            >
              <div class="candidate-head">
                <span class="alarm-code">{{ candidate.alarm.code }}</span>
                <span class="badge badge-warn" :data-testid="`alarm-offset-${candidate.alarm.code}`">无可信偏移依据</span>
                <span class="badge badge-verify">真实报警已核实</span>
                <span class="candidate-role">{{ roleText(candidate.role) }}</span>
              </div>
              <div class="candidate-time-line">
                <div class="time-block">
                  <span class="time-label">登记墙面时刻（无法确认绝对时刻）</span>
                  <strong class="wall-time" :data-testid="`alarm-wall-${candidate.alarm.code}`">
                    {{ candidate.alarm.time.wall.slice(11) }}
                    <small>{{ candidate.alarm.time.wall.slice(0, 10) }} · 单独排序</small>
                  </strong>
                </div>
                <div class="time-block wide">
                  <span class="time-label">时间依据</span>
                  <strong class="offset-time">{{ candidate.alarm.time.offsetSource }}</strong>
                </div>
              </div>
              <p class="candidate-name">{{ candidate.alarm.name }} · {{ candidate.alarm.type }}</p>
              <p class="candidate-location">📍 {{ candidate.alarm.location }}</p>
              <p class="segment-line">相邻路段：<span v-for="(seg, i) in candidate.alarm.segments" :key="seg" class="segment-tag">{{ seg }}<template v-if="i < candidate.alarm.segments.length - 1"> / </template></span></p>
              <ul class="reason-list">
                <li v-for="reason in candidate.matchReasons" :key="reason">{{ reason }}</li>
              </ul>
              <div class="candidate-actions">
                <button class="btn primary small" :data-testid="`open-slip-for-${candidate.alarm.code}`" type="button" @click="openSlipForAlarm(candidate.alarm.code)">
                  查看补证候选与核对联
                </button>
                <button class="btn small" :data-testid="`goto-review-${candidate.alarm.code}`" type="button" @click="scrollToReview">
                  查看通讯待复核清单
                </button>
                <button class="btn ghost small" :data-testid="`alarm-detail-open-${candidate.alarm.code}`" type="button" @click="openAlarm(candidate.alarm.code)">
                  查看原始报警
                </button>
              </div>
            </article>
          </div>
          <p v-else class="group-empty">当前墙面试算时段没有匹配到偏移依据缺失的旧事件。</p>
        </section>

        <!-- 原始报警档案 -->
        <section class="registry-panel" data-testid="alarm-registry-panel">
          <div class="section-head">
            <h3>原始报警档案</h3>
            <span class="section-count">两个原始报警都独立可查，不受试算筛选影响</span>
          </div>
          <div class="table-scroll">
            <table class="data-table alarm-registry-table" data-testid="alarm-registry">
              <thead>
                <tr>
                  <th>出动号</th>
                  <th>登记时刻 / 偏移依据</th>
                  <th>地点与相邻路段</th>
                  <th>核实</th>
                  <th>联动办理</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="alarm in state.alarms" :key="alarm.code" :data-testid="`alarm-row-${alarm.code}`">
                  <td><strong>{{ alarm.code }}</strong></td>
                  <td>
                    <div>{{ alarm.time.wall }}</div>
                    <div class="cell-sub">
                      {{ alarm.time.offsetLabel ? `明确偏移 ${alarm.time.offsetLabel}` : '无可信偏移 · 旧时刻待核' }}
                    </div>
                  </td>
                  <td>
                    <div>{{ alarm.location }}</div>
                    <div class="cell-sub">{{ alarm.segments.join(' / ') }}</div>
                  </td>
                  <td>
                    <span class="badge" :class="alarm.verified ? 'badge-ok' : 'badge-warn'">
                      {{ alarm.verified ? '真实存在' : '待核实' }}
                    </span>
                  </td>
                  <td class="cell-sub">{{ todoOf(alarm.code)?.stateLabel ?? '—' }}</td>
                  <td class="row-actions">
                    <button class="link" :data-testid="`alarm-detail-open-${alarm.code}`" type="button" @click="openAlarm(alarm.code)">原始报警</button>
                    <button class="link" :data-testid="`registry-slip-${alarm.code}`" type="button" @click="openSlipForAlarm(alarm.code)">核对联</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <!-- 核对联列表 -->
        <section id="slips" class="slip-list-panel" data-testid="slip-list">
          <div class="section-head">
            <h3>通讯出动核对联</h3>
            <button class="btn small" data-testid="show-claim-form" type="button" @click="toggleClaimForm">
              {{ showClaimForm ? '收起认领表单' : '为通讯记录新建认领核对联' }}
            </button>
          </div>
          <p class="section-note">
            通讯摘要用<strong>通讯出动核对联</strong>保存最初领取与实际采用的出动号。重开核对联可分别查
            <strong>初领、实签、补证候选与未结事项</strong>；既有已签摘要不会被重算。
          </p>

          <form v-if="showClaimForm" class="claim-form" data-testid="claim-form" @submit.prevent="submitClaim">
            <label class="claim-field">
              <span>通讯编号（来自通讯记录台账）</span>
              <select v-model="claim.commCode" data-testid="claim-comm-select">
                <option value="" disabled>请选择通讯</option>
                <option v-for="opt in commOptions" :key="opt.code" :value="opt.code">{{ opt.label }}</option>
              </select>
            </label>
            <label class="claim-field">
              <span>按试算定位认领的报警出动号</span>
              <select v-model="claim.alarmCode" data-testid="claim-alarm-select">
                <option v-for="alarm in state.alarms" :key="alarm.code" :value="alarm.code">
                  {{ alarm.code }}（{{ alarm.time.wall }}{{ alarm.time.offsetLabel ? ' ' + alarm.time.offsetLabel : ' 无偏移' }}）
                </option>
              </select>
            </label>
            <label class="claim-field claim-operator">
              <span>认领人</span>
              <input v-model="claim.claimedBy" data-testid="claim-operator" placeholder="通讯归档岗" />
            </label>
            <button class="btn primary" data-testid="claim-submit" type="submit">建立初领核对联</button>
            <p v-if="claimError" class="error-text" data-testid="claim-error">{{ claimError }}</p>
          </form>

          <article
            v-for="slip in state.slips"
            :key="slip.id"
            class="slip-card"
            :data-testid="`slip-card-${slip.slipNo}`"
            :data-status="slip.status"
          >
            <div class="slip-card-main">
              <div class="slip-card-head">
                <strong class="slip-card-no">{{ slip.slipNo }}</strong>
                <span class="state-pill" :class="`slip-status-${slip.status}`" data-testid="slip-card-status">{{ slip.status }}</span>
              </div>
              <p class="slip-card-comm">通讯 {{ slip.commCode }} · 原通讯时间 {{ slip.commTimeWall }}</p>
              <p class="slip-card-summary">{{ contactSummary(slip.commCode) }}</p>
              <div class="slip-card-numbers">
                <span>最初领取：<strong data-testid="slip-card-initial">{{ slip.initialClaim.alarmCode }}</strong></span>
                <span v-if="slip.signature">实际采用：<strong class="adopted" data-testid="slip-card-adopted">{{ slip.signature.adoptedAlarmCode }}</strong></span>
                <span v-else>实际采用：<em>待值守实签</em></span>
                <span>补证候选：{{ slip.candidateCodes.join('、') }}</span>
              </div>
            </div>
            <div class="slip-card-actions">
              <button class="btn primary small" :data-testid="`open-slip-${slip.slipNo}`" type="button" @click="openSlipById(slip.id)">
                重开核对联
              </button>
            </div>
          </article>
        </section>
      </div>

      <aside class="locate-side">
        <!-- 任务待办 -->
        <section class="side-panel" data-testid="mission-todos">
          <h3>任务待办</h3>
          <p class="section-note">任务待办依据核对联办理状态同步更新，任务与通讯两个入口共用同一份核对联。</p>
          <article
            v-for="todo in todos"
            :key="todo.code"
            class="todo-card"
            :data-testid="`todo-${todo.code}`"
            :data-state="todo.state"
          >
            <div class="todo-top">
              <strong>{{ todo.code }}</strong>
              <span class="state-pill" :class="`state-${todo.state}`">{{ todo.stateLabel }}</span>
            </div>
            <p class="todo-time">{{ todo.timeText }}</p>
            <p class="todo-detail">{{ todo.detail }}</p>
            <button v-if="todo.slipNo" class="link" :data-testid="`todo-open-${todo.code}`" type="button" @click="openSlipByNo(todo.slipNo ?? '')">
              打开核对联 {{ todo.slipNo }}
            </button>
          </article>
        </section>

        <!-- 通讯待复核清单 -->
        <section class="side-panel review-panel" data-testid="review-list">
          <h3>通讯待复核清单</h3>
          <p class="section-note">不能确定来源的旧时刻写入本清单；没有可信偏移的 M32 留待核，不带走 M31 已有的联络。</p>
          <article v-for="item in state.reviewItems" :key="item.id" class="review-card" :data-testid="`review-item-${item.alarmCode}`">
            <div class="todo-top">
              <strong>{{ item.alarmCode }} · {{ item.wall }}</strong>
              <span class="state-pill" :data-testid="`review-state-${item.alarmCode}`" :data-state="item.state">{{ item.state }}</span>
            </div>
            <p class="review-reason">{{ item.reason }}</p>
            <p class="cell-sub">来源：{{ item.source }}</p>
            <div class="review-actions">
              <button class="link" :data-testid="`review-start-${item.alarmCode}`" type="button" @click="reviewAction(item.id, '复核中', '值守员开始核对偏移依据')">开始复核</button>
              <button class="link" :data-testid="`review-keep-${item.alarmCode}`" type="button" @click="reviewAction(item.id, '维持待核', '仍未取得可信偏移依据，维持待核')">维持待核</button>
              <button class="link" :data-testid="`review-offset-${item.alarmCode}`" type="button" @click="reviewAction(item.id, '已补偏移依据', '已收到值班组可信偏移依据并归档，可重新试算定位')">补入偏移依据</button>
            </div>
          </article>
        </section>

        <!-- 回查 -->
        <section class="side-panel traceback-panel" data-testid="traceback-panel">
          <h3>认领回查</h3>
          <p class="section-note">已经认领的联络，可按采用时的报警与原通讯时间回查。</p>
          <div class="trace-comm" data-testid="traceback-comm">
            <dl v-if="commTrace.chain.length" class="trace-dl">
              <template v-for="node in commTrace.chain" :key="node.label">
                <dt>{{ node.label }}</dt>
                <dd>{{ node.value }}</dd>
              </template>
            </dl>
            <p v-else class="group-empty">暂无认领链路。</p>
            <button
              v-if="commTrace.slip"
              class="link"
              data-testid="traceback-open-slip"
              type="button"
              @click="openSlipById(commTrace.slip?.id ?? '')"
            >
              重开该联络核对联
            </button>
          </div>
          <form class="trace-alarm-form" @submit.prevent="runAlarmTrace">
            <input v-model="traceCode" data-testid="traceback-alarm-input" placeholder="输入出动号，如 M31 / M32" />
            <button class="btn small" data-testid="traceback-alarm-query" type="submit">按出动号回查</button>
          </form>
          <div v-if="alarmTrace" class="trace-alarm-result" data-testid="traceback-alarm-result">
            <div class="todo-top">
              <strong>{{ alarmTrace.alarm.code }}</strong>
              <span class="badge" :class="alarmTrace.alarm.verified ? 'badge-ok' : 'badge-warn'">
                {{ alarmTrace.alarm.verified ? '报警真实存在' : '待核实' }}
              </span>
            </div>
            <p>{{ alarmTrace.alarm.time.wall }} {{ alarmTrace.alarm.time.offsetLabel ?? '（无偏移依据）' }}</p>
            <p v-for="slip in alarmTrace.slips" :key="slip.id" class="trace-slip-line">
              核对联 {{ slip.slipNo }}：初领 {{ slip.initialClaim.alarmCode }}<template v-if="slip.signature"> → 实签采用 {{ slip.signature.adoptedAlarmCode }}</template>（{{ slip.status }}）
            </p>
            <p v-if="!alarmTrace.slips.length" class="cell-sub">该报警暂无通讯核对联。</p>
            <p v-if="alarmTrace.review" class="cell-sub">待复核清单状态：{{ alarmTrace.review.state }}</p>
          </div>
          <p v-else-if="traceMiss" class="error-text" data-testid="traceback-miss">找不到出动号「{{ traceCode }}」的原始报警</p>
        </section>
      </aside>
    </div>

    <!-- 核对联弹窗：初领 / 补证候选 / 未结事项 / 实签 -->
    <div v-if="activeSlip" class="modal-backdrop slip-backdrop" data-testid="slip-modal" @click.self="closeSlip">
      <div class="modal slip-dialog" role="dialog" aria-modal="true" aria-label="通讯出动核对联" data-testid="slip-dialog">
        <header class="modal-head">
          <div>
            <h3>通讯出动核对联 <span class="slip-no">{{ activeSlip.slipNo }}</span></h3>
            <p class="modal-sub">通讯 {{ activeSlip.commCode }} · 原通讯时间 {{ activeSlip.commTimeWall }}</p>
          </div>
          <button class="btn ghost" data-testid="slip-close" type="button" @click="closeSlip">关闭</button>
        </header>

        <div class="slip-status-line">
          <span class="state-pill" :class="`slip-status-${activeSlip.status}`" data-testid="slip-status">{{ activeSlip.status }}</span>
          <span v-if="modalMessage" class="modal-message" :class="modalOk ? 'ok-text' : 'error-text'" data-testid="slip-message">{{ modalMessage }}</span>
        </div>

        <div class="comm-summary-box" data-testid="slip-summary-box">
          <span class="box-label">通讯摘要 · 值守员按同一个摘要确认</span>
          <p class="summary-text" data-testid="slip-summary">{{ activeContact?.summary ?? '（通讯摘要缺失）' }}</p>
          <p class="raw-excerpt">原始内容：{{ activeContact?.rawExcerpt ?? '—' }}</p>
        </div>

        <!-- ① 初领 -->
        <section class="slip-section" data-testid="slip-section-initial">
          <h4>① 初领 · 最初领取的出动号</h4>
          <dl class="slip-grid">
            <div class="grid-cell">
              <dt>最初领取出动号</dt>
              <dd><strong class="big-code" data-testid="slip-initial-number">{{ activeSlip.initialClaim.alarmCode }}</strong></dd>
            </div>
            <div class="grid-cell">
              <dt>初领时间</dt>
              <dd data-testid="slip-initial-at">{{ activeSlip.initialClaim.claimedAt }}</dd>
            </div>
            <div class="grid-cell">
              <dt>领取人</dt>
              <dd>{{ activeSlip.initialClaim.claimedBy }}</dd>
            </div>
            <div class="grid-cell">
              <dt>原出动许可号</dt>
              <dd data-testid="slip-permission-no">{{ activeSlip.initialClaim.permissionNo }}</dd>
            </div>
            <div class="grid-cell span-2">
              <dt>领取入口 / 渠道</dt>
              <dd data-testid="slip-initial-channel">{{ activeSlip.initialClaim.channel }}</dd>
            </div>
            <div class="grid-cell span-2">
              <dt>初领理由</dt>
              <dd>{{ activeSlip.initialClaim.reason }}</dd>
            </div>
            <div class="grid-cell span-2">
              <dt>原许可说明</dt>
              <dd>{{ activeSlip.initialClaim.permissionNote }}</dd>
            </div>
          </dl>
        </section>

        <!-- ② 补证候选 -->
        <section class="slip-section" data-testid="slip-section-candidates">
          <h4>② 补证候选 · 两个候选都符合报警范围</h4>
          <div class="candidate-slip-list">
            <article
              v-for="code in activeSlip.candidateCodes"
              :key="code"
              class="candidate-slip-row"
              :data-testid="`slip-candidate-${code}`"
            >
              <div class="candidate-slip-head">
                <strong class="alarm-code">{{ code }}</strong>
                <span class="role-badge" :class="roleClass(activeSlip, code)" data-testid="slip-candidate-role">{{ roleLabel(activeSlip, code) }}</span>
                <span v-if="alarmByCode(code)?.verified" class="badge badge-verify">两起报警均真实·独立可查</span>
              </div>
              <p class="cand-time">
                登记时刻：{{ alarmByCode(code)?.time.wall }}
                <template v-if="alarmByCode(code)?.time.offsetLabel">（明确偏移 {{ alarmByCode(code)?.time.offsetLabel }}）</template>
                <template v-else>（<strong class="warn-text">无可信偏移依据</strong>）</template>
              </p>
              <p class="cand-loc">{{ alarmByCode(code)?.location }}</p>
              <p class="cand-reasons">{{ candidateReason(activeSlip, code) }}</p>
            </article>
          </div>

          <div class="evidence-list" data-testid="slip-evidence-list">
            <article
              v-for="evidence in evidencesOfSlip"
              :key="evidence.id"
              class="evidence-card"
              :data-testid="`slip-evidence-${evidence.id}`"
            >
              <div class="evidence-head">
                <strong>{{ evidence.title }}</strong>
                <span>{{ evidence.arrivedAt }} · {{ evidence.source }}</span>
              </div>
              <p>{{ evidence.content }}</p>
              <p class="evidence-flags">
                指向候选：{{ evidence.candidateCodes.join('、') || '—' }}；
                能否证明联络专属：{{ evidence.provesExclusive ? '能' : '不能（仅证明同一交班范围，不能排除原联络归属）' }}
              </p>
            </article>
            <p v-if="!evidencesOfSlip.length" class="group-empty">暂无补证材料。</p>
          </div>

          <form class="evidence-form" data-testid="evidence-form" @submit.prevent="submitEvidence">
            <input v-model="evidenceTitle" data-testid="evidence-title" placeholder="补证标题（可选，默认「值班组补证」）" />
            <textarea v-model="evidenceText" rows="2" data-testid="evidence-text" placeholder="登记迟到补证 / 区别信息内容…"></textarea>
            <select v-model="evidenceCandidate" data-testid="evidence-candidate" aria-label="补证指向候选">
              <option v-for="alarm in state.alarms" :key="alarm.code" :value="alarm.code">指向候选 {{ alarm.code }}</option>
            </select>
            <button class="btn" data-testid="evidence-add" type="submit">登记补证留痕</button>
          </form>
        </section>

        <!-- ③ 未结事项 -->
        <section class="slip-section" data-testid="slip-section-open">
          <h4>③ 未结事项 · 需等待的区别信息</h4>
          <ul class="open-item-list">
            <li
              v-for="item in activeSlip.openItems"
              :key="item.id"
              class="open-item"
              :data-testid="`open-item-${item.id}`"
              :data-state="item.state"
            >
              <div class="open-item-line">
                <span class="item-category">{{ item.category }}</span>
                <span class="item-text">{{ item.text }}</span>
                <span class="state-pill" :class="`item-state-${item.state}`" data-testid="open-item-state">{{ openStateLabel(item.state) }}</span>
              </div>
              <p v-if="item.resolution" class="item-resolution">{{ item.resolution }}</p>
            </li>
          </ul>
        </section>

        <!-- ④ 实签 -->
        <section class="slip-section sign-section" data-testid="slip-section-sign">
          <h4>④ 实签 · 值守员按同一个摘要确认</h4>
          <template v-if="!activeSlip.signature">
            <p class="sign-guidance">
              两个候选都符合报警范围时：选择<strong>按原号继续认领</strong>，可体现原许可是否可沿用，并带旧证据继续办；
              或<strong>挂起</strong>，明确等待下方时间偏移、路段归属、交班范围等区别信息。M32 没有可信偏移，不能带走 M31 已有的联络。
            </p>
            <label class="signer-field">
              <span>签署值守员</span>
              <input v-model="signerName" data-testid="signer-name" placeholder="值守员（值班长）" />
            </label>
            <div class="sign-actions">
              <button class="btn primary big" data-testid="sign-continue-M31" type="button" @click="doSign">
                带旧证据继续办：按原号 {{ activeSlip.initialClaim.alarmCode }} 认领并实签
              </button>
              <button class="btn warn big" data-testid="suspend-slip" type="button" @click="doSuspend">
                挂起：等待值班组补证
              </button>
            </div>
          </template>
          <div v-else class="signature-record" data-testid="slip-signature">
            <dl class="slip-grid">
              <div class="grid-cell">
                <dt>最初领取出动号（留档）</dt>
                <dd><strong class="big-code" data-testid="slip-signed-initial">{{ activeSlip.signature.initialAlarmCode }}</strong></dd>
              </div>
              <div class="grid-cell">
                <dt>实际采用出动号</dt>
                <dd><strong class="big-code adopted" data-testid="slip-adopted-number">{{ activeSlip.signature.adoptedAlarmCode }}</strong></dd>
              </div>
              <div class="grid-cell">
                <dt>签署人 / 实签时间</dt>
                <dd data-testid="slip-signed-at">{{ activeSlip.signature.signer }} · {{ activeSlip.signature.signedAt }}</dd>
              </div>
              <div class="grid-cell">
                <dt>原许可结论</dt>
                <dd data-testid="slip-permission-decision">{{ activeSlip.signature.permissionNo }}：{{ activeSlip.signature.permissionDecision }}（原许可可沿用）</dd>
              </div>
              <div class="grid-cell span-2">
                <dt>采用时的报警时刻依据</dt>
                <dd>{{ activeSlip.signature.adoptedTimeWall }} {{ activeSlip.signature.adoptedOffsetLabel }}</dd>
              </div>
              <div class="grid-cell span-2">
                <dt>冻结的通讯摘要快照</dt>
                <dd class="frozen-summary" data-testid="slip-signed-summary">{{ activeSlip.signature.summarySnapshot }}</dd>
              </div>
              <div class="grid-cell span-2">
                <dt>实签说明</dt>
                <dd>{{ activeSlip.signature.note }}</dd>
              </div>
            </dl>
            <p class="frozen-note" data-testid="signed-frozen-note">
              ✓ 既有已签摘要不会被重算：重开本联仍可分别查初领、实签、补证候选与未结事项；之后追加的补证只在时间线留痕。
            </p>
          </div>
        </section>

        <!-- 时间线 -->
        <section class="slip-section" data-testid="slip-timeline-section">
          <h4>办理时间线</h4>
          <ol class="timeline-list" data-testid="slip-timeline">
            <li v-for="(event, index) in activeSlip.timeline" :key="index" :data-kind="event.kind">
              <span class="tl-kind">{{ event.kind }}</span>
              <span class="tl-at">{{ event.at }}</span>
              <span class="tl-text">{{ event.text }}</span>
            </li>
          </ol>
        </section>
      </div>
    </div>

    <!-- 从通讯台账带入、但尚无核对联时的快速认领弹窗 -->
    <div v-if="claimModal" class="modal-backdrop" data-testid="claim-modal" @click.self="closeClaimModal">
      <div class="modal claim-modal-dialog" role="dialog" aria-modal="true" data-testid="claim-dialog">
        <header class="modal-head">
          <div>
            <h3>为通讯记录建立初领核对联</h3>
            <p class="modal-sub">通讯 {{ claim.commCode }} 尚未建立核对联，请选择试算定位到的报警出动号。</p>
          </div>
          <button class="btn ghost" data-testid="claim-modal-close" type="button" @click="closeClaimModal">关闭</button>
        </header>
        <form @submit.prevent="submitClaim">
          <label class="claim-field">
            <span>认领报警出动号</span>
            <select v-model="claim.alarmCode" data-testid="claim-modal-alarm-select">
              <option v-for="alarm in state.alarms" :key="alarm.code" :value="alarm.code">
                {{ alarm.code }}（{{ alarm.time.wall }}{{ alarm.time.offsetLabel ? ' ' + alarm.time.offsetLabel : ' 无偏移' }}）
              </option>
            </select>
          </label>
          <label class="claim-field">
            <span>认领人</span>
            <input v-model="claim.claimedBy" data-testid="claim-modal-operator" placeholder="通讯归档岗" />
          </label>
          <p v-if="claimError" class="error-text">{{ claimError }}</p>
          <div class="page-actions">
            <button class="btn" type="button" @click="closeClaimModal">取消</button>
            <button class="btn primary" data-testid="claim-modal-submit" type="submit">建立初领核对联</button>
          </div>
        </form>
      </div>
    </div>

    <!-- 原始报警档案详情 -->
    <div v-if="activeAlarmCode" class="modal-backdrop" data-testid="alarm-detail-modal" @click.self="closeAlarm">
      <div class="modal alarm-modal" role="dialog" aria-modal="true" data-testid="alarm-dialog">
        <header class="modal-head">
          <div>
            <h3>原始报警 {{ activeAlarm?.code }} <span class="badge" :class="activeAlarm?.verified ? 'badge-ok' : 'badge-warn'">
              {{ activeAlarm?.verified ? '报警真实存在' : '待核实' }}
            </span></h3>
            <p class="modal-sub">{{ activeAlarm?.name }} · {{ activeAlarm?.type }}</p>
          </div>
          <button class="btn ghost" data-testid="alarm-detail-close" type="button" @click="closeAlarm">关闭</button>
        </header>
        <dl v-if="activeAlarm" class="slip-grid alarm-detail-grid">
          <div class="grid-cell span-2"><dt>事发地点</dt><dd>{{ activeAlarm.location }}</dd></div>
          <div class="grid-cell span-2"><dt>原始内容提到的相邻路段</dt><dd>{{ activeAlarm.segments.join('、') }}</dd></div>
          <div class="grid-cell">
            <dt>登记墙面时刻</dt>
            <dd data-testid="alarm-detail-wall">{{ activeAlarm.time.wall }}</dd>
          </div>
          <div class="grid-cell">
            <dt>偏移依据</dt>
            <dd data-testid="alarm-detail-offset">
              {{ activeAlarm.time.offsetLabel ? `明确偏移 ${activeAlarm.time.offsetLabel}` : '无可信偏移' }}
              <br /><span class="cell-sub">{{ activeAlarm.time.offsetSource }}</span>
            </dd>
          </div>
          <div class="grid-cell">
            <dt>绝对时刻</dt>
            <dd>{{ activeAlarm.time.epochMs ? new Date(activeAlarm.time.epochMs).toISOString() : '不可换算（旧时刻待核）' }}</dd>
          </div>
          <div class="grid-cell">
            <dt>按手机当前时区折算</dt>
            <dd>{{ activeAlarm.time.epochMs ? phoneDisplay(activeAlarm.time.epochMs) : '—' }}</dd>
          </div>
          <div class="grid-cell span-2"><dt>时间依据说明</dt><dd>{{ activeAlarm.time.basisNote }}</dd></div>
          <div v-if="activeAlarm.shiftRange" class="grid-cell span-2">
            <dt>交班范围依据</dt>
            <dd>{{ activeAlarm.shiftRange.startWall }} – {{ activeAlarm.shiftRange.endWall }}（UTC{{ formatOffsetLabel(activeAlarm.shiftRange.offsetMinutes) }}）</dd>
          </div>
          <div class="grid-cell span-2"><dt>核实情况</dt><dd>{{ activeAlarm.verifyNote }}</dd></div>
          <div class="grid-cell span-2"><dt>备注</dt><dd>{{ activeAlarm.note }}</dd></div>
        </dl>
        <div class="alarm-detail-slips">
          <h4>关联核对联</h4>
          <p v-if="alarmLinkedSlips.length === 0" class="group-empty">暂无核对联关联。</p>
          <button
            v-for="slip in alarmLinkedSlips"
            :key="slip.id"
            class="btn small"
            :data-testid="`alarm-detail-slip-${slip.slipNo}`"
            type="button"
            @click="openSlipById(slip.id)"
          >
            打开 {{ slip.slipNo }}（{{ slip.status }} · 初领 {{ slip.initialClaim.alarmCode }}<template v-if="slip.signature"> · 实签 {{ slip.signature.adoptedAlarmCode }}</template>）
          </button>
        </div>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'

import { listRows } from '@/data/local-store'
import {
  addSlipEvidence,
  claimCommFromLedger,
  ensureLedgerSync,
  getAlarmTraceback,
  getCommTraceback,
  getLinkSnapshot,
  getMissionTodos,
  queryAlarmWindow,
  resetAlarmScenario,
  signSlipWithOriginal,
  suspendCheckSlip,
  updateReviewItem,
} from '@/api/link-service'
import {
  evaluateAlarm,
  findSlip,
  formatOffsetLabel,
  epochToOffsetWall,
  phoneOffsetMinutes,
  detectTimeZone,
  type ActionResult,
  type AlarmRecord,
  type CheckSlip,
  type CommTraceback,
  type LocateResult,
  type LinkState,
  type MissionTodo,
  type ReviewItem,
  type TrialQuery,
} from '@/domain/alarm-link'

const route = useRoute()

/* ---------------- 时区与试算条件 ---------------- */

const offsetOptions = [
  -720, -660, -600, -540, -480, -420, -360, -300, -240, -180, -120, -60, 0,
  60, 120, 180, 240, 300, 330, 360, 420, 480, 540, 570, 600, 660, 720, 765, 780, 825, 840,
]

const phoneZone = ref(detectTimeZone())
const phoneOffset = ref(phoneOffsetMinutes())

const defaultTrial = () => ({ start: '2026-12-05T00:00', end: '2026-12-05T00:30', offset: 480 })
const trial = ref(defaultTrial())
const keyword = ref('')

function currentQuery(): TrialQuery {
  return {
    startWall: trial.value.start,
    endWall: trial.value.end,
    offsetMinutes: trial.value.offset,
    keyword: keyword.value,
  }
}

function phoneDisplay(epochMs: number): string {
  return `${epochToOffsetWall(epochMs, phoneOffset.value)}（UTC${formatOffsetLabel(phoneOffset.value)}）`
}

function applyM31Preset() {
  trial.value = { start: '2026-12-05T00:00', end: '2026-12-05T00:30', offset: 480 }
  keyword.value = ''
  runQuery()
}

function applyShiftPreset() {
  trial.value = { start: '2026-12-04T23:00', end: '2026-12-05T01:00', offset: 480 }
  keyword.value = ''
  runQuery()
}

function usePhoneOffset() {
  trial.value.offset = phoneOffset.value
  runQuery()
}

function resetTrial() {
  trial.value = defaultTrial()
  keyword.value = ''
  runQuery()
}

/* ---------------- 状态加载与刷新 ---------------- */

const state = ref<LinkState>(getLinkSnapshot())
const result = ref<LocateResult>(queryAlarmWindow(currentQuery()))
const todos = ref<MissionTodo[]>(getMissionTodos())
const traceCommCode = ref('COMM-20261205-01')
const commTrace = ref<CommTraceback>(getCommTraceback(traceCommCode.value))
const traceCode = ref('')
const alarmTrace = ref<ReturnType<typeof getAlarmTraceback> | null>(getAlarmTraceback('M31'))

const notice = ref<ActionResult | null>(null)
const highlightCode = ref('')
const confirmReset = ref(false)

function refreshAll() {
  state.value = getLinkSnapshot()
  result.value = queryAlarmWindow(currentQuery())
  todos.value = getMissionTodos()
  commTrace.value = getCommTraceback(traceCommCode.value)
  if (traceCode.value.trim()) {
    alarmTrace.value = getAlarmTraceback(traceCode.value.trim())
  }
}

function runQuery() {
  result.value = queryAlarmWindow(currentQuery())
}

const summaryText = computed(() => {
  const win = result.value.windowMs
  const windowText = win
    ? `${epochToOffsetWall(win.start, trial.value.offset)} ~ ${epochToOffsetWall(win.end, trial.value.offset)}（试算 UTC${formatOffsetLabel(trial.value.offset)}）`
    : '无效时段'
  return `试算时段 ${windowText}：命中可信报警 ${result.value.trusted.length} 起；绝对时刻待确认旧事件 ${result.value.undetermined.length} 起（单独排序），候选合计 ${result.value.total} 个。`
})

function todoOf(code: string): MissionTodo | undefined {
  return todos.value.find((item) => item.code === code)
}

function alarmByCode(code: string | undefined): AlarmRecord | undefined {
  if (!code) return undefined
  return state.value.alarms.find((alarm) => alarm.code === code)
}

function contactSummary(commCode: string): string {
  return state.value.contacts.find((contact) => contact.commCode === commCode)?.summary ?? '（该通讯来自台账，尚未补录摘要快照）'
}

function roleText(role: 'initial' | 'supplement' | 'plain'): string {
  if (role === 'initial') return '初领原号'
  if (role === 'supplement') return '补证候选'
  return '报警候选'
}

function focusCandidate(code: string) {
  highlightCode.value = code
  void nextTick(() => {
    document.getElementById(`candidate-card-${code}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  })
  window.setTimeout(() => {
    if (highlightCode.value === code) highlightCode.value = ''
  }, 2200)
}

function scrollToReview() {
  document.querySelector('[data-testid="review-list"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

/* ---------------- 核对联弹窗 ---------------- */

const activeSlipId = ref<string | null>(null)
const activeSlip = computed<CheckSlip | undefined>(() =>
  activeSlipId.value ? state.value.slips.find((slip) => slip.id === activeSlipId.value) : undefined,
)
const activeContact = computed(() =>
  activeSlip.value ? state.value.contacts.find((contact) => contact.commCode === activeSlip.value?.commCode) : undefined,
)
const evidencesOfSlip = computed(() =>
  activeSlip.value
    ? state.value.evidences.filter((evidence) => activeSlip.value?.evidenceIds.includes(evidence.id))
    : [],
)

const modalMessage = ref('')
const modalOk = ref(true)
const signerName = ref('')
const evidenceTitle = ref('')
const evidenceText = ref('')
const evidenceCandidate = ref('M32')

function openSlipById(id: string) {
  const slip = state.value.slips.find((item) => item.id === id)
  if (!slip) return
  activeSlipId.value = slip.id
  traceCommCode.value = slip.commCode
  modalMessage.value = ''
  modalOk.value = true
  evidenceCandidate.value = slip.candidateCodes[slip.candidateCodes.length - 1] ?? state.value.alarms[0]?.code ?? 'M32'
  commTrace.value = getCommTraceback(slip.commCode)
}

function openSlipByNo(no: string) {
  const slip = state.value.slips.find((item) => item.slipNo === no)
  if (slip) openSlipById(slip.id)
}

function openSlipByComm(commCode: string) {
  const slip = state.value.slips.find((item) => item.commCode === commCode)
  if (slip) openSlipById(slip.id)
}

function openSlipForAlarm(code: string) {
  const slip = state.value.slips.find(
    (item) =>
      item.initialClaim.alarmCode === code ||
      item.signature?.adoptedAlarmCode === code ||
      item.candidateCodes.includes(code),
  )
  if (slip) {
    openSlipById(slip.id)
  } else {
    claim.value.commCode = ''
    claim.value.alarmCode = code
    claimModal.value = true
  }
}

function openSlipRef(ref: string) {
  const slip = findSlip(state.value, ref)
  if (slip) {
    openSlipById(slip.id)
  } else {
    claim.value.commCode = ref
    claimModal.value = true
    claimError.value = ''
  }
}

function closeSlip() {
  activeSlipId.value = null
  modalMessage.value = ''
}

function roleLabel(slip: CheckSlip | undefined, code: string): string {
  if (!slip) return '候选'
  if (slip.signature?.adoptedAlarmCode === code) return '实签采用号'
  if (code === slip.initialClaim.alarmCode) return '最初领取号'
  if (slip.candidateCodes.includes(code)) return '补证候选'
  return '候选'
}

function roleClass(slip: CheckSlip | undefined, code: string): string {
  if (slip?.signature?.adoptedAlarmCode === code) return 'role-adopted'
  if (code === slip?.initialClaim.alarmCode) return 'role-initial'
  return 'role-supplement'
}

function openStateLabel(stateName: OpenItemState): string {
  if (stateName === 'open') return '未结·待补'
  if (stateName === 'deferred') return '已随结论转办'
  return '已了结'
}
type OpenItemState = 'open' | 'deferred' | 'closed'

function candidateReason(slip: CheckSlip, code: string): string {
  const alarm = alarmByCode(code)
  if (!alarm) return ''
  const evaluation = evaluateAlarm(alarm, state.value, currentQuery(), result.value.windowMs)
  const parts = [...evaluation.matchReasons]
  const linkedEvidence = state.value.evidences.filter(
    (evidence) => slip.evidenceIds.includes(evidence.id) && evidence.candidateCodes.includes(code),
  )
  for (const evidence of linkedEvidence) {
    parts.push(`补证材料「${evidence.title}」：${evidence.content}`)
  }
  return parts.join('；') || '符合试算 / 交班范围，待值守员确认归属。'
}

function afterSlipAction(result: ActionResult) {
  modalMessage.value = result.message
  modalOk.value = result.ok
  refreshAll()
  if (!result.ok) return
  // 操作后保持弹窗打开，activeSlip 计算属性自动反映新状态。
}

function doSign() {
  const id = activeSlipId.value
  if (!id) return
  afterSlipAction(signSlipWithOriginal(id, signerName.value || undefined))
}

function doSuspend() {
  const id = activeSlipId.value
  if (!id) return
  afterSlipAction(suspendCheckSlip(id, undefined, signerName.value || undefined))
}

function submitEvidence() {
  const id = activeSlipId.value
  if (!id) return
  if (!evidenceText.value.trim()) {
    modalMessage.value = '请填写补证内容后再登记'
    modalOk.value = false
    return
  }
  const result = addSlipEvidence(id, {
    title: evidenceTitle.value,
    content: evidenceText.value,
    candidateCodes: evidenceCandidate.value ? [evidenceCandidate.value] : [],
  })
  modalMessage.value = result.message
  modalOk.value = result.ok
  if (result.ok) {
    evidenceTitle.value = ''
    evidenceText.value = ''
    refreshAll()
  }
}

/* ---------------- 待复核清单 ---------------- */

function reviewAction(itemId: string, next: ReviewItem['state'], note?: string) {
  const result = updateReviewItem(itemId, next, note)
  notice.value = result
  refreshAll()
}

/* ---------------- 回查 ---------------- */

const traceMiss = computed(() => !!traceCode.value.trim() && alarmTrace.value === null)

function runAlarmTrace() {
  alarmTrace.value = getAlarmTraceback(traceCode.value.trim())
}

/* ---------------- 新建认领 ---------------- */

const showClaimForm = ref(false)
const claimModal = ref(false)
const claimError = ref('')
const claim = ref({ commCode: '', alarmCode: 'M31', claimedBy: '', permissionNo: '' })
const commOptions = ref<{ code: string; label: string }[]>([])

function loadCommOptions() {
  commOptions.value = listRows('comm')
    .map((row) => {
      const code = String(row['通讯编号'] ?? '').trim()
      const summary = String(row['通话摘要'] ?? '').trim()
      return { code, label: `${code} · ${summary.slice(0, 20) || '无摘要'}` }
    })
    .filter((option) => option.code !== '')
}

function toggleClaimForm() {
  showClaimForm.value = !showClaimForm.value
  claimError.value = ''
  if (showClaimForm.value && !claim.value.commCode) {
    claim.value.commCode = commOptions.value.find((option) => option.code === 'COMM-20261205-01')?.code ?? commOptions.value[0]?.code ?? ''
  }
}

function closeClaimModal() {
  claimModal.value = false
  claimError.value = ''
}

function submitClaim() {
  claimError.value = ''
  if (!claim.value.commCode) {
    claimError.value = '请选择要认领的通讯编号'
    return
  }
  if (!claim.value.alarmCode) {
    claimError.value = '请选择定位到的报警出动号'
    return
  }
  const result = claimCommFromLedger({
    commCode: claim.value.commCode,
    alarmCode: claim.value.alarmCode,
    claimedBy: claim.value.claimedBy || undefined,
    permissionNo: claim.value.permissionNo || undefined,
  })
  if (!result.ok) {
    claimError.value = result.message
    notice.value = result
    return
  }
  notice.value = result
  showClaimForm.value = false
  claimModal.value = false
  refreshAll()
  if (result.slipId) openSlipById(result.slipId)
}

/* ---------------- 报警详情 ---------------- */

const activeAlarmCode = ref<string | null>(null)
const activeAlarm = computed(() => (activeAlarmCode.value ? alarmByCode(activeAlarmCode.value) : undefined))
const alarmLinkedSlips = computed<CheckSlip[]>(() => {
  const code = activeAlarmCode.value
  if (!code) return []
  return state.value.slips.filter(
    (slip) =>
      slip.initialClaim.alarmCode === code ||
      slip.signature?.adoptedAlarmCode === code ||
      slip.candidateCodes.includes(code),
  )
})

function openAlarm(code: string) {
  activeAlarmCode.value = code
}

function closeAlarm() {
  activeAlarmCode.value = null
}

/* ---------------- 重置与初始化 ---------------- */

function doReset() {
  state.value = resetAlarmScenario()
  confirmReset.value = false
  activeSlipId.value = null
  activeAlarmCode.value = null
  claimModal.value = false
  showClaimForm.value = false
  keyword.value = ''
  trial.value = defaultTrial()
  traceCode.value = ''
  traceCommCode.value = 'COMM-20261205-01'
  refreshAll()
  notice.value = { ok: true, message: '已恢复 M31 / M32 验收场景初始数据' }
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (activeSlipId.value) closeSlip()
  else if (claimModal.value) closeClaimModal()
  else if (activeAlarmCode.value) closeAlarm()
}

onMounted(() => {
  ensureLedgerSync()
  loadCommOptions()
  refreshAll()
  window.addEventListener('keydown', onKeydown)
  const query = route.query
  if (typeof query.alarm === 'string' && query.alarm.trim()) {
    openAlarm(query.alarm.trim())
  }
  if (typeof query.slip === 'string' && query.slip.trim()) {
    openSlipRef(query.slip.trim())
  }
  if (query.tab === 'slips') {
    void nextTick(() => document.getElementById('slips')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  }
})

onUnmounted(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>
