# 寄往远方

[English](README.en.md)

给此刻收不到信的人，安静地写一封信。

“寄往远方”是一个本地优先、可安装、同时适配手机和电脑的网页应用。它不模拟逝者或远方之人的回信，不分析情绪，不要求账号，也不在应用代码中接入统计、广告或正文上传接口。

## v0.1 能做什么

- 键入书信，也可以用触控笔、鼠标或手指留下真实笔迹。
- 一封信可以同时包含键入页和手写页；封存后不可修改，但可以重读、写后记或永久删除。
- 草稿在显示“已保存”后可从当前浏览器继续；浏览器仍可能清理本地数据，因此应用会提示创建加密备份。
- 支持简体中文、繁體中文和 English，语言选择位于首页。
- 已封存信件可按 A4 信纸打印或存为 PDF；文字保持可搜索，笔迹使用矢量线条。
- PWA 安装后可离线打开。Service Worker 只缓存同源静态应用文件。

## 隐私与安全边界

称呼、标题、正文和笔迹会先使用 Web Crypto 加密，再写入当前浏览器的 IndexedDB。默认“自动打开模式”把设备包装密钥也保存在同一浏览器来源中：它避免明文直接落盘，但**不能**阻止恶意同源代码、浏览器扩展、已解锁设备或能够使用该浏览器配置的人读取内容。需要独立访问保护时，请在设置中启用私密口令。

加密备份由独立密码保护，可以离线保存和恢复。拿到备份文件的人可以无限次离线猜测密码，因此新备份要求至少 12 个字符，并建议使用独一的长密码。忘记私密口令或备份密码后，项目维护者无法代为找回。

托管服务或 CDN 仍可能记录 IP、时间和静态文件请求；密文长度、记录数量与修订信息也不是隐藏元数据。打印件与 PDF 会离开加密信箱。永久删除不等于存储介质的法证级擦除。

本项目尚未经过独立安全审计。完整边界见[威胁模型](docs/THREAT_MODEL.md)、[密码学说明](docs/CRYPTOGRAPHY.md)、[备份格式](docs/BACKUP_FORMAT.md)和[已知限制](KNOWN_LIMITATIONS.md)。发现安全问题时请遵循 [SECURITY.md](SECURITY.md)，不要在公开 issue 中上传真实信件、截图或 `.jiyuan` 文件。

## 本地运行

需要 Node.js 22（项目固定为 22.23.1）和 npm 10。

```bash
npm ci
npm run dev
```

浏览器打开 `http://127.0.0.1:5173/`。

## 可重复验证

```bash
npm run verify
npm run verify:reproducible
npm run audit:deps
```

浏览器旅程与无障碍测试首次运行前需要安装 Chromium：

```bash
npx playwright install chromium
npm run test:e2e
```

`npm run verify` 会运行类型检查、33 项单元/界面/数据库/加密信箱集成测试（含公开的 v1 备份兼容夹具）、生产构建、产物 CSP/PWA 检查、公开边界检查和依赖许可证检查。CI 配置位于 `.github/workflows/`；完整矩阵与人工验收边界见[测试说明](docs/TESTING.md)。

## 部署

v0.1 只支持部署在独立域名的根路径 `/`，不支持 GitHub Pages 一类子路径。必须使用 HTTPS、独立 origin，并由托管层发送仓库中的安全响应头；页面内的 meta CSP 不能替代 `frame-ancestors` 等 HTTP 头。

仓库提供 `vercel.json` 作为可审查的静态托管配置。部署前请完成[部署说明](docs/DEPLOYMENT.md)与[发布清单](docs/RELEASE_CHECKLIST.md)，并把线上版本链接到对应的公开源码与提交。

## 参与与许可

代码和随仓库分发的资产采用 [GNU Affero General Public License v3.0 or later](LICENSE)。名称与标识的使用另受[商标政策](TRADEMARKS.md)约束；开源许可不等于商标授权。贡献前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md) 和 [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md)。

产品刻意不提供 AI 冒充回信，也不把写信包装成治疗。它只是一件安静的书写工具；如果此刻有伤害自己或他人的风险，请立即联系所在地紧急服务或身边可信的人。
