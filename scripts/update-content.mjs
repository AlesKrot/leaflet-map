// Refreshes park descriptions (Wikipedia, CC BY-SA 4.0) and mountain shelters (OpenStreetMap, ODbL).
// Run: npm run update:content
import fs from 'node:fs'
import zlib from 'node:zlib'

const root = new URL('../', import.meta.url)
const headers = { 'user-agent': 'polish-parks-geoportal-content-update' }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const readGeoJson = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(`public/data/${name}.geojson.gz`, root)))).features

async function request(url, options = {}) {
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const response = await fetch(url, { ...options, headers: { ...headers, ...options.headers } })
    if (response.ok) return response.json()
    if (response.status !== 429 && response.status < 500) throw new Error(`${response.status} ${url}`)
    await wait((Number(response.headers.get('retry-after')) || 5) * 1000 + 500)
  }
  throw new Error(`No answer from ${url}`)
}

async function wikipedia(language, parameters) {
  await wait(250)
  const query = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', redirects: '1', ...parameters })
  const { query: result } = await request(`https://${language}.wikipedia.org/w/api.php?${query}`)
  const aliases = new Map([...(result.normalized ?? []), ...(result.redirects ?? [])].map(({ from, to }) => [from, to]))
  const pages = new Map(result.pages.map((page) => [page.title, page]))
  return (title) => {
    let current = title
    while (aliases.has(current)) current = aliases.get(current)
    const page = pages.get(current)
    return page && !page.missing ? page : undefined
  }
}

const chunks = (items, size) => Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size))

// Parks whose name in the app differs from the Polish article title.
const articleTitles = {
  'PL.ZIPOP.1393.PN.14': 'Tatrzański Park Narodowy (Polska)',
  'PL.ZIPOP.1393.PN.23': 'Park Narodowy „Ujście Warty”',
  'PL.ZIPOP.1393.PK.155': 'Park Krajobrazowy Dolina Kamionki',
  'PL.ZIPOP.1393.PK.82': 'Nadbużański Park Krajobrazowy',
  'PL.ZIPOP.1393.PK.113': 'Kozienicki Park Krajobrazowy',
  'PL.ZIPOP.1393.PK.47': 'Park Krajobrazowy Góra Świętej Anny',
  'PL.ZIPOP.1393.PK.6': 'Park Krajobrazowy Orlich Gniazd',
  'PL.ZIPOP.1393.PK.117': 'Szczeciński Park Krajobrazowy „Puszcza Bukowa”',
  'PL.ZIPOP.1393.PK.123': 'Park Krajobrazowy Ujście Warty',
  'PL.ZIPOP.1393.PK.134': 'Park Krajobrazowy Nadgoplański Park Tysiąclecia',
  'PL.ZIPOP.1393.PK.54': 'Park Krajobrazowy Cysterskie Kompozycje Krajobrazowe Rud Wielkich',
  'PL.ZIPOP.1393.PK.75': 'Park Krajobrazowy Puszczy Knyszyńskiej',
  'PL.ZIPOP.1393.PK.152': 'Park Krajobrazowy Góry Łosiowe',
  'PL.ZIPOP.1393.PK.56': 'Barlinecko-Gorzowski Park Krajobrazowy',
  'PL.ZIPOP.1393.PK.99': 'Park Krajobrazowy im. gen. Dezyderego Chłapowskiego',
}
const sourceOf = (name) => fs.readFileSync(new URL(`src/infrastructure/data/${name}`, root), 'utf8')
const parks = [
  ...[...sourceOf('nationalParks.ts').matchAll(/boundaryId: '([^']+)', name: '([^']+)'/g)].map(([, id, name]) => ({ id, name, national: true })),
  ...[...sourceOf('landscapeParks.ts').matchAll(/"name": "([^"]+)",\s*"boundaryId": "([^"]+)"/g)].map(([, name, id]) => ({ id, name, national: false })),
].map((park) => ({ ...park, title: articleTitles[park.id] ?? park.name.replace(/[„”«»"]/g, '').trim() }))

const skippedSections = /przypis|bibliogr|linki|zobacz|uwagi|galeria|literatura|źródł|крыніц|спасылк|літаратур|глядз|зноск|заўваг|галерэ|reference|external|see also|notes|gallery|further|sources/i

function shorten(text, limit) {
  const clean = text.replace(/^=+.*=+$/gm, '').replace(/\s+/g, ' ').replace(/\(\s*[,;]?\s*\)/g, '').trim()
  if (clean.length <= limit) return clean
  const end = Math.max(...['. ', '! ', '? '].map((mark) => clean.lastIndexOf(mark, limit)))
  return end > limit / 3 ? clean.slice(0, end + 1) : `${clean.slice(0, clean.lastIndexOf(' ', limit))}…`
}

function toDescription(language, page) {
  const [intro, ...rest] = page.extract.split(/^==(?!=)\s*(.+?)\s*==$/m)
  const sections = []
  for (let index = 0; index < rest.length && sections.length < 5; index += 2) {
    const text = shorten(rest[index + 1], 900)
    if (text.length >= 120 && !skippedSections.test(rest[index])) sections.push({ title: rest[index], text })
  }
  return {
    url: `https://${language}.wikipedia.org/wiki/${encodeURIComponent(page.title.replaceAll(' ', '_'))}`,
    intro: shorten(intro, 1200),
    sections,
  }
}

async function loadDescriptions(language, titles) {
  const result = {}
  const entries = parks.filter(({ id }) => titles.get(id))
  // Full articles come one per request, introductions twenty at a time.
  const national = entries.filter((park) => park.national)
  for (const park of national) {
    const page = (await wikipedia(language, { prop: 'extracts', explaintext: '1', titles: titles.get(park.id) }))(titles.get(park.id))
    if (page?.extract) result[park.id] = toDescription(language, page)
  }
  for (const group of chunks(entries.filter((park) => !park.national), 20)) {
    const find = await wikipedia(language, { prop: 'extracts', explaintext: '1', exintro: '1', exlimit: '20', titles: group.map(({ id }) => titles.get(id)).join('|') })
    for (const { id } of group) {
      const page = find(titles.get(id))
      if (page?.extract) result[id] = toDescription(language, page)
    }
  }
  return result
}

// Parks without an article in a language get our shortened translation of the Polish one (scripts/translations).
async function updateDescriptions() {
  const titles = { pl: new Map(), 'be-tarask': new Map(), be: new Map(), en: new Map() }
  const missing = []
  for (const group of chunks(parks, 40)) {
    const parameters = { prop: 'langlinks|pageprops', ppprop: 'disambiguation', titles: group.map(({ title }) => title).join('|') }
    for (const language of ['be-tarask', 'be', 'en']) {
      const find = await wikipedia('pl', { ...parameters, lllang: language, lllimit: '500' })
      for (const { id, name, title } of group) {
        const page = find(title)
        if (!page || page.pageprops) {
          if (language === 'en') missing.push(`${id} ${name}`)
          continue
        }
        titles.pl.set(id, page.title)
        if (page.langlinks) titles[language].set(id, page.langlinks[0].title)
      }
    }
  }
  if (missing.length) console.warn(`No Polish article, add to articleTitles:\n  ${missing.join('\n  ')}`)
  if (process.argv.includes('--titles')) return

  const [pl, belarusianTarask, belarusian, en] = await Promise.all(
    ['pl', 'be-tarask', 'be', 'en'].map((language) => loadDescriptions(language, titles[language])))
  fs.mkdirSync(new URL('public/data/park-info/', root), { recursive: true })
  const withTranslations = (language, articles) => {
    const translations = JSON.parse(fs.readFileSync(new URL(`scripts/translations/${language}.json`, root)))
    for (const [id, translation] of Object.entries(translations)) {
      if (pl[id]) articles[id] ??= { url: pl[id].url, ...translation, translated: true }
    }
    return articles
  }
  const result = { pl, be: withTranslations('be', { ...belarusian, ...belarusianTarask }), en: withTranslations('en', en) }
  for (const [language, data] of Object.entries(result)) {
    fs.writeFileSync(new URL(`public/data/park-info/${language}.json`, root), JSON.stringify(data))
    console.log(`descriptions ${language}: ${Object.keys(data).length}`)
  }
}

const NEAR_PARK_KM = 1

function ringContains([x, y], ring) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    if ((ring[i][1] > y) !== (ring[j][1] > y)
      && x < (ring[j][0] - ring[i][0]) * (y - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) inside = !inside
  }
  return inside
}

function isNear(point, polygons) {
  const scale = Math.cos(point[1] * Math.PI / 180)
  const limit = NEAR_PARK_KM / 111.32
  return polygons.some(([outer]) => ringContains(point, outer)
    || outer.some(([x, y]) => Math.hypot((x - point[0]) * scale, y - point[1]) <= limit))
}

async function updateShelters() {
  const query = `[out:json][timeout:60];area["ISO3166-1"="PL"][admin_level=2]->.pl;
    (nwr["tourism"~"^(alpine_hut|wilderness_hut)$"]["name"](area.pl);
     nwr["tourism"~"^(hostel|guest_house|hotel|chalet)$"]["name"~"schronisk",i](area.pl););out center tags;`
  const { elements } = await request('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }) })
  const areas = [...readGeoJson('national-parks'), ...readGeoJson('landscape-parks')]
    .map(({ geometry }) => geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates)
  const features = elements
    .map(({ type, id, tags, lon, lat, center }) => ({
      type: 'Feature',
      properties: {
        id: `${type}/${id}`,
        name: tags.name,
        kind: tags.tourism === 'wilderness_hut' ? 'unstaffed' : tags.tourism === 'alpine_hut' ? 'mountain' : 'hostel',
        operator: tags.operator,
        elevation: /^\d+([.,]\d+)?$/.test(tags.ele ?? '') ? Math.round(Number(tags.ele.replace(',', '.'))) : undefined,
        website: /^https?:\/\//.test(tags.website ?? tags['contact:website'] ?? '') ? tags.website ?? tags['contact:website'] : undefined,
        phone: tags.phone ?? tags['contact:phone'],
      },
      geometry: { type: 'Point', coordinates: [lon ?? center.lon, lat ?? center.lat].map((value) => Number(value.toFixed(5))) },
    }))
    .filter(({ geometry }) => areas.some((polygons) => isNear(geometry.coordinates, polygons)))
  fs.writeFileSync(new URL('public/data/shelters.geojson', root), JSON.stringify({ type: 'FeatureCollection', features }))
  console.log(`shelters: ${features.length}`)
}

if (process.argv.includes('--titles')) await updateDescriptions()
else await Promise.all([updateDescriptions(), updateShelters()])
