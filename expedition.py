"""将星蚀远征的 Web 入口和本地资源打包为离线 HTML。"""

import argparse
import base64
import json
import mimetypes
import re
from pathlib import Path
from tempfile import TemporaryDirectory


WEB = Path(__file__).resolve().parent / "web"
ENTRY = '<script type="module" src="expedition/app.mjs"></script>'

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


def _inline_asset(match: re.Match) -> str:
    source = match[2]
    if source.startswith(("data:", "#")):
        return match[0]

    root = WEB / "expedition"
    asset = (root / source).resolve()
    if not asset.is_relative_to(root):
        raise ValueError(f"资源路径超出远征目录：{source}")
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
            raise ValueError(f"模块路径超出远征目录：{name}")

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
    entry = ENTRY.replace("expedition/app.mjs", modules.pop("app.mjs"))
    if not modules:
        return entry
    mapping = json.dumps({"imports": modules})
    return f'<script type="importmap">{mapping}</script>\n{entry}'


def build_expedition(output: Path) -> Path:
    """从源码目录或 PyInstaller 资源目录构建，返回稳定的绝对路径。"""
    output = output.expanduser().absolute()
    if output.resolve().is_relative_to(WEB):
        raise ValueError("请在 web 目录外导出，避免覆盖游戏源码")

    assets = WEB / "expedition"
    html = (WEB / "index.html").read_text(encoding="utf-8")
    css = (assets / "style.css").read_text(encoding="utf-8")

    # 保留入口标签和模块作用域，避免 file: 下的跨文件请求。
    css = re.sub(r"""url\(\s*(['"])(.*?)\1\s*\)""", _inline_asset, css)
    if html.count("expedition/style.css") != 1 or html.count(ENTRY) != 1:
        raise ValueError("请检查 web/index.html 的远征样式及入口模块标签")
    html = html.replace(ENTRY, _module_scripts(assets))
    html = html.replace(
        "expedition/style.css", _data_url("text/css", css.encode("utf-8"))
    )

    license_text = (assets / "art/OFL.txt").read_text(encoding="utf-8")
    if "</body>" not in html or "</script" in license_text.lower():
        raise ValueError("无法在 HTML 中嵌入字体许可证")
    license_tag = (
        '<script type="text/plain" id="font-license">'
        f"{license_text}</script>"
    )
    if "<!-- OFL -->" in html:
        html = html.replace("<!-- OFL -->", license_tag)
    else:
        html = html.replace("</body>", f"{license_tag}\n</body>")

    output.parent.mkdir(parents=True, exist_ok=True)
    # 同目录原子替换，写入失败时保留上次可用的离线文件。
    with TemporaryDirectory(dir=output.parent) as folder:
        temp = Path(folder) / "expedition.html"
        temp.write_text(html, encoding="utf-8")
        temp.replace(output)
    return output


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "output",
        type=Path,
        nargs="?",
        default=Path("dist/expedition.html"),
        help="输出文件路径，默认为 dist/expedition.html",
    )
    try:
        print(build_expedition(parser.parse_args().output))
    except (OSError, ValueError) as error:
        parser.error(str(error))
