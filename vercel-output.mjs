import { mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'

function allowedFrameAncestor() {
  const value = process.env.LOOMARY_ALLOWED_EMBED_ORIGIN?.trim()
  const target = process.env.VERCEL_TARGET_ENV ?? process.env.VERCEL_ENV

  if (!value) {
    if (target === 'production') {
      throw new Error('LOOMARY_ALLOWED_EMBED_ORIGIN is required for production deployments')
    }
    return "'none'"
  }

  const url = URL.canParse(value) ? new URL(value) : undefined
  if (url?.protocol !== 'https:' || url.origin !== value || !/^[a-z0-9.-]+$/.test(url.hostname)) {
    throw new Error('LOOMARY_ALLOWED_EMBED_ORIGIN must be an exact HTTPS origin')
  }

  return url.origin
}

// The Vercel build has the project's environment variables and emits the final routes.
const config = {
  version: 3,
  routes: [
    {
      src: '^/(.*)$',
      headers: {
        'Content-Security-Policy': `frame-ancestors ${allowedFrameAncestor()}`,
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'strict-origin-when-cross-origin'
      },
      continue: true
    },
    {
      src: '^/assets/(.*)$',
      headers: { 'Cache-Control': 'public, max-age=31536000, immutable' },
      continue: true
    },
    { src: '^/$', headers: { 'Cache-Control': 'no-cache' }, continue: true }
  ]
}

const output = new URL('./.vercel/output/', import.meta.url)
const staticOutput = new URL('static', output)
mkdirSync(output, { recursive: true })
rmSync(staticOutput, { recursive: true, force: true })
renameSync(new URL('./dist', import.meta.url), staticOutput)
writeFileSync(new URL('config.json', output), `${JSON.stringify(config, null, 2)}\n`)
