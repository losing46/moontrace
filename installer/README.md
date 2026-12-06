# installer（可选）

这是「把月痕装成云端 Agent」的分发安装器源码：

```
install.cmd / install.mjs     登录云端账号、换设备令牌、写配置
start.cmd / start.mjs         启动 agent（redirect 到云端）
stop.cmd                      停止 node/python
diagnose.cmd / diagnose.mjs   诊断
board-login.cmd               公文通专用 Edge
shortcut.ps1                  桌面/开机启动快捷方式
```

## 注意

- 它默认指向作者的演示云端（`https://norma.fanyiwww.com`），**你需要改成自己的域名**；
- 安装包里的 `runtime\node`、`runtime\python` 是打包时塞进去的，本仓库不包含；
- 普通评委直接用仓库根目录的 `启动\0/1` 即可，不需要这个安装器；
- 想做“给朋友装”的完整包，参考 `install.mjs` 的目录约定自行打包。

相关文档：[../docs/03-云端部署.md](../docs/03-云端部署.md)
