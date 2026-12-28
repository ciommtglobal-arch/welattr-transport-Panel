import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { resolveExplicitClerkKeys } from './artifacts/api-server/src/lib/clerkProductionBinding.ts';
import { guardedExternalFetch, liveExternalSendAllowed } from './artifacts/api-server/src/lib/liveExternalSend.ts';
const A='https://mmt-global-or-mmt-connect.replit.app/api/__clerk';
const B='https://clerk.example.invalid';
const PROXY='https://panel.mmtglobal.com.tr/api/__clerk';
const HOST='clerk.example.invalid';
const pk='pk_live_'+Buffer.from(HOST+'$').toString('base64');
const sk='sk_live_synthetic_fixture_not_real';
function fixture(issuer=A, allow=[A]) {
 const env={NODE_ENV:'production',CLERK_PUBLISHABLE_KEY:pk,CLERK_SECRET_KEY:sk,
 VITE_CLERK_PUBLISHABLE_KEY:pk,CLERK_EXPECTED_FAPI_HOST:HOST,CLERK_EXPECTED_ISSUER:issuer,
 VITE_CLERK_PROXY_URL:PROXY,CLERK_APPROVED_ISSUERS_JSON:JSON.stringify(allow)};
 env.CLERK_APPROVED_KEY_PAIR_SHA256=createHash('sha256').update(JSON.stringify([pk,sk,HOST,issuer,PROXY])).digest('hex');
 return env;
}
const reject=(env)=>assert.throws(()=>resolveExplicitClerkKeys(env),/approved instance binding required/);
test('actual patched resolver: exact explicitly approved old issuer PASS',()=>assert.ok(resolveExplicitClerkKeys(fixture()).publishableKey===pk));
test('actual patched resolver: synthetic B exact allowlist and separate fixture digest PASS',()=>assert.ok(resolveExplicitClerkKeys(fixture(B,[A,B])).publishableKey===pk));
test('foreign issuer even with matching synthetic digest is rejected',()=>reject(fixture('https://foreign.example.invalid',[A,B])));
test('empty / missing expected issuer rejected',()=>{for(const v of ['',undefined])reject({...fixture(),CLERK_EXPECTED_ISSUER:v})});
test('missing / empty / malformed JSON allowlist rejected',()=>{for(const v of [undefined,'','[]','{','{}','null','[""]'])reject({...fixture(),CLERK_APPROVED_ISSUERS_JSON:v})});
test('invalid HTTP, wildcard, credential, query, fragment, port, duplicate entries rejected',()=>{for(const x of ['http://example.invalid','https://*.example.invalid','https://user@example.invalid','https://example.invalid?q=1','https://example.invalid#x','https://example.invalid:443','https://example.invalid/../other'])reject(fixture(A,[A,x]));reject(fixture(A,[A,A]))});
test('issuer case / trailing slash / path aliases not accepted',()=>{for(const x of [A+'/', A.replace('https','HTTPS'),A+'/evil'])reject(fixture(x,[A]))});
test('old digest does not approve a different allowlisted issuer',()=>reject({...fixture(A,[A,B]),CLERK_EXPECTED_ISSUER:B}));
test('wrong key pair, host, proxy, frontend key, missing digest remain rejected',()=>{for(const d of [{CLERK_SECRET_KEY:'sk_live_synthetic_other'},{CLERK_EXPECTED_FAPI_HOST:'wrong.example.invalid'},{VITE_CLERK_PROXY_URL:'https://different.example.invalid/api/__clerk'},{VITE_CLERK_PUBLISHABLE_KEY:'bad'},{CLERK_APPROVED_KEY_PAIR_SHA256:undefined}])reject({...fixture(),...d})});
test('actual TS guard: false, absent, invalid -> 0 mock external calls',async()=>{let calls=0;const send=async()=>{calls++;return new Response(null,{status:200})};for(const v of ['false',undefined,'TRUE','true ','1','']){const e={ALLOW_LIVE_EXTERNAL_SEND:v};assert.equal(liveExternalSendAllowed(e),false);await assert.rejects(guardedExternalFetch(send,'https://test.invalid',undefined,e),/External sending disabled/)}assert.equal(calls,0);console.log('TS_GUARD_BLOCKED_EXTERNAL_CALLS=0')});
test('actual TS guard: exact true allows mock only',async()=>{let calls=0;const send=async()=>{calls++;return new Response(null,{status:200})};await guardedExternalFetch(send,'https://test.invalid',undefined,{ALLOW_LIVE_EXTERNAL_SEND:'true'});assert.equal(calls,1)});
// SPECIFICATION MOCK ONLY — NOT PRODUCTION IDENTITY MAPPING.
function resolveMapping(subject, links) {
 if (!subject.tokenVerified || !subject.issuer || !subject.sub) throw Error('DENIED');
 const hits=links.filter(x=>x.targetIssuer===subject.issuer&&x.targetSubject===subject.sub);
 if(hits.length!==1)throw Error('DENIED');
 const x=hits[0];
 if(x.status!=='verified'||!x.oldOwnershipVerified||!x.newOwnershipVerified||!x.approvalRef||x.tenant!==subject.tenant||!x.canonical)throw Error('DENIED');
 if(links.filter(y=>y.canonical===x.canonical&&y.targetIssuer===x.targetIssuer).length!==1)throw Error('DENIED');
 return x.canonical;
}
const subject={tokenVerified:true,issuer:B,sub:'synthetic-new-1',email:'same@example.invalid',tenant:'synthetic-t1'};
const link={targetIssuer:B,targetSubject:'synthetic-new-1',email:'same@example.invalid',canonical:'synthetic-old-1',tenant:'synthetic-t1',status:'verified',oldOwnershipVerified:true,newOwnershipVerified:true,approvalRef:'synthetic-approval'};
test('SPEC MOCK: matching verified email alone rejected (no subject link)',()=>assert.throws(()=>resolveMapping(subject,[{...link,targetSubject:'other'}]),/DENIED/));
test('SPEC MOCK: matching email with pending / unverified / revoked / no approval denied',()=>{for(const d of [{status:'pending'},{status:'revoked'},{oldOwnershipVerified:false},{newOwnershipVerified:false},{approvalRef:null}])assert.throws(()=>resolveMapping(subject,[{...link,...d}]),/DENIED/)});
test('SPEC MOCK: cross-tenant, unverified token and duplicate/ambiguous link denied',()=>{assert.throws(()=>resolveMapping({...subject,tenant:'other'},[link]),/DENIED/);assert.throws(()=>resolveMapping({...subject,tokenVerified:false},[link]),/DENIED/);assert.throws(()=>resolveMapping(subject,[link,link]),/DENIED/);assert.throws(()=>resolveMapping(subject,[link,{...link,targetSubject:'another'}]),/DENIED/)});
test('SPEC MOCK: explicit confirmed one-to-one link preserves canonical ID',()=>assert.equal(resolveMapping(subject,[link]),'synthetic-old-1'));
