'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {fingerprint,verify}=require('./render-panel-clerk-binding.cjs');
const proxy='https://panel.mmtglobal.com.tr/api/__clerk';
const key=host=>'pk_live_'+Buffer.from(host+'$').toString('base64');
const p=key('clerk.example.invalid');
const e={CLERK_PUBLISHABLE_KEY:p,VITE_CLERK_PUBLISHABLE_KEY:p,VITE_CLERK_PROXY_URL:proxy,CLERK_EXPECTED_FAPI_HOST:'clerk.example.invalid',CLERK_EXPECTED_ISSUER:'https://clerk.example.invalid',CLERK_SECRET_KEY:'sk_live_synthetic_placeholder'};
const b=fingerprint(p,proxy,e.CLERK_EXPECTED_ISSUER);
test('exact build/runtime public settings consistency (not proof of provider)',()=>assert.equal(verify(e,b),true));
for(const [name,delta] of Object.entries({
 'missing issuer':{CLERK_EXPECTED_ISSUER:undefined},
 'foreign issuer':{CLERK_EXPECTED_ISSUER:'https://foreign.invalid'},
 'wrong host':{CLERK_EXPECTED_FAPI_HOST:'foreign.invalid'},
 'dev key':{CLERK_PUBLISHABLE_KEY:p.replace('pk_live_','pk_test_')},
 'runtime frontend diverges':{VITE_CLERK_PUBLISHABLE_KEY:key('foreign.invalid')},
 'wrong proxy':{VITE_CLERK_PROXY_URL:proxy+'/v1'},
 'wrong secret prefix':{CLERK_SECRET_KEY:'sk_test_synthetic_placeholder'},
 'both runtime keys changed':{CLERK_PUBLISHABLE_KEY:key('foreign.invalid'),VITE_CLERK_PUBLISHABLE_KEY:key('foreign.invalid'),CLERK_EXPECTED_FAPI_HOST:'foreign.invalid',CLERK_EXPECTED_ISSUER:'https://foreign.invalid'}
}))test(name,()=>assert.throws(()=>verify({...e,...delta},b),/does not match/));
for(const host of ['clerk.example.invalid/path','clerk.example.invalid:443','https://clerk.example.invalid','127.0.0.1','CLERK.example.invalid','foo.localhost','clerk.example.invalid\n'])test('malformed host: '+JSON.stringify(host),()=>assert.throws(()=>fingerprint(key(host),proxy,e.CLERK_EXPECTED_ISSUER),/does not match/));
test('stale, absent or tampered marker fails closed',()=>{for(const marker of [null,{...b,v:2},{...b,digest:'0'.repeat(64)},{...b,host:'foreign.invalid'}])assert.throws(()=>verify(e,marker),/does not match/);});
test('marker excludes raw key and secret',()=>{const j=JSON.stringify(b);assert.ok(!j.includes(p));assert.ok(!j.includes('sk_live'));});

test('exact separately approved proxied issuer with a path may differ from decoded FAPI host',()=>{
  const issuer='https://proxy.example.invalid/api/__clerk';
  const marker=fingerprint(p,proxy,issuer);
  assert.equal(verify({...e,CLERK_EXPECTED_ISSUER:issuer},marker),true);
  assert.throws(()=>verify({...e,CLERK_EXPECTED_ISSUER:issuer+'/extra'},marker),/does not match/);
});
for(const issuer of ['http://clerk.example.invalid','https://user@clerk.example.invalid','https://clerk.example.invalid/api/__clerk?x=1','https://clerk.example.invalid/#x','https://clerk.example.invalid/api/../__clerk','https://clerk.example.invalid:444/api/__clerk','https://clerk.example.invalid//api/__clerk'])test('reject noncanonical issuer '+issuer,()=>assert.throws(()=>fingerprint(p,proxy,issuer),/does not match/));
