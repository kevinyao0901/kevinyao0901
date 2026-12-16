import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

async function publicStats(owner) {
  const base = 'https://api.github.com/users/' + encodeURIComponent(owner)
  const headers = { Accept: 'application/vnd.github+json' }
  if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN
  async function get(path) {
    const response = await fetch(base + path, { headers, signal: AbortSignal.timeout(20000) })
    if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status)
    return response.json()
  }
  const { followers, public_repos } = await get('')
  const repos = []
  for (let page = 1; ; page++) {
    const batch = await get('/repos?type=owner&per_page=100&page=' + page)
    repos.push(...batch.filter(r => !r.private && !r.fork))
    if (batch.length < 100) break
  }
  return { followers, public_repos, repos }
}

function xml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}

export function card({ followers, public_repos, repos }, dark, mobile) {
  const totals = new Map()
  for (const { language } of repos) {
    if (language) totals.set(language, (totals.get(language) || 0) + 1)
  }
  const languages = [...totals].sort(([a,x],[b,y]) => y-x || a.localeCompare(b))
  if (languages.length > 6) {
    const other = languages.splice(5).reduce((n, item) => n + item[1], 0)
    languages.push(['Other', other])
  }
  const count = languages.reduce((sum, item) => sum + item[1], 0)
  const stars = repos.reduce((sum, r) => sum + r.stargazers_count, 0)
  const [bg, ink, sub, line, accent] = dark
    ? ['#0a111d','#eef5ff','#aec1da','#20324b','#60beff']
    : ['#f5f8ff','#0c1b34','#38506b','#d5e1f0','#195fe1']
  const colors = dark
    ? ['#458aff','#55dfe1','#ae9aff','#87bdfb','#65dbab','#f4b87c']
    : ['#2563db','#129bb7','#8669d8','#609fea','#22ac82','#df924e']
  const [width, height] = mobile ? [440, 350] : [900, 166]
  const values = [
    ['Public repositories', public_repos, 'M4 18V5q0-2 2-2h13v14H6q-4 0-2 4h15v-4M8 7h7'],
    ['Stars earned', stars, 'm12 2 3 6.5 7 1-5.2 5 .9 7L12 18l-6 3.5 1-7-5-5 7-1Z'],
    ['Followers', followers, 'M15 20v-2a6 5 0 0 0-12 0v2M9 3a4 4 0 1 1 0 8 4 4 0 1 1 0-8M16 4q6 3 0 6m1 4q5 1 4 6']
  ]
  const rows = values.map(([label, value, icon], i) => `
    <g transform="translate(24 ${34 + 49*i})">
      <path d="${icon}" transform="translate(0 -12)" fill="none" stroke="${accent}" stroke-width="1.85" stroke-linejoin="round" stroke-linecap="round"/>
      <text x="38" y="6" fill="${sub}">${label}</text>
      <text x="390" y="7" text-anchor="end" font-size="24" font-weight="bold">${value}</text>
    </g>`).join('')
  let x = 24
  const segments = languages.map(([name,n], i) => {
    const w = (392 - 4*(languages.length - 1)) * n / count
    const start = x
    x += w + 4
    return `
    <rect x="${start}" y="54" width="${w}" height="11" rx="3" fill="${colors[i]}"/>
    <g transform="translate(${30 + i%3*134} ${98 + Math.floor(i/3)*35})">
      <circle cy="-5" r="5" fill="${colors[i]}"/>
      <text x="13" fill="${sub}" font-size="16"${name.length > 10 ? ' textLength="86" lengthAdjust="spacingAndGlyphs"' : ''}>${xml(name)}</text>
      <text x="111" text-anchor="end" font-weight="bold" font-size="16">${n}</text>
    </g>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Arial,Helvetica,sans-serif" font-size="18" fill="${ink}">
  <title>${public_repos} public repositories, ${stars} stars on non-forks, ${followers} followers. Primary language counts exclude forks and unclassified repositories.</title>
  <rect x="1" y="1" width="438" height="164" rx="14" fill="${bg}" stroke="${line}"/>
  <path d="M24 58H416M24 107H416" stroke="${line}"/>${rows}
  <g transform="translate(${mobile ? '0 184' : '460 0'})">
    <rect x="1" y="1" width="438" height="164" rx="14" fill="${bg}" stroke="${line}"/>
    <text x="24" y="35" font-weight="bold">Primary languages</text>
    <text x="416" y="35" font-size="15" text-anchor="end" fill="${sub}">${count} repos · forks excluded</text>${segments}
  </g>
</svg>\n`
}

export async function generate(data, dir) {
  await mkdir(dir, { recursive: true })
  for (const mode of ['light', 'dark']) {
    for (const mobile of [false, true]) {
      const name = 'stats-' + (mobile ? 'mobile-' : '') + mode + '.svg'
      await writeFile(dir + '/' + name, card(data, mode === 'dark', mobile))
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const owner = process.env.GITHUB_REPOSITORY_OWNER
  if (!owner) throw new Error('Missing GITHUB_REPOSITORY_OWNER')
  await generate(await publicStats(owner), 'dist')
}
