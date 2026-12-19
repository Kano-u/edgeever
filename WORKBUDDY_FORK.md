# WorkBuddy Fork 说明（AI 接手先读）

本仓库是上游 `tianma-if/edgeever` 的个人 fork（fork 时上游 HEAD `b32597c1` = `v2.67.0-5-gb32597c1`）。目标只有一个：**让安卓端 `apps/mobile` 能原生登录并使用部署在 WorkBuddy 云沙箱里、位于分享网关之后的 EdgeEver 实例**。

2026-12-19 已实现。改动只在安卓端和共享客户端传输层，**服务端没有改动也不需要重新部署**（线上仍是上游 v2.67.0）。

- 代码托管：GitHub **公开**仓库 `Kano-u/edgeever`（应用户要求公开；仓库描述和 README 顶部都标明是非官方个人 fork）。本地克隆 `D:\2\EdgeEver` 的远程名 `github` 指向它，`origin` 仍指上游以便合并更新。本地的 fork 分支是 `workbuddy`，推送为远端的 `main`；本地 `main` 保持与上游一致。
- 安装包：由 GitHub Actions 构建（第 4 节）。2026-12-19 首次云端构建成功（约 13 分钟），已在本机签名并做静态校验（签名者、包名、bundle 中的改动、OTA 更新已关闭）。**USB 真机验证尚未完成**（签名时没有连接设备）。

## 1. 部署现状（不要重复部署）

- 实例站点：WorkBuddy 分享网关后面的 EdgeEver（v2.67.0 源码本地 Bun 构建）。
- 云端服务：Ubuntu 24.04，Bun 1.3.14 直接运行 `self-hosted-server.js`，监听 `127.0.0.1:8787`，由 wb-connect nginx 在 3000 端口根路径反代。
- 数据目录：`/workspace/edgeever/data`（SQLite + resources）；云端 env：`/workspace/etc/edgeever.env`。
- **不要使用 Docker 部署**（用户明确要求直接 Bun 运行）。
- 真实沙箱域名、分享码、管理员密码只放在本机 gitignored 文件 `D:\2\wbexec\.state\edgeever-aff.md` / `edgeever-aff.env`；**不要写进本仓库、不要打印或提交**。

## 2. WorkBuddy 分享网关的约束（已实测）

- 所有请求必须携带分享码，否则在到达 EdgeEver 前就返回 **403 HTML**。两种方式：
  1. URL 查询参数 `?sharecode=<sharecode>`；
  2. 请求头 `X-Share-Code: <sharecode>`。
  分享码必须精确匹配。原生 App 不能依赖浏览器 Cookie，统一用请求头。
- **网关会剥离客户端的 `Authorization` 头**：带有效 Bearer token 的请求到达 EdgeEver 时仍是未认证（401）。服务端 `authenticateRequest` 在 Bearer 无效时会回退到 `edgeever_session` Cookie，所以 App 把会话 token 以 `Cookie: edgeever_session=<token>` 显式带上即可通过认证。
- React Native 不会像浏览器那样自动存发 Cookie（默认 CookieJar 为空），上面的 Cookie 头必须由 App 自己设置。
- 实测通过网关的请求形态：登录、会话恢复、笔记/笔记本/标签列表、资源 blob 的 GET / Range（206）/ HEAD、登出。

## 3. 已实现的改动

| 文件 | 改动 |
| --- | --- |
| `packages/client/src/request-transport.ts`、`index.ts` | 新增 `instanceHeaders` 选项：只附加到发往**实例 origin** 的请求；绝对 URL 指向其他 origin（存储、AI provider）时不附加；不覆盖请求已有的头。 |
| `apps/mobile/src/lib/instance-access.ts`（新增） | 分享链接解析（`?sharecode=` → origin + 分享码）、分享码合法性校验（必须是可见 ASCII，防请求头注入）、`getInstanceAccessHeaders` / `buildInstanceResourceHeaders`。 |
| `apps/mobile/src/lib/session.tsx` | `MobileSession.shareCode` 随 SecureStore 持久化；登录、MFA 二步、会话 client 都带 `instanceHeaders`。 |
| `apps/mobile/src/screens/LoginScreen.tsx` | 新增「分享码（可选）」输入；地址栏失焦时若内容是完整分享链接，自动拆成实例地址 + 分享码；网关 403 时提示填写分享码。 |
| `apps/mobile/src/lib/mobile-attachments.ts`、`screens/WorkspaceMemoDetail.tsx`、`hooks/useMobileEditorResourceActions.ts`、`components/MobileVideoPlayerModal.tsx` 及其调用方 | 不经过 transport 的实例请求（附件下载、图片/SVG、视频流）同样带上这些头。 |
| `apps/mobile/src/lib/mobile-update.tsx`、`apps/mobile/app.json` | **关闭 fork 包的所有更新渠道**（`UPDATES_DISABLED`、`updates.enabled: false`）。上游 EAS OTA / GitHub Release / Play 更新会用官方包覆盖本 fork，绝不能打开。 |
| `.github/workflows/workbuddy-android.yml` | 在 GitHub 托管的 Ubuntu runner 上构建未签名的 arm64 APK，挂到 draft release 上（第 4 节）。 |

没有分享码的实例（普通自建、官方 demo）行为与上游完全一致：`instanceHeaders` 为 `undefined`，仍走 Bearer token。

## 4. 安卓包构建与签名

`apps/mobile` 是 Expo SDK 57 / React Native 0.86 工程，`android/` 不入库，由 prebuild 生成。**用 GitHub Actions 构建**：`.github/workflows/workbuddy-android.yml` 的流程与上游 `bun run build:android:fast` 一致（`bun install --frozen-lockfile` → fork 相关单测 → `typecheck:mobile` → `expo prebuild` → `:app:assembleRelease`，关闭 R8 / 资源压缩 / PNG crunch，仅 arm64-v8a）。产物是**未签名**的 `EdgeEver-workbuddy-v<版本>-arm64-unsigned.apk`，挂到 draft release `workbuddy-android` 上（每次构建覆盖）。

draft release 而不是公开 artifact：仓库是公开的，Actions artifact 任何人都能下载；而这个包仍保留 EdgeEver 的名称、图标和包名，上游的 `TRADEMARK.md` 禁止在保留该品牌的情况下向他人分发修改后的客户端。draft release 及其文件只有仓库维护者可见。个人自用和 fork 源码（注明来源）是允许的。

签名密钥不上传 GitHub：下载后在本机用个人 keystore 签名。

```sh
gh workflow run workbuddy-android.yml --repo Kano-u/edgeever   # 推送到 main 且改动相关路径时也会自动触发
gh run watch --repo Kano-u/edgeever
# 发布资产直连很慢（实测约 10 KB/s），要走本机代理；下完用 sha256sum 对照
# `gh release view workbuddy-android --repo Kano-u/edgeever --json assets` 给出的 digest。
HTTPS_PROXY=http://127.0.0.1:10808 gh release download workbuddy-android --repo Kano-u/edgeever --pattern '*-unsigned.apk' \
  --dir D:/2/wbexec/.state/edgeever-android-signing/download
bash D:/2/wbexec/.state/edgeever-android-signing/sign-apk.sh \
  D:/2/wbexec/.state/edgeever-android-signing/download/*-unsigned.apk
bash D:/2/wbexec/.state/edgeever-android-signing/verify-apk.sh \
  D:/2/wbexec/.state/edgeever-android-signing/EdgeEver-workbuddy-v<版本>-arm64-v8a.apk
adb install -r <签名后的 apk>
```

- 签名材料在仓库外：`D:\2\wbexec\.state\edgeever-android-signing\`（`edgeever-workbuddy-release.p12`、`signing.env`、`sign-apk.sh`、`verify-apk.sh`）。证书 SHA-256：`60:FC:3E:BF:74:9C:79:A6:72:05:0D:96:20:39:7A:60:6E:C0:B5:40:A6:F1:77:A0:00:5E:73:0B:88:A8:8C:95`。**丢失该 keystore 就无法覆盖安装，需先卸载。**
- 上游的其他工作流在这个仓库里**全部禁用**：定时同步上游、推送 GHCR 镜像、部署站点、商店发布等只属于官方仓库，在 fork 里运行只会占用 Actions 额度或失败。合并上游后若带来新的工作流文件，也要手动禁用。（首次推送前先关闭了仓库的 Actions，避免全量推送把所有 `on: push` 工作流触发一遍。）
- 包名仍是 `org.edgeever.mobile`：与官方包同包名、签名不同，安装前必须先卸载官方版。
- 不要用上游的 `scripts/build-android-local.sh` / `build:android:*`：它们要求上游签名环境，并用 `scripts/verify-android-apk-signature.mjs` 写死上游证书校验。

### 本机 Windows 直接构建：未跑通，不推荐

上游只在 macOS/Linux 上构建 Android 包。Windows 实测卡在**路径长度**：RN 0.86 的预编译头文件解压到 Gradle transforms 缓存后很多超过 260 字符，而 AGP 默认选用的 SDK CMake 3.22.1 自带 ninja 1.10.2 不支持长路径（`ninja: error: Stat(...): Filename longer than 260 characters`，或 `manifest 'build.ninja' still dirty after 100 tries`）。已排除或绕过的坑，以及未验证的方向：

- `ALL_PROXY` 只对 curl 生效，**Java 不认**：wrapper 下载 Gradle、Maven 下载依赖都要显式传 `-Dhttps.proxyHost=127.0.0.1 -Dhttps.proxyPort=10808`。
- 必须用 wrapper 钉的 Gradle 9.3.1：RN/Expo 的 Gradle 插件用 Kotlin 2.1.20 编译，9.5+ 内置 Kotlin 2.3，元数据不兼容。
- scoop 管理的 `GRADLE_USER_HOME` 缓存了其他版本的 Kotlin DSL 构件，会让 9.3.1 编译任何带 `plugins {}` 的 `settings.gradle.kts` 报 `Unresolved reference 'plugins'`。要改用全新的独立目录（`D:\2\wbexec\.state\edgeever-android-signing\gradle-home`，已预置 9.3.1 发行包）。
- Bun 默认的隔离布局（`node_modules\.bun\<包>@<版本>+<哈希>\...`）同样撞路径长度：要 `bun install --frozen-lockfile --linker hoisted`，并删除过期的 `apps/mobile/android/build/generated/autolinking/autolinking.json`。
- 未验证的下一步：系统已开启长路径（`LongPathsEnabled=1`），SDK 里的 CMake 3.31.6 自带支持长路径的 ninja 1.12.1；用 Gradle init 脚本对所有 Android 工程设置 `externalNativeBuild.cmake.version = "3.31.6"` 理论上可以绕过。
- 本机脚本（`build-apk.sh`、`gradle.sh`、`gradle-env.sh`）留在签名目录备查，但产不出 APK。

## 5. 验证

已完成：

- `bun run typecheck`、`bun run typecheck:mobile` 通过；相关单测通过（`instance-access.test.ts`、`mobile-attachments.test.mjs`、`packages/client/src/index.test.mjs` 等）。
- 端到端：`bun D:/2/wbexec/.state/edgeever-e2e-share-gateway.ts` 用 Bun 加载本仓库的真实 client/transport/session 源码，按 App 的请求形态对线上网关跑登录 → 会话 → 列表 → 资源 → 登出，并含两组对照（无分享码被 403；只有分享码 + Bearer 仍未认证），全部通过。
- 安装包静态校验（2026-12-19，v2.67.0 arm64，云端构建）：签名者是个人 keystore；包名 `org.edgeever.mobile`、versionCode 309；Hermes bundle 中含 `X-Share-Code`、`edgeever_session` 等改动；清单中 `expo.modules.updates.ENABLED=false`。

未完成：

- 真机安装后登录（粘贴完整分享链接）、笔记列表/详情、图片与附件显示下载、上传保存、视频播放、重启 App 后会话恢复。
- 按上游约定，Android 调测只用 USB 真机 + `adb`，不用模拟器。

## 6. 其他

- App 内「分享笔记」生成的 `/share/<token>` 链接不含分享码，网关后对外访问仍会被 403（有意不把分享码带出去）。
- 分享码变更（例如换了沙箱）后，在 App 里退出登录再用新分享链接登录即可。
- 跟进上游：`git fetch origin` 后合并上游 `main`，推送到 `github` 远程会自动触发构建；核对 `.github/workflows/` 里是否新增了需要禁用的工作流。
- 仓库是公开的：每次推送前把待推送的差异过一遍 `python -I D:/2/wbexec/.state/scan-fork-secrets.py`（用法见脚本开头，它会读本机的 `edgeever-aff.md` / `edgeever-aff.env` / `signing.env`，只报告命中的变量名），确认没有沙箱域名、分享码或密码。
- 许可：上游 AGPL-3.0，fork 需保持开源义务。上游 `TRADEMARK.md` 另行约束品牌：个人自用可以保留 EdgeEver 名称、图标和 `org.edgeever.mobile` 包名，但**不要把这个包公开发布或分发给别人**；若要公开分发修改版客户端，必须先改名、换图标、换包名。
