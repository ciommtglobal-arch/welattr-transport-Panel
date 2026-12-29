'use strict';
const {createHash}=require('node:crypto');
const {readFileSync,writeFileSync}=require('node:fs');
const path=require('node:path');
const PUBLIC_PROXY='https://panel.mmtglobal.com.tr/api/__clerk';
const marker=path.join(__dirname,'.render-panel-build-binding.json');
function reject(){throw new Error('Clerk build/instance configuration does not match approved production binding.');}
function canonicalIssuer(value){
  if(typeof value!=='string'||value.length>512)reject();
  let u; try{u=new URL(value);}catch{reject();}
  const canonical=u.origin+(u.pathname==='/'?'':u.pathname);
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||value!==canonical||
     !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(u.hostname)||
     u.hostname.endsWith('.localhost')||!/^\/(?:[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*)?$/.test(u.pathname))reject();
  return value;
}
function fingerprint(publishableKey,proxyUrl,expectedIssuer){
  const issuer=canonicalIssuer(expectedIssuer);
  if(typeof publishableKey!=='string'||!publishableKey.startsWith('pk_live_')||publishableKey.length>512||proxyUrl!==PUBLIC_PROXY)reject();
  const encoded=publishableKey.slice(8);
  if(!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded))reject();
  const bytes=Buffer.from(encoded,'base64');
  if(bytes.toString('base64').replace(/=+$/,'')!==encoded.replace(/=+$/,''))reject();
  if(encoded.includes('=')&&bytes.toString('base64')!==encoded)reject();
  const decoded=bytes.toString('ascii');
  if(!bytes.equals(Buffer.from(decoded,'ascii'))||!decoded.endsWith('$'))reject();
  const host=decoded.slice(0,-1);
  if(host.length>253||! /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(host)||host.endsWith('.localhost'))reject();
  const digest=createHash('sha256').update(JSON.stringify([publishableKey,proxyUrl,issuer])).digest('hex');
  return {v:1,digest,host};
}
function verify(env,build){
  if(!build||build.v!==1||typeof build.digest!=='string'||!/^[a-f0-9]{64}$/.test(build.digest))reject();
  const actual=fingerprint(env.CLERK_PUBLISHABLE_KEY,env.VITE_CLERK_PROXY_URL,env.CLERK_EXPECTED_ISSUER);
  if(env.CLERK_PUBLISHABLE_KEY!==env.VITE_CLERK_PUBLISHABLE_KEY||actual.digest!==build.digest||actual.host!==build.host||
     env.CLERK_EXPECTED_FAPI_HOST!==actual.host||
     !env.CLERK_SECRET_KEY?.startsWith('sk_live_'))reject();
  // This is consistency only. No network or proof of key-pair ownership.
  return true;
}
function verifyBuildBinding(env){
  try{return verify(env,JSON.parse(readFileSync(marker,'utf8')));}catch{return reject();}
}
if(require.main===module){
  if(process.argv.length!==3||process.argv[2]!=='--record-build')reject();
  writeFileSync(marker,JSON.stringify(fingerprint(process.env.VITE_CLERK_PUBLISHABLE_KEY,process.env.VITE_CLERK_PROXY_URL,process.env.CLERK_EXPECTED_ISSUER))+'\n',{mode:0o600});
}
module.exports={fingerprint,verify,verifyBuildBinding};
