# 发布记录

- 网页（Cloudflare Pages）：https://12hz.funkygod.vip （备用 https://bianmi-12hz.pages.dev）
- GitHub：https://github.com/FunkyGod/bianmi-12hz （public，MIT）
- 小红书小工具：appId `6b27a570f739ae00152e7915`，版本 1.0.0，状态「审核中」（2026-12-20 提交，先经手机预览确认）
  - 离线包：`bianmi-xhs.zip`（约 40 KB，esbuild 转译至 chrome61 + 核心 API polyfill，audit PASS）
  - 名称：12Hz电子开塞露　简介：长按蓄力，震动排空　类目：休闲玩法
- TapTap（TapTap CLI，开发者 588792「猫咪不吃愚的taptap工作室」）：appId 1186676，**已提审（审核中）**《12Hz：便秘现场》（休闲 / H5 / 非关卡）
  - 已完成：创建草稿；上传 H5 包（h5VersionId 902725，bianmi/ 单目录入口，42 KB）并绑定主包位；上传图标、16:9 宣传图（已按预审意见改为仅保留游戏标题）、1:1 宣传图、5 张真实游戏截图；填写简介、首页推荐语、首页推荐素材类型 BANNER_4；Android 发布状态改为「正式上线（4）」。
  - 已完成（续）：录制并上传 16.8 秒真实实机演示视频（540×1168，H.264，gameplay_demo_video=videoId 6296048）并写入字段；保存适龄分级 12+。
  - 已完成（最终）：实机录屏已上传并写入（videoId 6296048，16.8s/540×1168）；适龄分级 12+ 已保存；AI 接入声明（provide_aigc_service=false，四项事实已确认）已提交审核（audit 530003）；隐私「不处理个人信息」声明已提交审核（audit 39512，包体 902725 扫描 report_key 已生成）；1:1 宣传图已补传。**已提交整版审核**：submit-review 成功，version_id 1538489，状态 reviewing（审核中）。
  - 备注：平台预审提示 1:1 宣传图缺少完整游戏标题（advisory，不阻断，但可能影响审核结果）；资质（AI 声明、隐私、适龄）仍在审核中。