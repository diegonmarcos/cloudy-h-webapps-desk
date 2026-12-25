// #2373: the dashboard signs in through the auth broker. A real browser, no server: every request is answered here.
//   node test-signin-page.js <page dir (dist, or src)> [screenshot dir]
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..', 'dist'));
const shots = process.argv[3];
const PAGE = 'https://cloud.diegonmarcos.com/cloud_control.html';
const AUTH = 'https://auth.diegonmarcos.com/oauth2/github';
const TYPES = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };

async function open(browser, session) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
    const seen = [];
    await context.route('**/*', (route) => {
        const url = new URL(route.request().url());
        seen.push(url.href);
        if (url.href === AUTH + '/session.js') {
            return route.fulfill({ contentType: 'application/javascript', body: `window.__fleetSession(${JSON.stringify(session)});` });
        }
        if (url.hostname === 'auth.diegonmarcos.com') return route.fulfill({ contentType: 'text/html', body: 'broker' });
        if (url.hostname === 'api.diegonmarcos.com') return route.fulfill({ status: 404, contentType: 'text/html', body: 'none' });
        const file = path.join(root, url.pathname);
        if (url.hostname === 'cloud.diegonmarcos.com' && file.startsWith(root) && fs.existsSync(file) && fs.statSync(file).isFile()) {
            return route.fulfill({ contentType: TYPES[path.extname(file)] || 'application/octet-stream', body: fs.readFileSync(file) });
        }
        return route.abort();
    });
    const page = await context.newPage();
    page.on('dialog', (d) => d.dismiss());
    await page.addInitScript(() => {
        if (!sessionStorage.getItem('seeded')) {
            sessionStorage.setItem('seeded', '1');
            localStorage.setItem('github_token', 'FAKE-old');
            localStorage.setItem('github_user', '{"login":"FAKE-old"}');
        }
    });
    await page.goto(PAGE, { waitUntil: 'load' });
    await page.waitForFunction(() => document.querySelector('.reboot-btn, [onclick^="resetVM"]')?.title.startsWith('Unavailable:'), null, { timeout: 30000 });
    return { context, page, seen };
}

(async () => {
    const browser = await chromium.launch();
    let { context, page, seen } = await open(browser, null);
    const button = page.locator('#github-login-btn');
    assert.strictEqual((await button.innerText()).trim(), 'Login');
    assert.strictEqual(await button.locator('svg').count(), 1, 'GitHub icon');
    assert.strictEqual(await page.locator('a.github-login-btn[href^="https://auth.diegonmarcos.com/oauth2/start?rd="]').count(), 1, 'SSO link stays');
    assert.strictEqual(await page.locator('a.authelia-login-btn').count(), 1, 'Authelia backup link stays');
    assert.deepStrictEqual(await page.evaluate(() => [localStorage.getItem('github_token'), localStorage.getItem('github_user')]), [null, null], 'old keys cleared');
    for (const b of await page.locator('[onclick^="resetVM"], [onclick^="shutdownVM"], .reboot-btn, #wake-dev-btn').all()) {
        assert.ok(await b.isDisabled(), 'privileged control disabled while no backend answers');
    }
    console.log('ok: signed out: Login button, SSO and Authelia links, old keys cleared, actions unavailable with the reason');
    if (shots) await page.screenshot({ path: path.join(shots, 'logged-out.png') });
    await Promise.all([page.waitForURL((u) => u.href.startsWith(AUTH + '/start')), button.click()]);
    assert.strictEqual(page.url(), AUTH + '/start?rd=' + encodeURIComponent(PAGE));
    assert.ok(!seen.some((u) => u.startsWith('https://github.com/login')), 'no OAuth redirect of its own');
    console.log('ok: Login goes to ' + page.url());
    await context.close();

    ({ context, page } = await open(browser, { login: 'diegonmarcos', provider: 'github', expires: 4102444800 }));
    const signed = page.locator('#github-login-btn.logged-in');
    await signed.waitFor();
    assert.ok((await signed.innerText()).includes('diegonmarcos'));
    assert.strictEqual(await signed.locator('img.user-avatar').count(), 1);
    if (shots) await page.screenshot({ path: path.join(shots, 'signed-in-mock-session.png') });
    await Promise.all([page.waitForURL((u) => u.href.startsWith(AUTH + '/logout')), signed.locator('.logout-btn').click()]);
    console.log('ok: signed in: avatar and login; Logout goes to ' + page.url());
    await browser.close();
    console.log('PASS');
})().catch((e) => { console.error(e); process.exit(1); });
