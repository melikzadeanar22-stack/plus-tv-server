const express = require('express');
const cors = require('cors');
const axios = require('axios');
const { pipeline } = require('stream');

const app = express();
const PORT = process.env.PORT || 10000;

// Yalnız icazəniz olan yayım domenləri, vergüllə:
// ALLOWED_HOSTS=stream.example.com,cdn.example.com
const ALLOWED = (process.env.ALLOWED_HOSTS || '')
    .split(',')
    .map(h => h.trim().toLowerCase())
    .filter(Boolean);

const isAllowed = host => ALLOWED.includes(String(host).toLowerCase());

app.set('trust proxy', 1); // Render və s. üçün düzgün https
app.use(cors({
    origin: '*',
    methods: ['GET', 'HEAD', 'OPTIONS'],
    exposedHeaders: ['Content-Length', 'Content-Range', 'Accept-Ranges']
}));

app.get('/', (req, res) => {
    res.json({ status: 'online', message: 'Plus TV Proxy Active' });
});

// m3u8 daxilindəki bütün linkləri proxy üzərindən keçirir
function rewritePlaylist(text, baseUrl, proxyBase) {
    const wrap = link => {
        const abs = new URL(link, baseUrl);
        if (!['http:', 'https:'].includes(abs.protocol)) return link;
        return proxyBase + encodeURIComponent(abs.href);
    };

    return text.split(/\r?\n/).map(line => {
        const t = line.trim();
        if (!t) return line;
        if (t.startsWith('#')) {
            return line.replace(/URI="([^"]+)"/g, (_, u) => `URI="${wrap(u)}"`);
        }
        return wrap(t);
    }).join('\n');
}

app.get('/proxy', async (req, res) => {
    let target;
    try {
        target = new URL(req.query.url);
    } catch {
        return res.status(400).send('Target URL is missing or invalid');
    }

    if (!['http:', 'https:'].includes(target.protocol) || !isAllowed(target.hostname)) {
        return res.status(403).send('Host is not allowed');
    }

    const controller = new AbortController();
    res.on('close', () => controller.abort());

    try {
        const headers = {
            'User-Agent': 'PlusTV-Proxy/1.0',
            'Accept-Encoding': 'identity'
        };
        if (req.headers.range) headers.Range = req.headers.range;

        const response = await axios.get(target.href, {
            responseType: 'stream',
            headers,
            timeout: 15000,
            signal: controller.signal,
            beforeRedirect: options => {
                if (!isAllowed(options.hostname)) {
                    throw new Error('Redirect to a host that is not allowed');
                }
            }
        });

        const finalUrl = response.request.res.responseUrl || target.href;
        const type = response.headers['content-type'] || '';
        const isPlaylist = /mpegurl/i.test(type) ||
            new URL(finalUrl).pathname.toLowerCase().endsWith('.m3u8');

        if (isPlaylist) {
            const chunks = [];
            for await (const chunk of response.data) chunks.push(chunk);
            const proxyBase = `${req.protocol}://${req.get('host')}/proxy?url=`;

            res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
            res.setHeader('Cache-Control', 'no-store');
            return res.send(rewritePlaylist(
                Buffer.concat(chunks).toString('utf8'), finalUrl, proxyBase
            ));
        }

        res.status(response.status);
        for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
            if (response.headers[h]) res.setHeader(h, response.headers[h]);
        }
        pipeline(response.data, res, err => {
            if (err) console.error('Stream Error:', err.message);
        });
    } catch (error) {
        console.error('Proxy Error:', error.message);
        if (!res.headersSent) {
            res.status(error.response?.status || 502).send('Failed to fetch stream');
        }
    }
});

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
 Be bu kod necedi
