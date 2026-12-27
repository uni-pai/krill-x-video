import type { ManifestSource } from "krill-plugin";

export default {
  id: "local.x.video",
  sourceId: "x-video",
  name: "X 视频",
  author: "Community",
  version: "0.3.0",
  interfaceLevel: 3,
  readsCredentials: true,
  hosts: ["api.x.com", "api.fxtwitter.com", "video.twimg.com", "pbs.twimg.com"],
} satisfies ManifestSource;
