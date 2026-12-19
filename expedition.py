"""将星蚀远征的 Web 入口和本地资源打包为离线 HTML。"""

import argparse
import base64
import mimetypes
import re
from pathlib import Path
from tempfile import TemporaryDirectory


WEB = Path(__file__).resolve().parent / "web"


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


def build_expedition(output: Path) -> Path:
    """从源码目录或 PyInstaller 资源目录构建，返回稳定的绝对路径。"""
    output = output.expanduser().absolute()
    if output.resolve().is_relative_to(WEB):
        raise ValueError("请在 web 目录外导出，避免覆盖游戏源码")

    assets = WEB / "expedition"
    html = (WEB / "index.html").read_text(encoding="utf-8")
    css = (assets / "style.css").read_text(encoding="utf-8")
    app = (assets / "app.mjs").read_text(encoding="utf-8")

    # 保留入口标签和模块作用域，避免 file: 下的跨文件请求。
    css = re.sub(r"""url\(\s*(['"])(.*?)\1\s*\)""", _inline_asset, css)
    if "./game.mjs" not in app:
        raise ValueError("app.mjs 缺少 ./game.mjs 导入")
    game = _data_url("text/javascript", (assets / "game.mjs").read_bytes())
    app = app.replace("./game.mjs", game)
    for ref, media_type, source in (
        ("expedition/style.css", "text/css", css),
        ("expedition/app.mjs", "text/javascript", app),
    ):
        if html.count(ref) != 1:
            raise ValueError(f"web/index.html 应引用一次 {ref}")
        html = html.replace(ref, _data_url(media_type, source.encode("utf-8")))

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
