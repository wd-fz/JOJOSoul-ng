import base64
import importlib.util
import re
import subprocess
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest

import expedition


ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location(
    "JOJOSoul", ROOT / "JOJOSoul-ng.py"
)
desktop = importlib.util.module_from_spec(spec)
spec.loader.exec_module(desktop)


@pytest.fixture
def web(tmp_path, monkeypatch):
    root = tmp_path / "web"
    assets = root / "expedition"
    (assets / "art").mkdir(parents=True)
    (root / "index.html").write_text(
        '<link rel="stylesheet" href="expedition/style.css">'
        "<body><main>远征</main>"
        '<script type="module" src="expedition/app.mjs"></script></body>',
        encoding="utf-8",
    )
    (assets / "style.css").write_text(
        """body { background:url('art/scene.png'), url("./mask.svg") }"""
    )
    (assets / "art/OFL.txt").write_text("License -- sample")
    (assets / "art/scene.png").write_bytes(b"scene")
    (assets / "mask.svg").write_bytes(b"mask")
    (assets / "game.mjs").write_text("export const value = 5;")
    (assets / "app.mjs").write_text("import {value} from './game.mjs';")
    monkeypatch.setattr(expedition, "WEB", root)
    return root


def decode_embedded(source, media_type):
    url = re.search(f"data:{media_type};base64,([a-zA-Z0-9+/=]+)", source)
    return base64.b64decode(url[1]).decode("utf-8")


def test_inline_assets_and_modules(web, tmp_path):
    output = expedition.build_expedition(tmp_path / "dist" / "game.html")
    html = output.read_text(encoding="utf-8")
    assert "<main>远征</main>" in html
    assert 'id="font-license">License -- sample</script>' in html
    css = decode_embedded(html, "text/css")
    assert decode_embedded(css, "image/png") == "scene"
    assert decode_embedded(css, r"image/svg\+xml") == "mask"
    app = decode_embedded(html, "text/javascript")
    assert decode_embedded(app, "text/javascript") == "export const value = 5;"


def test_reject_external_asset_without_overwriting(web, tmp_path):
    page = tmp_path / "game.html"
    page.write_text("previous")
    (web / "expedition/style.css").write_text("a{background:url('../x.png')}")
    with pytest.raises(ValueError):
        expedition.build_expedition(page)
    assert page.read_text() == "previous"


def test_export_real_game_from_another_directory(tmp_path):
    subprocess.run(
        [sys.executable, str(ROOT / "expedition.py")], cwd=tmp_path, check=True
    )
    html = (tmp_path / "dist/expedition.html").read_text(encoding="utf-8")
    assert "data:text/javascript;base64," in html
    assert "data:text/css;base64," in html
    assert "SIL OPEN FONT LICENSE" in html


@pytest.mark.parametrize("args", [[], ["--expedition"]])
def test_desktop_launch(web, tmp_path, monkeypatch, args):
    save = tmp_path / "存档 目录/savegame.dat"
    monkeypatch.setattr(desktop, "get_save_path", lambda: save)
    monkeypatch.setattr(sys, "argv", ["JOJOSoul-ng.py", *args])
    monkeypatch.setattr("easygui.choicebox", lambda *a, choices: choices[0])
    browser = Mock(return_value=True)
    monkeypatch.setattr("webbrowser.open", browser)
    desktop.Game().run()
    page = save.with_name("expedition.html")
    assert page.is_file()
    assert not save.exists()
    browser.assert_called_once_with(page.as_uri())


def test_browser_error_reports_local_path(web, tmp_path, monkeypatch):
    save = tmp_path / "savegame.dat"
    monkeypatch.setattr(desktop, "get_save_path", lambda: save)
    monkeypatch.setattr("webbrowser.open", lambda url: False)
    with pytest.raises(SystemExit, match="expedition.html"):
        desktop.launch_expedition()
    assert save.with_name("expedition.html").is_file()


@pytest.mark.parametrize(
    "args, mode",
    [
        ([], "terminal"),
        (["--terminal"], "terminal"),
        (["-g"], "gui"),
        (["--both"], "both"),
    ],
)
def test_classic_startup(monkeypatch, args, mode):
    monkeypatch.setattr(sys, "argv", ["JOJOSoul-ng.py", *args])
    monkeypatch.setattr("easygui.choicebox", Mock(side_effect=RuntimeError))
    monkeypatch.setattr("builtins.input", lambda prompt: "2")
    display = Mock(side_effect=SystemExit)
    monkeypatch.setattr("display_manager.DisplayManager", display)
    with pytest.raises(SystemExit):
        desktop.Game().run()
    display.assert_called_once_with(mode=mode)
