import './menu.css'
import { openAtlas } from './atlas.js'
import { openShowcase } from './showcase.js'
import { preloadHeroes } from './heroes.js'
import { asset, portrait } from './assets.js'
import { createOfflineGame } from './offline.js'
import { heroes, skillKeys, skillOrder, skillFor, defaultSpells, firstWaveAt, waveInterval, cooldownRange } from '../shared/data.js'
import { $, esc, toast, fullScreen, icon, skillArt, timeText, heroForms } from './ui.js'
import { Sound } from './audio.js'
import { voiceLines } from './announcements.js'
import { createBattle } from './battle.js'
import { renderModes, renderLobby } from './lobby.js'
import { openDraft } from './draft.js'
import { loadSettings, openSettings, preferences } from './settings.js'
import QRCode from 'qrcode'

const front = $('#front'),
  modal = $('#modal'),
  menu = $('#menu'),
  match = $('#match')
const sound = new Sound(voiceLines)
let name = preferences.player || '云游客' + Math.floor(100 + Math.random() * 900)
let galleryHero = Number(preferences.hero) || 0
let draft
const settings = loadSettings()
let room,
  battle,
  socket,
  ping = 0,
  lastPong = 0,
  loading = false,
  startupError
const localGame = import.meta.offline ? createOfflineGame(receive) : null
const invited = !import.meta.offline && new URLSearchParams(location.search).get('room')
let lanUrl = location.origin
if (!import.meta.offline) {
  fetch('/api/info')
    .then((r) => r.json())
    .then((info) => (lanUrl = info.urls[0] || lanUrl))
}
const mySeat = () => room?.seats[room.id]
const host = () => room && room.id === room.host
function saveSettings() {
  preferences.settings = JSON.stringify(settings)
}
function volume() {
  sound.setVolume(settings.muted ? 0 : settings.sfx, settings.muted ? 0 : settings.music)
}
saveSettings()
volume()
document.addEventListener('pointerdown', (e) => {
  sound.unlock()
  if (!battle && e.target.closest('button')) sound.play('click')
})
addEventListener(
  'keydown',
  (e) => {
    sound.unlock()
    if (e.key === 'Escape' && !modal.hidden) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) closeDialog()
    }
    if (e.key === 'Escape' && !battle && modal.hidden && e.target === document.body) e.preventDefault()
  },
  true,
)
let showcase,
  loadingHeroes,
  assetsReady = false,
  progress = 0
function assetProgress(fraction) {
  progress = fraction
  const el = $('#heroLoad')
  if (!el) return
  el.querySelector('progress').value = progress
  el.querySelector('b').textContent = Math.round(progress * 100) + '%'
}
function loadAssets() {
  if (!loadingHeroes)
    loadingHeroes = preloadHeroes(assetProgress)
      .then(() => {
        assetsReady = true
      })
      .catch((e) => {
        loadingHeroes = null
        throw e
      })
  return loadingHeroes
}
async function prepare(msg) {
  if ($('#heroLoad')) return
  const overlay = document.createElement('div')
  overlay.id = 'heroLoad'
  overlay.innerHTML =
    `<img src="${asset('/crest.svg')}" alt=""><h2>天镜峡谷</h2><progress max="1"></progress><span>加载英雄模型　<b></b></span>`
  document.body.append(overlay)
  assetProgress(progress)
  try {
    await loadAssets()
    if (overlay.isConnected) send(msg)
  } catch (e) {
    console.error(e)
    if (!overlay.isConnected) return
    if (msg.op === 'resume') {
      $('#connection').hidden = true
      dialog(
        '正在恢复对局',
        '<p>英雄模型加载失败，座位信息已保留。</p><button class="gold">重新连接</button>',
        () => {
          closeDialog()
          send(msg)
        },
      )
    } else toast(import.meta.offline ? '英雄模型加载失败，请用新版浏览器打开完整文件' : '英雄模型加载失败，请检查局域网连接后重试')
  } finally {
    overlay.remove()
  }
}
function send(msg) {
  if (!assetsReady && ['resume', 'join', 'create'].includes(msg.op)) {
    return prepare(msg)
  }
  if (import.meta.offline) return localGame(msg)
  if (socket.readyState === 1) socket.send(JSON.stringify(msg))
  else if (msg.op !== 'input') toast('等待主机连接')
}
function pingHost() {
  const t = Date.now()
  if (socket.readyState !== 1) return
  if (t - lastPong > 12500) {
    socket.close()
    return
  }
  send({ op: 'ping', t })
}
function connect() {
  socket = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws')
  socket.onopen = () => {
    lastPong = Date.now()
    pingHost()
    if (sessionStorage.ticket) send({ op: 'resume', ...JSON.parse(sessionStorage.ticket) })
    else $('#connection').hidden = true
  }
  socket.onmessage = ({ data }) => receive(JSON.parse(data))
  socket.onclose = (e) => {
    $('#heroLoad')?.remove()
    if (e.code === 4001) {
      home()
      toast('已在另一页面接管对局')
    }
    battle?.cancel()
    $('#connection').hidden = false
    if ($('#latency')) $('#latency').textContent = '离线'
    setTimeout(connect, 1300)
  }
}
function receive(msg) {
  switch (msg.op) {
    case 'pong':
      lastPong = Date.now()
      ping = lastPong - msg.t
      if ($('#latency')) $('#latency').textContent = ping + ' ms'
      break
    case 'error':
      if (msg.fatal) home()
      toast(msg.message)
      sound.play('error')
      break
    case 'welcome':
      sessionStorage.ticket = JSON.stringify({ code: msg.code, token: msg.token })
      $('#connection').hidden = true
      closeDialog()
      break
    case 'room': {
      const changed = room?.phase !== msg.phase
      room = msg
      if (changed) {
        draft?.dispose()
        draft = null
        closeDialog()
        menu.classList.toggle('lobby', room.phase === 'lobby')
        menu.classList.toggle('draft', room.phase === 'draft')
        tools()
      }
      if (room.phase === 'lobby') {
        stopBattle()
        splash(null)
        sound.screen('room')
        renderLobby(front, room, { send, leave, invite })
      } else if (room.phase === 'draft') {
        sound.screen('room')
        draft ??= openDraft(front, { send, leave, dialog, closeDialog, sound })
        draft.update(room)
        splash(mySeat().hero)
      } else if (!battle) {
        loading = true
        galleryHero = preferences.hero = mySeat().hero
        front.innerHTML =
          `<div id="loading"><img src="${asset('/crest.svg')}" alt="">天镜峡谷<small>正在进入战场</small></div>`
      } else battle.hostChanged()
      break
    }
    case 'state':
      if (loading) {
        loading = false
        try {
          battle = createBattle(match, room.id, msg.state, {
            send,
            host,
            leave,
            sound,
            settings,
            saveSettings,
            getPing: () => ping,
            details,
            closeModal: closeDialog,
            options: () => dialogSettings(true),
          })
          match.hidden = false
          menu.hidden = true
        } catch (e) {
          console.error(e)
          startupError = e.message
          leave()
        }
      } else battle?.receive(msg.state)
      break
    case 'signal':
      battle?.signal(msg)
      break
    case 'left':
      home()
      break
  }
}
function stopBattle() {
  if (battle) {
    battle.dispose()
    battle = null
    closeDialog()
  }
  loading = false
  match.hidden = true
  menu.hidden = false
}
function leave() {
  if (import.meta.offline || socket.readyState === 1) send({ op: 'leave' })
  else home()
}
function home() {
  if (!import.meta.offline) delete sessionStorage.ticket
  room = null
  draft?.dispose()
  draft = null
  stopBattle()
  $('#connection').hidden = true
  menu.classList.remove('lobby', 'draft')
  sound.screen('home')
  closeDialog()
  tools()
  splash(null)
  renderModes(front)
  if (startupError) {
    dialog(
      '无法进入战场',
      '<p>请使用支持 WebGL 2 的浏览器，并开启硬件加速。</p><p>' + esc(startupError) + '</p>',
    )
    startupError = null
  }
}
function tools() {
  $('#tools').innerHTML =
    `<span class="ping">${import.meta.offline ? '单机模式' : `${icon('net')}<span id="latency">${ping ? ping + ' ms' : '…'}</span>`}</span>
 ${!room ? `<button class="player" data-action="rename"><span>${esc(name)}</span> ${icon('edit')}</button>` : ''}
 <button data-action="help" aria-label="操作指南">${icon('help')}</button>
 <button data-action="audio" aria-label="声音">${icon(settings.muted ? 'muted' : 'sound')}</button>
 <button data-action="settings" aria-label="设置">${icon('settings')}</button>
 <button data-action="full" aria-label="全屏">${icon('expand')}</button>`
}
function splash(hero) {
  const el = $('#splash')
  if (hero == null) {
    delete el.dataset.hero
    el.replaceChildren()
    return
  }
  if (el.dataset.hero === String(hero)) return
  el.dataset.hero = hero
  const bg = new Image()
  bg.alt = ''
  bg.src = portrait(hero)
  bg.onload = () => {
    if (el.dataset.hero === String(hero)) el.replaceChildren(bg)
  }
}
function closeDialog() {
  showcase?.dispose()
  showcase = null
  modal.hidden = true
  modal.innerHTML = ''
  modal.oninput = null
  modal.onsubmit = null
  battle?.dismissOptions()
}
function dialog(title, content, submit, kind = '') {
  modal.innerHTML = `<form class="dialog ${kind}" role="dialog" aria-label="${title}" aria-modal="true"><button type="button" class="x" data-action="close" aria-label="关闭">${icon('close')}</button><h2>${title}</h2>${content}</form>`
  modal.hidden = false
  modal.oninput = null
  modal.onsubmit = (e) => {
    e.preventDefault()
    submit?.()
  }
  modal.querySelector('input[type="text"]')?.select()
  return modal.querySelector('form')
}
function join(code = '') {
  dialog(
    '加入房间',
    `<label>玩家昵称<input type="text" id="nickname" maxlength="10" required value="${esc(name)}"></label>
 <label>房间号<input class="digits" type="text" id="code" inputmode="numeric" placeholder="6 位房间号" pattern="[0-9]{6}" maxlength="6" required value="${esc(code)}"></label>
 <button class="gold">加入房间</button>`,
    () => {
      if (saveName()) send({ op: 'join', name, code: $('#code').value })
    },
  )
  if (!code) $('#code').focus()
}
function saveName() {
  const n = $('#nickname')
    .value.trim()
    .replace(/[<>&"']/g, '')
  if (!n) {
    toast('请填写昵称')
    return false
  }
  name = n
  preferences.player = n
  tools()
  return true
}
function invite() {
  const url = lanUrl + '/?room=' + room.code
  dialog(
    '邀请队友',
    `<div class="qr"><canvas id="qr"></canvas><div>房间号<b>${room.code}</b></div></div>
 <p>连接主机所在的局域网，扫码或在浏览器中打开邀请链接。</p><input type="text" id="url" readonly value="${esc(url)}"><button class="gold">复制邀请链接</button>`,
    async () => {
      try {
        await navigator.clipboard.writeText(url)
        toast('已复制邀请链接')
      } catch {
        $('#url').select()
        toast(document.execCommand('copy') ? '已复制邀请链接' : '长按链接或按 Ctrl+C 复制')
      }
    },
  )
  QRCode.toCanvas($('#qr'), url, { width: 190, margin: 2 })
}
function details(i, spells = mySeat()?.spells ?? defaultSpells) {
  const h = heroes[i]
  function list(puppet) {
    return ['p', ...skillOrder]
      .map((k) => {
        const alternate = puppet && k !== 'p' && k < 4
        const spell = k === 'p' ? h.passive : alternate ? h.puppetSkills[k] : skillFor({ type: i, spells }, k)
        const attrs = k === 'p' ? ['被动'] : [skillKeys[k]]
        if (k !== 'p' && spell.cd) attrs.push((spell.charges || spell.swap ? '充能 ' : '') + cooldownRange(spell, k) + ' 秒')
        if (spell.mana) {
          const mana = spell.manaPerRank ? `${spell.mana} → ${spell.mana + 4 * spell.manaPerRank}` : spell.mana
          attrs.push(mana + (h.energy ? ' 能量' : ' 法力'))
        } else if (alternate || spell.swap) attrs.push('无消耗')
        if (k === 2) attrs.push('6 级可学习')
        const art = skillArt(i, alternate ? k + 'b' : k, spells)
        const first = `<div><img src="${art}" alt=""><section><b>${spell.name}</b><small>${attrs.join('　')}</small><p>${spell.desc}</p></section></div>`
        const second = spell.recast
        if (!second) return first
        const stage = i === 7 ? '三段' : '二段'
        const cost = second.mana ? second.mana + (h.energy ? ' 能量' : ' 法力') : '无消耗'
        return first + `<div class="spell-recast"><img src="${skillArt(i, k + 'b')}" alt="">
          <section><b>${second.name}</b><small>${skillKeys[k]} ${stage}　${spell.window ?? spell.duration ?? 3} 秒内　${cost}</small><p>${second.desc}</p></section></div>`
      })
      .join('')
  }
  const form = dialog(
    h.name + ' · ' + h.role,
    `${h.puppetSkills ? heroForms : ''}<div class="spell-list">${list(false)}</div>`,
    null,
    'broad',
  )
  const forms = form.querySelectorAll('[data-hero-form]')
  for (const button of forms) {
    button.onclick = () => {
      if (button.getAttribute('aria-pressed') === 'true') return
      for (const b of forms) b.setAttribute('aria-pressed', b === button)
      const panel = form.querySelector('.spell-list')
      panel.innerHTML = list(button.dataset.heroForm === 'puppet')
      panel.scrollTop = 0
    }
  }
}
function help() {
  dialog(
    '操作指南',
    `<div class="help">
 <h3>组队与选将</h3><p>双方各有一人即可开始选将。用分路或名称、拼音、首字母筛选英雄。队友不能选同一个英雄。所有真人锁定后最多再等 10 秒，期间仍可调整分路和 D、F 技能。倒计时结束保留预选，未选则随机分配。</p>
 <h3>天镜峡谷</h3><p>${timeText(firstWaveAt)} 首波出兵，初期每 ${waveInterval} 秒一波，14 分钟后改为 25 秒，30 分钟后改为 20 秒。护送兵线推掉一路的高地塔和兵营水晶，再拆掉两座门牙塔，摧毁敌方主晶。攻破兵营水晶后，该路会派出超级兵。争夺河道两侧的苍龙和山岳巨灵，为全队取得增益。</p>
 <h3>对线与升级</h3><p>敌方小兵阵亡时，12 米内存活的英雄和补刀者获得经验。单人拿全额，多人平分 130%。打野首次清野后，前 20 分钟获得的小兵经验会减少。普攻或用指向伤害技能打敌方英雄会吸引附近小兵，单纯补刀不会。</p>
 <h3>移动与攻击</h3><p>右键地面移动，左键查看单位。右键敌人或按 A 后左键点敌人，追击并普攻指定目标。按 A 后左键点地面，从射程内选择离点击位置最近的可见敌人。没有目标时向落点移动。X 和 A 一样需要左键确认。按住 Shift 再按右键直接攻击移动。S 停止，H 原地警戒，B 回城。P 打开商店，在泉水或阵亡时可以买卖装备。按住 Tab 查看战绩。</p>
 <h3>草丛与视野</h3><p>敌方小兵盯上你时，血条上方会亮起橙色标记。走进敌方看不到的草丛可以甩掉追兵。绿色草叶表示身处草中。敌人跟进、在草里放灯或有防御塔视野时，仍能看到你。在草里主动普攻会短暂暴露出手位置。</p>
 <h3>查看技能与属性</h3><p>悬停被动、Q/W/E/R 或 D/F 图标查看技能效果，按住 Shift 查看加成公式和各级数值，松开恢复简版。点击头像左下方的英雄信息按钮或按 C 查看属性。旁边的符文按钮可查看配置状态。</p>
 <h3>技能与加点</h3><p>点击技能上方的加号，或按 Ctrl 加 Q、W、E、R 升级。6 级可学大招。按 Alt 加技能键可将友方指向技能直接施放给自己，例如沧律的 Alt + W。D、F 使用选将时配置的召唤师技能，4 使用饰品。在设置的「施法」页可逐键选择智能施法或普通施法。智能施法默认按键即放，普通施法用左键确认。按住 Shift 和技能键预览范围，松开技能键施放，右键或 Esc 取消。</p>
 <h3>商店与装备</h3><p>按 P 打开商店，点物品查看合成树。已有部件自动抵价。双击购买装备，金币不足时自动购买预算内还缺的小件。右键只买指定物品，右键背包物品出售。六格主动装备和消耗品对应 1、2、3、5、6、7。触屏可点按或拖动装备图标瞄准。</p>
 <h3>饰品</h3><p>按 4 使用饰品。在泉水或阵亡时，点商店左侧的饰品图标免费更换，保留充能进度。观星灯可供沧律借渡。破隐铃会让敌方隐形灯显形并暂时失效，普攻可拆灯。9 级可换远照镜探查远处草丛。</p>
 <h3>假人练习</h3><p>在人机房将敌方电脑难度设为「假人」。指向空地按 T，或点「放置假人」再点地面。多个假人会依次移动。只有自己和假人时，可点「升至9级」并给技能加点。之后点「刷新冷却」可恢复生命、法力或能量，并重置技能与饰品冷却。</p>
 <h3>鼠标与镜头</h3><p>电脑开局自动锁定鼠标。按 Esc 打开或关闭设置，瞄准时优先取消瞄准。按 F8 退出全屏并解锁鼠标，再按一次重新进入。点齿轮调整鼠标与方向键速度。按 Y 切换自由镜头和锁定镜头，按住空格跟随自己。自由镜头贴边推屏。方向键和中键拖动可在设置中开启。滚轮缩放，左键拖动小地图查看，右键前往。G 后左键发信号。</p>
 <h3>触屏</h3><p>横屏游玩。左侧摇杆移动，右侧按住普攻。轻点技能自动瞄准，拖动再松手施放，拖至叉号取消。触屏默认自动加点，可在设置中关闭。</p>
 ${import.meta.offline ? '' : '<h3>局域网</h3><p>房主创建房间后可邀请同一网络的玩家扫码加入。点击空位换队。空位不参战，对局中掉线由电脑暂时接管。</p>'}</div>`,
    null,
    'broad',
  )
}
function dialogSettings(inGame = false) {
  openSettings(dialog, closeDialog, settings, mySeat()?.hero, inGame, (key) => {
    saveSettings()
    if (['sfx', 'music', 'muted', 'general'].includes(key)) volume()
    if (!inGame && (key === 'muted' || key === 'general')) tools()
    battle?.applySettings(key)
  }, mySeat()?.spells)
}
document.addEventListener('click', (e) => {
  if (e.target === modal) {
    closeDialog()
    return
  }
  const b = e.target.closest('button')
  if (!b) return
  const { details: i, action } = b.dataset
  if (i != null) details(+i)
  switch (action) {
    case 'atlas':
      showcase = openAtlas(modal)
      break
    case 'model':
      showcase = openShowcase(modal, galleryHero, { select: (i) => { galleryHero = preferences.hero = i }, sound })
      break
    case 'solo':
    case 'create':
    case 'duel':
    case 'fullTeam':
      preferences.player = name
      send({ op: 'create', mode: action === 'create' ? 'lan' : 'solo', name, preset: import.meta.offline ? action : undefined })
      break
    case 'join':
      if (!import.meta.offline) join()
      break
    case 'rename':
      dialog(
        '玩家昵称',
        `<input id="nickname" type="text" maxlength="10" required value="${esc(name)}"><button class="gold">保存</button>`,
        () => {
          if (saveName()) closeDialog()
        },
      )
      break
    case 'close':
      closeDialog()
      break
    case 'exit':
      dialog(
        '退出对局',
        `<p>${import.meta.offline ? '退出后本局将结束。' : '退出后无法重新进入本局。若仍有玩家在线，电脑将接管你的英雄。'}</p><button class="gold">确认退出</button>`,
        leave,
      )
      break
    case 'settings':
      dialogSettings()
      break
    case 'help':
      help()
      break
    case 'audio':
      settings.muted = !settings.muted
      saveSettings()
      volume()
      tools()
      break
    case 'full':
      fullScreen()
      break
  }
})
$('#motes').innerHTML = Array.from(
  { length: 26 },
  () =>
    `<i style="left:${Math.random() * 100}%;animation-delay:-${Math.random() * 16}s;animation-duration:${9 + Math.random() * 7}s"></i>`,
).join('')
tools()
renderModes(front)
sound.screen('home')
if (invited && /^[0-9]{6}$/.test(invited)) {
  history.replaceState(null, '', location.pathname)
  if (!sessionStorage.ticket) join(invited)
} else if (!import.meta.offline && !sessionStorage.ticket && (location.hash === '#atlas' || location.hash === '#heroes')) {
  const action = location.hash === '#atlas' ? 'atlas' : 'model'
  history.replaceState(null, '', location.pathname)
  menu.querySelector(`[data-action="${action}"]`).click()
}
if (!import.meta.offline) {
  connect()
  setInterval(pingHost, 2000)
}
loadAssets().catch(() => {}) // A failed background fetch is retried on the next start.
