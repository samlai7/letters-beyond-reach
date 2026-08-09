# 寄往远方

[English](README.en.md)

> 给此刻收不到信的人，安静地写一封信。

有些人已经离开，有些关系停在过去，也有些话暂时无处寄达。这里不替任何人回信，只留下一张安静的信纸，让那些没有说完的话有一个落点。

“寄往远方”是一款本地优先、可安装、同时适配手机与电脑的网页应用。它不需要账号，不分析情绪，不接入广告或统计，也不让 AI 冒充你想念的人。

![寄往远方首页：有些信无法抵达，但仍值得写下](docs/assets/product-home-desktop.webp)

_所有产品截图均由隔离浏览器使用虚构称呼和虚构正文生成，与任何真实人物、信件或经历无关。_

## 这是一件怎样的书写工具

- **只有写信。** 没有动态、点赞、连续打卡或公开纪念页。
- **可以真正动手写。** 除了键入，也能用触控笔、鼠标或手指留下笔迹；一封信可以同时包含键入页与手写页。
- **封好之后，不再改写。** 封存的信不可编辑，但仍可以重读、打印或永久删除。
- **内容留在你手里。** 称呼、正文和笔迹先在浏览器内加密，再保存到当前设备；应用源码没有正文上传接口。
- **不制造“对方收到”的幻觉。** 产品不模拟回信，也不把写信包装成治疗或能量承诺。

## 从写下第一句，到封存一封信

先写下一个你习惯的称呼。卡住时，侧栏会给出几句克制的开头；需要专心时，也可以把它收起。手机上保留同一张信纸和完整的书写流程。

<table>
  <tr>
    <td width="70%"><img src="docs/assets/product-editor-desktop.webp" alt="桌面端写信界面，侧栏提供可收起的写作提示"></td>
    <td width="30%"><img src="docs/assets/product-editor-mobile.webp" alt="移动端写信界面"></td>
  </tr>
  <tr>
    <td align="center">电脑端：信纸、写作提示与封缄动作</td>
    <td align="center">移动端：同一封信，自然适配窄屏</td>
  </tr>
</table>

封好之后，信会进入本地信箱。它不再允许修改，但可以随时重读；已封存的文字可按 A4 信纸打印或存为 PDF，手写笔迹以矢量线条输出。

<table>
  <tr>
    <td width="50%"><img src="docs/assets/product-mailbox-desktop.webp" alt="远方信箱中的封存信件"></td>
    <td width="50%"><img src="docs/assets/product-reader-desktop.webp" alt="重读一封已经封存的信"></td>
  </tr>
  <tr>
    <td align="center">远方信箱</td>
    <td align="center">封存后的阅读页</td>
  </tr>
</table>

## 现在可以做什么

- 键入、亲手写，或在同一封信中保留两种书写页。
- 在桌面端收起写作侧栏；在手机端使用专门的响应式布局。
- 封存、重读、写一封后记、永久删除。
- 打印为 A4 信纸或存为 PDF；文字可搜索，笔迹保持矢量清晰度。
- 使用简体中文、繁體中文或 English；语言入口就在首页。
- 安装为 PWA，并在首次加载后离线打开应用外壳。
- 导出由独立密码保护的加密备份，并在另一浏览器中恢复。

## 信写在哪里

信件内容不会因为使用这个应用而自动发往项目维护者或某个应用服务器。称呼、标题、正文和笔迹会先使用 Web Crypto 加密，再写入当前浏览器的 IndexedDB；界面语言和侧栏状态等非内容偏好保存在本机。

需要知道的边界：

- 默认“自动打开”模式把设备包装密钥也保存在同一浏览器来源中。它避免明文直接落盘，但不能阻止恶意同源代码、浏览器扩展、已解锁设备或能使用相同浏览器配置的人读取内容。
- 如需独立访问保护，请在设置中启用私密口令。忘记私密口令或备份密码后，维护者无法代为找回。
- 浏览器仍可能清理本地数据，因此请在草稿显示“已保存”后离开，并为重要信件创建加密备份。
- 托管服务或 CDN 仍可能记录 IP、访问时间与静态文件请求。打印件和 PDF 已离开加密信箱，需自行妥善保管。
- 本项目尚未经过独立安全审计。

完整说明见[隐私说明](docs/PRIVACY.md)、[威胁模型](docs/THREAT_MODEL.md)、[密码学说明](docs/CRYPTOGRAPHY.md)、[备份格式](docs/BACKUP_FORMAT.md)和[已知限制](docs/KNOWN_LIMITATIONS.md)。发现安全问题时请遵循[安全政策](.github/SECURITY.md)，不要在公开 issue 中上传真实信件、截图或 `.jiyuan` 文件。

## 本地运行

需要 Node.js 22（项目固定为 22.23.1）和 npm 10。

```bash
npm ci
npm run dev
```

浏览器打开 `http://127.0.0.1:5173/`。

## 验证与部署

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

`npm run verify` 会运行类型检查、33 项单元/界面/数据库/加密信箱集成测试、生产构建、CSP/PWA 产物检查、公开边界检查和依赖许可证检查。完整矩阵见[测试说明](docs/TESTING.md)。

v0.1 只支持部署在独立域名的根路径 `/`，不支持默认的 GitHub Pages 项目子路径。生产环境必须使用 HTTPS、独立 origin，并由托管层发送安全响应头。仓库提供可审查的 `vercel.json`；部署前请完成[部署说明](docs/DEPLOYMENT.md)与[发布清单](docs/RELEASE_CHECKLIST.md)。

## 开源与参与

代码和随仓库分发的资产采用 [GNU Affero General Public License v3.0 or later](LICENSE)。名称与标识另受[商标政策](docs/TRADEMARKS.md)约束。贡献前请阅读[贡献指南](.github/CONTRIBUTING.md)和[社区行为准则](.github/CODE_OF_CONDUCT.md)。

如果此刻有伤害自己或他人的风险，请立即联系所在地紧急服务或身边可信的人。本应用不是心理治疗或危机干预服务。
