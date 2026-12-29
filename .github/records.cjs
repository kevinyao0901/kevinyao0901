'use strict'
const { readFileSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { names, format, title, verify } = require('../docs/rules.js')

function submission(issue) {
  if (!issue || issue.user?.type !== 'User' || !Number.isSafeInteger(issue.number)) return null
  const user = issue.user.login
  if (!/^[a-zA-Z0-9-]{1,39}$/.test(user)) return null
  const body = (issue.body || '').trim()
  if (body.length > 4200) return null
  const code = /^\x60\x60\x60\r?\n(MS1\.[\w.-]+)\r?\n\x60\x60\x60$/.exec(body)?.[1]
  if (!code) return null
  let run
  try { run = verify(code) } catch { return null }
  if (!run || issue.title !== title(run.level, run.cs)) return null
  return { ...run, user, issue:issue.number }
}

function improve(records, entry) {
  if (!entry) return false
  const old = records[entry.level]
  if (old && (old.cs < entry.cs || (old.cs === entry.cs && old.issue <= entry.issue))) return false
  records[entry.level] = {user:entry.user, cs:entry.cs, issue:entry.issue}
  return true
}

function badge(records) {
  const colors = ['#66edd6','#78baff','#b39aff']
  const rows = names.map((name, i) => {
    const r = records[i]
    const player = r ? '@' + r.user : 'Be the first'
    const duration = r ? format(r.cs) : '––:––.––'
    const fitted = player.length > 18 ? ' textLength="266" lengthAdjust="spacingAndGlyphs"' : ''
    return `  <g transform="translate(0 ${107+i*50})">
    <circle cx="40" cy="-7" r="6" fill="${colors[i]}"/>
    <text x="62" fill="${colors[i]}">${name}</text>
    <text x="247" fill="${r ? '#eff6ff' : '#9bb2d1'}"${fitted}>${player}</text>
    <text x="690" text-anchor="end" font-family="Consolas,monospace" fill="#e8f3ff">${duration}</text>
  </g>`
  }).join('\n')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="726" height="232" viewBox="0 0 726 232" font-family="Arial,Helvetica,sans-serif" font-size="24">
  <title>Minesweeper Hall of Fame</title>
  <rect width="726" height="232" rx="14" fill="#0b162c"/>
  <path d="M37 23h22v9a11 11 0 0 1-22 0ZM37 26h-7q0 11 8 11m21-11h7q0 11-8 11M48 43v7m-8 0h16" stroke="#ffca7a" stroke-width="2.6" fill="none" stroke-linejoin="round"/>
  <text x="82" y="45" fill="#eff6ff" font-size="26" font-weight="bold">Hall of Fame</text>
  <text x="690" y="44" text-anchor="end" fill="#afc6e8" font-size="19">Fastest clears</text>
  <path d="M32 66H694M32 124H694M32 174H694" stroke="#253958"/>
${rows}
</svg>\n`
}

function git(args, input) {
  return execFileSync('git', args, {input, encoding:'utf8'}).trim()
}

function publish(entry) {
  // Only write the two generated files on a dedicated branch. A competing
  // push triggers a read/merge/retry so independent wins cannot be lost.
  for (let attempt = 0; attempt < 5; attempt++) {
    const exists = git(['ls-remote','--heads','origin','refs/heads/scores'])
    let parent
    let records = [null, null, null]
    if (exists) {
      git(['fetch','--no-tags','origin','refs/heads/scores'])
      parent = git(['rev-parse','FETCH_HEAD'])
      records = JSON.parse(git(['show',parent + ':records.json']))
    }
    const changed = improve(records, entry)
    const json = JSON.stringify(records, null, 2) + '\n'
    const files = [['hall.svg', badge(records)], ['records.json', json]]
    const tree = git(['mktree'], files.map(([name, body]) =>
      '100644 blob ' + git(['hash-object','-w','--stdin'],body) + '\t' + name + '\n').join(''))
    if (parent && git(['rev-parse',parent+'^{tree}']) === tree) return changed
    const revision = git(['commit-tree',tree,...(parent ? ['-p',parent] : []),'-m','Update Minesweeper records'])
    try {
      git(['push','origin',revision+':refs/heads/scores'])
      return changed
    } catch (error) {
      if (attempt === 4) throw error
    }
  }
}

async function main() {
  const { issue } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH,'utf8'))
  const entry = submission(issue)
  if (process.env.GITHUB_EVENT_NAME === 'issues' && !entry) {
    console.log('No valid game submission. Leaving the issue untouched.')
    return
  }
  const updated = publish(entry)
  if (!entry) return
  const response = await fetch('https://api.github.com/repos/' + process.env.GITHUB_REPOSITORY + '/issues/' + entry.issue, {
    method:'PATCH',
    headers:{Authorization:'Bearer ' + process.env.GITHUB_TOKEN, 'Content-Type':'application/json'},
    body:JSON.stringify({state:'closed', state_reason:'completed'})
  })
  if (!response.ok) throw Error('Cannot close score submission: ' + response.status)
  console.log(updated ? 'New record published.' : 'An equal or faster record already exists.')
}

module.exports = {submission, improve, badge, publish}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1 })
