# 手机端（Android）

这个目录有两样东西：

| 文件 | 是什么 |
|---|---|
| `app/src/`、`build.gradle` | 月痕 Android 壳的源码（WebView + 定位/同步/朗读服务） |
| `Norma-Phone.apk` | 已经打好的体验包（0.3 MB，仅演示用） |

## 重要：APK 是绑定演示站的

`MainActivity.java`、`SyncService.java`、`LocationService.java`、`SpeechBridge.java`
里各有一行：

```java
private static final String BASE = "https://norma.fanyiwww.com";
```

所以仓库里的 APK **只能连作者的演示站**。用自己部署的服务器时：

1. 把上面 4 个文件里的 `BASE`（`MainActivity` 里叫 `HOME`）改成你的域名；
2. 用 Android Studio 打开本目录重新 Build（compileSdk 34、JDK 17、minSdk 26）；
3. 或者不走 APK，直接用手机浏览器打开你的站点 → “添加到主屏幕”（PWA，功能一样）。

## APK 安装

1. 把 `Norma-Phone.apk` 传到手机；
2. 允许“未知来源”安装；
3. 安装后打开，会加载演示站，登录你自己的账号即可。

> 这个 APK 用 debug 签名，只适合体验，不适合上架应用商店。
