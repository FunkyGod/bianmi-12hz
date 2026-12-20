# 发布记录

- 网页（Cloudflare Pages）：https://12hz.funkygod.vip （备用 https://bianmi-12hz.pages.dev）
- GitHub：https://github.com/FunkyGod/bianmi-12hz （public，MIT）
- 小红书小工具：appId `6b27a570f739ae00152e7915`，版本 1.0.0，状态「审核中」（2026-12-20 提交，先经手机预览确认）
  - 离线包：`bianmi-xhs.zip`（约 40 KB，esbuild 转译至 chrome61 + 核心 API polyfill，audit PASS）
  - 名称：12Hz电子开塞露　简介：长按蓄力，震动排空　类目：休闲玩法
- TapTap（TapTap CLI，开发者 588792「猫咪不吃愚的taptap工作室」）：appId 1186676《12Hz：便秘现场》（休闲 / H5 / 非关卡）
  - 已完成：创建草稿；上传 H5 包（h5VersionId 902725，bianmi/ 单目录入口，42 KB）并绑定主包位；上传图标、16:9 宣传图（已按预审意见改为仅保留游戏标题）、1:1 宣传图、5 张真实游戏截图；填写简介、首页推荐语、首页推荐素材类型 BANNER_4；Android 发布状态改为「正式上线（4）」。
  - 待完成：提审被拒（422，precheck blocker=MISSING_REQUIRED）：正式上线方式要求 **实机录屏 gameplay_demo_video**（≥15 秒真实游戏画面、前 5 秒展示核心玩法、无配音字幕、无画中画）；另有资质警告：AI 接入声明、隐私合规、适龄分级（8/12/16）待补齐。补齐后可再次 submit-review。
