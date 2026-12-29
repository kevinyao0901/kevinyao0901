'use strict'

const $ = id => document.getElementById(id)
const board = $('board')
const levels = [[9, 10], [12, 22], [16, 40]]
const difficulty = [...$('levels').children]
const tools = [...$('modes').children]
const words = {
  en: {
    title:'Minesweeper', help:'How to play', goal:'Clear every safe tile. Leave the mines untouched.',
    easy:'Easy', medium:'Medium', hard:'Hard', mines:'Mines', time:'Time', best:'Best',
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
    title:'扫雷', help:'玩法', goal:'翻开所有安全格，避开藏在棋盘里的地雷。',
    easy:'简单', medium:'中等', hard:'困难', mines:'剩余雷数', time:'用时', best:'最佳',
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
let level, size, mines, phase, cells, flags, cleared, focus, flagMode, record, best, hit
let started, elapsed, timer, press, suppress
const pad = n => String(n).padStart(2, '0')
const clock = seconds => pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60)
const ended = () => phase === 'lost' || phase === 'won'
const icon = name => '<svg aria-hidden="true"><use href="#' + name + '"/></svg>'

function tick() {
  elapsed = Math.floor((performance.now() - started) / 1000)
  $('time').textContent = clock(elapsed)
}
function status(hint) {
  $('left').textContent = pad(mines - flags)
  $('bestTime').textContent = best === null ? '--:--' : clock(best)
  $('status').dataset.phase = phase
  $('status').textContent = ended()
    ? text[phase] + ' ' + clock(elapsed) + (record ? ' · ' + text.record : '')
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
}
function reset(next) {
  clearInterval(timer)
  cancelHold()
  suppress = null
  level = next
  size = levels[level][0]
  mines = levels[level][1]
  best = read(size)
  flags = cleared = elapsed = focus = 0
  phase = 'ready'
  hit = -1
  record = false
  $('time').textContent = clock(0)
  difficulty.forEach((button, i) => button.setAttribute('aria-pressed', String(i === level)))
  board.style.setProperty('--size', size)
  board.replaceChildren()
  cells = Array.from({length:size * size}, (_, i) => {
    const button = document.createElement('button')
    button.className = 'cell'
    button.dataset.index = i
    button.tabIndex = i === 0 ? 0 : -1
    board.append(button)
    return {button, open:false, mine:false, flag:false, n:0}
  })
  cells.forEach((_, i) => paint(i))
  setMode(false)
}

function neighbors(index) {
  const row = Math.floor(index / size), col = index % size
  const result = []
  for (let y = Math.max(0,row-1); y <= Math.min(size-1,row+1); y++) {
    for (let x = Math.max(0,col-1); x <= Math.min(size-1,col+1); x++) {
      if (y*size+x !== index) result.push(y*size+x)
    }
  }
  return result
}
function start(index) {
  const safe = new Set([index, ...neighbors(index)])
  const pool = cells.map((_, i) => i).filter(i => !safe.has(i))
  for (let i=0; i<mines; i++) {
    const pick = i + Math.floor(Math.random() * (pool.length-i))
    const chosen = pool[pick]
    pool[pick] = pool[i]
    pool[i] = chosen
    cells[pool[i]].mine = true
    for (const j of neighbors(pool[i])) cells[j].n++
  }
  phase = 'playing'
  started = performance.now()
  timer = setInterval(tick, 250)
}
function paint(i) {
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
function finish(outcome) {
  phase = outcome
  clearInterval(timer)
  tick()
  if (phase === 'won') {
    record = best === null || elapsed < Number(best)
    if (record) { best = elapsed; save(size, best) }
    for (const c of cells) if (c.mine) c.flag = true
    flags = mines
  }
  cells.forEach((_, i) => paint(i))
  status()
}
function mark(i) {
  const c = cells[i]
  if (ended() || c.open) return
  if (!c.flag && flags === mines) return status('full')
  c.flag = !c.flag
  flags += c.flag ? 1 : -1
  paint(i)
  status()
}
function reveal(i) {
  if (ended() || cells[i].flag) return
  if (phase === 'ready') start(i)
  const around = neighbors(i)
  if (cells[i].open && around.filter(j => cells[j].flag).length !== cells[i].n) return
  const pending = cells[i].open ? around : [i]
  while (pending.length) {
    const index = pending.pop(), c = cells[index]
    if (c.open || c.flag) continue
    if (c.mine) {
      hit = index
      return finish('lost')
    }
    c.open = true
    cleared++
    paint(index)
    if (!c.n) pending.push(...neighbors(index))
  }
  if (cleared === cells.length - mines) return finish('won')
  status()
}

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
reset(0)
language()
