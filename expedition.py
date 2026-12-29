"""将 3D 格斗或回合制远征的 Web 入口和本地资源打包为离线 HTML。"""

import argparse
import base64
import json
import mimetypes
import re
from pathlib import Path
from tempfile import TemporaryDirectory


WEB = Path(__file__).resolve().parent / "web"
ENTRY = '<script type="module" src="{}"></script>'

# 本项目使用静态 ESM 声明，支持多行具名导入、直接导入和再导出。
MODULE_REF = re.compile(
    r"""(?P<clause>(?:^|(?<=;))[ \t]*
        (?:
            (?:import|export)\b\s*
            (?:[\w$]+\s*,?\s*)?
            (?:\{[^{};]*\}|\*(?:\s+as\s+[\w$]+)?)?
            \s*from
          | import\b
        )\s*)
        (?P<quote>["'])(?P<path>[^'"\r\n]*)(?P=quote)""",
    re.MULTILINE | re.VERBOSE,
)


def _data_url(media_type: str, data: bytes) -> str:
    encoded = base64.b64encode(data).decode("ascii")
    return f"data:{media_type};base64,{encoded}"


def _inline_asset(match: re.Match, root: Path) -> str:
    source = match[2]
    if source.startswith(("data:", "#")):
        return match[0]

    asset = (root / source).resolve()
    if not asset.is_relative_to(root):
        raise ValueError(f"资源路径超出游戏目录：{source}")
    media_type, _ = mimetypes.guess_type(asset.name)
    url = _data_url(
        media_type or "application/octet-stream", asset.read_bytes()
    )
    return f'url("{url}")'


def _module_scripts(assets: Path) -> str:
    """由入口追踪本地模块。每个文件仅在 import map 中存一份。"""
    modules = {}
    visiting = set()

    def visit(name: str):
        if name in modules:
            return
        if name in visiting:
            raise ValueError(f"循环模块引用：{name}")
        path = (assets / name).resolve()
        if path.parent != assets:
            raise ValueError(f"模块路径超出游戏目录：{name}")

        visiting.add(name)
        source = path.read_text(encoding="utf-8")
        source = MODULE_REF.sub(rewrite, source)
        modules[name] = _data_url("text/javascript", source.encode("utf-8"))
        visiting.remove(name)

    def rewrite(match: re.Match) -> str:
        ref = match["path"]
        if not re.fullmatch(r"\./[\w-]+(?:\.[\w-]+)*\.mjs", ref):
            raise ValueError(f"仅支持同目录的 ./文件名.mjs 模块：{ref}")
        name = ref[2:]
        visit(name)
        # data: 模块没有相对路径基址，使用 import map 中的裸模块名。
        return f'{match["clause"]}"{name}"'

    visit("app.mjs")
    entry = ENTRY.format(modules.pop("app.mjs"))
    if not modules:
        return entry
    mapping = json.dumps({"imports": modules})
    return f'<script type="importmap">{mapping}</script>\n{entry}'


def _embed_license(html: str, source: Path, name: str) -> str:
    text = source.read_text(encoding="utf-8")
    if "</body>" not in html or "</script" in text.lower():
        raise ValueError(f"无法在 HTML 中嵌入许可证：{source.name}")
    tag = f'<script type="text/plain" id="{name}-license">{text}</script>'
    if name == "font" and "<!-- OFL -->" in html:
        return html.replace("<!-- OFL -->", tag)
    return html.replace("</body>", f"{tag}\n</body>")


def build_expedition(
    output: Path, *, rpg: bool = False, desktop: bool = False
) -> Path:
    """从源码目录或 PyInstaller 资源目录构建，返回稳定的绝对路径。"""
    output = output.expanduser().absolute()
    if output.resolve().is_relative_to(WEB):
        raise ValueError("请在 web 目录外导出，避免覆盖游戏源码")

    assets = WEB / ("expedition" if rpg else "arena")
    page = WEB / ("expedition.html" if rpg else "index.html")
    html = page.read_text(encoding="utf-8")
    css = (assets / "style.css").read_text(encoding="utf-8")

    # 保留入口标签和模块作用域，避免 file: 下的跨文件请求。
    css = re.sub(
        r"""url\(\s*(['"])(.*?)\1\s*\)""",
        lambda m: _inline_asset(m, assets),
        css,
    )
    entry = ENTRY.format(f"{assets.name}/app.mjs")
    sheet = f"{assets.name}/style.css"
    if html.count(sheet) != 1 or html.count(entry) != 1:
        raise ValueError(f"请检查 web/{page.name} 的样式及入口模块标签")
    html = html.replace(entry, _module_scripts(assets))
    html = html.replace(sheet, _data_url("text/css", css.encode("utf-8")))

    font = assets / "art/OFL.txt"
    if rpg or font.exists():
        html = _embed_license(html, font, "font")
    if not rpg:
        html = _embed_license(html, assets / "THREE-LICENSE.txt", "three")
        # 桌面版沿用原远征文件名，浏览器仍可按文件路径读取存档。
        if not desktop:
            html = html.replace('href="expedition.html"', 'href="rpg.html"')

    output.parent.mkdir(parents=True, exist_ok=True)
    # 同目录原子替换，写入失败时保留上次可用的离线文件。
    with TemporaryDirectory(dir=output.parent) as folder:
        temp = Path(folder) / "game.html"
        temp.write_text(html, encoding="utf-8")
        temp.replace(output)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--rpg", action="store_true", help="导出回合制远征，默认导出 3D 格斗"
    )
    parser.add_argument(
        "output",
        type=Path,
        nargs="?",
        help="输出文件路径，默认 dist/expedition.html，远征版为 dist/rpg.html",
    )
    args = parser.parse_args()
    default = Path("dist") / ("rpg.html" if args.rpg else "expedition.html")
    try:
        print(build_expedition(args.output or default, rpg=args.rpg))
    except (OSError, ValueError) as error:
        parser.error(str(error))
