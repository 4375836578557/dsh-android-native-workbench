# 安卓原生应用工作台（DeepSeek Harness 插件）

给 DeepSeek Harness（DSH）用的安卓原生应用工作台：左侧管理应用项目，中间是安卓虚拟机预览，右侧是七步原生构建卡片流。模型用同作者的 [安卓 Java 工具链](https://github.com/4375836578557/dsh-android-java-toolchain) 完成 `aapt → javac → dx → 打包 → 签名 → 对齐`，工作台只按真实文件检查进度。

## 安装

在 DSH 的「插件 → 添加插件」里输入：

```
github:4375836578557/dsh-android-native-workbench
```

启用后，从侧边栏左下的「安卓原生应用工作台」打开。**建议同时安装「安卓 Java 工具链」**，否则步骤 3–7 的构建命令没有执行者。

> `github.com` 连不上时（公司网络/地区限制）：下载仓库 ZIP 解压到本地，在「添加插件」里直接输入该目录的绝对路径即可，不需要 git 联网。

## 它做什么

- **项目管理**：新建 / 重命名 / 删除应用，项目资料存在当前 DSH 工作区的 `.android-native-workbench/projects/<id>/`。
- **虚拟机预览**：读取项目里的 `preview.html` 或 `preview.json` 复刻真实界面，可切换页面、横竖屏、真实截图核对；没有界面数据时明确显示“还未生成”，不伪造内容。
- **七步构建卡片流**：应用信息 → 项目骨架 → aapt 资源编译 → Java 编辑器 → aidl → javac + dx → 打包签名对齐。每步按项目目录里的真实产物打钩，完成一步自动发下一条指令。
- **版本递增**：每轮构建前把 `versionCode` 加 1、`versionName` 末位加 1，新 APK 安装时作为升级包，不会显示“已安装”而拒绝覆盖。
- **回收站**：删除的项目保留 7 天，可恢复或彻底删除。

## 工作区

插件不注册、不改名任何工作区。绑定顺序：`DSH_ANDROID_NATIVE_WORKSPACE` 环境变量 → 作者机器上的 `D:\新建文件夹`（存在时）→ DSH 宿主的工作目录；然后匹配 DSH 已有工作区列表里的同一路径。找不到时会提示先在侧边栏打开一个工作区。

## 遇到问题

**先看自检接口**：在浏览器打开 `http://你的DSH地址/x-android-native-workbench/doctor`，返回 JSON 里的 `checks` 会指出工作区没绑定、目录不存在、不可写等具体原因。

| 症状 | 先做什么 |
| --- | --- |
| 侧边栏没有入口 | 设置 → 插件 → 启用；`Ctrl+F5` 强刷；不行就重启 DSH |
| 打开是空白 / 无法连接服务 | 插件页「重试」→ 重启 DSH |
| 没有项目 / 项目在别的目录 | 打开诊断接口看 `workspace`；在侧边栏打开目标工作区，或设 `DSH_ANDROID_NATIVE_WORKSPACE` |
| 步骤 3–7 不走 / 找不到工具 | 没装「安卓 Java 工具链」，装上并让模型「检查安卓工具链」 |
| 出包报错 | 对照 [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md) 的报错表 |

完整排查步骤：[docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md)

## 边界

- 只支持 Windows（依赖工具链插件里的 Windows x64 二进制）。
- 工作台自己不跑 Gradle、模拟器或常驻服务；进度来自文件扫描。
- 虚拟机是界面模拟，不执行真实 APK。
- 本地调试签名（`keystore/androiddebugkey.jks`，别名 `androiddebugkey`）只适合本地安装测试，不能上架。

## 许可

MIT，见 `LICENSE`。
