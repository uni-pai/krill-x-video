# X 视频 0.2.0 · Krill 来源插件

## 从 GitHub 安装

仓库发布后，在 Krill 添加插件页面粘贴以下更新地址，核对权限后确认安装。当前版本未签名。

`https://raw.githubusercontent.com/uni-pai/krill-x-video/main/update.json`

## 使用

在来源页添加 X 视频。升级时确认新增的登录凭证读取权限与 api.x.com 主机。使用时间线需要 X 开发者应用和可用的 API 额度，读取可能产生费用。按 [X OAuth 2.0 授权流程](https://docs.x.com/fundamentals/authentication/oauth-2-0/authorization-code) 获取具有 tweet.read 和 users.read 权限的用户访问令牌。在来源登录页填写 access_token。应用级 Bearer Token 无法读取个人关注流。令牌过期需手动更新。请勿提交密码、Cookie 或应用密钥。

- 正在关注按时间倒序列出主页里直接附带视频的帖子。每次取 25 条，遇到纯文字或图片页最多连续查 3 页。转发和引用中未直接附带的视频可能不显示。
- 主题推荐默认搜科技，可改为最多五个空格分隔的兴趣词。按 X 近期搜索相关性排列，不是 X 原生 For You。
- 公开链接和搜索框免登录，可填公开帖子 URL 或 ID。仅此功能向 FxTwitter 发送帖子 ID。时间线及其播放只用 X API 和 twimg.com。用户令牌仅发给 api.x.com。

## 在同一局域网安装

使用 Node.js 22.18+。解压源码后，在含 package.json 的目录中执行以下命令。

`npm ci`、`npm run check` 和 `npm run dev`。Linux 首次运行需要 C 编译器。Krill 设置 → 诊断 → 插件调试模式，使用终端显示的二维码或链接添加。调试模式 24 小时后自动关闭。

