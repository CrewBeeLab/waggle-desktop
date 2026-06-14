# Waggle Desktop 构建与安装实现方案

本文档只围绕两个对象设计流程：**构建** 和 **安装**。

```text
工程源码
  -> build
  -> installer / unpacked app
  -> install
  -> installed app
```

## 1. 对象关系

- 工程源码：React / Electron / TypeScript 源文件，是构建输入。
- 构建脚本：`scripts/desktop-build.ps1`，把源码产出为桌面制品。
- 安装包：`waggle-desktop-*.exe` / `waggle-desktop-development-*.exe`，是真正的 Windows 安装边界。
- `win-unpacked/`：同次构建生成的已解包应用目录，是安装包的内容来源，也可用于 development fallback。
- 安装脚本：`scripts/desktop-install.ps1`，选择安装包并执行安装；可附带启动检查，但安装仍由 installer 完成。Development 默认不自动启动未签名 EXE，避免 Windows Smart App Control 拦截本地迭代。
- 构建安装脚本：`scripts/desktop-build-install.ps1`，顺序执行 build 和 install，方便迭代中快速闭环。

## 2. 核心入口

默认入口使用 development channel，适合日常迭代：

```bash
npm run desktop:build
npm run desktop:install
npm run desktop:build-install
```

显式 channel 入口：

| 动作 | Development | Release |
| --- | --- | --- |
| 构建 | `npm run desktop:build:development` | `npm run desktop:build:release` |
| 安装 | `npm run desktop:install:development` | `npm run desktop:install:release` |
| 构建并安装 | `npm run desktop:build-install:development` | `npm run desktop:build-install:release` |
| 输出目录 | `release/local/development/` | `release/local/release/` |

底层脚本等价命令：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/desktop-build.ps1 -Channel development -Platform win
powershell -ExecutionPolicy Bypass -File scripts/desktop-install.ps1 -Channel development
powershell -ExecutionPolicy Bypass -File scripts/desktop-build-install.ps1 -Channel development -Platform win -NoLaunchCheck
```

## 3. Channel 差异

| 维度 | Development | Release |
| --- | --- | --- |
| appId | `ai.waggle.desktop.development` | `ai.waggle.desktop` |
| productName | `Waggle Desktop Development` | `Waggle Desktop` |
| 默认构建检查 | `npm run build` | `npm run ci` |
| 构建参数 | `-WithChecks` 可强制完整检查 | `-SkipChecks` 可跳过完整检查 |
| 安装 fallback | installer 被本机策略拦截时可复制 `release/local/development/win-unpacked` | 不 fallback，installer 失败即发布阻塞 |
| 默认启动检查 | 关闭；未签名本地 EXE 可能被 Smart App Control 拦截 | 开启；release 安装必须验证可启动 |

## 4. 制品关系

Windows development 构建会产生：

```text
release/local/development/
  waggle-desktop-development-<version>-win-x64.exe
  win-unpacked/
    Waggle Desktop Development.exe
```

`win-unpacked/` 是已解包的 packaged app；`.exe` installer 使用这些内容完成标准安装。正常交付和安装应使用 `.exe`；development 下保留 `win-unpacked/` 是为了快速排查和受限主机 fallback。

## 5. 参数参考

### `scripts/desktop-build.ps1`

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `-Channel` | `development` | `development` / `release` |
| `-Platform` | `current` | `current` / `win` / `mac` / `linux` |
| `-WithChecks` | false | 构建前运行 `npm run ci` |
| `-SkipChecks` | false | release 构建跳过 `npm run ci`，只运行 `npm run build` |

### `scripts/desktop-install.ps1`

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `-Channel` | `development` | `development` / `release` |
| `-InstallerPath` | 当前 channel 最新 Windows installer | 显式指定安装包 |
| `-InstallDir` | 当前 channel 默认用户安装目录 | 显式指定安装目录 |
| `-LaunchCheck` | false | 安装后启动应用，等待 8 秒并关闭 |
| `-StartAfterInstall` | false | 安装后启动应用但不关闭 |
| `-NoUnpackedFallback` | false | development 下禁用 `win-unpacked` fallback |

### `scripts/desktop-build-install.ps1`

| 参数 | 默认值 | 说明 |
| --- | --- | --- |
| `-Channel` | `development` | `development` / `release` |
| `-Platform` | `win` | `current` / `win` / `mac` / `linux` |
| `-InstallDir` | OS temp 下的 channel 安装目录 | 显式指定安装目录 |
| `-WithChecks` | false | 透传给构建脚本 |
| `-SkipChecks` | false | 透传给构建脚本 |
| `-NoLaunchCheck` | false | 安装后不做 8 秒启动检查；development build-install 默认也不启动未签名 EXE |

## 6. 推荐迭代步骤

日常开发：

```bash
npm run desktop:build-install
```

Development build/install 默认只验证构建和安装文件落地，不自动启动 `Waggle Desktop Development.exe`。在开启 Windows Smart App Control 的主机上，未签名本地 EXE 可能因无法确认发布者信誉而被系统阻止；这不是应用代码错误。若要做启动烟测，可在受信任/签名环境下显式运行：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/desktop-install.ps1 -Channel development -LaunchCheck
```

合并前：

```bash
npm run ci
npm run desktop:build-install
```

发布前：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/desktop-build-install.ps1 -Channel release -Platform win
```

## 7. 验收标准

构建/安装流程变更至少验证：

```text
npm run typecheck
npm test
npm run ci
npm run desktop:build-install
scripts/desktop-build.ps1 -Channel release -Platform win -SkipChecks
scripts/desktop-install.ps1 -Channel release -LaunchCheck
```

验收结果应证明：构建能产出 installer，安装能通过 installer 或 development fallback 完成，development 与 release 身份分离，制品聚合在 `release/local/<channel>/`。未签名 development EXE 的启动检查在 Smart App Control 主机上可被系统策略阻断，应记录为环境限制；release 启动检查仍是发布前要求。
