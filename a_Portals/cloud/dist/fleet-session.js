/*
 * #2373: the one sign-in of the dashboard pages. Identity is the auth broker's shared SSO cookie
 * (_diego_sso, HttpOnly): no GitHub client id, no OAuth redirect of our own and no token in the page.
 * The broker answers only for an allowlisted identity, so "signed in" is also "allowed".
 */
(function () {
    'use strict';
    var BROKER = 'https://auth.diegonmarcos.com/oauth2/github';
    var pending = null;
    var probes = {};

    // Migration: drop what the deleted OAuth apps left in the browser.
    ['github_token', 'github_access_token', 'github_user'].forEach(function (k) { localStorage.removeItem(k); });

    function user(s) {
        if (!s || !s.login) return null;
        var isGitHubLogin = s.login.indexOf('@') === -1;
        return {
            login: s.login,
            provider: s.provider,
            expires: s.expires,
            avatar_url: isGitHubLogin ? 'https://github.com/' + encodeURIComponent(s.login) + '.png?size=40' : ''
        };
    }

    window.fleetSession = {
        user: null,
        /* Resolves to the signed-in user or null. A <script> tag, because the edge overwrites the CORS header. */
        load: function () {
            if (pending) return pending;
            pending = new Promise(function (resolve) {
                var el = document.createElement('script');
                var answer = null;
                window.__fleetSession = function (s) { answer = user(s); };
                var done = function () {
                    window.fleetSession.user = answer;
                    el.remove();
                    resolve(answer);
                };
                el.onload = done;
                el.onerror = done;
                el.src = BROKER + '/session.js';
                document.head.appendChild(el);
            });
            return pending;
        },
        login: function () {
            window.location.assign(BROKER + '/start?rd=' + encodeURIComponent(window.location.href));
        },
        logout: function () {
            window.location.assign(BROKER + '/logout?rd=' + encodeURIComponent(window.location.href));
        },
        /* Resolves to null when the backend really answers, else to the reason its actions are unavailable. */
        backend: function (probeUrl) {
            if (probes[probeUrl]) return probes[probeUrl];
            var where = probeUrl.replace(/^https?:\/\//, '');
            probes[probeUrl] = fetch(probeUrl, { credentials: 'include', signal: AbortSignal.timeout(5000) })
                .then(function (r) {
                    var json = (r.headers.get('content-type') || '').indexOf('json') !== -1;
                    return r.ok && json ? null : 'Unavailable: no backend at ' + where + ' (HTTP ' + r.status + ')';
                })
                .catch(function () {
                    return 'Unavailable: no answer from ' + where + ' (no backend, blocked request or not signed in)';
                });
            return probes[probeUrl];
        }
    };
})();
