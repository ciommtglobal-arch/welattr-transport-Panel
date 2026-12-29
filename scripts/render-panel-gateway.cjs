'use strict';
const http = require('node:http');

const PUBLIC_HOST = 'panel.mmtglobal.com.tr';
const HOP = new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade','proxy-connection']);
function cleanHeaders(input) {
  const excluded = new Set([...HOP, ...String(input.connection || '').toLowerCase().split(',').map(s => s.trim())]);
  return Object.fromEntries(Object.entries(input).filter(([key]) => !excluded.has(key)));
}
function fail(res, status, error) {
  if (res.headersSent) return res.destroy();
  res.writeHead(status, {'content-type':'application/json; charset=utf-8','cache-control':'no-store'});
  res.end(JSON.stringify({error}));
}
function makeGateway({apiPort, website, kasa}) {
  if (!Number.isInteger(apiPort) || apiPort < 1 || apiPort > 65535) throw new Error('Invalid local API port');
  return http.createServer((req,res) => {
    const raw = req.url || '';
    const pathname = raw.split('?')[0];
    // Never interpret an absolute target or ambiguous encoded path as a route.
    if (!pathname.startsWith('/') || pathname.startsWith('//') ||
        /[\\]|%(?:2f|5c|2e|25)|(?:^|\/)\.{1,2}(?:\/|$)/i.test(pathname)) {
      return fail(res, 400, 'Invalid request path.');
    }
    const api = /^\/(?:api|kasa\/api)(?:\/|$)/.test(pathname);
    const readiness = pathname === '/__mmt_ready';
    if (readiness && req.method !== 'GET') return fail(res,405,'Method not allowed.');
    if (api || readiness) {
      if (!readiness && req.headers.host !== PUBLIC_HOST) return fail(res,421,'Unrecognized public host.');
      const headers = readiness ? {} : cleanHeaders(req.headers);
      for (const key of Object.keys(headers)) {
        if (key === 'forwarded' || key.startsWith('x-forwarded-') ||
            key.startsWith('clerk-') || key.startsWith('x-clerk-') ||
            key === 'x-real-ip') delete headers[key];
      }
      // Only the gateway sets the trusted host and protocol for the loopback API.
      // Render terminates public TLS; its custom domain must enforce HTTPS.
      headers.host = PUBLIC_HOST;
      headers['x-forwarded-host'] = PUBLIC_HOST;
      headers['x-forwarded-proto'] = 'https';
      const upstream = http.request({ hostname:'127.0.0.1', port:apiPort,
        method:readiness ? 'GET' : req.method,
        path:readiness ? '/api/healthz' : raw, headers, timeout:30000 }, response => {
        res.writeHead(response.statusCode || 502, cleanHeaders(response.headers));
        response.on('error',()=>res.destroy());
        response.pipe(res);
      });
      upstream.on('timeout',()=>upstream.destroy());
      upstream.on('error',()=>fail(res,502,'API unavailable.'));
      req.on('aborted',()=>upstream.destroy());
      res.on('close',()=>{if (!res.writableEnded) upstream.destroy();});
      if (readiness) {req.resume();upstream.end();} else req.pipe(upstream);
      return;
    }
    if (req.headers.host !== PUBLIC_HOST) return fail(res,421,'Unrecognized public host.');
    if (pathname === '/kasa' || pathname.startsWith('/kasa/')) {
      if (pathname === '/kasa') {res.writeHead(308,{location:'/kasa/'});return res.end();}
      req.url = raw.slice('/kasa'.length);
      return kasa(req,res);
    }
    return website(req,res);
  });
}
module.exports = { makeGateway };
