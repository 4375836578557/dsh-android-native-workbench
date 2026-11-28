# 故障排查（安卓原生应用工作台）

安装完打不开、项目列表空、步骤不走、出包报错，先按下面的顺序走一遍。90% 的问题在前三步解决。

## 0. 装不上 / 安装卡住

在「插件 → 添加插件」输入 `github:4375836578557/dsh-android-native-workbench` 后，如果一直转圈或报 `git ls-remote failed`：

| 原因 | 解决 |
| --- | --- |
| `github.com` 连不上（公司网络、地区网络限制） | 用下面第 2 种安装方式 |
| 网速慢 | 工具链仓库约 50 MB 压缩包，第一次安装要几分钟，别中途关窗口 |
| 本机没装 Git | 安装 Git for Windows 后重试；或用本地目录安装 |

**GitHub 不通时的安装方式**（不需要 git 联网）：

1. 在能上网的机器打开仓库页面 → `Code` → `Download ZIP`，或让能访问 GitHub 的人下载后发给你。
2. 解压到任意目录，例如 `D:\dsh-plugins\dsh-android-native-workbench`。
3. DSH「插件 → 添加插件」里**直接输入这个绝对路径**（DSH 支持本地目录安装），例：

   ```
   D:\dsh-plugins\dsh-android-native-workbench
   ```

4. 工具链插件同样处理，安装后同样启用。

本地目录安装是 DSH 原生支持的，适合内网/无 GitHub 的环境；以后更新就重新下载解压覆盖，再在插件页点「重试」。

## 0.1 一条命令拿到诊断结果

工作台自带诊断接口。在浏览器地址栏打开你的 DSH 地址并加上这个路径：

```
http://127.0.0.1:2503/x-android-native-workbench/doctor
```

（端口换成你自己的 DSH 实际地址。）返回一段 JSON，重点看 `checks` 里 `ok: false` 的项和 `summary`。把这段 JSON 直接贴给 AI，它就知道该修哪里。

正常结果长这样：

```json
{ "ok": true, "workspace": "D:\\work", "summary": "工作台诊断通过：工作区已绑定、可写，数据目录正常。" }
```

## 1. 侧边栏里没有「安卓原生应用工作台」

| 原因 | 解决 |
| --- | --- |
| 插件装了但没启用 | 设置 → 插件 → 找到「安卓原生应用工作台」→ 启用 |
| 客户端还跑着旧资源 | 按 `Ctrl+F5` 强制刷新；不行就完全退出 DSH 再打开 |
| 安装后 profile 需要重启 | 首次安装完，退出 DSH 重新打开一次最稳 |

## 2. 打开工作台是空白，或提示「无法连接工作台服务」

说明宿主插件没加载（接口 404/500）。

1. 打开插件页，对该插件点「重试」；或先禁用再启用。
2. 完全退出 DSH（不是关窗口，是退出进程）再打开。
3. 仍然不行就看诊断接口：能返回 JSON 说明宿主正常，问题在浏览器资源（强刷）；也 404 说明宿主没起来（重启 DSH）。

## 3. 工作台里没有项目 / 新建后列表空 / 项目跑到别的目录

这是**工作区没对上**，也是跨机器安装最常见的问题。工作台的绑定顺序是：

1. 环境变量 `DSH_ANDROID_NATIVE_WORKSPACE`
2. 作者机器上的 `D:\新建文件夹`（存在时）
3. DSH 宿主的工作目录

然后它会在 DSH 已有的工作区列表里找路径相同的那个。如果三者都不是你想用的目录：

```powershell
# 关掉 DSH，设置目标工作区，再启动
setx DSH_ANDROID_NATIVE_WORKSPACE "D:\android-work"
```

或者在 DSH 侧边栏打开目标工作区，再从工作台进入——界面顶部会显示「工作区 · <路径>」，确认这里是你想要的目录。项目资料实际在：

```
<工作区>\.android-native-workbench\projects\<项目id>\
```

旧版本留下的项目在 `D:\新建文件夹\.android-native-workbench\projects`；换工作区不会自动搬，需要的话手动复制过去。

## 4. 步骤 3–7 一直停着 / 模型说找不到工具

工作台**只负责界面、进度和调度**，真正的 aapt/javac/dx/签名由「安卓 Java 工具链」插件提供。

1. 安装并启用 [安卓 Java 工具链](https://github.com/4375836578557/dsh-android-java-toolchain)。
2. 让模型执行一次自检：对 AI 说「检查安卓工具链」——它会调用 `android_toolchain_status` 并报出缺哪个工具。
3. 如果工具链自检不通过，按工具链仓库的 `docs/TROUBLESHOOTING.md` 处理。

## 5. 出包报错对照

| 报错 | 原因 | 解决 |
| --- | --- | --- |
| `插件缺少 aapt.exe` / `找不到 javac` | 工具链插件文件不全（杀毒隔离、下载不完整） | 重新安装工具链插件；把 `tools` 目录加入杀毒白名单 |
| `aapt 失败（退出码 1）` + 中文乱码 | 工作区路径含中文/特殊字符，aapt 兼容性差 | 工作区换成纯英文路径，如 `D:\android-work` |
| `zipalign 验证失败` | 先对齐后签名，签名条目破坏了对齐 | 顺序必须是 签名 → 对齐（工作台默认就是这样） |
| `jarsigner 签名后验证失败` | keystore 密码不对或 APK 已被破坏 | 删掉 `keystore/androiddebugkey.jks` 重新生成 |
| APK 装到手机提示「应用未安装」/「已安装」 | 版本号没变，或 v1 签名在新系统上受限 | 工作台每轮会自动 +1 版本号；v1 签名在 Android 11+ 可能被拒，见工具链文档 |
| `dx` 报 `no classfiles specified` | 上一步 javac 没产出 `.class` | 先看 javac 的报错，修完 Java 再打包 |

## 6. 界面文字是旧的 / 版本号没变

- 客户端有缓存：`Ctrl+F5` 或重启 DSH。
- 「版本递增」是设计行为：每轮构建前 `versionCode` +1、`versionName` 末位 +1，所以每次都是新版本，覆盖安装不会显示「已安装」。

## 7. 系统支持范围

- **只支持 Windows x64**。ARM Windows、32 位 Windows 不能出包（界面能打开）。
- 不依赖 Gradle、Android SDK、模拟器，也不需要本机 JDK（JDK 由工具链插件内置）。
- 需要网络时模型用 `needsInternet=true` 生成后台线程模板，不会阻塞界面。

## 8. 还是不行

把下面三样发给 AI，它基本能定位：

1. `/x-android-native-workbench/doctor` 的 JSON
2. 出错那一步的完整报错文字
3. 你的工作区路径 + 是否装了「安卓 Java 工具链」
