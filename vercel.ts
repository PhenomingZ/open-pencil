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

export const config = {
  framework: null,
  installCommand: 'true',
  buildCommand: 'sh vercel-build.sh',
  outputDirectory: 'dist',
  headers: [
    {
      source: '/(.*)',
      headers: [
        { key: 'Content-Security-Policy', value: `frame-ancestors ${allowedFrameAncestor()}` },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' }
      ]
    },
    {
      source: '/assets/(.*)',
      headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }]
    },
    {
      source: '/',
      headers: [{ key: 'Cache-Control', value: 'no-cache' }]
    }
  ]
}
