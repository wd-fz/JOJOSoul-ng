# 开发指南

```bash
git clone https://github.com/wd-fz/JOJOSoul-ng.git
cd JOJOSoul-ng
```

## 星蚀远征

无需前端构建工具。使用 Python 3.12+ 在仓库根目录运行 `python -m http.server 3000`，浏览器打开 [Web 入口](http://localhost:3000/web/index.html)。调试静态页面时请通过 HTTP 访问，浏览器通常会限制从本地文件导入 ES 模块。

| 文件 | 职责 |
| --- | --- |
| `web/index.html` | 战场、手牌和弹窗的页面结构，内联像素图标 |
| `web/expedition/game.mjs` | 卡牌、敌人、洗牌、战斗结算和存档校验，不依赖 DOM |
| `web/expedition/app.mjs` | 渲染、交互、特效、音效和浏览器存储 |
| `web/expedition/style.css` | 响应式布局与精灵图定位 |
| `web/expedition/art/` | WebP 场景、角色、卡面和本地字体 |
| `expedition.py` | 将页面、脚本、样式、素材及字体许可证嵌入一个 HTML |

`newGame(seed)` 能复现相同的洗牌与奖励序列。战斗阶段用 `play(state, index)` 出牌，`endTurn(state)` 结算。战后调用 `choose(state, cardId)`，失败时调用 `retry(state)`。动作函数原地修改状态，非法操作返回 `false`。卡牌在数组中的下标同时是存档和插图 ID，调整顺序时需要一起考虑旧档迁移。

远征的自动存档键为 `jojosoul.expedition.v1`，音效开关单独保存。读取前由 `validSave` 校验阶段、数值和所有牌堆。修改规则后用 Node.js 22 或更高版本运行测试。

```bash
node --check web/expedition/app.mjs
node --test tests/expedition.test.mjs
python expedition.py
```

离线导出器读取 HTML 里的单一 CSS 和模块入口，将样式表内带引号的相对 `url()` 与应用的 `./game.mjs` 导入内嵌。新增模块或其他资源加载方式时，需同步更新导出器和离线验证。导出文件可通过 `python expedition.py <输出路径>` 指定。

提交前打开 `dist/expedition.html`，确认断网时能出牌、结束回合、刷新续玩。也请检查手机竖屏、横屏和桌面布局，以及按键、战利品、重试和通关。

## Python 启动器与经典模式

```bash
python -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python JOJOSoul-ng.py
```

Windows PowerShell 用 `.venv\Scripts\Activate.ps1` 激活。图形入口需要 Tk 和可用的桌面环境。使用 `--expedition` 直接启动离线远征，使用 `--terminal` 直接进入经典终端模式。

`web/classic.html` 沿用原 Web Worker 和 Pyodide，仍会从网站根目录读取 `JOJOSoul-ng.py` 和 `display_manager.py`。保持远征桌面导出逻辑按需导入，以便经典 Web 版可以独立运行。

```bash
python -m pytest tests/ -v
flake8 JOJOSoul-ng.py expedition.py tests/ --extend-ignore=E402
black --check .
pyinstaller JOJOSoul.spec
```

没有图形环境时可以设置 `CI=true` 跳过真实 GUI 用例。打包请使用仓库里的 spec 文件，它会把远征页面及素材带进可执行文件。生成的桌面程序在原游戏数据目录写入独立的 `expedition.html`，交给系统默认浏览器打开。

## 贡献

从 `master` 建立功能分支，完成修改和测试后提交 Pull Request。桌面发行记录和标签说明见 [RELEASE.md](RELEASE.md)。
