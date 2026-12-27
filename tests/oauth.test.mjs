import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {once} from 'node:events';
import {request} from 'node:http';
import {assistant} from '../oauth.mjs';
import {login} from '../plugin.ts';

test('PKCE authorization rejects wrong state and returns a usable one-time login response', async t => {
  let auth;
  const {server,start} = assistant('testclient', async (url, options) => {
    assert.equal(url, 'https://api.x.com/2/oauth2/token');
    assert.equal(options.redirect, 'error');
    const b = options.body;
    assert.equal(b.get('code'), 'testcode');
    assert.equal(b.get('redirect_uri'), auth.searchParams.get('redirect_uri'));
    assert.equal(createHash('sha256').update(b.get('code_verifier')).digest('base64url'),auth.searchParams.get('code_challenge'));
    return Response.json({access_token:'test1',refresh_token:'test2'});
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>server.close());
  const get = path => new Promise((resolve,reject) => {
    request({hostname:'127.0.0.1',port:server.address().port,path,headers:{Host:'127.0.0.1:8765'}}, async res=>{
      let text='';
      for await (const chunk of res) text+=chunk;
      resolve({status:res.statusCode,headers:res.headers,text});
    }).on('error',reject).end();
  });
  auth = new URL((await get(start)).headers.location);
  assert.equal(auth.origin,'https://x.com');
  assert.equal(auth.searchParams.get('code_challenge_method'),'S256');
  assert.equal((await get('/callback?code=testcode&state=wrong')).status,400);
  const result = await get('/callback?code=testcode&state='+auth.searchParams.get('state'));
  assert.equal(result.status,200);
  assert.equal(result.headers['cache-control'],'no-store');
  const token = result.text.match(/<textarea[^>]*>(.*?)<\/textarea>/)[1];
  assert.equal(server.listening,false);
  let saved;
  const k = {credentials:{get:()=>({token}),set:v=>{saved=v}},http:{request:async req=>{
    if(req.method==='POST'){
      assert.equal(req.body,'grant_type=refresh_token&client_id=testclient&refresh_token=test2');
      return {status:200,body:Buffer.from('{"access_token":"new","refresh_token":"rotated"}')};
    }
    assert.equal(req.headers.Authorization,'Bearer test1');
    return {status:200,body:Buffer.from('{"data":{"id":"1","username":"test"}}')};
  }}};
  assert.deepEqual(await login.account(k),{name:'@test'});
  await login.renew(k);
  assert.deepEqual(saved,{token:'new',refresh:'rotated',client:'testclient'});
});

test('manual token never triggers a refresh request',async()=>{
  await login.renew({credentials:{get:()=>({token:'manual'})}});
});
