"""Deterministic, local-only resource assembly for web and standalone distributions."""

from pathlib import Path
import base64, hashlib, html as html_module, io, json, mimetypes, re, shutil, subprocess
from PIL import Image, ImageDraw, ImageOps, ImageFilter, __version__ as PIL_VERSION
from scene_data import validate_scene_data

ROOT = Path(__file__).resolve().parents[1]
MIME_TYPES = mimetypes.MimeTypes()
CATEGORIES = {"3d": "三维数字孪生", "geo": "地理可视化", "operations": "运营监测"}
REQUIRED = {
    "id",
    "title",
    "description",
    "category",
    "label",
    "width",
    "height",
    "preview",
    "tags",
    "renderer",
}


def safe_path(value, root=ROOT):
    path = (root / value).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError(f"Path must remain inside the project: {value}")
    return path


def load_registry(path=None):
    entries = json.loads((path or ROOT / "config/screens.json").read_text())
    if not isinstance(entries, list) or not entries:
        raise ValueError("screens.json must contain at least one screen")
    seen = set()
    for entry in entries:
        if not isinstance(entry, dict) or set(entry) != REQUIRED:
            raise ValueError("Each screen must match config/screens.schema.json")
        identifier = entry["id"]
        if (
            not isinstance(identifier, str)
            or not re.fullmatch(r"[a-z][a-z0-9-]{1,39}", identifier)
            or identifier in seen
        ):
            raise ValueError(f"Invalid or duplicate screen id: {identifier}")
        seen.add(identifier)
        if entry["category"] not in CATEGORIES or entry["renderer"] not in [
            "wind",
            "factory",
            "population",
            "inspection",
            "generic",
        ]:
            raise ValueError(f"Unsupported screen category/renderer: {identifier}")
        for key, low, high in [("width", 320, 7680), ("height", 240, 4320)]:
            if type(entry[key]) is not int or not low <= entry[key] <= high:
                raise ValueError(f"Invalid {key} for {identifier}")
        for key in ["title", "description", "label"]:
            if not isinstance(entry[key], str) or not entry[key].strip():
                raise ValueError(f"Invalid {key}")
        if (
            not isinstance(entry["tags"], list)
            or not 1 <= len(entry["tags"]) <= 5
            or any(not isinstance(t, str) or not t.strip() for t in entry["tags"])
        ):
            raise ValueError(f"Invalid tags for {identifier}")
        if (
            not isinstance(entry["preview"], str)
            or not entry["preview"].startswith("assets/previews/")
            or not safe_path(entry["preview"]).is_file()
        ):
            raise ValueError(f"Missing local preview for {identifier}")
        if not (ROOT / "src/screens" / identifier / "template.html").is_file():
            raise ValueError(f"Missing source template for {identifier}")
    return entries


def digest(data):
    return hashlib.sha256(data).hexdigest()


def load_screen_data(path):
    def unique_fields(pairs):
        fields = {}
        for key, value in pairs:
            if key in fields:
                raise ValueError(f"Duplicate JSON field: {key}")
            fields[key] = value
        return fields

    try:
        data = json.loads(
            path.read_text(encoding="utf-8"), object_pairs_hook=unique_fields
        )
        if not isinstance(data, dict):
            raise ValueError("Scene data must be a JSON object")
        validate_scene_data(path.parent.name, data)
        return (
            json.dumps(data, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            .replace("<", r"\u003c")
            .replace("/*__", r"\u002f*__")
        )
    except (ValueError, OSError) as error:
        raise ValueError(f"{path}: {error}") from error


def cached(name, inputs, producer, suffix):
    key = digest(b"vizlab-build-v1" + PIL_VERSION.encode() + b"".join(inputs))[:20]
    path = ROOT / ".local/cache" / f"{name}.{key}.{suffix}"
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(producer())
    return path.read_bytes()


def webp(source, quality=91, alpha=False):
    raw = source.read_bytes()

    def produce():
        with Image.open(io.BytesIO(raw)) as original:
            image = original.convert("RGBA" if alpha else "RGB")
            out = io.BytesIO()
            image.save(
                out,
                "WEBP",
                quality=quality,
                method=6,
                **({"alpha_quality": 100} if alpha else {}),
            )
            return out.getvalue()

    return cached(
        source.stem, [raw, str(quality).encode(), str(alpha).encode()], produce, "webp"
    )


def compact_geo(filename, digits=3):
    data = json.loads((ROOT / "assets/geo" / filename).read_text())

    def coords(v):
        if isinstance(v, list):
            if v and isinstance(v[0], (int, float)):
                return [round(n, digits) for n in v]
            return [coords(n) for n in v]
        return v

    for f in data["features"]:
        f["geometry"]["coordinates"] = coords(f["geometry"]["coordinates"])
        if filename == "countries.json":
            f["properties"] = {
                "name": f["properties"].get("NAME", f["properties"].get("name", ""))
            }
        else:
            f["properties"] = {
                k: f["properties"][k]
                for k in ["name", "adcode", "center", "centroid"]
                if k in f["properties"]
            }
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


def terrain_images():
    raw = (ROOT / "assets/textures/relief.png").read_bytes()

    def produce(map_surface):
        image = Image.open(io.BytesIO(raw)).convert("RGB")
        gray = ImageOps.grayscale(image)
        smooth = gray.filter(ImageFilter.GaussianBlur(5))
        result = Image.new("RGB", image.size)
        source = image.load()
        g = gray.load()
        sm = smooth.load()
        dest = result.load()
        low, high = (
            ((21, 89, 145), (150, 216, 251))
            if map_surface
            else ((3, 11, 23), (51, 72, 94))
        )
        for y in range(image.height):
            for x in range(image.width):
                r, _, b = source[x, y]
                value = (
                    (165 if map_surface else 125)
                    + (g[x, y] - 225) * 2
                    + (g[x, y] - sm[x, y]) * 10
                )
                v = max(0, min(255, value)) / 255
                dest[x, y] = (
                    (3, 13, 27)
                    if b > r + 12
                    else tuple(round(a + (c - a) * v) for a, c in zip(low, high))
                )
        out = io.BytesIO()
        result.save(out, "WEBP", quality=89 if map_surface else 86)
        return out.getvalue()

    return (
        cached("terrain", [raw], lambda: produce(False), "webp"),
        cached("map-surface", [raw], lambda: produce(True), "webp"),
    )


def locator_mask():
    raw = (ROOT / "assets/geo/countries.json").read_bytes()

    def produce():
        width, height = 630, 315
        alpha = Image.new("L", (width, height))
        draw = ImageDraw.Draw(alpha)
        for feature in json.loads(raw)["features"]:
            geometry = feature["geometry"]
            polygons = geometry["coordinates"]
            if geometry["type"] == "Polygon":
                polygons = [polygons]
            for polygon in polygons:
                for index, ring in enumerate(polygon):
                    points = [
                        ((lon + 180) * width / 360, (90 - lat) * height / 180)
                        for lon, lat in ring
                    ]
                    draw.polygon(points, fill=255 if index == 0 else 0)
        image = Image.new("RGBA", alpha.size, "white")
        image.putalpha(alpha)
        output = io.BytesIO()
        image.save(output, "PNG", optimize=True)
        return output.getvalue()

    return cached("relay-landmask", [raw], produce, "png")


class Builder:
    def __init__(self, out, mode):
        self.out = Path(out)
        self.mode = mode
        self.out.mkdir(parents=True, exist_ok=True)
        self.brand_logo = self.image("assets/art/guanlan-logo.png")

    def resource(self, data, stem, extension, mime=None):
        if self.mode == "standalone":
            return (
                "data:"
                + (
                    mime
                    or MIME_TYPES.guess_type("x." + extension)[0]
                    or "application/octet-stream"
                )
                + ";base64,"
                + base64.b64encode(data).decode()
            )
        name = f"{stem}.{digest(data)[:16]}.{extension}"
        folder = self.out / "_assets"
        folder.mkdir(exist_ok=True)
        (folder / name).write_bytes(data)
        return "_assets/" + name

    def image(self, path, quality=None, alpha=False):
        source = safe_path(path)
        data = webp(source, quality, alpha) if quality else source.read_bytes()
        return self.resource(
            data, source.stem, "webp" if quality else source.suffix[1:]
        )

    def finish(self, name, content, extra_notices=()):
        unresolved = re.findall(r"/\*__[A-Z_]+__\*/|<!--__[A-Z_]+__-->", content)
        if unresolved:
            raise ValueError(f"Unresolved build markers in {name}: {unresolved}")
        notice_paths = [
            "LICENSE",
            "docs/licensing/three-MIT.txt",
            "docs/licensing/d3-ISC.txt",
            "docs/licensing/natural-earth-PUBLIC-DOMAIN.txt",
            *extra_notices,
        ]
        if 'id="observatory"' in content:
            notice_paths.append("docs/licensing/astra-owner-permission.txt")
        notice = (
            "\n<!-- Distribution permissions\n"
            + "\n\n".join((ROOT / path).read_text() for path in notice_paths)
            + "\n-->\n"
        )
        if "</head>" in content:
            content = re.sub(r'<link\b(?=[^>]*\brel="icon")[^>]*>\s*', "", content)
            icon = f'<link rel="icon" type="image/png" href="{self.brand_logo}">\n'
            content = content.replace("</head>", icon + notice + "</head>", 1)
        else:
            content += notice
        if self.mode == "web":

            def script(match):
                attrs, body = match.group(1), match.group(2)
                if not body.strip() or 'type="application/json"' in attrs:
                    return match.group(0)
                path = self.resource(body.encode(), "code", "js", "text/javascript")
                return f'<script{attrs} src="{path}"></script>'

            def style(match):
                css = re.sub(r"url\(([\"\']?)_assets/", r"url(\1", match.group(1))
                path = self.resource(css.encode(), "styles", "css", "text/css")
                return f'<link rel="stylesheet" href="{path}">'

            content = re.sub(
                r"<script([^>]*)>(.*?)</script>", script, content, flags=re.S
            )
            content = re.sub(r"<style>(.*?)</style>", style, content, flags=re.S)
        (self.out / name).write_text(content)

    def screen(self, entry):
        source = ROOT / "src/screens" / entry["id"]
        content = (source / "template.html").read_text()
        content = content.replace("<html ", f'<html data-scene="{entry["id"]}" ', 1)
        content = re.sub(
            r'\s*<meta name="(?:color-scheme|theme-color)" content="[^"]*"\s*/?>',
            "",
            content,
        )
        light_css = (ROOT / "src/shared/scene-light.css").read_text()
        content = content.replace(
            "</head>",
            '<meta name="color-scheme" content="light">\n'
            '<meta name="theme-color" content="#edf3f4">\n'
            f"<style>{light_css}</style>\n</head>",
            1,
        )
        kind = entry["renderer"]
        replacements = {
            "/*__D3__*/": (ROOT / "assets/vendor/d3.min.js").read_text(),
            "/*__THREE__*/": (ROOT / "assets/vendor/three.min.js").read_text(),
            "/*__RUNTIME__*/": (ROOT / "src/shared/runtime.js").read_text(),
        }
        if "/*__WIND_POSTER__*/" in content:
            replacements["/*__WIND_POSTER__*/"] = self.image(
                "assets/art/wind-model-preview.webp"
            )
        for marker, filename in {
            "OBSERVATORY_CSS": "observatory.css",
            "OBSERVATORY_JS": "observatory.js",
            "OBSERVATORY_SCENE": "observatory-scene.js",
            "OBSERVATORY_HEADER": "observatory-header.js",
            "ASTRA_GEOMETRY": "astra-geometry.js",
        }.items():
            token = f"/*__{marker}__*/"
            if token in content:
                replacements[token] = (ROOT / "src/shared" / filename).read_text()
        if "/*__OBSERVATORY_HEADER_ART__*/" in content:
            replacements["/*__OBSERVATORY_HEADER_ART__*/"] = self.image(
                f"assets/art/astra/{entry['id']}-header.png", 94
            )
        extra_notices = []
        for bundle in ["/*__EARTH_BUNDLE__*/", "/*__MODULE_BUNDLE__*/"]:
            if bundle not in content:
                continue
            replacements[bundle] = subprocess.run(
                ["node", "scripts/bundle-screen.mjs", str(source / "app.js")],
                cwd=ROOT,
                stdout=subprocess.PIPE,
                check=True,
            ).stdout.decode("utf-8")
            extra_notices.append("docs/licensing/three-webgpu-MIT.txt")
        if "/*__RELAY_LOCATOR__*/" in content:
            extra_notices.append("docs/licensing/earth-link-assets.txt")
            replacements["/*__RELAY_LOCATOR__*/"] = self.resource(
                locator_mask(), "relay-landmask", "png"
            )
        if "/*__WANGSHU_MODEL__*/" in content:
            extra_notices.extend(
                [
                    "docs/licensing/wangshu-station-assets.txt",
                    "docs/licensing/meshoptimizer-MIT.txt",
                ]
            )
            for token, filename, mime in [
                ("WANGSHU_MODEL", "models/wangshu-station.glb.gz", "application/gzip"),
                ("WANGSHU_SKY", "environments/wangshu-midnight.jpg", "image/jpeg"),
                ("WANGSHU_AUDIO", "audio/wangshu-arrival.m4a", "audio/mp4"),
            ]:
                asset = safe_path("assets/" + filename)
                replacements[f"/*__{token}__*/"] = self.resource(
                    asset.read_bytes(), asset.stem, asset.suffix[1:], mime
                )
        if "/*__AERO_CAR__*/" in content:
            extra_notices.append("docs/licensing/aero-lab-assets.txt")
            extra_notices.append("docs/licensing/barlow-condensed-OFL.txt")
            extra_notices.append("docs/licensing/meshoptimizer-MIT.txt")
            for token, file, mime in [
                ("AERO_CAR", "models/aero-aventador.glb", "model/gltf-binary"),
                (
                    "AERO_STUDIO",
                    "environments/studio-small-09.hdr",
                    "application/octet-stream",
                ),
                (
                    "AERO_FONT",
                    "fonts/barlow-condensed-extrabold-italic.ttf",
                    "font/ttf",
                ),
            ]:
                asset = safe_path("assets/" + file)
                replacements[f"/*__{token}__*/"] = self.resource(
                    asset.read_bytes(), asset.stem, asset.suffix[1:], mime
                )
        for marker, filename, quality in [
            ("EARTH_DAY", "textures/earth-day.jpg", 91),
            ("EARTH_NIGHT", "textures/earth-night.png", 90),
            ("EARTH_NORMAL", "textures/earth-normal.jpg", 89),
            ("RELAY_DAY", "textures/relay-day.jpg", 91),
            ("RELAY_NIGHT", "textures/relay-night.jpg", 91),
            ("RELAY_CLOUDS", "textures/relay-clouds.jpg", 87),
            ("RELAY_HEADER", "art/earth-link-header.webp", None),
            ("EARTH_FALLBACK", "art/earth-link-globe.webp", None),
            ("AERO_POSTER", "art/aero-studio.webp", None),
            ("AERO_LIVERY", "art/aero-racer.webp", None),
            ("CIVIC_RIVER", "art/civic-river.webp", None),
            ("CIVIC_FASCIA", "art/civic-fascia.webp", None),
            ("CIVIC_BEZEL", "art/civic-bezel.webp", None),
            ("VERDANT_LEAF", "art/verdant-leaf.webp", None),
            ("VERDANT_VEINS", "art/verdant-veins.webp", None),
            ("VERDANT_CAMERAS", "art/verdant-cameras.webp", None),
            ("VERDANT_HOUSE", "art/verdant-glasshouse.webp", None),
            ("VERDANT_FASCIA", "art/verdant-fascia.webp", None),
            ("VERDANT_BEZEL", "art/verdant-bezel.webp", None),
            ("WANGSHU_HEADER", "art/wangshu-fascia.webp", None),
            ("WANGSHU_POSTER", "art/wangshu-platform.webp", None),
            ("CHILI_BACKGROUND", "art/chili-substrate.webp", None),
            ("CHILI_NAV_ACTIVE", "art/chili-nav-active.webp", None),
            ("CHILI_CAMERA", "art/chili-camera.webp", None),
            ("CHILI_LEAF", "art/chili-leaf-veins.webp", None),
        ]:
            token = f"/*__{marker}__*/"
            if token in content:
                replacements[token] = self.image(f"assets/{filename}", quality)
        for file, markers in {
            "styles.css": ["CSS"],
            "instruments.css": ["INSTRUMENTS_CSS"],
            "panels.css": ["PANELS_CSS"],
            "title.css": ["PANEL_TITLE_CSS"],
            "composition.css": ["COMPOSITION_CSS"],
            "finish.css": ["FINISH_CSS"],
            "app.js": ["JS"],
            "model.js": ["MODEL_JS", "MODEL"],
            "globe.js": ["GLOBE_JS"],
            "map-depth.js": ["MAP_DEPTH"],
            "data.js": ["SCREEN_DATA"],
        }.items():
            if (source / file).exists():
                text = (source / file).read_text()
                for marker in markers:
                    for prefix in ["SCREEN", kind.upper()]:
                        replacements[f"/*__{prefix}_{marker}__*/"] = text
                    replacements[f"/*__{marker}__*/"] = text
        if "<!--__SCREEN_PANELS__-->" in content:
            replacements["<!--__SCREEN_PANELS__-->"] = (
                source / "panels.html"
            ).read_text()
        if kind == "factory":
            replacements["/*__FACTORY_MODEL__*/"] = self.image(
                "assets/art/factory-fallback.png", 95, True
            )
            replacements["/*__FACTORY_GRID_MASK__*/"] = self.image(
                "assets/textures/factory-grid.png"
            )
        elif kind == "population":
            header = safe_path("assets/art/population-header.png")
            with Image.open(header) as im:
                alpha = im.getchannel("A")
                bounds = alpha.point(lambda a: 255 if a > 7 else 0).getbbox()
                if not bounds or alpha.getextrema()[0] != 0:
                    raise ValueError(
                        "Population header requires nonempty true transparency"
                    )
                factor = 132 / (bounds[3] - bounds[1])
                style = f"--header-art-top:{-9-bounds[1]*factor:.2f}px;--header-art-height:{im.height*factor:.2f}px;"
            content = content.replace(
                '<header class="population-header">',
                f'<header class="population-header" style="{style}">',
            )
            replacements.update(
                {
                    "/*__HEADER_ART__*/": self.image(
                        "assets/art/population-header.png", 97, True
                    ),
                    "/*__POPULATION_CHINA__*/": compact_geo("china.json"),
                    "/*__POPULATION_OUTLINE__*/": compact_geo("china-outline.json"),
                    "/*__POPULATION_WORLD__*/": compact_geo("countries.json", 2),
                }
            )
        elif kind == "inspection":
            terrain, surface = terrain_images()
            replacements.update(
                {
                    "/*__CHINA__*/": compact_geo("china.json"),
                    "/*__CHINA_OUTLINE__*/": compact_geo("china-outline.json"),
                    "/*__COUNTRIES__*/": compact_geo("countries.json", 2),
                    "/*__MAP_DEPTH__*/": (source / "map-depth.js").read_text(),
                    "/*__RELIEF__*/": self.resource(terrain, "terrain", "webp"),
                    "/*__MAP_TEXTURE__*/": self.resource(
                        surface, "map-surface", "webp"
                    ),
                    "/*__RELIEF_EXTENT__*/": json.dumps(
                        json.loads(
                            (ROOT / "assets/geo/relief-metadata.json").read_text()
                        )["extent"]
                    ),
                }
            )
        for marker, text in replacements.items():
            # Formatters may move a trailing placeholder comment after the semicolon.
            content = re.sub(
                r"null(\s*;)?\s*" + re.escape(marker),
                lambda m: text + (";" if m.group(1) else ""),
                content,
            ).replace(marker, text)
        data_marker = "/*__SCREEN_DATA_JSON__*/"
        if data_marker in content:
            content = content.replace(
                data_marker, load_screen_data(source / "data.json")
            )
        self.finish(entry["id"] + ".html", content, extra_notices)

    def home(self, entries):
        content = (ROOT / "src/home/template.html").read_text()
        card = (ROOT / "src/home/card.html").read_text()
        cards = []
        options = []
        for entry in entries:
            page = entry["id"] + ".html"
            options.append(
                f'<option value="{html_module.escape(page)}">'
                f'{html_module.escape(entry["title"])}</option>'
            )
            values = {
                **entry,
                "entry": page,
                "image": self.image(entry["preview"]),
            }
            text = card
            for key, value in values.items():
                if isinstance(value, (str, int)):
                    text = text.replace(
                        "{{" + key + "}}", html_module.escape(str(value), quote=True)
                    )
            text = text.replace(
                "{{tags}}",
                "".join(
                    "<span>" + html_module.escape(t) + "</span>" for t in entry["tags"]
                ),
            )
            cards.append(text)
        filters = '<button data-filter="all" aria-pressed="true">全部场景</button>' + "".join(
            f'<button data-filter="{key}" aria-pressed="false">{CATEGORIES[key]}</button>'
            for key in CATEGORIES
            if any(e["category"] == key for e in entries)
        )
        content = (
            content.replace("<!--__SCREEN_CARDS__-->", "\n".join(cards))
            .replace("/*__BRAND_LOGO__*/", self.brand_logo)
            .replace("<!--__SCENE_OPTIONS__-->", "\n".join(options))
            .replace("<!--__FILTERS__-->", filters)
            .replace("<!--__SCREEN_COUNT_TEXT__-->", str(len(entries)))
        )
        for marker, file in [
            ("HOME_CSS", "src/home/styles.css"),
            ("HOME_JS", "src/home/app.js"),
            ("RUNTIME", "src/shared/runtime.js"),
        ]:
            content = content.replace(f"/*__{marker}__*/", (ROOT / file).read_text())
        notices = [
            f"docs/licensing/{entry['id']}-assets.txt"
            for entry in entries
            if entry["id"] in {"earth-link", "aero-lab", "wangshu-station"}
        ]
        self.finish("home.html", content, notices)
        shutil.copyfile(self.out / "home.html", self.out / "index.html")
