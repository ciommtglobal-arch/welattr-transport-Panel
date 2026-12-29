'use strict';
const assert = require('node:assert/strict');
const {test,before,after} = require('node:test');
const http = require('node:http');
const {once} = require('node:events');
const {makeGateway} = require('./render-panel-gateway.cjs');
let backend,gateway,port,requests=[];
async function listen(s) {s.listen(0,'127.0.0.1'); await once(s,'listening');return s.address().port;}
function call(url,headers={},method='GET',body) {
  return new Promise((resolve,reject)=>{
    const r=http.request({hostname:'127.0.0.1',port,path:url,method,headers:{host:'panel.mmtglobal.com.tr',...headers}},res=>{
      let data='';res.on('data',c=>data+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,data}));
    });r.on('error',reject);r.end(body);
  });
}
before(async()=>{
  backend=http.createServer((req,res)=>{
    let body=''; req.on('data',c=>body+=c);req.on('end',()=>{
      requests.push({url:req.url,headers:req.headers,body,method:req.method});
      res.writeHead(req.url==='/api/healthz'?503:401,{'content-type':'application/json','set-cookie':['a=fixture; HttpOnly','b=fixture; Secure']});
      res.end(JSON.stringify({url:req.url,body}));
    });
  });
  gateway=makeGateway({apiPort:await listen(backend),website:(q,s)=>s.end('website:'+q.url),kasa:(q,s)=>s.end('kasa:'+q.url)});
  port=await listen(gateway);
});
after(async()=>{await Promise.all([backend,gateway].map(s=>new Promise(r=>s.close(r))));});
test('preserves API, Kasa API and Clerk paths with query',async()=>{
  for(const path of ['/api/example?view=one','/kasa/api/example','/api/__clerk/v1/environment','/api','/kasa/api']){
    const r=await call(path);assert.equal(r.status,401);assert.equal(JSON.parse(r.data).url,path);
    assert.equal(r.headers['set-cookie'].length,2);
  }
});
test('preserves raw POST, cookie and authorization; strips spoofed forwarding/Clerk secret',async()=>{
  await call('/api/webhook/example',{'content-type':'application/json',authorization:'Bearer fixture',cookie:'a=fixture','x-forwarded-host':'spoof.invalid','x-forwarded-proto':'http','x-forwarded-for':'spoof','clerk-secret-key':'fixture-not-a-secret'},'POST','{"a":1}');
  const q=requests.at(-1);assert.equal(q.body,'{"a":1}');assert.equal(q.method,'POST');
  assert.equal(q.headers.authorization,'Bearer fixture');assert.equal(q.headers.cookie,'a=fixture');
  assert.equal(q.headers['x-forwarded-host'],'panel.mmtglobal.com.tr');assert.equal(q.headers['x-forwarded-proto'],'https');
  assert.equal(q.headers['x-forwarded-for'],undefined);assert.equal(q.headers['clerk-secret-key'],undefined);
});
test('rejects wrong host and ambiguous paths without forwarding',async()=>{
  let count=requests.length;
  assert.equal((await call('/api/x',{host:'other.invalid','x-forwarded-host':'panel.mmtglobal.com.tr'})).status,421);
  for(const p of ['//api/x','/api%2fx','/kasa/../api/x','/api/%25foo'])assert.equal((await call(p)).status,400,p);
  assert.equal(requests.length,count);
});
test('serves panel and Kasa static routes separately',async()=>{
  assert.equal((await call('/staff/yonetim-paneli')).data,'website:/staff/yonetim-paneli');
  assert.equal((await call('/kasa/ledger')).data,'kasa:/ledger');
  assert.equal((await call('/kasa')).status,308);
});
test('readiness forwards actual backend error, does not report fake healthy',async()=>{
  const r=await call('/__mmt_ready',{host:'service.invalid',authorization:'Bearer fixture'});
  assert.equal(r.status,503);assert.equal(requests.at(-1).url,'/api/healthz');
  assert.equal(requests.at(-1).headers.authorization,undefined);
});
test('unreachable API returns JSON 502, not SPA HTML',async()=>{
  const unused=http.createServer();const apiPort=await listen(unused);
  await new Promise(r=>unused.close(r));
  const down=makeGateway({apiPort,website:()=>assert.fail(),kasa:()=>assert.fail()});
  await listen(down);
  const old=port;port=down.address().port;
  try{const r=await call('/api/__clerk/v1/environment');assert.equal(r.status,502);assert.match(r.headers['content-type'],/json/);}
  finally{port=old;await new Promise(r=>down.close(r));}
});
