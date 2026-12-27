import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { createInterface } from 'node:readline/promises';

const host = '127.0.0.1:8765';
const callback = 'http://' + host + '/callback';
const secret = () => randomBytes(32).toString('base64url');

export function assistant(client, request = fetch) {
  const state = secret();
  const verifier = secret();
  const start = '/' + secret();
  const auth = new URL('https://x.com/i/oauth2/authorize');
  auth.search = new URLSearchParams({
    response_type: 'code', client_id: client, redirect_uri: callback,
    scope: 'tweet.read users.read offline.access', state,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256'
  });
  let used = false;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    const fail = (msg) => { res.writeHead(400); res.end(msg); };
    if (req.method !== 'GET' || req.headers.host !== host || used) return fail('请求无效');
    if (req.url === start) {
      res.writeHead(302, {Location: auth.href});
      return res.end();
    }
    const url = URL.parse(req.url, callback);
    if (url?.pathname !== '/callback' || url.searchParams.get('state') !== state)
      return fail('请求无效，请从终端中的链接开始授权');
    used = true;
    server.close();
    const code = url.searchParams.get('code');
    if (!code || url.searchParams.has('error')) return fail('未完成授权，请重新运行助手');
    try {
      const result = await request('https://api.x.com/2/oauth2/token', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(15000),
        body: new URLSearchParams({grant_type:'authorization_code', code, client_id:client,
          redirect_uri:callback, code_verifier:verifier})
      });
      if (!result.ok) return fail('授权失败，请检查 Native App、Client ID 和回调地址后重试');
      const {access_token, refresh_token} = await result.json();
      if (![access_token, refresh_token].every(v => typeof v === 'string' && /^\S+$/.test(v)))
        return fail('未取得续期凭证，请确认已允许 offline.access');
      const data = JSON.stringify({client_id:client, access_token, refresh_token})
        .replaceAll('&','&amp;').replaceAll('<','&lt;');
      res.end(`<!doctype html><html lang="zh"><title>X 视频授权</title>
        <h2>授权完成</h2><p>将下方整段复制到 Krill → X 视频 → 登录。包含续期令牌，请勿分享或截图。</p>
        <textarea readonly rows="9" cols="70">${data}</textarea>
        <p>粘贴后请关闭此页并清空剪贴板。</p></html>`);
    } catch { fail('X 授权请求失败，请重新运行助手'); }
  });
  return {server, start};
}

if (import.meta.main) {
  const input = createInterface({input:process.stdin, output:process.stdout});
  const client = (await input.question('X Native App 的 Client ID（不要填 Client Secret）> ')).trim();
  input.close();
  if (!/^[A-Za-z0-9._~+=-]+$/.test(client)) throw Error('Client ID 格式无效');
  const {server, start} = assistant(client);
  server.on('error', () => { console.error('无法监听本机 8765 端口，请检查是否被占用'); process.exitCode = 1; });
  server.listen(8765, '127.0.0.1', () => {
    console.log('请在本机浏览器打开以下一次性链接，5 分钟内完成授权。\nhttp://' + host + start);
    setTimeout(() => server.close(), 300000).unref();
  });
}
