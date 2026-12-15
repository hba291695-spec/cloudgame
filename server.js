const express = require('express');
const axios = require('axios');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const { createProxyMiddleware } = require('http-proxy-middleware');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const TARGET_GAME_ORIGIN = process.env.RACCOON_ORIGIN || 'https://www.raccoongame.com';

app.use(cors());
app.use(express.static(__dirname));

// ====== QUẢN LÝ 5 KEY OTPMAIL (50 MAIL/KEY, RESET 00:00) ======
const API = 'https://api.otpmail.vn/v1';

const API_KEYS = (
    process.env.OTPMAIL_API_KEYS ||
    process.env.OTPMAIL_API_KEY ||
    [
        'om_live_Y8N4ijs0DZED4PChBnbFgwrRoWGeFlIS',
    ].join(',')
)
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);

const MAIL_DOMAIN = process.env.OTPMAIL_DOMAIN || 'otpfree.online';
const MAX_EMAILS_PER_KEY = Number(process.env.MAX_EMAILS_PER_KEY || 50);
const STATE_FILE = path.join(__dirname, 'key-states.json');
const emailKeyMap = new Map();

function getDayKey(date = new Date()) {
    return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
}

function createDefaultStates() {
    const today = getDayKey();
    return API_KEYS.map(() => ({ day: today, count: 0, exhausted: false }));
}

function loadStates() {
    const today = getDayKey();
    const defaults = createDefaultStates();
    try {
        if (fs.existsSync(STATE_FILE)) {
            const parsed = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
            if (Array.isArray(parsed)) {
                return API_KEYS.map((_, idx) => {
                    const item = parsed[idx];
                    if (!item || item.day !== today) {
                        return { day: today, count: 0, exhausted: false };
                    }
                    const count = Number(item.count) || 0;
                    return {
                        day: item.day,
                        count,
                        exhausted: Boolean(item.exhausted) || count >= MAX_EMAILS_PER_KEY
                    };
                });
            }
        }
    } catch (err) {
        console.log('⚠️ Không đọc được key-states.json:', err.message);
    }
    return defaults;
}

let keyStates = loadStates();

function saveStates() {
    try {
        fs.writeFileSync(STATE_FILE, JSON.stringify(keyStates, null, 2), 'utf8');
    } catch (err) {
        console.log('⚠️ Không lưu được key-states.json:', err.message);
    }
}

function getHeaders(apiKey) {
    return { 'X-API-Key': apiKey, 'Content-Type': 'application/json' };
}

function maskKey(key) {
    if (!key || key.length < 10) return '***';
    return `${key.slice(0, 10)}...${key.slice(-4)}`;
}

function refreshAllKeysForMidnight() {
    const today = getDayKey();
    let changed = false;
    for (let i = 0; i < keyStates.length; i++) {
        if (keyStates[i].day !== today) {
            keyStates[i] = { day: today, count: 0, exhausted: false };
            changed = true;
        }
    }
    if (changed) {
        console.log(`🌙 Qua 00:00 (${today}) -> reset toàn bộ key về 0/${MAX_EMAILS_PER_KEY}`);
        saveStates();
    }
}

function canUseKey(index) {
    refreshAllKeysForMidnight();
    const st = keyStates[index];
    if (!st || st.exhausted) return false;
    if (st.count >= MAX_EMAILS_PER_KEY) {
        st.exhausted = true;
        saveStates();
        return false;
    }
    return true;
}

function recordKeyUsage(index) {
    refreshAllKeysForMidnight();
    const st = keyStates[index];
    st.count += 1;
    if (st.count >= MAX_EMAILS_PER_KEY) {
        st.exhausted = true;
        console.log(`⛔ Key #${index + 1} đủ ${MAX_EMAILS_PER_KEY} mail -> chờ reset 00:00`);
    }
    saveStates();
}

function markKeyExhaustedToday(index) {
    refreshAllKeysForMidnight();
    const st = keyStates[index];
    st.count = MAX_EMAILS_PER_KEY;
    st.exhausted = true;
    saveStates();
}

async function createMailboxWithKey(keyIndex, domain) {
    const apiKey = API_KEYS[keyIndex];
    const r1 = await axios.post(
        `${API}/mailboxes`,
        { domain },
        { headers: getHeaders(apiKey), timeout: 15000 }
    );
    const created = r1.data?.data?.created;
    const newEmail = Array.isArray(created)
        ? created[0]
        : (r1.data?.data?.address || r1.data?.email);
    if (!newEmail) {
        throw new Error('Không lấy được địa chỉ email tạo mới');
    }
    emailKeyMap.set(newEmail.toLowerCase(), apiKey);
    return newEmail;
}

app.get('/api/keys-status', (req, res) => {
    refreshAllKeysForMidnight();
    const keys = API_KEYS.map((key, index) => {
        const st = keyStates[index];
        return {
            index,
            label: `Key #${index + 1}`,
            maskedKey: maskKey(key),
            day: st.day,
            count: st.count,
            limit: MAX_EMAILS_PER_KEY,
            exhausted: st.exhausted
        };
    });
    res.json({ keys, defaultDomain: MAIL_DOMAIN });
});

app.post('/api/generate-mail', express.json(), async (req, res) => {
    const domain = (req.body && req.body.domain) || MAIL_DOMAIN;
    const forcedKeyIndex =
        req.body && req.body.keyIndex !== undefined && req.body.keyIndex !== null && req.body.keyIndex !== ''
            ? Number(req.body.keyIndex)
            : null;

    if (!API_KEYS.length) {
        return res.status(500).json({ error: 'Chưa cấu hình OTPMAIL_API_KEY' });
    }

    refreshAllKeysForMidnight();

    if (forcedKeyIndex !== null) {
        if (!Number.isInteger(forcedKeyIndex) || forcedKeyIndex < 0 || forcedKeyIndex >= API_KEYS.length) {
            return res.status(400).json({ error: 'keyIndex không hợp lệ' });
        }
        try {
            const newEmail = await createMailboxWithKey(forcedKeyIndex, domain);
            recordKeyUsage(forcedKeyIndex);
            const st = keyStates[forcedKeyIndex];
            return res.json({
                email: newEmail,
                keyIndex: forcedKeyIndex,
                keyLabel: `Key #${forcedKeyIndex + 1}`,
                maskedKey: maskKey(API_KEYS[forcedKeyIndex]),
                count: st.count,
                limit: MAX_EMAILS_PER_KEY,
                exhausted: st.exhausted
            });
        } catch (error) {
            const status = error.response?.status;
            if ([402, 429].includes(status)) markKeyExhaustedToday(forcedKeyIndex);
            return res.status(500).json({
                error: error.response?.data?.message || error.message || 'Lỗi tạo email từ key được chọn',
                keyIndex: forcedKeyIndex,
                keyLabel: `Key #${forcedKeyIndex + 1}`
            });
        }
    }

    const tried = new Set();
    let lastError = null;

    for (let i = 0; i < API_KEYS.length; i++) {
        if (!canUseKey(i)) continue;
        tried.add(i);
        try {
            const newEmail = await createMailboxWithKey(i, domain);
            recordKeyUsage(i);
            const st = keyStates[i];
            console.log(`✅ Tạo mail bằng Key #${i + 1} (${st.count}/${MAX_EMAILS_PER_KEY}):`, newEmail);
            return res.json({
                email: newEmail,
                keyIndex: i,
                keyLabel: `Key #${i + 1}`,
                maskedKey: maskKey(API_KEYS[i]),
                count: st.count,
                limit: MAX_EMAILS_PER_KEY,
                exhausted: st.exhausted
            });
        } catch (error) {
            lastError = error;
            const status = error.response?.status;
            if ([402, 429].includes(status)) markKeyExhaustedToday(i);
        }
    }

    for (let i = 0; i < API_KEYS.length; i++) {
        if (tried.has(i)) continue;
        try {
            const newEmail = await createMailboxWithKey(i, domain);
            return res.json({
                email: newEmail,
                keyIndex: i,
                keyLabel: `Key #${i + 1}`,
                maskedKey: maskKey(API_KEYS[i]),
                fallback: true
            });
        } catch (error) {
            lastError = error;
        }
    }

    res.status(500).json({ error: lastError?.message || 'Lỗi tạo email' });
});

app.get('/api/check-inbox/:email', async (req, res) => {
    try {
        const { email } = req.params;
        const wait = req.query.wait || 10;
        const apiKey = emailKeyMap.get(email.toLowerCase()) || API_KEYS[0];
        const r2 = await axios.get(
            `${API}/otp?wait=${encodeURIComponent(wait)}&address=${encodeURIComponent(email)}`,
            { headers: getHeaders(apiKey), timeout: 20000 }
        );
        const raw = r2.data;
        const otp = raw?.data?.otp ?? raw?.data?.code ?? raw?.otp ?? raw?.code ?? null;
        res.json({ otp, raw });
    } catch (error) {
        if (error.response?.status === 404) {
            return res.json({ otp: null, pending: true });
        }
        res.json({ otp: null, error: 'Lỗi đọc OTP' });
    }
});

// ====== SCRIPT TIÊM VÀO TRANG PROXY ======
const INJECTED_SCRIPT_TAG = `<script src="/spider-auto-inject.js"></script>`;
const GUARD_AND_INJECT = `<script>
(function () {
  const PROXY_PREFIX = "/rg-proxy";
  function toProxyUrl(val) {
    if (typeof val !== "string") return val;
    return val.replace(/^https?:\/\/(www\.)?raccoongame\.com/i, PROXY_PREFIX);
  }
  try {
    const origAssign = window.location.assign.bind(window.location);
    const origReplace = window.location.replace.bind(window.location);
    window.location.assign = function (u) { return origAssign(toProxyUrl(u)); };
    window.location.replace = function (u) { return origReplace(toProxyUrl(u)); };
  } catch (_) {}

  try {
    const origOpen = window.open.bind(window);
    window.open = function (u, target, features) {
      return origOpen(toProxyUrl(u), "_self", features);
    };
  } catch (_) {}

  document.addEventListener("click", function (e) {
    const a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
    if (!a) return;
    const rawHref = a.getAttribute("href") || "";
    const mapped = toProxyUrl(rawHref);
    if (mapped !== rawHref) {
      a.setAttribute("href", mapped);
      a.setAttribute("target", "_self");
    }
  }, true);
})();
</script>${INJECTED_SCRIPT_TAG}`;

app.get('/spider-man', (req, res) => {
    res.send(`<!DOCTYPE html>
<html lang="vi">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>Spider-Man Remastered - Auto Launch</title>
<style>
  body {
    margin: 0;
    min-height: 100vh;
    background: #070910;
    color: #f8fafc;
    font-family: system-ui, -apple-system, sans-serif;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .card {
    text-align: center;
    background: #111625;
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 16px;
    padding: 32px 28px;
    max-width: 420px;
    width: 92%;
  }
  h1 { font-size: 22px; margin-bottom: 10px; }
  p { font-size: 13px; color: #94a3b8; margin-bottom: 22px; line-height: 1.5; }
  .btn-spider {
    background: #e11d48;
    color: #fff;
    border: none;
    border-radius: 10px;
    padding: 13px 24px;
    font-size: 15px;
    font-weight: 700;
    cursor: pointer;
    width: 100%;
  }
  .btn-spider:hover { background: #be123c; }
</style>
</head>
<body>
  <div class="card">
    <h1>Marvel's Spider-Man Remastered</h1>
    <p>Bấm nút bên dưới để tự động tạo tài khoản, nhận OTP, vào game và mở màn hình chơi.</p>
    <button class="btn-spider" id="go-spider">Spider-Man</button>
  </div>
  <script>
    document.getElementById('go-spider').addEventListener('click', function () {
      location.href = '/rg-proxy/?autoSpider=1';
    });
  </script>
</body>
</html>`);
});

const rgProxyMiddleware = createProxyMiddleware({
    target: TARGET_GAME_ORIGIN,
    changeOrigin: true,
    ws: true,
    selfHandleResponse: true,
    on: {
        proxyReq(proxyReq, req) {
            proxyReq.setHeader('Accept-Encoding', 'identity');
            proxyReq.setHeader('Referer', `${TARGET_GAME_ORIGIN}/`);
            proxyReq.setHeader('Origin', TARGET_GAME_ORIGIN);
            if (req.url && req.url.startsWith('/rg-proxy')) {
                const rewritten = req.url.replace(/^\/rg-proxy/, '') || '/';
                proxyReq.path = rewritten;
            }
        },
        proxyRes(proxyRes, req, res) {
            const setCookie = proxyRes.headers['set-cookie'];
            if (Array.isArray(setCookie)) {
                proxyRes.headers['set-cookie'] = setCookie.map((c) =>
                    c.replace(/;\s*Domain=[^;]+/gi, '').replace(/;\s*SameSite=None/gi, '; SameSite=Lax')
                );
            }

            const loc = proxyRes.headers['location'];
            if (typeof loc === 'string') {
                if (loc.startsWith(TARGET_GAME_ORIGIN)) {
                    proxyRes.headers['location'] = loc.replace(TARGET_GAME_ORIGIN, '/rg-proxy');
                } else if (loc.startsWith('/')) {
                    proxyRes.headers['location'] = `/rg-proxy${loc}`;
                }
            }

            const contentType = String(proxyRes.headers['content-type'] || '');
            const chunks = [];
            proxyRes.on('data', (chunk) => chunks.push(chunk));
            proxyRes.on('end', () => {
                const bodyBuffer = Buffer.concat(chunks);
                res.statusCode = proxyRes.statusCode || 200;

                Object.entries(proxyRes.headers).forEach(([k, v]) => {
                    if (['content-length', 'content-encoding'].includes(k.toLowerCase())) return;
                    try {
                        res.setHeader(k, v);
                    } catch (_) {}
                });

                if (contentType.includes('text/html')) {
                    let html = bodyBuffer.toString('utf8');
                    if (/<\/body>/i.test(html)) {
                        html = html.replace(/<\/body>/i, `${GUARD_AND_INJECT}</body>`);
                    } else {
                        html += GUARD_AND_INJECT;
                    }
                    const out = Buffer.from(html, 'utf8');
                    res.setHeader('Content-Length', out.length);
                    res.end(out);
                } else {
                    res.end(bodyBuffer);
                }
            });
        },
        error(err, req, res) {
            if (res && !res.headersSent) {
                res.status(502).send('Lỗi kết nối tới RaccoonGame proxy: ' + err.message);
            }
        }
    }
});

// Bắt các đường dẫn tài nguyên và API tương đối khi đi từ trang proxy/login
app.use(['/assets', '/web', '/static', '/users', '/web2', '/platform'], (req, res, next) => {
    const referer = String(req.headers.referer || '');
    if (referer.includes('/rg-proxy') || referer.includes('/login')) {
        req.url = req.originalUrl;
        return rgProxyMiddleware(req, res, next);
    }
    return next();
});

app.use('/rg-proxy', rgProxyMiddleware);

app.listen(PORT, () => {
    console.log(`Server & Proxy đang chạy tại http://localhost:${PORT}`);
    console.log(`Mở http://localhost:${PORT}/spider-man để test nút Spider-Man`);
});
