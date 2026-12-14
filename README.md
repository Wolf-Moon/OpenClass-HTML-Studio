# OpenClass HTML Studio

独立的 Windows 网页可视化编辑器。可以调整本地网页、网页 ZIP，以及 OpenClass 课件和组件中的 HTML。无需安装 OpenClass Studio 或连接课堂服务器。

## 教师第一次使用

1. 在项目的 **Releases（发行版）** 页下载以 `-win-x64.zip` 结尾的压缩包，完整解压后双击 `OpenClass HTML Studio.exe`。
2. 打开本地 HTML、网页 ZIP、`.ocproj` 或 `.occomp`。对联网组件可分别查看教师端和学生端页面。
3. 在“页面操作”中进入目标画面，再切到“选取元素”。双击文字修改内容或样式，双击图片替换当前图片。
4. 另存后重新打开验证。组件包和课件工程保留原格式。对依赖真实课堂数据的组件，请再用 OpenClass 放映验证。详见 [使用说明](GUIDE.md)。

## 0.4.0

支持按位置单独替换共用图片，也可选择替换共用原图。修改独立全景网页的图片热点大小时，图片、遮罩与点击区域同步缩放。动态生成的复杂网页、跨域内容和 WebGL 内部绘制内容仍有编辑限制，建议保留原件。

## 从源码运行

使用 Windows x64、Node.js 22.16.0 和 npm。首次安装需要网络下载依赖和 Electron。

```sh
npm ci
npm run build
npm start
```

运行 `npm run package:win` 生成便携包，文件在 `outputs` 目录。依赖许可见发行包内的 LICENSE、LICENSES.chromium.html 和 THIRD-PARTY-NOTICES.txt。

## 反馈与授权

通过 Issues 报告可复现的问题，请写明系统、软件版本、操作步骤、预期与实际结果。使用讨论区分享教学经验和功能建议。请勿公开学生信息、含个人资料的课件、课堂凭据、API 密钥或证书私钥。维护时间有限，暂不接收代码合并请求，不承诺答复期限或更新周期。

© 2026 Tuckson_Moon。源码公开，非商业教学与个人非商业使用免费。允许保留署名、许可和修改说明后进行非商业修改、分享。暂不开放商业授权。第三方依赖适用各自许可。详见 [非商业使用许可](LICENSE.md)。

