'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const root = path.resolve(__dirname, '..');
const lib = path.join(root,'artifacts/api-server/src/lib');
const text = p => fs.readFileSync(p,'utf8');
let transform;
try {
  const esbuild = require('../artifacts/api-server/node_modules/esbuild');
  transform = s => esbuild.transformSync(s,{loader:'ts',format:'esm',target:'node20'}).code;
} catch {
  // Offline Node 24 fallback; Node 20 Docker uses the locked esbuild above.
  const {stripTypeScriptTypes} = require('node:module');
  if (!stripTypeScriptTypes) throw Error('TypeScript compiler unavailable');
  transform = s => stripTypeScriptTypes(s,{mode:'transform'});
}
const bad = [undefined,'','false','TRUE','True','1',' true','true ','invalid'];
const env = Object.create(null);
let calls = 0, dbCalls = 0, storageCalls = 0;
const send = async () => {calls++; return new Response(JSON.stringify({ok:true,result:{message_id:7},id:'mock'}));};
const ctx = vm.createContext({ process:{env}, Buffer, URL, Response, Headers, Request, FormData, Blob, AbortSignal,
  fetch:send, atob,btoa, console, setTimeout, clearTimeout });
const modules = new Map();
function mock(name,obj) {
  const m = new vm.SyntheticModule(Object.keys(obj),function(){for(const k of Object.keys(obj))this.setExport(k,obj[k]);},{context:ctx});
  modules.set(name,m);
}
function src(file, extra='') {
  const key = path.resolve(file);
  if (!modules.has(key)) modules.set(key,new vm.SourceTextModule(transform(text(key)+extra),{context:ctx,identifier:key}));
  return modules.get(key);
}
async function load(file,extra='') {
  const m=src(file,extra);
  if(m.status==='unlinked')await m.link((name,ref)=>{
    if(modules.has(name))return modules.get(name);
    if(name.startsWith('.'))return src(path.resolve(path.dirname(ref.identifier),name+'.ts'));
    throw Error('Unmocked dependency '+name);
  });
  if(m.status==='linked')await m.evaluate();
  return m.namespace;
}
mock('node:crypto',crypto);
const failDb=()=>{dbCalls++;throw Error('Unexpected database operation');};
mock('@workspace/db',{db:{select:failDb,transaction:failDb},mediaDeliveriesTable:{},mediaItemsTable:{},
 logisticsRequestsTable:{},logisticsShipmentsTable:{},logisticsAutomationJobsTable:{}});
mock('drizzle-orm',Object.fromEntries(['and','eq','asc','isNotNull','lt','notExists'].map(x=>[x,()=>null])));
mock('./objectStorage',{ObjectStorageService:class {async getObjectEntityFile(){storageCalls++;throw Error('Unexpected storage');} async getObjectEntityDownloadURL(){storageCalls++;throw Error('Unexpected storage');}}});
mock('./logger',{logger:{info(){},error(){}}});
mock('./logisticsListingAuth',{isLogisticsFounder:()=>true});
mock('./logisticsAutomation',Object.fromEntries(['assertDocumentGenerations','automationDispatchBlockers','automationEvent','ensureLogisticsAutomation','logisticsSourceHash','publicMessageSafe','requestInformationComplete','requiredDocumentsComplete'].map(x=>[x,()=>[]])));
const fixture={id:1,title:'TEST',summary:'TEST',updatedAt:new Date(0),objectPath:null};
const secretFixture='sk_live_'+'synthetic_fixture_only';
const pk='pk_live_'+Buffer.from('clerk.example.invalid$').toString('base64');
const issuer='https://mmt-global-or-mmt-connect.replit.app/api/__clerk';
const proxy='https://panel.mmtglobal.com.tr/api/__clerk';
const good={NODE_ENV:'production',CLERK_PUBLISHABLE_KEY:pk,VITE_CLERK_PUBLISHABLE_KEY:pk,CLERK_SECRET_KEY:secretFixture,
 CLERK_EXPECTED_FAPI_HOST:'clerk.example.invalid',CLERK_EXPECTED_ISSUER:issuer,VITE_CLERK_PROXY_URL:proxy};
good.CLERK_APPROVED_KEY_PAIR_SHA256=crypto.createHash('sha256').update(JSON.stringify([pk,secretFixture,good.CLERK_EXPECTED_FAPI_HOST,issuer,proxy])).digest('hex');
test('Clerk: production key pair, approved old issuer, proxy, host and digest are required',async()=>{
 const {resolveExplicitClerkKeys}=await load(path.join(lib,'clerkProductionBinding.ts'));
 assert.equal(resolveExplicitClerkKeys(good).publishableKey,pk);
 for(const field of Object.keys(good).filter(k=>k!=='NODE_ENV')) {
  assert.throws(()=>resolveExplicitClerkKeys({...good,[field]:undefined}),/approved instance binding required/);
 }
 for(const delta of [
  {CLERK_PUBLISHABLE_KEY:'pk_test_'+pk.slice(8)},
  {CLERK_PUBLISHABLE_KEY:'pk_live_aaaa'},
  {CLERK_SECRET_KEY:'sk_live_other_fixture'},
  {CLERK_SECRET_KEY:'sk_test_fixture'},
  {CLERK_APPROVED_KEY_PAIR_SHA256:'0'.repeat(64)},
  {CLERK_EXPECTED_ISSUER:'https://clerk.mmtglobal.com.tr'},
  {CLERK_EXPECTED_FAPI_HOST:'wrong.example.invalid'},
  {VITE_CLERK_PROXY_URL:'https://wrong.example.invalid/api/__clerk'},
  {VITE_CLERK_PUBLISHABLE_KEY:'pk_live_aaaa'}]) {
  assert.throws(()=>resolveExplicitClerkKeys({...good,...delta}),e=>/approved instance binding required/.test(e.message)&&!e.message.includes(secretFixture));
 }
 assert.equal(resolveExplicitClerkKeys({NODE_ENV:'development'}).publishableKey,undefined);
});
test('website and Kasa: malformed/missing/test key never becomes host-derived production key',async()=>{
 for (const artifact of ['mmt-global-website','kasa']){
  const {explicitClerkPublishableKey:resolve}=await load(path.join(root,'artifacts',artifact,'src/lib/explicitClerkPublishableKey.ts'));
  assert.equal(resolve(pk,true),pk);
  for(const key of [undefined,'','pk_live_aaaa','pk_test_'+pk.slice(8),pk+' ', 'https://clerk.example.invalid'])assert.equal(resolve(key,true),'');
 }
 for(const p of ['artifacts/api-server/src/app.ts','artifacts/mmt-global-website/src/App.tsx','artifacts/kasa/src/private/ClerkApp.tsx']){
  assert.doesNotMatch(text(path.join(root,p)),/publishableKeyFromHost/);
 }
});
test('strict sending gate: missing, false and invalid values cause zero mock fetch calls',async()=>{
 const {guardedExternalFetch,liveExternalSendAllowed}=await load(path.join(lib,'liveExternalSend.ts'));
 for(const val of bad){const config={ALLOW_LIVE_EXTERNAL_SEND:val};assert.equal(liveExternalSendAllowed(config),false);calls=0;
  await assert.rejects(guardedExternalFetch(send,'https://mock.invalid',undefined,config),/External sending disabled/);assert.equal(calls,0);}
 calls=0;await guardedExternalFetch(send,'https://mock.invalid',undefined,{ALLOW_LIVE_EXTERNAL_SEND:'true'});assert.equal(calls,1);
});
test('real media module: three dispatchers and both private sends lock before DB, storage or network; true enables both mock sends',async()=>{
 const m=await load(path.join(lib,'mediaPublisher.ts'),'\nexport {sendTelegram,sendWebhook};');
 Object.assign(env,{TELEGRAM_BOT_TOKEN:'SYNTHETIC',MEDIA_TELEGRAM_CHAT_ID:'1',SOCIAL_DISTRIBUTION_WEBHOOK_URL:'https://mock.invalid',SOCIAL_DISTRIBUTION_WEBHOOK_SECRET:'SYNTHETIC'});
 for(const val of bad){
  env.ALLOW_LIVE_EXTERNAL_SEND=val; calls=dbCalls=storageCalls=0;
  for(const fn of [m.dispatchMediaToTelegram,m.dispatchMediaToDestinations,m.dispatchMediaToWebhook])await assert.rejects(fn(1),/External sending disabled/);
  for(const fn of [m.sendTelegram,m.sendWebhook])await assert.rejects(fn({...fixture,objectPath:'test'}),/External sending disabled/);
  assert.deepEqual([calls,dbCalls,storageCalls],[0,0,0]);
 }
 env.ALLOW_LIVE_EXTERNAL_SEND='true';calls=0;
 assert.equal(await m.sendTelegram(fixture),'7');assert.equal(await m.sendWebhook(fixture),'mock');assert.equal(calls,2);
});
test('real logistics dispatcher: missing/false/invalid gate prevents queue access and mock transport',async()=>{
 const m=await load(path.join(lib,'logisticsAutomationWorker.ts'));
 Object.assign(env,{NODE_ENV:'production',REPLIT_DEPLOYMENT:'1'});
 for(const val of bad){env.ALLOW_LIVE_EXTERNAL_SEND=val;calls=dbCalls=0;assert.equal(m.productionAutomationEnabled(),false);assert.equal(await m.dispatchOneLogisticsJob(send),false);assert.deepEqual([calls,dbCalls],[0,0]);}
 env.ALLOW_LIVE_EXTERNAL_SEND='true';assert.equal(m.productionAutomationEnabled(),true);
});
