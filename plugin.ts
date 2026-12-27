import type { BrowseListsSlot, LoginSlot, Entry, Krill, PlaySlot } from "krill-plugin";

function postId(input: string) {
  const value = input.trim();
  if (/^[1-9]\d{0,19}$/.test(value)) return value;
  return /^(?:https?:\/\/)?(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com\/(?:\w+|i\/web)\/status(?:es)?\/([1-9]\d{0,19})(?:[/?#]|$)/i.exec(value)?.[1];
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? value as Record<string, unknown> : {};
}

function streams(video: Record<string, unknown>) {
  const urls = new Map<string, number>();
  const formats = Array.isArray(video.formats) ? video.formats : video.variants;
  for (const data of [video, ...(Array.isArray(formats) ? formats : [])]) {
    const { url, bitrate } = object(data);
    if (typeof url !== "string" || !/^https:\/\/video\.twimg\.com\/[^\s?#]+\.(mp4|m3u8)(?:\?[^\s]*)?$/i.test(url)) continue;
    urls.set(url, typeof bitrate === "number" ? bitrate : 0);
  }
  return [...urls].sort((a,b) => b[1]-a[1]).map(([url, rate]) => {
    const size = /\/(\d+)x(\d+)\//.exec(url);
    const quality = /\.m3u8($|\?)/i.test(url) ? "自动" : size ? size[1]+"×"+size[2] : rate ? Math.round(rate/1000)+" kbps" : "原视频";
    return { quality, url };
  });
}

async function load(k: Krill, id: string) {
  const { status, body } = await k.http.request({url: "https://api.fxtwitter.com/i/status/"+id});
  if (status === 429 || status >= 500) throw k.error("retryable", "解析服务繁忙，请稍后重试");
  if (status === 404) throw k.error("ended", "未找到公开帖子");
  if (status === 401 || status === 403) throw k.error("refused", "帖子不可公开访问");
  if (status !== 200) throw k.error("other", "解析失败 HTTP "+status);
  let data: unknown;
  try { data = JSON.parse(new TextDecoder().decode(body)); }
  catch { throw k.error("retryable", "解析服务返回异常"); }
  const tweet = object(object(data).tweet);
  if (tweet.id !== id) throw k.error("other", "未取得匹配的帖子");
  const videos = object(tweet.media).videos;
  const author = object(tweet.author).screen_name;
  const title = (typeof author === "string" ? "@"+author+" · " : "") +
    (typeof tweet.text === "string" && tweet.text.trim() ? tweet.text.trim().replace(/\s+/g," ").slice(0,100) : "X 视频");
  return (Array.isArray(videos) ? videos : []).map((raw: unknown, index: number) => {
    const v = object(raw);
    const duration = typeof v.duration === "number" && v.duration > 0 ? v.duration : undefined;
    const image = typeof v.thumbnail_url === "string" && v.thumbnail_url.startsWith("https://pbs.twimg.com/") ? v.thumbnail_url : undefined;
    return { index, duration, image, title, streams: streams(v) };
  }).filter(v => v.streams.length);
}

async function lookup(k: Krill, input: string) {
  const id = postId(input);
  if (!id) return {entries: []};
  const videos = await load(k,id);
  if (!videos.length) throw k.error("other", "帖子中没有可播放的视频");
  const entries: Entry[] = videos.map(({index,title,image,duration}) => ({
    type: "item", item: { kind: "onDemand", media: "video", id: id+"-"+index,
      title: videos.length > 1 ? "视频 "+(index+1)+" · "+title : title, image, duration }
  }));
  return { entries };
}

// 首次从表单读入授权助手生成的 JSON，续期后由 Krill 分项保存。
function session(k: Krill): Record<string, string> {
  const saved = k.credentials.get();
  const input = saved?.token?.trim() ?? "";
  if (!input.startsWith("{")) return { ...saved, token: input.replace(/^Bearer +/i, "") };
  try {
    const {access_token, refresh_token, client_id} = object(JSON.parse(input));
    if ([access_token, refresh_token, client_id].every(v => typeof v === "string" && /^\S+$/.test(v))) {
      return { token: String(access_token), refresh: String(refresh_token), client: String(client_id) };
    }
  } catch { /* 提示中不显示凭证 */ }
  throw k.error("loginRequired", "登录信息不完整，请重新复制授权助手的输出");
}

async function api(k: Krill, path: string) {
  const { token } = session(k);
  if (!token || /\s/.test(token)) throw k.error("loginRequired", "请填写 X 用户访问令牌");
  const response = await k.http.request({
    url: "https://api.x.com/2/" + path,
    headers: { Authorization: "Bearer " + token }, redirect: "manual"
  });
  const code = response.status;
  if (code === 401) throw k.error("loginRequired", "X 授权无效或已过期，请重新登录");
  if (code === 402 || code === 403) throw k.error("refused", "请检查 X API 额度和读取权限");
  if (code === 429 || code >= 500) throw k.error("retryable", "X 暂时不可用或已限流，请稍后重试");
  if (code !== 200) throw k.error("other", "X 请求失败 HTTP " + code);
  try { return object(JSON.parse(new TextDecoder().decode(response.body))); }
  catch { throw k.error("retryable", "X 返回的数据格式异常"); }
}

async function me(k: Krill) {
  const user = object((await api(k, "users/me")).data);
  if (typeof user.id !== "string" || !/^\d+$/.test(user.id)) throw k.error("loginRequired", "无法确认 X 账号");
  return { id: user.id, name: "@" + (user.username || user.id) };
}

export const login = {
  methods() {
    return [{ kind: "fields", title: "X 用户授权", note: "粘贴本机授权助手生成的登录信息即可自动续期。只填访问令牌不能续期。X API 可能收费。",
      fields: [{ name: "token", title: "登录信息或用户访问令牌", secret: true }] }];
  },
  // 首次 401 时由 Krill 调用 renew，并重试原请求。之后按 expiresAt 提前续期。
  async renew(k) {
    const {client, refresh} = session(k);
    if (!client || !refresh) return;
    const response = await k.http.request({
      url: "https://api.x.com/2/oauth2/token", method: "POST", redirect: "manual",
      headers: {"Content-Type": "application/x-www-form-urlencoded"},
      body: "grant_type=refresh_token&client_id=" + encodeURIComponent(client)
        + "&refresh_token=" + encodeURIComponent(refresh)
    });
    if ([400,401,403].includes(response.status)) throw k.error("loginRequired", "X 续期授权已失效，请重新授权");
    if (response.status !== 200) throw k.error("retryable", "X 暂时无法续期，请稍后重试");
    let result;
    try { result = object(JSON.parse(new TextDecoder().decode(response.body))); }
    catch { throw k.error("retryable", "X 续期响应异常"); }
    const {access_token: token, refresh_token: rotated, expires_in: lifetime} = result;
    if (typeof token !== "string" || !/^\S+$/.test(token) ||
        (rotated !== undefined && (typeof rotated !== "string" || !/^\S+$/.test(rotated)))) {
      throw k.error("retryable", "X 续期响应缺少有效令牌");
    }
    const expiresAt = typeof lifetime === "number" && lifetime > 0
      ? Math.floor(Date.now()/1000 + lifetime) : undefined;
    k.credentials.set({ token, refresh: rotated ?? refresh, client }, {expiresAt});
  },
  async account(k) {
    if (!k.credentials.get()?.token) return null;
    return { name: (await me(k)).name };
  }
} satisfies LoginSlot;

const fields = "expansions=attachments.media_keys,author_id&media.fields=variants,duration_ms,preview_image_url&user.fields=username";
const rows = (v: unknown) => Array.isArray(v) ? v.map(object) : [];

function clips(result: Record<string, unknown>) {
  const includes = object(result.includes);
  const media = new Map(rows(includes.media).map(m => [m.media_key, m]));
  const names = new Map(rows(includes.users).map(u => [u.id, u.username]));
  const videos = [];
  for (const post of rows(result.data)) {
    if (typeof post.id !== "string" || !/^\d+$/.test(post.id)) continue;
    const keys = object(post.attachments).media_keys;
    if (!Array.isArray(keys)) continue;
    const author = names.get(post.author_id);
    const title = (author ? "@" + author + " · " : "") + (String(post.text ?? "").replace(/https:\/\/t\.co\/\w+/g,"").trim().slice(0,100) || "X 视频");
    for (const key of keys) {
      const m = media.get(key);
      if (!m || typeof key !== "string" || !/^\d+_\d+$/.test(key)) continue;
      const tracks = streams(m);
      if (!tracks.length) continue;
      const image = typeof m.preview_image_url === "string" && m.preview_image_url.startsWith("https://pbs.twimg.com/") ? m.preview_image_url : undefined;
      const duration = typeof m.duration_ms === "number" && m.duration_ms > 0 ? m.duration_ms / 1000 : undefined;
      videos.push({id: "x:"+post.id+":"+key, title, image, duration, tracks});
    }
  }
  return videos;
}

async function timeline(k: Krill, list: string, topic: string, cursor?: string) {
  const following = list === "following";
  const keywords = topic.replace(/[^\p{L}\p{N} ]/gu, " ").trim().split(/\s+/).slice(0,5).map(w => w.slice(0,30)).filter(Boolean);
  const query = "(" + (keywords.join(" OR ") || "科技") + ") has:videos -is:retweet";
  const path = following
    ? "users/" + (await me(k)).id + "/timelines/reverse_chronological?"
    : "tweets/search/recent?query=" + encodeURIComponent(query) + "&sort_order=relevancy&";
  // 关注流可能整页都是文字。限制连续翻页次数，避免无上限消耗额度。
  let next = cursor;
  for (let page = 0; page < 3; page++) {
    const result = await api(k, path + "max_results=25&" + fields +
      (next ? "&pagination_token=" + encodeURIComponent(next) : ""));
    const token = object(result.meta).next_token;
    next = typeof token === "string" && token !== next ? token : undefined;
    const entries: Entry[] = clips(result).map(({tracks, ...item}) =>
      ({type:"item", item:{kind:"onDemand", media:"video", ...item}}));
    if (entries.length || !next) return {entries, next};
  }
  return {entries: [], next};
}

export const browse = {
  lists() {
    return [
      {id:"following", title:"正在关注", kind:"video", requires:"login"},
      {id:"topics", title:"主题推荐", kind:"video", requires:"login", ranked:true},
      {id:"link", title:"公开链接", kind:"video"}
    ];
  },
  parameters(_k, list) {
    if (list === "topics") return [{name:"topic", title:"兴趣词", kind:"text", defaultValue:"科技", note:"空格分隔，最多五个词。按 X 近期搜索相关性排序。"}];
    if (list === "following") return [];
    return [{name:"post", title:"X 帖子链接或 ID", kind:"text", optional:true, note:"仅将帖子 ID 交给 FxTwitter 解析"}];
  },
  async list(k,list,values,cursor) {
    if (list === "link") return lookup(k, values.post ?? "");
    return timeline(k, list, values.topic ?? "", cursor);
  },
  search(k,query) { return lookup(k,query); }
} satisfies BrowseListsSlot;

export const play = {
  async start(k,itemId) {
    const native = /^x:([0-9]+):[0-9]+_[0-9]+$/.exec(itemId);
    if (native) {
      const result = await api(k, "tweets?ids=" + native[1] + "&" + fields);
      const clip = clips(result).find(c => c.id === itemId);
      if (!clip) throw k.error("ended", "视频已不可用");
      return {timing:"onDemand", duration:clip.duration, lines:[{name:"X",streams:clip.tracks}]};
    }
    const match = /^([1-9]\d{0,19})-(\d+)$/.exec(itemId);
    if (!match) throw k.error("other","无效的视频编号");
    const video = (await load(k,match[1])).find(v => v.index === Number(match[2]));
    if (!video) throw k.error("ended","视频已不可用");
    return { timing:"onDemand", duration:video.duration, lines:[{name:"X",streams:video.streams}] };
  }
} satisfies PlaySlot;
