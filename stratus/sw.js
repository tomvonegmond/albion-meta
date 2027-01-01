// Serves the unlocked game from this browser. Nothing here without the password.
const CACHE = 'stratus-18-fb29933185', CSP = "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https://render.albiononline.com; connect-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'self'; form-action 'none'"
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (u.origin !== location.origin || !u.pathname.startsWith('/stratus/play')) return
  e.respondWith((async () => {
    const name = u.pathname.replace(/^\/stratus\/play\/?/, '') || 'index.html', r = await (await caches.open(CACHE)).match('/stratus/play/' + name)
    if (!r) return e.request.mode === 'navigate' ? Response.redirect('/stratus/', 302) : new Response('', { status: 404 })
    if (e.request.mode === 'navigate' && !u.pathname.endsWith('/') && name === 'index.html') return Response.redirect('/stratus/play/', 302)
    const h = new Headers(r.headers); h.set('content-security-policy', CSP); h.set('x-content-type-options', 'nosniff'); return new Response(r.body, { status: 200, headers: h })
  })())
})
