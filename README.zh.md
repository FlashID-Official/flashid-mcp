# flashid-mcp

[English](./README.md)

[FlashID](https://flashid.app) 客户端的 MCP（Model Context Protocol）服务。让 AI Agent —— Claude Code、Claude Desktop、Cursor 等任意 MCP 客户端 —— 通过自然语言管理你的 FlashID 浏览器环境、标签、代理与分组，并打开/关闭浏览器获取自动化接入端点。

## 前置要求

- 已安装并运行 FlashID 桌面客户端，且**已开启 Local API**（FlashID → 设置 → Local API）
- 你的 FlashID **API Key**（FlashID → 设置 → API Access）
- Node.js ≥ 18（自带 `npx`）

## 配置

### Claude Code

```bash
claude mcp add flashid -e FLASHID_API_KEY=你的API密钥 -- npx -y flashid-mcp
```

### Claude Desktop / Cursor

```json
{
  "mcpServers": {
    "flashid": {
      "command": "npx",
      "args": ["-y", "flashid-mcp"],
      "env": { "FLASHID_API_KEY": "你的API密钥" }
    }
  }
}
```

### 环境变量

| 变量 | 默认值 | 说明 |
|---|---|---|
| `FLASHID_API_KEY` | — | FlashID API Key（鉴权连接检查和所有业务工具都需要） |
| `FLASHID_API_PORT` | `58931` | Local API 端口（如果你在设置里改过） |

命令行参数 `--api-key` / `--port` 优先于环境变量。

## 工具列表

| 分组 | 工具 |
|---|---|
| 系统 | `check_connection` |
| 环境 | `list_profiles` · `get_profile` · `create_profile` · `update_profile` · `quick_update_profile` · `delete_profile` · `star_profile` · `get_fingerprint_options` · `generate_random_fingerprint` |
| 标签 | `list_tags` · `create_tag` · `update_tag` · `delete_tag` · `attach_profile_tag` · `detach_profile_tag` |
| 浏览器 | `open_browser` · `close_browser` · `list_running_browsers` |
| 代理 | `list_proxies` · `add_proxies` · `update_proxy` · `delete_proxy` · `check_proxy` · `list_proxy_regions` |
| 分组 | `list_folders` · `create_folder` · `update_folder` · `delete_folder` |
| 回收站 | `list_trash` · `restore_from_trash` · `permanently_delete` |

## 试一下

> 创建 3 个 Windows 11 环境，命名 shop-1 到 shop-3，绑定我的代理 1.2.3.4:1080，然后打开第一个。

`create_profile` 只有 `system` 是必填的 —— 省略的指纹字段由 FlashID 自动生成一套协调一致的随机指纹。可向 `create_profile` / `update_profile` 传入 `tag_uuids`，或使用标签关联/解绑工具独立管理环境标签。住宅动态代理可通过 `proxy.session_sticky_ttl` 设置 `30`、`60`、`90` 或 `120` 分钟；创建时省略则默认 30 分钟，更新时省略则保留当前时长。

### 页面自动化

`open_browser` 返回 CDP 自动化端点（可传 `last_opened_tabs: 0` 跳过恢复上次历史页签、默认打开 `about:blank` 且退出时保留原历史页签；默认为 `1`）：

```json
{ "id": "…", "ws": { "puppeteer": "ws://127.0.0.1:9222/devtools/browser/…", "selenium": "127.0.0.1:9222" }, "debug_port": 9222 }
```

把 `ws.puppeteer` 交给 Playwright/Puppeteer（`puppeteer.connect({ browserWSEndpoint })`）或浏览器自动化类 MCP，即可在指纹浏览器内操作页面。

## 排障

先调用 `check_connection` 工具 —— 它会验证 FlashID 客户端是否可达、配置的 API Key 是否有效。完整 API 文档：[www.flashid.net/api-reference](https://www.flashid.net/api-reference)。

## 开发

```bash
npm install
npm run build        # tsc → dist/
npm test             # vitest
npm run check-coverage  # 工具与 contract/openapi.json 的覆盖对账
```

## 许可证

[MIT](./LICENSE)
