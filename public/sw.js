// v0.10: online authenticated entry; no private API responses are cached.
self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
// Handle only the app's entry page. Account and journal requests go directly to the server.
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('fetch', event => {
    const url = new URL(event.request.url);
    if (event.request.mode !== 'navigate' || url.origin !== self.location.origin || url.pathname !== '/') return;
    event.respondWith(fetch(event.request).catch(() => new Response(
        `<!doctype html><html lang="en"><head><title>Little by Little</title>
        <meta name="viewport" content="width=device-width,initial-scale=1">
        <meta name="theme-color" content="#f5f3fa">
        <style>body{margin:15vh auto;padding:1rem;max-width:30rem;background:#f5f3fa;color:#353044;font:1rem/1.5 system-ui}a{color:#6755a4}</style>
        </head><body><main><h1>Little by Little</h1><p>Connect to the internet to open your journal.</p>
        <a href="/">Try again</a></main></body></html>`,
        { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } }
    )));
});
