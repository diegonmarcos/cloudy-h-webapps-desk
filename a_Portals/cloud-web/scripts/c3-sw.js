// c3-sw.js (#2359): a web app's own offline cache, written by scripts/webapp-manifest.py into apps/<slug>/ with the app and commit filled in.
// Every file of the published build is kept in the Cache Storage cache '<app>@<commit>', with the completion marker '__c3_complete__' the
// SuperApp's measurement page reads (and writes, when it fetches an update itself). A new commit changes these bytes, so the browser
// installs the new worker, which fills the new cache and drops the old ones.
'use strict';
const APP = '__APP__';
const COMMIT = '__COMMIT__';
const NAME = APP + '@' + COMMIT;
const BASE = new URL('./', self.location.href).href;
const MARK = BASE + '__c3_complete__';

async function fill() {
  const cache = await caches.open(NAME);
  if (await cache.match(MARK)) return;
  const manifest = await (await fetch(BASE + 'webapp-manifest.json', { cache: 'no-store' })).json();
  if (manifest.commit !== COMMIT) throw new Error('manifest is of another build');
  for (const file of manifest.files) {
    const url = new URL(file.path, BASE).href;
    const res = await fetch(url);
    if (!res.ok) throw new Error(file.path + ' answered ' + res.status);
    if (file.path === 'index.html') await cache.put(BASE, res.clone());
    await cache.put(url, res);
  }
  await cache.put(MARK, new Response(JSON.stringify({ commit: COMMIT, updated_at: Date.now() })));
}

// the newest complete cache of this app: the one this worker filled, or a newer one the SuperApp fetched
async function newest() {
  let best = null, at = -1;
  for (const name of await caches.keys()) {
    if (!name.startsWith(APP + '@')) continue;
    const cache = await caches.open(name);
    const mark = await cache.match(MARK);
    if (!mark) continue;
    const t = (await mark.json()).updated_at;
    if (t > at) { best = cache; at = t; }
  }
  return best;
}

self.addEventListener('install', (e) => e.waitUntil(fill().then(() => self.skipWaiting())));

self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith(APP + '@') && name !== NAME) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (e) => {
  const url = e.request.url.split('#')[0].split('?')[0];
  if (e.request.method !== 'GET' || !url.startsWith(BASE) || url === BASE + 'webapp-manifest.json') return;
  e.respondWith((async () => {
    const cache = await newest();
    return (cache && await cache.match(url)) || fetch(e.request);
  })());
});
