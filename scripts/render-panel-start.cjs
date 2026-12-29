'use strict';
const {spawn} = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const {makeGateway} = require('./render-panel-gateway.cjs');
const {verifyBuildBinding} = require('./render-panel-clerk-binding.cjs');
const root = path.resolve(__dirname,'..');
const publicPort = Number(process.env.PORT || '10000');
const apiPort = 18081;
async function main() {
  if (!Number.isInteger(publicPort) || publicPort < 1 || publicPort > 65535 || publicPort === apiPort) throw new Error('Invalid public port');
  if (process.env.NODE_ENV !== 'production' || process.env.ALLOW_LIVE_EXTERNAL_SEND !== 'false') throw new Error('Production panel requires explicit disabled external sends');
  if (!process.env.DATABASE_URL || !process.env.CLERK_SECRET_KEY?.startsWith('sk_live_') ||
      !process.env.CLERK_PUBLISHABLE_KEY?.startsWith('pk_live_') ||
      process.env.CLERK_PUBLISHABLE_KEY !== process.env.VITE_CLERK_PUBLISHABLE_KEY ||
      process.env.VITE_CLERK_PROXY_URL !== 'https://panel.mmtglobal.com.tr/api/__clerk' ||
      !process.env.FOUNDER_CLERK_USER_IDS?.trim()) throw new Error('Missing approved production configuration');
  if (process.env.CLERK_PROXY_TARGET !== 'https://frontend-api.clerk.dev') throw new Error('Missing approved Clerk proxy target');
  verifyBuildBinding(process.env);
  const apiEntry = path.join(root,'artifacts/api-server/dist/index.mjs');
  if (!fs.existsSync(apiEntry)) throw new Error('API build missing');
  const {createWebsiteApp} = await import('../artifacts/mmt-global-website/server.mjs');
  const website = createWebsiteApp();
  const kasa = createWebsiteApp(path.join(root,'artifacts/kasa/dist/public'));
  const api = spawn(process.execPath,[apiEntry],{
    cwd:root, stdio:'inherit', env:{...process.env,PORT:String(apiPort),MMT_API_BIND_HOST:'127.0.0.1',ALLOW_LIVE_EXTERNAL_SEND:'false'}
  });
  const server = makeGateway({apiPort,website,kasa});
  let closing = false;
  function stop(code) {
    if (closing) return;
    closing=true; process.exitCode=code;
    server.close();
    server.closeAllConnections();
    api.kill('SIGTERM');
    const deadline=setTimeout(()=>api.kill('SIGKILL'),5000);
    deadline.unref();
  }
  api.on('error',()=>stop(1));
  api.on('exit',()=>stop(1));
  server.on('error',()=>stop(1));
  process.once('SIGTERM',()=>stop(0));
  process.once('SIGINT',()=>stop(0));
  server.listen(publicPort,'0.0.0.0');
}
main().catch(()=>{console.error('Panel startup failed. Check build and configuration.');process.exitCode=1;});
