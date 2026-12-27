# X 视频 0.3.0 · Krill 来源插件

## 从 GitHub 安装

在 Krill 添加插件页面粘贴以下更新地址，核对权限后确认安装。当前版本未签名。

`https://raw.githubusercontent.com/uni-pai/krill-x-video/main/update.json`

已有用户在插件页检查更新即可。旧版手填的访问令牌仍能使用，若要开启自动续期，需要按下面的步骤重新授权一次。

## 浏览器授权与自动续期

Krill 当前不能直接接收 OAuth 回调。首次登录需在电脑上运行一次本机助手，然后粘贴一次登录信息。仅解析公开链接可跳过此步骤。X API 可能收费，请先确认应用有读取权限和额度。

1. 在 [X Developer Console](https://console.x.com/) 配置 OAuth 2.0，应用类型选 **Native App**，权限选 **Read**。添加回调地址 `http://127.0.0.1:8765/callback`，端口和路径必须完全一致。复制 **Client ID**，无需 Client Secret。
2. 电脑安装 Node.js 22.18+。下载并解压[仓库源码](https://github.com/uni-pai/krill-x-video/archive/refs/heads/main.zip)，在含 `oauth.mjs` 的目录打开终端，执行 `node oauth.mjs`，按提示输入 Client ID。助手只使用 Node.js 内置模块，不需要 npm install。
3. 在同一台电脑的浏览器打开终端打印的一次性链接，5 分钟内在 X 确认授权。请求范围为 `tweet.read users.read offline.access`，其中 offline.access 用于续期。助手只在本机回环地址监听回调，使用 PKCE 和随机 state，完成后退出。
4. 在 Krill 的来源页添加「X 视频」，打开登录，将回调页文本框中的整段 JSON 粘贴到「登录信息或用户访问令牌」。这段信息包含可续期的凭证，请勿分享、截图或提交到 GitHub。完成后关闭页面并清空剪贴板。建议每个独立安装单独授权。
5. 首次访问令牌被 X 拒绝时，Krill 调用续期并重试。之后按 X 返回的有效期提前续期。撤销授权或刷新令牌失效后需重新登录。若要停止访问，请在 X 设置的已连接应用中撤销授权。

助手不会将令牌写入文件或终端。不要输入 X 密码、Cookie 或应用密钥。也可仅粘贴已有 OAuth 2.0 用户访问令牌，此方式到期后需手动更换。

## 使用

- 正在关注按时间倒序列出主页里直接附带视频的帖子。每次取 25 条，遇到纯文字或图片页最多连续查 3 页。转发和引用中未直接附带的视频可能不显示。
- 主题推荐默认搜科技，可改为最多五个空格分隔的兴趣词。按 X 近期搜索相关性排列，不是 X 原生 For You。
- 公开链接和搜索框免登录，可填公开帖子 URL 或 ID。仅此功能向 FxTwitter 发送帖子 ID。时间线及其播放只用 X API 和 twimg.com。用户令牌仅发给 api.x.com。

## 在同一局域网安装

使用 Node.js 22.18+。解压源码后，在含 package.json 的目录中执行以下命令。

`npm ci`、`npm run check` 和 `npm run dev`。Linux 首次运行需要 C 编译器。Krill 设置 → 诊断 → 插件调试模式，使用终端显示的二维码或链接添加。调试模式 24 小时后自动关闭。
