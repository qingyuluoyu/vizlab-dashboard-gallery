"""Build contracts that protect published pages and contributor input."""

import json, re, sys, tempfile, unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from buildlib import Builder, ROOT, load_registry, safe_path


class RegistryTests(unittest.TestCase):
    def registry(self, data):
        with tempfile.TemporaryDirectory() as temp:
            file = Path(temp) / "screens.json"
            file.write_text(json.dumps(data))
            return load_registry(file)

    def test_duplicate_ids_rejected(self):
        row = load_registry()[0]
        with self.assertRaises(ValueError):
            self.registry([row, row])

    def test_dimensions_and_path_are_validated(self):
        for change in [
            {"width": True},
            {"height": 0},
            {"preview": "../private.png"},
            {"preview": None},
            {"id": "../x"},
            {"extra": 1},
        ]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.registry([{**load_registry()[0], **change}])

    def test_path_escape_rejected(self):
        with self.assertRaises(ValueError):
            safe_path("../private.txt")

    def test_home_escapes_contributor_text_and_uses_registry(self):
        with tempfile.TemporaryDirectory() as temp:
            row = {
                **load_registry()[0],
                "title": '<script>alert("x")</script>',
                "tags": ["<img src=x>"],
            }
            Builder(temp, "web").home([row])
            page = (Path(temp) / "home.html").read_text()
            self.assertIn("&lt;script&gt;", page)
            self.assertNotIn("<script>alert", page)
            self.assertEqual(page.count('class="screen-card"'), 1)
            self.assertIn('data-width="1920"', page)
            self.assertIn(
                '<option value="wind.html">&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;</option>',
                page,
            )
            self.assertEqual(page, (Path(temp) / "index.html").read_text())

    def test_marker_failure_is_explicit(self):
        with tempfile.TemporaryDirectory() as temp, self.assertRaises(ValueError):
            Builder(temp, "web").finish("bad.html", "/*__MISSING__*/")

    def test_screen_data_is_inert_json_in_both_build_modes(self):
        for mode in ("web", "standalone"):
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as temp:
                builder = Builder(temp, mode)
                entry = next(
                    row for row in load_registry() if row["id"] == "population"
                )
                builder.screen(entry)
                page = (Path(temp) / "population.html").read_text(encoding="utf-8")
                block = re.search(
                    r'<script id="screen-data" type="application/json">\s*(.*?)\s*</script>',
                    page,
                    flags=re.S,
                )
                self.assertIsNotNone(block)
                data = (ROOT / "src/screens/population/data.json").read_text(
                    encoding="utf-8"
                )
                self.assertEqual(json.loads(block.group(1)), json.loads(data))

    def test_screen_data_rejects_invalid_shapes_and_escapes_tags(self):
        from buildlib import load_screen_data

        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "data.json"
            for invalid in ("[]", '{"a": NaN}', '{"id": 1, "id": 2}'):
                source.write_text(invalid, encoding="utf-8")
                with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                    load_screen_data(source)
            text = {"label": "</script><script>中文</script>/*__SCREEN_CSS__*/"}
            source.write_text(json.dumps(text, ensure_ascii=False), encoding="utf-8")
            serialized = load_screen_data(source)
            self.assertNotIn("<", serialized)
            self.assertNotIn("/*__", serialized)
            self.assertEqual(json.loads(serialized), text)

    def test_known_scene_data_rejects_invalid_identifiers_and_measurements(self):
        from buildlib import load_screen_data

        for scene, invalid_update in (
            ("population", lambda data: data["annual"][0].update(year="<b>")),
            (
                "population",
                lambda data: data["annual"][0]["provinces"]["北京市"].update(
                    population="<b>"
                ),
            ),
            (
                "population",
                lambda data: data["annual"][0]["provinces"].update(
                    {"北京": {"population": 2189, "urbanization": 60}}
                ),
            ),
            (
                "chili-monitor",
                lambda data: data["companies"][1].update(id=data["companies"][0]["id"]),
            ),
            (
                "chili-monitor",
                lambda data: data["companies"][1]["plots"][0].update(
                    id=data["companies"][0]["plots"][0]["id"]
                ),
            ),
            (
                "chili-monitor",
                lambda data: data["shipments"][0].update(inbound=-1),
            ),
        ):
            with self.subTest(
                scene=scene, update=invalid_update
            ), tempfile.TemporaryDirectory() as temp:
                source = Path(temp) / scene / "data.json"
                source.parent.mkdir()
                data = json.loads(
                    (ROOT / "src/screens" / scene / "data.json").read_text(
                        encoding="utf-8"
                    )
                )
                invalid_update(data)
                source.write_text(json.dumps(data), encoding="utf-8")
                with self.assertRaises(ValueError):
                    load_screen_data(source)

    def test_gallery_brand_is_shared_by_home_and_scene_icons(self):
        for mode, prefix in [
            ("web", "_assets/guanlan-logo."),
            ("standalone", "data:image/png;base64,"),
        ]:
            with self.subTest(mode=mode), tempfile.TemporaryDirectory() as temp:
                builder = Builder(temp, mode)
                builder.home([load_registry()[0]])
                builder.finish(
                    "scene.html", '<head><link rel="icon" href="legacy.svg" /></head>'
                )
                home = (Path(temp) / "home.html").read_text(encoding="utf-8")
                scene = (Path(temp) / "scene.html").read_text(encoding="utf-8")
                self.assertIn("观澜 · 可视化大屏展厅", home)
                icon = f'<link rel="icon" type="image/png" href="{prefix}'
                self.assertIn(icon, home)
                self.assertIn(icon, scene)
                self.assertEqual(scene.count('rel="icon"'), 1)
                self.assertIn(f'<img class="brand-symbol" src="{prefix}', home)

    def test_external_scripts_share_content_hash_and_keep_order(self):
        with tempfile.TemporaryDirectory() as temp:
            b = Builder(temp, "web")
            b.finish(
                "a.html",
                '<style>body{background:url("_assets/a.webp")}</style><script>let a=1;</script><script>let a=1;</script>',
            )
            page = (Path(temp) / "a.html").read_text()
            scripts = re.findall(r'src="([^"]+)"', page)
            self.assertEqual(len(scripts), 2)
            self.assertEqual(scripts[0], scripts[1])
            self.assertNotIn("data:", page)
            css = next((Path(temp) / "_assets").glob("*.css")).read_text()
            self.assertIn('url("a.webp")', css)

    def test_real_geographic_bindings_survive_formatter_semicolons(self):
        with tempfile.TemporaryDirectory() as temp:
            b = Builder(temp, "web")
            for entry in load_registry():
                if entry["renderer"] not in ["population", "inspection"]:
                    continue
                b.screen(entry)
            codes = "\n".join(
                p.read_text() for p in (Path(temp) / "_assets").glob("*.js")
            )
            for constant in [
                "CHINA",
                "CHINA_OUTLINE",
                "COUNTRIES",
                "RELIEF_EXTENT",
                "POPULATION_CHINA",
                "POPULATION_OUTLINE",
                "POPULATION_WORLD",
            ]:
                self.assertRegex(codes, r"const " + constant + r"\s*=\s*\{")
                self.assertNotRegex(codes, r"const " + constant + r"\s*=\s*null")

    def test_standalone_embeds_resources(self):
        with tempfile.TemporaryDirectory() as temp:
            b = Builder(temp, "standalone")
            self.assertTrue(b.resource(b"hello", "x", "txt").startswith("data:"))
            b.finish("a.html", "<script>let a=1;</script>")
            self.assertIn(
                "<script>let a=1;</script>", (Path(temp) / "a.html").read_text()
            )

    def test_astra_header_art_and_permission_travel_with_offline_page(self):
        with tempfile.TemporaryDirectory() as temp:
            entry = next(row for row in load_registry() if row["id"] == "agriculture")
            Builder(temp, "standalone").screen(entry)
            page = (Path(temp) / "agriculture.html").read_text()
            self.assertIn('data-header-art="data:image/webp;base64,', page)
            self.assertIn("Owner-authorized scene adaptation", page)
            self.assertIn("separate from the code-only MIT grant", page)
            self.assertLess(
                page.index("window.ObservatoryHeader ="),
                page.index("window.ObservatoryDashboard ="),
            )

    def test_orbital_relay_offline_page_carries_scene_textures_and_credits(self):
        with tempfile.TemporaryDirectory() as temp:
            entry = next(row for row in load_registry() if row["id"] == "earth-link")
            Builder(temp, "standalone").screen(entry)
            page = (Path(temp) / "earth-link.html").read_text()
            for name in ["day", "night", "normal", "clouds", "src"]:
                self.assertIn(f'data-{name}="data:image/webp;base64,', page)
            self.assertNotIn("<script src=", page)
            self.assertIn("Earth Clouds by Solar System Scope", page)
            self.assertIn("GSAP Standard License", page)

    def test_aero_lab_offline_page_carries_model_environment_and_licenses(self):
        with tempfile.TemporaryDirectory() as temp:
            entry = next(row for row in load_registry() if row["id"] == "aero-lab")
            Builder(temp, "standalone").screen(entry)
            page = (Path(temp) / "aero-lab.html").read_text()
            self.assertIn('data-model="data:model/gltf-binary;base64,', page)
            self.assertIn('data-studio="data:application/octet-stream;base64,', page)
            self.assertIn('data-livery="data:image/webp;base64,', page)
            self.assertIn("data:font/ttf;base64,", page)
            self.assertIn("Darmstadt Graphics Group GmbH", page)
            self.assertIn("SIL OPEN FONT LICENSE", page)
            self.assertNotIn("<script src=", page)


if __name__ == "__main__":
    unittest.main()
