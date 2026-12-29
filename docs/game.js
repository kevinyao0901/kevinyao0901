'use strict'

const $ = id => document.getElementById(id)
const board = $('board')
const {levels, Field, format, encode, title} = MineRules
const difficulty = [...$('levels').children]
const tools = [...$('modes').children]
const words = {
  en: {
    hall:'Hall of Fame', refresh:'Refresh', player:'Player', fastest:'Fastest',
    emptySlot:'Be the first', offline:'Records unavailable. Refresh to retry.', loading:'Loading…',
    submit:'Submit time on GitHub ↗',
    notice:'Create the prefilled public issue to share your GitHub username, time and replay. The board updates after review.',
    rule5:'To claim a record, submit a faster win on GitHub. The replay is checked automatically. Times come from the player’s device. Earlier submissions win ties.',
    title:'Minesweeper', help:'How to play', goal:'Take a break and play a round.',
    easy:'Easy', medium:'Medium', hard:'Hard', mines:'Mines', time:'Time', best:'My best',
    reveal:'Reveal', flag:'Flag', new:'New game', move:'Move', back:'Got it',
    rule1:'Open every tile without a mine to win. Your first reveal and its neighbors are always safe.',
    rule2:'Each number counts mines in the eight surrounding tiles, including diagonals.',
    rule3:'Right-click or long-press to place or remove a flag. On touchscreens you can also select Flag, then tap.',
    rule4:'Tap a number when its flag count matches to open the remaining neighbors. If a flag is wrong, you could hit a mine.',
    ready:'Pick any tile. Your first move is safe.', playing:'Right-click or hold a tile to flag it.',
    marking:'Tap a covered tile to add or remove a flag.', full:'No flags left. Remove a flag to reuse it.',
    lost:'Mine hit. Try another board!', won:'Field cleared!', record:'New personal best!',
    hidden:'Covered', marked:'Flagged', bomb:'Mine', empty:'Clear', wrong:'Wrong flag',
    adjacent:'Nearby mines', difficulty:'Difficulty', field:'Minefield', tool:'Tool'
  },
  zh: {
    hall:'荣誉榜', refresh:'刷新', player:'玩家', fastest:'最快用时',
    emptySlot:'等你上榜', offline:'暂时无法获取纪录，请刷新重试。', loading:'加载中…',
    submit:'在 GitHub 提交成绩 ↗',
    notice:'在新页面确认创建预填的公开 Issue，即可分享你的 GitHub 用户名、用时和回放。自动核验后更新榜单。',
    rule5:'打破纪录后，可以用 GitHub 账号提交成绩。系统自动回放核验，时间由玩家设备记录。同分时先提交者保留纪录。',
    title:'扫雷', help:'玩法', goal:'休息一下，来一局扫雷吧。',
    easy:'简单', medium:'中等', hard:'困难', mines:'剩余雷数', time:'用时', best:'个人最佳',
    reveal:'翻开', flag:'插旗', new:'新游戏', move:'移动', back:'知道了',
    rule1:'翻开所有没有地雷的格子就能获胜。首次翻开的格子和周围一圈一定安全。',
    rule2:'数字表示周围八格中的地雷数量，斜对角也算。',
    rule3:'右键或长按格子可以插旗或拔旗。也可以切换到插旗模式，直接点按格子。',
    rule4:'当周围的旗子数量和数字一致时，点按数字可以翻开其他相邻格。如果旗子插错了，仍有可能踩雷。',
    ready:'任意选择一格开始，第一步安全。', playing:'右键或长按格子可插旗。',
    marking:'点按未翻开的格子可插旗或拔旗。', full:'旗子用完了，可以拔掉一面再试。',
    lost:'踩雷了，再来一局吧！', won:'全部安全格已翻开！', record:'刷新个人最佳用时！',
    hidden:'未翻开', marked:'已插旗', bomb:'地雷', empty:'安全', wrong:'插旗错误',
    adjacent:'周围地雷数', difficulty:'难度', field:'雷区', tool:'工具'
  }
}

function read(key) {
  try { return localStorage.getItem('kevin.mines.' + key) } catch { return null }
}
function save(key, value) {
  try { localStorage.setItem('kevin.mines.' + key, value) } catch { /* Play without persistence. */ }
}
let lang = read('language') || (navigator.language.startsWith('zh') ? 'zh' : 'en')
let text = words[lang] || words.en
let level, field, cells, focus, flagMode, record, best
let started, elapsed, timer, press, suppress, moves
const ended = () => field.phase === 'lost' || field.phase === 'won'
const pad = n => String(n).padStart(2, '0')
const clock = cs => format(cs).split('.')[0]
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>'

const repo = 'kevinyao0901/kevinyao0901'
let records = null

function renderRecords() {
  $('ranking').replaceChildren()
  levels.forEach((_, i) => {
    const row = $('ranking').insertRow()
    const label = document.createElement('th')
    label.scope = 'row'
    label.textContent = text[['easy','medium','hard'][i]]
    row.append(label)
    const player = row.insertCell()
    const time = row.insertCell()
    const leader = records?.[i]
    if (leader) {
      const user = document.createElement('a')
      user.textContent = user.title = '@' + leader.user
      user.href = 'https://github.com/' + leader.user
      user.target = '_blank'
      user.rel = 'noopener noreferrer'
      player.append(user)
      time.textContent = format(leader.cs)
    } else {
      player.textContent = records ? text.emptySlot : ($('loadError').hidden ? text.loading : '—')
      time.textContent = '--:--.--'
      time.className = 'empty'
    }
  })
  offerScore()
}

async function readRecords(url, headers) {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 5000)
  try {
    const response = await fetch(url, {headers, signal:controller.signal, credentials:'omit'})
    if (!response.ok) throw Error('Score request failed')
    const list = await response.json()
    if (!Array.isArray(list) || list.length !== 3 || !list.every(r => r === null ||
      (Number.isSafeInteger(r.cs) && r.cs >= 0 && /^[a-z0-9-]{1,39}$/i.test(r.user)))) throw Error('Invalid records')
    return list
  } finally {
    clearTimeout(timeout)
  }
}

async function refresh() {
  if ($('refresh').disabled) return
  $('refresh').disabled = true
  try {
    const url = 'https://raw.githubusercontent.com/' + repo + '/scores/records.json?t=' + Math.floor(Date.now()/30000)
    records = await readRecords(url).catch(() =>
      readRecords('https://api.github.com/repos/' + repo + '/contents/records.json?ref=scores',
        {Accept:'application/vnd.github.raw+json'}))
    $('loadError').hidden = true
  } catch {
    $('loadError').hidden = false
  } finally {
    $('refresh').disabled = false
    renderRecords()
  }
}

function offerScore() {
  $('share').hidden = true
  $('submit').removeAttribute('href')
  if (field.phase !== 'won' || (records?.[level] && records[level].cs <= elapsed)) return
  if (moves.length > 1024 || elapsed > 8640000) return
  const code = encode(level, field.seed, moves)
  if (!MineRules.verify(code)) return
  const url = new URL('https://github.com/' + repo + '/issues/new')
  url.searchParams.set('title',title(level, elapsed))
  url.searchParams.set('body','```\n' + code + '\n```')
  $('submit').href = url.href
  $('share').hidden = false
}

function tick() {
  elapsed = Math.floor((performance.now() - started) / 10)
  $('time').textContent = clock(elapsed)
}
function status(hint) {
  const {phase, mines, flags} = field
  $('left').textContent = pad(mines - flags)
  $('bestTime').textContent = best === null ? '--:--' : clock(best)
  $('status').dataset.phase = phase
  $('status').textContent = ended()
    ? text[phase] + ' ' + format(elapsed) + (record ? ' · ' + text.record : '')
    : text[hint || (flagMode ? 'marking' : phase)]
}
function setMode(mark) {
  flagMode = mark
  tools.forEach((button, i) => button.setAttribute('aria-pressed', String(Boolean(i) === mark)))
  status()
}
function language() {
  text = words[lang]
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
  document.title = text.title + ' · Kevin Arcade'
  $('language').textContent = lang === 'zh' ? 'EN' : '中文'
  for (const el of document.querySelectorAll('[data-text]')) el.textContent = text[el.dataset.text]
  $('levels').setAttribute('aria-label', text.difficulty)
  $('modes').setAttribute('aria-label', text.tool)
  board.setAttribute('aria-label', text.field)
  cells.forEach((_, i) => paint(i))
  status()
  renderRecords()
}
function reset(next) {
  clearInterval(timer)
  cancelHold()
  suppress = null
  level = next
  field = new Field(level, crypto.getRandomValues(new Uint32Array(1))[0])
  const {size} = field
  best = read('cs.' + size)
  if (best === null && read(size) !== null) best = Number(read(size)) * 100
  elapsed = focus = 0
  moves = []
  offerScore()
  record = false
  $('time').textContent = clock(0)
  difficulty.forEach((button, i) => button.setAttribute('aria-pressed', String(i === level)))
  board.style.setProperty('--size', size)
  board.replaceChildren()
  cells = field.cells
  cells.forEach((cell, i) => {
    const button = document.createElement('button')
    button.className = 'cell'
    button.dataset.index = i
    button.tabIndex = i === 0 ? 0 : -1
    board.append(button)
    cell.button = button
  })
  cells.forEach((_, i) => paint(i))
  setMode(false)
}

function paint(i) {
  const {size,hit} = field
  const c = cells[i], el = c.button
  let kind = '', label = text.hidden, face = ''
  if (c.flag) {
    const wrong = ended() && !c.mine
    kind = wrong ? 'flag wrong' : 'flag'
    face = icon('flag')
    label = wrong ? text.wrong : text.marked
  } else if (ended() && c.mine) {
    kind = i === hit ? 'bomb hit' : 'bomb'
    face = icon('mine')
    label = text.bomb
  } else if (c.open) {
    kind = 'open'
    el.dataset.n = c.n
    face = c.n || ''
    label = c.n ? text.adjacent + ' ' + c.n : text.empty
  }
  el.className = 'cell ' + kind
  el.innerHTML = face
  el.setAttribute('aria-label', (Math.floor(i/size)+1) + ', ' + (i%size+1) + ' · ' + label)
  if (ended()) el.setAttribute('aria-disabled','true')
}
function play(i, mark) {
  if (ended()) return
  const ready = field.phase === 'ready'
  const changed = field.move(i, mark)
  if (!changed.length) {
    if (mark && !cells[i].open && field.flags === field.mines) status('full')
    return
  }
  if (ready && !mark) {
    started = performance.now()
    timer = setInterval(tick, 250)
  } else if (!ready) tick()
  moves.push([i, mark, elapsed])
  if (ended()) {
    clearInterval(timer)
    if (field.phase === 'won') {
      record = best === null || elapsed < Number(best)
      if (record) { best = elapsed; save('cs.' + field.size, best) }
      offerScore()
    }
    cells.forEach((_, index) => paint(index))
  } else {
    changed.forEach(paint)
  }
  status()
}
const reveal = i => play(i, false)
const mark = i => play(i, true)

function indexAt(e) {
  const tile = e.target.closest('.cell')
  return tile ? Number(tile.dataset.index) : -1
}
function moveTo(i, keyboard) {
  cells[focus].button.tabIndex = -1
  focus = i
  cells[i].button.tabIndex = 0
  if (keyboard) cells[i].button.focus()
}
function cancelHold() {
  if (press) clearTimeout(press.timer)
  press = null
}
board.addEventListener('focusin', e => {
  const i = indexAt(e)
  if (i >= 0 && i !== focus) moveTo(i, false)
})
board.addEventListener('pointerdown', e => {
  cancelHold()
  suppress = null
  const i = indexAt(e)
  if (i < 0) return
  moveTo(i, false)
  if (e.pointerType === 'mouse' || !e.isPrimary || e.button !== 0) return
  press = {x:e.clientX, y:e.clientY, timer:setTimeout(() => {
    suppress = i
    mark(i)
  }, 430)}
})
board.addEventListener('pointermove', e => {
  if (press && Math.hypot(e.clientX-press.x,e.clientY-press.y) > 10) cancelHold()
})
for (const type of ['pointerup','pointercancel','pointerleave']) board.addEventListener(type,cancelHold)
board.addEventListener('contextmenu', e => {
  e.preventDefault()
  const i = indexAt(e)
  if (i < 0 || suppress === i) return
  cancelHold()
  if (e.pointerType === 'touch') suppress = i
  mark(i)
})
board.addEventListener('click', e => {
  const i = indexAt(e)
  if (i < 0 || (e.detail && suppress === i)) return
  if (flagMode) mark(i)
  else reveal(i)
})
board.addEventListener('keydown', e => {
  const i = indexAt(e)
  if (i < 0) return
  const {size} = field
  let next = i
  if (e.key === 'ArrowUp' && i >= size) next -= size
  if (e.key === 'ArrowDown' && i < cells.length-size) next += size
  if (e.key === 'ArrowLeft' && i%size) next--
  if (e.key === 'ArrowRight' && (i+1)%size) next++
  if (e.key.startsWith('Arrow')) {
    e.preventDefault()
    moveTo(next, true)
  }
})
document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey || e.repeat || $('rules').open) return
  if (e.key.toLowerCase() === 'f') {
    if (board.contains(document.activeElement)) mark(focus)
    else setMode(!flagMode)
  }
  if (e.key.toLowerCase() === 'r') {
    const active = board.contains(document.activeElement)
    reset(level)
    if (active) moveTo(0, true)
  }
})
difficulty.forEach((button, i) => button.onclick = () => { if (i !== level) reset(i) })
tools.forEach((button, i) => button.onclick = () => setMode(Boolean(i)))
$('language').onclick = () => {
  lang = lang === 'zh' ? 'en' : 'zh'
  save('language', lang)
  language()
}
$('newGame').onclick = () => reset(level)
$('guide').onclick = () => $('rules').showModal()
$('refresh').onclick = refresh
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && field.phase !== 'playing') refresh()
})
reset(0)
language()
refresh()
