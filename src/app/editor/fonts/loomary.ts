import { limitAsync } from 'es-toolkit/promise'

import interItalic from '@open-pencil/core/assets/InterVariable-Italic.ttf?url'
import interUpright from '@open-pencil/core/assets/InterVariable.ttf?url'
import { fontManager, fontWeightMatchOrder, sfntFont } from '@open-pencil/core/text'
import { faceLoadKey, parseFontStyle } from '@open-pencil/scene-graph/font-style'

const MANROPE = '/loomary-fonts/v1/manrope.ttf'
const OUTFIT = '/loomary-fonts/v1/outfit.woff2'

// Match the website's aliases and the names used by layers edited directly in Design.
const BUNDLED_VARIABLE_FONTS = new Map<string, { upright: string; italic?: string }>([
  ['Inter', { upright: interUpright, italic: interItalic }],
  ['Loomary Hero Manrope', { upright: MANROPE }],
  ['Manrope', { upright: MANROPE }],
  ['Loomary Outfit', { upright: OUTFIT }],
  ['Outfit', { upright: OUTFIT }]
])

// Loomary's generated pages use these same versioned stylesheets and WOFF2 slices.
const CHINESE_FONTS = new Map([
  ['Noto Sans SC', 'noto-sans-sc'],
  ['Noto Serif SC', 'noto-serif-sc'],
  ['ZCOOL XiaoWei', 'zcool-xiaowei'],
  ['ZCOOL QingKe HuangYou', 'zcool-qingke-huangyou']
])
const CHINESE_ASSETS = new URL(
  'https://bdayzwudffpvmxaxvvuk.supabase.co/storage/v1/object/public/platform-assets/fonts/chinese/v1/'
)
const FETCH_TIMEOUT_MS = 5_000
const MAX_RESPONSE_BYTES = 1024 * 1024

interface FontSlice {
  url: string
  weight: number
  ranges: Array<[number, number]>
}

const slicesByFamily = new Map<string, Promise<FontSlice[]>>()
const files = new Map<string, Promise<ArrayBuffer>>()
const faceFiles = new Map<string, Set<string>>()

function cached<T>(
  cache: Map<string, Promise<T>>,
  key: string,
  read: () => Promise<T>
): Promise<T> {
  const existing = cache.get(key)
  if (existing) return existing
  const request = read().catch((error: unknown) => {
    cache.delete(key)
    throw error
  })
  cache.set(key, request)
  return request
}

async function fetchResource(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url, {
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS)
  })
  if (!response.ok || Number(response.headers.get('content-length')) > MAX_RESPONSE_BYTES) {
    throw new Error('Loomary font resource is unavailable')
  }
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength > MAX_RESPONSE_BYTES) throw new Error('Loomary font resource is too large')
  return bytes
}

function unicodeRanges(value: string): FontSlice['ranges'] {
  return Array.from(value.matchAll(/U\+([0-9a-f?]+)(?:-([0-9a-f]+))?/giu), ([, start, end]) => [
    Number.parseInt(start.replaceAll('?', '0'), 16),
    Number.parseInt(end || start.replaceAll('?', 'F'), 16)
  ])
}

async function readSlices(slug: string): Promise<FontSlice[]> {
  const stylesheet = new URL(`${slug}.css`, CHINESE_ASSETS)
  const css = new CSSStyleSheet()
  css.replaceSync(new TextDecoder().decode(await fetchResource(stylesheet.href)))
  return Array.from(css.cssRules).flatMap((rule) => {
    if (!(rule instanceof CSSFontFaceRule)) return []
    const source = /url\(["']?([^"'()]+)["']?\)/u.exec(rule.style.getPropertyValue('src'))?.[1]
    if (!source) return []
    const url = new URL(source, stylesheet)
    const folder = `${CHINESE_ASSETS.pathname}${slug}/`
    if (
      url.origin !== CHINESE_ASSETS.origin ||
      !url.pathname.startsWith(folder) ||
      !/^[\w.-]+\.woff2$/u.test(url.pathname.slice(folder.length)) ||
      url.search ||
      url.hash
    )
      return []
    return [
      {
        url: url.href,
        weight: Number(rule.style.getPropertyValue('font-weight')),
        ranges: unicodeRanges(rule.style.getPropertyValue('unicode-range'))
      }
    ]
  })
}

const loadFontFile = limitAsync(async (url: string) => sfntFont(await fetchResource(url)), 8)

async function registerFiles(
  family: string,
  style: string,
  urls: string[],
  signal?: AbortSignal
): Promise<ArrayBuffer | null> {
  const key = `${family}|${style}`
  const registered = faceFiles.get(key) ?? new Set<string>()
  faceFiles.set(key, registered)
  const slices = await Promise.all(
    urls.map(async (url) => ({
      url,
      data: await cached(files, url, () => loadFontFile(url)).catch(() => null)
    }))
  )
  for (const { url, data } of slices) {
    signal?.throwIfAborted()
    if (!data || registered.has(url)) continue
    const first = registered.size === 0
    registered.add(url)
    if (first) await fontManager.markLoaded(family, style, data)
    else await fontManager.addFaceShard(family, style, data)
  }
  return slices.find(({ data }) => data)?.data ?? null
}

/** Resolve Loomary's built-in faces before the generic system and online font providers. */
export async function loadLoomaryFont(
  family: string,
  style: string,
  characters: string,
  signal?: AbortSignal
): Promise<ArrayBuffer | null> {
  signal?.throwIfAborted()
  try {
    const face = parseFontStyle(style)
    const bundledFaces = BUNDLED_VARIABLE_FONTS.get(family)
    const file = face.italic ? bundledFaces?.italic : bundledFaces?.upright
    if (file) {
      const bundled = await registerFiles(
        family,
        face.italic ? 'Regular Italic' : 'Regular',
        [file],
        signal
      )
      return bundled ? await fontManager.loadFont(family, style, characters, signal) : null
    }
    const slug = CHINESE_FONTS.get(family)
    if (!slug) return null
    const slices = await cached(slicesByFamily, family, () => readSlices(slug))
    const available = new Set(slices.map((slice) => slice.weight))
    const weight = fontWeightMatchOrder(face.weight).find((candidate) => available.has(candidate))
    if (weight === undefined) return null
    const matching = slices.filter((slice) => slice.weight === weight)
    const points = [...new Set(Array.from(characters, (char) => char.codePointAt(0) ?? 0))]
    const covered = matching.filter(
      (slice) =>
        slice.ranges.length === 0 ||
        points.some((point) => slice.ranges.some(([start, end]) => point >= start && point <= end))
    )
    const used = covered.length ? covered : matching.slice(-1)
    // The stylesheet exposes particular CSS weights even when its bytes are variable.
    return await registerFiles(
      family,
      faceLoadKey(weight, face.italic),
      used.map(({ url }) => url),
      signal
    )
  } catch (error) {
    if (signal?.aborted) throw error
    // A temporary CDN failure leaves the editor free to use its usual font fallbacks.
    return null
  }
}
