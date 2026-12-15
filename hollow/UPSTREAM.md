# 风铃小镇 · 本地试玩

[上游 Harness Hollow](https://github.com/KrasimirKralev/harvest-hollow/tree/9b23e1a1fe2b19e117a3005efce21417052ded97) 固定在 `9b23e1a1fe2b19e117a3005efce21417052ded97`。下载源码 ZIP 的 SHA-256 为 `E7B3806828128AEA4BF62FCBA254D7BA9FBBCBC74DF05DC0FE807E48940BA00C`。

保留上游 public、server、shared、test、tools、包清单和锁、.nvmrc、README、PRIVACY 及 [MIT 许可](LICENSE)。版权归原作者 Krasimir Kralev。上游 README 和 PRIVACY 说明的是原项目。改版的本地玩法、数据和启动方式见本页及游戏首页的「存档说明」。未导入发布流水线、线上配置或玩家数据。

模型源包见 [模型与作者](public/assets/models/CREDITS.md)，音乐作者与许可见 [音乐清单](public/assets/audio/music/CREDITS.md)，上述素材包采用 CC0。保留字体许可 [Baloo 2](public/assets/fonts/OFL-Baloo2.txt)、[Fredoka](public/assets/fonts/OFL-Fredoka.txt)、[Nunito](public/assets/fonts/OFL-Nunito.txt)。汉字使用浏览器所在设备的字体。

## 本机运行

独立工程使用 Node 24 和 npm，推荐 Linux。Windows 在这个环境里不能可靠地同步目录，采用 WSL Ubuntu。先在本目录独立安装依赖。以下命令从仓库根目录的 PowerShell 执行，适用于本次已准备好的运行环境。Node 的两个二进制文件分别用于安装依赖、运行 Linux 服务，都不需要替换系统默认版本。

```powershell
Set-Location E:\project-funny\my-world\hollow
$node24 = Get-Command node -All | Where-Object { $_.Version.Major -eq 24 } | Select-Object -First 1
& $node24.Source 'C:\nvm4w\nodejs\node_modules\npm\bin\npm-cli.js' ci --ignore-scripts --no-audit --no-fund
$linuxNode = '/mnt/e/Codex/tmp/my-world-hollow-9b23e1a1/node-linux/package/bin/node'
wsl -d Ubuntu --exec env NODE_ENV=production HH_HOST=127.0.0.1 PORT=4338 HH_MODE=multi HH_SLOTS=1 HH_TZ=Asia/Shanghai HH_HELPER=off HH_TELEMETRY=off HH_STARS_URL=off HH_DATA_DIR=/mnt/e/project-funny/my-world/hollow/data $linuxNode server/index.js
```

打开 [本机试玩](http://127.0.0.1:4338/)。已启动时不必再次执行。前台运行的进程用 Ctrl+C 正常停止。重启请保持地址和数据目录不变。在其他 Linux 开发环境，安装 Node 24 后可在本目录执行 `npm ci --ignore-scripts`、`NODE_ENV=production node server/index.js`，默认回环地址和单人多世界配置见 server/config.js。避免把本地实例暴露给公网。

游戏数据、动作日志、快照和备份在本目录忽略的 data/ 下。个人链接属于持有者凭证，保存在浏览器和用户自己的私人备份中。复制链接可在同一本机地址的其他浏览器继续。请勿把链接、运行目录、备份或浏览器资料发到仓库。保留原版 4337 以及早期原型 4317，三套存档互相独立。回退前先停改版服务，保存整个数据目录，使用兼容版本读取已验证的副本。不要用原版直接打开改版数据。

## 改造边界

- 原作 Three.js、WebSocket、农场规则、交易、原镜头和工具保留。新街道和三间可走的室内由 public/js/render/life-view.js、life-scenery.js 布置，路线与障碍由 shared/rules/life/map.js 共享。点门、点人或点地面都可接手。工具在「田园 → 农具」，原集市在「田园 → 手册 → 集市」。
- public/js/ui/panels/life.js 负责手册、近况、互动与物件来源。默认画面不展示等级任务。可以空手串门，也可以把面包铺的试吃带给小满，回家在桌上看到明信片。角色选择在创建时生效，选择「手册 → 保存个人链接」即可备份。
- shared/rules/life/ 记录路线、控制权和生活记忆。以东八区的半小时为日程单位。手动抵达后约 30 秒交回，下一次自主出行要等生活时段。关页后服务端继续安排，休眠或停服时下次按时间补算。最近两天可回看，保留明信片和最近的纪念物来历。服务端无需模型。重新连接以前无法开局或发生活操作。
- 独立单人存档禁用邀请与闲置过期。恢复入口先核对密钥再更新设备身份。客户端不预测或重发未确认的生活操作。农场的离线短队列沿用原协议。没有迁移旧原型和上游存档。
- public/js/i18n/zh-CN 存放简体中文词条和内容，public/css/town.css 叠加原有面板与移动端样式。原工程保留未接入本地版的多人和外部助手代码，启动入口关闭相关服务。

## 隔离回归

从 hollow/ 运行 `node --test "test/life*.test.js"`。文件权限与崩溃恢复需要支持 POSIX 语义的 Linux 文件系统。浏览器脚本使用本目录的 puppeteer-core 和本机 Chrome。使用可丢弃的全新目录、回环测试端口和开发时钟，不能指向试玩数据。测试会新建角色并向前拨动测试存档的时间。

```sh
HH_DEV=1 HH_DATA_DIR="$PWD/data-qa" PORT=4342 HH_CREATE_PER_HOUR=40 node server/index.js
```

在另一终端设置 CHROME 为浏览器可执行文件，按需执行 `node tools/e2e-life.mjs 390 play`、`node tools/e2e-life.mjs 360 restore`、`node tools/e2e-life.mjs 390 silent`。play 支持 1440、390、360、844 四个视口，restore 验证密钥与跨浏览器续玩，silent 验证首次零操作关页再来。TOWN_QA 可以指定 4340 至 4359 之间的本机测试地址，截图放在仓库内的 .tmp/hhqa/。
