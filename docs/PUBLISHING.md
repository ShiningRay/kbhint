# 发布到 VS Code Marketplace

本仓库已具备打包与自动化发布配置，但**实际发布需要人工提供两项凭据**：Marketplace
publisher 账号和一个 Personal Access Token（PAT）。Agent 不能创建账号或令牌。

## 1. 创建 publisher

1. 打开 <https://marketplace.visualstudio.com/manage>，用 Microsoft 账号登录。
2. 创建 publisher（例如 `ShiningRay`），记下 **Publisher ID**。
3. 把 `package.json` 的 `publisher` 改成该 ID（当前占位为 `kbhint`，Marketplace 上不存在）。

> Publisher ID 必须与账号下真实存在的 publisher 完全一致，否则 `vsce publish` 会报
> `Publisher not found`。

## 2. 创建 PAT

1. 打开 <https://dev.azure.com>，进入 User settings → Personal access tokens。
2. 新建 token：
   - Organization：All accessible organizations
   - Scopes：**Marketplace → Manage**（至少 `Acquire` + `Manage`）
3. token 只显示一次。**不要**粘贴到聊天、issue 或提交里。

本地临时使用：

```bash
export VSCE_PAT='<token>'
```

GitHub Actions 使用：仓库 Settings → Secrets and variables → Actions → New repository
secret，名称 `VSCE_PAT`。

## 3. 发布

本地（确保 `package.json` 版本与 CHANGELOG 一致）：

```bash
npm ci
npm run typecheck
npm test
npx vsce publish -p "$VSCE_PAT"
```

或通过 tag 触发 `.github/workflows/release.yml`：

```bash
git tag v0.3.0
git push origin v0.3.0
```

工作流会跑测试、打包 VSIX、执行 `vsce publish`，并把 VSIX 附到 GitHub Release。

## 4. 校验

- 管理页：<https://marketplace.visualstudio.com/manage/publishers/>
- 插件页：`https://marketplace.visualstudio.com/items?itemName=<publisher>.kbhint`
- 安装：`code --install-extension <publisher>.kbhint`

## 注意

- 版本号一旦发布会不可复用；再次发布前先升版本并更新 CHANGELOG。
- `README.md`、`LICENSE`、`CHANGELOG.md`、`media/icon.png` 会随 VSIX 一起展示；图标需为
  PNG（当前为 256×256）。
- Marketplace 的 `when` 条件、权重等运行时细节不影响发布，但 README 中不应宣称完全精确。
- 若还需要 Open VSX（VSCodium 等），另建 token 并运行 `npx ovsx publish -p "$OVSX_PAT"`。
