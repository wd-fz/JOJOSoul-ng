# 开发指南

```bash
git clone https://github.com/wd-fz/JOJOSoul-ng.git
cd JOJOSoul-ng
```

## 星蚀对决

无需前端构建工具。使用 Python 3.12+ 在仓库根目录运行 `python -m http.server 3000`，浏览器打开 [Web 入口](http://localhost:3000/web/index.html)。调试静态页面时请通过 HTTP 访问，浏览器通常会限制从本地文件导入 ES 模块。

| 文件 | 职责 |
| --- | --- |
| `web/index.html`、`web/arena/style.css` | 3D 场地画布、血条、对战菜单与触屏按钮 |
| `web/arena/app.mjs` | 对局流程、选角、擂台挑战、战绩与暂停 |
| `web/arena/controls.mjs`、`sound.mjs` | 两套按键、多点触摸、合成音效 |
| `web/arena/combat.mjs` | 60 Hz 固定步长的动作、位移、碰撞、格挡和电脑决策 |
| `web/arena/fighter.mjs` | 五套斗士网格、关节、布条、逆向运动学与着色器 |
| `web/arena/stage.mjs`、`view.mjs` | 场地、材质、粒子、镜头和 WebGL 渲染 |
| `web/arena/three.mjs` | npm 包 three@0.160.1 中的 build/three.module.min.js，原样更名 |

用 `createMatch({ mode, difficulty, styles, seed })` 创建独立战局，向 `step(match, [p1, p2], seconds)` 传入本帧输入和秒数。按键取布尔值，移动轴 x 向右、z 朝镜头，范围均为 −1 到 1。每次推进后消费 `match.events`。规则与 WebGL 独立，固定种子和相同的逐帧指令可以复现一局。擂台挑战由四场 CPU 对战组成。偏好与最高战绩使用 `jojosoul.arena.v1`，不会写入远征存档。

## 星蚀远征

| 文件 | 职责 |
| --- | --- |
| `web/expedition.html` | 战场、指令栏、弹窗和内联像素图标 |
| `web/expedition/combat.mjs` | 敌人、元素、技能、遗物、预告和回合结算 |
| `web/expedition/game.mjs` | 选区、连战、装备、成长、胜负、成就与存档校验 |
| `web/expedition/journal.mjs` | 图鉴故事、悬赏条件和本场已用招式统计 |
| `web/expedition/app.mjs` | 渲染、交互、特效、音效和浏览器存储 |
| `web/expedition/style.css` | 响应式布局与精灵图定位 |
| `web/expedition/art/` | WebP 场景、角色、技能与装备图标和本地字体 |
| `expedition.py` | 将页面、脚本、样式、素材及字体许可证嵌入一个 HTML |

规则模块与 DOM 无关。用 `newGame(mode, name)` 建档，`travel(state, stage)` 进入区域。战前可调用 `equip(state, stage)` 更换该地区掉落的遗物。使用 `buy` 和 `learn` 购买装备、升级技能。

`act(state, "cast", id)` 施法，`act(state, "attack", id)` 发动元素攻击并结算该回合。敌人出招由 `intent` 预告，`preview` 计算伤害。招式在攻击前锁定，首领血线跨阶段后，下次行动才按新阶段计算。胜负结算写入 `state.result`，再次进入区域或开始无尽挑战前不会重复发奖。

主线王座编号固定为 `FINAL`，群岛从 `HARBOR` 排到 `DRAGON`。普通战斗中 `trackAction` 只在动作成功后更新计数，`finish` 在升级前检查悬赏。纯氧结局、无尽和深海连战不计算悬赏。索引写入存档的任务和成就应追加在列表末尾。

`sail(state, tier)` 开始四站连战，`advance(state, choice)` 在途中结算时选择补给并进入下一站。已通过的站点回合数记录在 `voyage.turns`，当前站使用 `battle.turn`。只有末站结算航线奖励和最少回合纪录。航线敌人上限由难度、站点、航线档位和补给共同决定，读档时会重算校验。

远征存档使用 `jojosoul.expedition.v2`，音效偏好单独保存。`readSave` 为已有十二地区存档补齐四个海域和手册字段，已开打的旧战斗保留进度并跳过本场悬赏。迁移后由 `validSave` 和 `validBattle` 校验状态。区域、技能和元素的编号用于存档和图像定位，重新排序时需要考虑旧档兼容性。旧抽卡版的 `jojosoul.expedition.v1` 不会被读取或覆盖。

## 验证与离线打包

使用 Node.js 22 或更高版本运行规则和完整通关测试。

```bash
node --check web/arena/app.mjs
node --check web/expedition/app.mjs
node --test tests/*.test.mjs
python expedition.py
python expedition.py --rpg
```

离线导出器从 HTML 里的单一 CSS 与模块入口开始，内嵌样式表带引号的相对 `url()` 资源。它递归处理同目录的 `./文件名.mjs` 静态导入和再导出，在 import map 中每个模块只存一份。请避免循环依赖和动态导入。导出文件可通过 `python expedition.py <输出路径>` 指定。

提交前打开 `dist/expedition.html`，在断网状态测试选角、双人对战、键盘和触屏、暂停重开、结算及擂台晋级。再打开 `dist/rpg.html`，确认能施法、攻击、切换区域和刷新续玩。请检查手机竖屏、横屏和桌面布局，以及按键、购物、遗物、重试和结局。

## Python 启动器与经典模式

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python JOJOSoul-ng.py
```

Windows PowerShell 用 `.venv\Scripts\Activate.ps1` 激活。图形入口需要 Tk 和可用的桌面环境。使用 `--arena` 或 `--expedition` 启动 3D 格斗，使用 `--rpg` 启动回合制远征，使用 `--terminal` 直接进入经典终端模式。

`web/classic.html` 沿用原 Web Worker 和 Pyodide，仍会从网站根目录读取 `JOJOSoul-ng.py` 和 `display_manager.py`。保持远征桌面导出逻辑按需导入，以便经典 Web 版可以独立运行。

```bash
python -m pytest tests/ -v
flake8 JOJOSoul-ng.py expedition.py tests/ --extend-ignore=E402
black --check .
pyinstaller JOJOSoul.spec
```

没有图形环境时可以设置 `CI=true` 跳过真实 GUI 用例。打包请使用仓库里的 spec 文件，它会把两个页面、模块和素材带进可执行文件。桌面启动器写入数据目录下的 `arena.html` 并沿用 `expedition.html` 给远征存档。桌面版和手动导出的文件名不同，以免影响已有的本地进度。

## 贡献

从 `master` 建立功能分支，完成修改和测试后提交 Pull Request。桌面发行记录和标签说明见 [RELEASE.md](RELEASE.md)。
