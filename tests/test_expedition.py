import base64
import importlib.util
import json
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
    (root / "expedition.html").write_text(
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

    arena = root / "arena"
    arena.mkdir()
    (root / "index.html").write_text(
        '<link rel="stylesheet" href="arena/style.css">'
        '<body><a href="expedition.html">RPG</a>'
        '<script type="module" src="arena/app.mjs"></script></body>'
    )
    (arena / "style.css").write_text('a { background:url("stone.png") }')
    (arena / "stone.png").write_bytes(b"stone")
    (arena / "THREE-LICENSE.txt").write_text("MIT -- Three")
    (arena / "app.mjs").write_text("import * as THREE from './three.mjs';")
    (arena / "three.mjs").write_text("export const REVISION = '160';")
    monkeypatch.setattr(expedition, "WEB", root)
    return root


def decode_embedded(source, media_type):
    url = re.search(f"data:{media_type};base64,([a-zA-Z0-9+/=]+)", source)
    return base64.b64decode(url[1]).decode("utf-8")


def unpack_scripts(html):
    scripts = re.search('<script type="importmap">(.*?)</script>', html)
    app = re.search('<script type="module" src="([^"]+)">', html)
    assert scripts.end() <= app.start()
    modules = json.loads(scripts[1])["imports"]
    modules["app.mjs"] = app[1]
    return {
        name: decode_embedded(url, "text/javascript")
        for name, url in modules.items()
    }


def test_inline_assets_and_modules(web, tmp_path):
    output = expedition.build_expedition(
        tmp_path / "dist" / "game.html", rpg=True
    )
    html = output.read_text(encoding="utf-8")
    assert "<main>远征</main>" in html
    assert 'id="font-license">License -- sample</script>' in html
    css = decode_embedded(html, "text/css")
    assert decode_embedded(css, "image/png") == "scene"
    assert decode_embedded(css, r"image/svg\+xml") == "mask"
    assert unpack_scripts(html) == {
        "app.mjs": 'import {value} from "game.mjs";',
        "game.mjs": "export const value = 5;",
    }


def test_arena_export(web, tmp_path):
    output = expedition.build_expedition(tmp_path / "game.html")
    html = output.read_text(encoding="utf-8")
    assert 'href="rpg.html"' in html
    assert 'id="three-license">MIT -- Three</script>' in html
    assert (
        decode_embedded(decode_embedded(html, "text/css"), "image/png")
        == "stone"
    )
    assert unpack_scripts(html) == {
        "app.mjs": 'import * as THREE from "three.mjs";',
        "three.mjs": "export const REVISION = '160';",
    }


def test_standalone_entry(web, tmp_path):
    source = "document.title = 'Standalone';"
    (web / "expedition/app.mjs").write_text(source)
    output = expedition.build_expedition(tmp_path / "game.html", rpg=True)
    html = output.read_text(encoding="utf-8")
    assert "importmap" not in html
    assert decode_embedded(html, "text/javascript") == source


def test_nested_modules_shared_dependency(web, tmp_path):
    assets = web / "expedition"
    (assets / "app.mjs").write_text(
        'import {\n value,\n} from "./game.mjs"; import "./combat.mjs";'
    )
    (assets / "game.mjs").write_text(
        "import { damage } from './combat.mjs';\n"
        "export { damage as value } from './combat.mjs';\n"
        "// import './ignored.mjs';\n"
        "const label = './combat.mjs';"
    )
    (assets / "combat.mjs").write_text("export const damage = 20;")
    html = expedition.build_expedition(
        tmp_path / "game.html", rpg=True
    ).read_text(encoding="utf-8")
    modules = unpack_scripts(html)
    assert html.count("data:text/javascript;base64,") == 3
    assert modules["combat.mjs"] == "export const damage = 20;"
    assert 'from "game.mjs"; import "combat.mjs";' in modules["app.mjs"]
    assert modules["game.mjs"].count('from "combat.mjs"') == 2
    assert "const label = './combat.mjs';" in modules["game.mjs"]


def test_reject_circular_import(web, tmp_path):
    (web / "expedition/game.mjs").write_text("export * from './app.mjs';")
    with pytest.raises(ValueError, match="循环"):
        expedition.build_expedition(tmp_path / "game.html", rpg=True)


@pytest.mark.parametrize(
    "ref",
    [
        "../outer.mjs",
        "./dir/combat.mjs",
        "combat.mjs",
        "https://example.com/mod.mjs",
        "./combat.mjs?query",
        "./combat.js",
    ],
)
def test_reject_unsupported_module_path(web, tmp_path, ref):
    (web / "expedition/game.mjs").write_text(f"import '{ref}';")
    with pytest.raises(ValueError, match="同目录"):
        expedition.build_expedition(tmp_path / "game.html", rpg=True)


def test_reject_external_asset_without_overwriting(web, tmp_path):
    page = tmp_path / "game.html"
    page.write_text("previous")
    (web / "expedition/style.css").write_text("a{background:url('../x.png')}")
    with pytest.raises(ValueError):
        expedition.build_expedition(page, rpg=True)
    assert page.read_text() == "previous"


@pytest.mark.parametrize(
    "args, filename",
    [([], "expedition.html"), (["--rpg"], "rpg.html")],
)
def test_export_real_game_from_another_directory(tmp_path, args, filename):
    subprocess.run(
        [sys.executable, str(ROOT / "expedition.py"), *args],
        cwd=tmp_path,
        check=True,
    )
    html = (tmp_path / "dist" / filename).read_text(encoding="utf-8")
    assert "data:text/javascript;base64," in html
    assert "data:text/css;base64," in html
    assert "SIL OPEN FONT LICENSE" in html
    if args:
        assert 'id="three-license"' not in html
    else:
        assert "three.js authors" in html
        assert "three.mjs" in unpack_scripts(html)


@pytest.mark.parametrize(
    "args", [[], ["--arena"], ["--expedition"], ["--rpg"]]
)
def test_desktop_launch(web, tmp_path, monkeypatch, args):
    save = tmp_path / "存档 目录/savegame.dat"
    monkeypatch.setattr(desktop, "get_save_path", lambda: save)
    monkeypatch.setattr(sys, "argv", ["JOJOSoul-ng.py", *args])
    monkeypatch.setattr("easygui.choicebox", lambda *a, choices: choices[0])
    browser = Mock(return_value=True)
    monkeypatch.setattr("webbrowser.open", browser)
    desktop.Game().run()
    page = save.with_name("expedition.html")
    assert "<main>远征</main>" in page.read_text(encoding="utf-8")
    if args != ["--rpg"]:
        page = save.with_name("arena.html")
        assert 'href="expedition.html"' in page.read_text(encoding="utf-8")
    assert not save.exists()
    browser.assert_called_once_with(page.as_uri())


@pytest.mark.parametrize("choice, rpg", [("4", False), ("5", True)])
def test_terminal_browser_mode(monkeypatch, choice, rpg):
    monkeypatch.setattr(sys, "argv", ["JOJOSoul-ng.py"])
    monkeypatch.setattr("easygui.choicebox", Mock(side_effect=RuntimeError))
    monkeypatch.setattr("builtins.input", lambda prompt: choice)
    launch = Mock()
    monkeypatch.setattr(desktop, "launch_expedition", launch)
    desktop.Game().run()
    launch.assert_called_once_with(None, rpg=rpg)


def test_browser_error_reports_local_path(web, tmp_path, monkeypatch):
    save = tmp_path / "savegame.dat"
    monkeypatch.setattr(desktop, "get_save_path", lambda: save)
    monkeypatch.setattr("webbrowser.open", lambda url: False)
    with pytest.raises(SystemExit, match="arena.html"):
        desktop.launch_expedition()
    assert save.with_name("arena.html").is_file()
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
