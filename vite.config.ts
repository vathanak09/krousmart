import http from 'node:http';
import https from 'node:https';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

const LOCAL_DEV_HOST_RE =
  /^(?:localhost|127\.0\.0\.1|\[::1\]|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(?:1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3})(?::\d+)?$/i;

const httpKeepAliveAgent = new http.Agent({ keepAlive: true, maxSockets: 16 });
const httpsKeepAliveAgent = new https.Agent({ keepAlive: true, maxSockets: 16 });

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const apiProxyTarget = (
    env.VITE_DEV_API_PROXY ||
    process.env.VITE_DEV_API_PROXY ||
    'https://krousmart.vercel.app'
  )
    .trim()
    .replace(/\/+$/, '');
  const targetUrl = new URL(apiProxyTarget);
  const proxyAgent = targetUrl.protocol === 'https:' ? httpsKeepAliveAgent : httpKeepAliveAgent;

  return {
    plugins: [react()],
    server: {
      proxy: {
        '/api': {
          target: apiProxyTarget,
          changeOrigin: true,
          secure: true,
          agent: proxyAgent,
          timeout: 30_000,
          proxyTimeout: 30_000,
          cookieDomainRewrite: '',
          configure: (proxy) => {
            // Rewrite localhost/LAN Origin & Referer to match the upstream target so
            // server-side assertSameOrigin() allows local dev POST/PATCH/DELETE calls.
            proxy.on('proxyReq', (proxyReq, req) => {
              const origin = req.headers.origin;
              if (origin) {
                try {
                  const parsedOrigin = new URL(origin);
                  if (LOCAL_DEV_HOST_RE.test(parsedOrigin.host)) {
                    proxyReq.setHeader('Origin', targetUrl.origin);
                  }
                } catch {
                  // ignore malformed Origin
                }
              }
              const referer = req.headers.referer;
              if (referer) {
                try {
                  const parsedRef = new URL(referer);
                  if (LOCAL_DEV_HOST_RE.test(parsedRef.host)) {
                    proxyReq.setHeader(
                      'Referer',
                      `${targetUrl.origin}${parsedRef.pathname}${parsedRef.search}`
                    );
                  }
                } catch {
                  // ignore malformed Referer
                }
              }
            });
            proxy.on('proxyRes', (proxyRes) => {
              const setCookie = proxyRes.headers['set-cookie'];
              if (Array.isArray(setCookie)) {
                proxyRes.headers['set-cookie'] = setCookie.map((c) =>
                  c.replace(/;\s*Secure\b/gi, '').replace(/;\s*Domain=[^;]+/gi, '')
                );
              }
            });
            proxy.on('error', (err, _req, res) => {
              if (res && 'writeHead' in res && !res.headersSent) {
                res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
                res.end(
                  JSON.stringify({
                    ok: false,
                    error: `Local dev proxy failed to reach ${apiProxyTarget}: ${err.message}`,
                  })
                );
              }
            });
          },
        },
      },
    },
  };
});
