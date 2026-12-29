'use strict'

// The game and the GitHub Actions replay checker use exactly the same board.
const MineRules = (() => {
  const levels = [[9, 10], [12, 22], [16, 40]]
  const names = ['Easy', 'Medium', 'Hard']
  const pad = n => String(n).padStart(2, '0')
  const format = cs => pad(Math.floor(cs / 6000)) + ':' + pad(Math.floor(cs / 100) % 60) + '.' + pad(cs % 100)

  class Field {
    constructor(level, seed) {
      this.level = level
      this.seed = seed
      this.size = levels[level][0]
      this.mines = levels[level][1]
      this.cells = Array.from({length:this.size ** 2}, () => ({open:false, mine:false, flag:false, n:0}))
      this.phase = 'ready'
      this.flags = this.cleared = 0
      this.hit = -1
    }

    neighbors(index) {
      const {size} = this
      const row = Math.floor(index / size), col = index % size
      const result = []
      for (let y = Math.max(0,row-1); y <= Math.min(size-1,row+1); y++) {
        for (let x = Math.max(0,col-1); x <= Math.min(size-1,col+1); x++) {
          if (y*size+x !== index) result.push(y*size+x)
        }
      }
      return result
    }

    start(index) {
      const safe = new Set([index, ...this.neighbors(index)])
      const pool = this.cells.map((_, i) => i).filter(i => !safe.has(i))
      let state = this.seed
      for (let i = 0; i < this.mines; i++) {
        // Mulberry32 lets a replay reconstruct the original mine placement.
        state = (state + 0x6d2b79f5) | 0
        let x = Math.imul(state ^ (state >>> 15), 1 | state)
        x ^= x + Math.imul(x ^ (x >>> 7), 61 | x)
        const fraction = ((x ^ (x >>> 14)) >>> 0) / 4294967296
        const pick = i + Math.floor(fraction * (pool.length - i))
        const chosen = pool[pick]
        pool[pick] = pool[i]
        pool[i] = chosen
        this.cells[chosen].mine = true
        for (const j of this.neighbors(chosen)) this.cells[j].n++
      }
      this.phase = 'playing'
    }

    move(index, mark) {
      const {cells} = this
      const tile = cells[index]
      if (!tile || this.phase === 'won' || this.phase === 'lost') return []
      if (mark) {
        if (tile.open || (!tile.flag && this.flags === this.mines)) return []
        tile.flag = !tile.flag
        this.flags += tile.flag ? 1 : -1
        return [index]
      }
      if (tile.flag) return []
      if (this.phase === 'ready') this.start(index)
      const pending = tile.open ? this.neighbors(index) : [index]
      if (tile.open && pending.filter(j => cells[j].flag).length !== tile.n) return []
      const changed = []
      while (pending.length) {
        const i = pending.pop(), c = cells[i]
        if (c.open || c.flag) continue
        changed.push(i)
        if (c.mine) {
          this.hit = i
          this.phase = 'lost'
          return changed
        }
        c.open = true
        this.cleared++
        if (!c.n) pending.push(...this.neighbors(i))
      }
      if (this.cleared === cells.length - this.mines) {
        this.phase = 'won'
        for (const c of cells) if (c.mine) c.flag = true
        this.flags = this.mines
      }
      return changed
    }
  }

  // Store one varint per action: elapsed centiseconds since the last move,
  // a flag bit, and an 8-bit tile index. Only submitted runs leave the browser.
  function encode(level, seed, moves) {
    const bytes = []
    let last = 0
    for (const [index, mark, time] of moves) {
      let v = (time - last) * 512 + (mark ? 256 : 0) + index
      last = time
      while (v >= 128) {
        bytes.push((v & 127) | 128)
        v = Math.floor(v / 128)
      }
      bytes.push(v)
    }
    const code = btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/, '')
    return 'MS1.' + level + '.' + seed.toString(16) + '.' + code
  }

  function verify(code) {
    const match = /^MS1\.([012])\.([a-f0-9]{1,8})\.([A-Za-z0-9_-]{1,4096})$/.exec(code)
    if (!match) return null
    const level = Number(match[1])
    const field = new Field(level, parseInt(match[2], 16))
    const bytes = atob(match[3].replaceAll('-','+').replaceAll('_','/'))
    let cs = 0, actions = 0
    for (let pos = 0; pos < bytes.length;) {
      let value = 0, scale = 1, byte
      do {
        if (pos >= bytes.length || scale > 128 ** 4) return null
        byte = bytes.charCodeAt(pos++)
        value += (byte & 127) * scale
        scale *= 128
      } while (byte & 128)
      cs += Math.floor(value / 512)
      if (cs > 8640000 || (field.phase === 'ready' && cs !== 0)) return null
      if (!field.move(value & 255, Boolean(value & 256)).length) return null
      if (field.phase !== 'ready') actions++
    }
    // Replay checks game rules, not the authenticity of the client clock.
    if (field.phase !== 'won' || cs < (actions-1) * 2) return null
    return {level, cs}
  }

  const title = (level, cs) => '[Minesweeper] ' + names[level] + ' · ' + format(cs)
  return {levels, names, format, Field, encode, verify, title}
})()
if (typeof module !== 'undefined') module.exports = MineRules
