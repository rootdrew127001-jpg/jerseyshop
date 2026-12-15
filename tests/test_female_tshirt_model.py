import json
import math
import os
import re
import struct
import unittest
from pathlib import Path
from fastapi.testclient import TestClient
from app.main import app


BASE_DIR = Path(__file__).resolve().parent.parent
FEMALE_TSHIRT_GLB = BASE_DIR / "static" / "assets" / "models" / "female" / "tshirt female model.glb"
THREE_VIEWER_JS = BASE_DIR / "static" / "js" / "editor" / "threeViewer.js"
EDITOR_JS = BASE_DIR / "static" / "js" / "editor" / "editor.js"
EDITOR_HTML = BASE_DIR / "templates" / "editor.html"


def _parse_glb(path: Path):
    data = path.read_bytes()
    magic, version, total_len = struct.unpack("<4sII", data[:12])
    chunk_len, chunk_type = struct.unpack("<II", data[12:20])
    gltf = json.loads(data[20 : 20 + chunk_len].decode("utf-8"))
    bin_off = 20 + chunk_len
    blob = b""
    if bin_off + 8 <= len(data):
        b_len, _ = struct.unpack("<II", data[bin_off : bin_off + 8])
        blob = data[bin_off + 8 : bin_off + 8 + b_len]
    return magic, version, total_len, gltf, blob


def _get_positions(gltf, blob, prim):
    acc = gltf["accessors"][prim["attributes"]["POSITION"]]
    bv = gltf["bufferViews"][acc["bufferView"]]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride", 12)
    return [struct.unpack_from("<fff", blob, off + i * stride) for i in range(acc["count"])]


class TestFemaleTshirtModel(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_01_glb_exists_and_has_valid_header(self):
        self.assertTrue(FEMALE_TSHIRT_GLB.exists(), f"Missing {FEMALE_TSHIRT_GLB}")
        magic, version, total_len, gltf, blob = _parse_glb(FEMALE_TSHIRT_GLB)
        self.assertEqual(magic, b"glTF")
        self.assertEqual(version, 2)
        self.assertEqual(total_len, FEMALE_TSHIRT_GLB.stat().st_size)
        self.assertGreater(len(blob), 1000)
        node_names = {n.get("name") for n in gltf.get("nodes", [])}
        for required in ("tripo_part_0", "tripo_part_1", "tripo_part_2", "tripo_part_4"):
            self.assertIn(required, node_names)

    def test_02_glb_geometry_segmentation_and_proportions(self):
        _, _, _, gltf, blob = _parse_glb(FEMALE_TSHIRT_GLB)
        meshes = gltf["meshes"]
        node_map = {n.get("name"): n for n in gltf["nodes"] if n.get("mesh") is not None}

        # T-shirt (tripo_part_2): sleeved aspect ratio > 2.15 and front scoop lower than back collar
        shirt_verts = _get_positions(gltf, blob, meshes[node_map["tripo_part_2"]["mesh"]]["primitives"][0])
        xs = [v[0] for v in shirt_verts]
        ys = [v[1] for v in shirt_verts]
        zs = [v[2] for v in shirt_verts]
        ratio_xz = (max(xs) - min(xs)) / (max(zs) - min(zs))
        self.assertGreater(ratio_xz, 2.15)
        front_collar = max(v[1] for v in shirt_verts if abs(v[0]) < 0.02 and v[2] > 0.01)
        back_collar = max(v[1] for v in shirt_verts if abs(v[0]) < 0.02 and v[2] < -0.01)
        self.assertLess(front_collar, back_collar)

        # Hair (tripo_part_0): sits clearly above shirt shoulder height
        hair_verts = _get_positions(gltf, blob, meshes[node_map["tripo_part_0"]["mesh"]]["primitives"][0])
        self.assertGreater(min(v[1] for v in hair_verts), max(ys))

        # Shorts (tripo_part_4): separated leg cuffs below y=0.35 (gap around x=0, no bridging faces)
        shorts_prim = meshes[node_map["tripo_part_4"]["mesh"]]["primitives"][0]
        shorts_verts = _get_positions(gltf, blob, shorts_prim)
        low_hem = [v for v in shorts_verts if v[1] < 0.35]
        self.assertGreater(len(low_hem), 0)
        self.assertLess(max(v[0] for v in low_hem if v[0] < 0), -0.005)
        self.assertGreater(min(v[0] for v in low_hem if v[0] >= 0), 0.005)
        if "indices" in shorts_prim:
            i_acc = gltf["accessors"][shorts_prim["indices"]]
            i_bv = gltf["bufferViews"][i_acc["bufferView"]]
            i_off = i_bv.get("byteOffset", 0) + i_acc.get("byteOffset", 0)
            ct = i_acc["componentType"]
            fmt = {5121: "<B", 5123: "<H", 5125: "<I"}[ct]
            sz = {5121: 1, 5123: 2, 5125: 4}[ct]
            idxs = [struct.unpack_from(fmt, blob, i_off + k * sz)[0] for k in range(i_acc["count"])]
            low_bridges = [
                k for k in range(0, len(idxs), 3)
                if min(shorts_verts[idxs[k + m]][0] for m in range(3)) < 0.0 < max(shorts_verts[idxs[k + m]][0] for m in range(3))
                and max(shorts_verts[idxs[k + m]][1] for m in range(3)) < 0.37
            ]
            self.assertEqual(len(low_bridges), 0)

        # Eyes face +Z front
        for eye_node in ("tripo_part_10", "tripo_part_11"):
            eye_verts = _get_positions(gltf, blob, meshes[node_map[eye_node]["mesh"]]["primitives"][0])
            self.assertGreater(min(v[2] for v in eye_verts), 0.02)

    def test_03_three_viewer_and_editor_wiring(self):
        tv = THREE_VIEWER_JS.read_text(encoding="utf-8")
        self.assertIn("tshirt%20female%20model.glb", tv)
        self.assertIn("FEMALE_TSHIRT_PART_ROLES", tv)
        for mapping in ("tripo_part_0: 'hair'", "tripo_part_1: 'body'", "tripo_part_2: 'tshirt'", "tripo_part_4: 'shorts'"):
            self.assertIn(mapping, tv)
        self.assertIn("name === 't-shirt'", tv)
        self.assertIn("currentModelType === 'tshirt'", tv)
        self.assertIn("activeLoadRequestId", tv)
        self.assertIn("clearActiveJerseyGroup", tv)
        self.assertIn("isJerseyModelRoot", tv)

        ed_js = EDITOR_JS.read_text(encoding="utf-8")
        self.assertIn("threeViewer.js?v=20261128_race_fix", ed_js)
        self.assertIn("modelyx_product_chosen", ed_js)
        self.assertIn("_syncOrderModalPieceUI", ed_js)

        ed_html = EDITOR_HTML.read_text(encoding="utf-8")
        self.assertIn("editor.js?v=20261128_race_fix", ed_html)
        self.assertIn("resetToNewDesign", ed_js)
        self.assertIn("modelyx_autosave_draft", ed_js)
        self.assertIn("modalBtnPieceShorts", ed_html)

    def test_04_live_http_routes_serve_glb_and_updated_viewer(self):
        glb_res = self.client.get("/static/assets/models/female/tshirt%20female%20model.glb")
        self.assertEqual(glb_res.status_code, 200)
        self.assertTrue(glb_res.content.startswith(b"glTF"))
        self.assertEqual(len(glb_res.content), FEMALE_TSHIRT_GLB.stat().st_size)

        tv_res = self.client.get("/static/js/editor/threeViewer.js")
        self.assertEqual(tv_res.status_code, 200)
        self.assertIn("tshirt%20female%20model.glb", tv_res.text)
        self.assertIn("activeLoadRequestId", tv_res.text)

        ed_res = self.client.get("/editor")
        self.assertEqual(ed_res.status_code, 200)
        self.assertIn("editor.js?v=20261128_race_fix", ed_res.text)

    def test_05_async_glb_race_guard_and_single_root_invariant(self):
        tv = THREE_VIEWER_JS.read_text(encoding="utf-8")
        ed_js = EDITOR_JS.read_text(encoding="utf-8")

        # 1. initViewer accepts initial (jerseyType, gender) and never hardcodes a duplicate load at boot
        m_init_viewer = re.search(
            r"export function initViewer\(([^)]*)\)\s*\{([\s\S]*?)\n\}",
            tv,
        )
        self.assertIsNotNone(m_init_viewer, "Missing initViewer()")
        init_sig, init_body = m_init_viewer.group(1), m_init_viewer.group(2)
        self.assertIn("initialJerseyType", init_sig)
        self.assertIn("initialGender", init_sig)
        self.assertNotIn("loadJerseyModel('sleeveless');", init_body)
        self.assertIn("loadJerseyModel(initialJerseyType", init_body)

        # 2. initEditor passes active design fit/silhouette directly and does not trigger a second boot load
        m_init_editor = re.search(
            r"export function initEditor\(\)\s*\{([\s\S]*?)bindControls\(\);",
            ed_js,
        )
        self.assertIsNotNone(m_init_editor, "Missing initEditor()")
        ed_init_body = m_init_editor.group(1)
        self.assertRegex(
            ed_init_body,
            r"initViewer\(\s*'jerseyCanvas'\s*,\s*currentDesign\.jerseyType\s*\|\|\s*'sleeveless'\s*,\s*currentDesign\.gender\s*\|\|\s*'male'\s*\)",
        )
        tail_after_init = ed_init_body.split("initViewer(", 1)[1]
        self.assertNotIn("loadJerseyModel(", tail_after_init)

        # 3. tryLoadGLB assigns activeLoadRequestId, sweeps stale roots, and cancels superseded async loads
        m_try_load = re.search(
            r"function tryLoadGLB\(path\)\s*\{([\s\S]*?)\n\}",
            tv,
        )
        self.assertIsNotNone(m_try_load, "Missing tryLoadGLB()")
        load_body = m_try_load.group(1)
        self.assertIn("const requestId = ++activeLoadRequestId;", load_body)
        self.assertGreaterEqual(load_body.count("clearActiveJerseyGroup()"), 2)
        self.assertGreaterEqual(load_body.count("if (requestId !== activeLoadRequestId)"), 3)
        self.assertIn("disposeObject3D(gltf.scene);", load_body)
        self.assertIn("jerseyGroup.userData.isJerseyModelRoot = true;", load_body)

        # Every scene.add of a GLTF root stays guarded behind stale-request check and clearActiveJerseyGroup()
        idx_guard = load_body.index("if (requestId !== activeLoadRequestId)")
        idx_clear = load_body.index("clearActiveJerseyGroup();", load_body.index("loader.load("))
        idx_add = load_body.index("scene.add(jerseyGroup);")
        self.assertLess(idx_guard, idx_clear)
        self.assertLess(idx_clear, idx_add)

        # 4. clearActiveJerseyGroup sweeps scene.children for any tracked model roots
        m_clear = re.search(
            r"function clearActiveJerseyGroup\(\)\s*\{([\s\S]*?)\n\}",
            tv,
        )
        self.assertIsNotNone(m_clear, "Missing clearActiveJerseyGroup()")
        clear_body = m_clear.group(1)
        self.assertIn("userData.isJerseyModelRoot", clear_body)
        self.assertIn("staleRoots.forEach(disposeObject3D)", clear_body)

    def test_06_female_tshirt_sleeve_uv_continuity_on_actual_glb(self):
        tv = THREE_VIEWER_JS.read_text(encoding="utf-8")
        m_uv = re.search(
            r"function applyTorsoConformalUVs[\s\S]*?\n\}",
            tv,
        )
        self.assertIsNotNone(m_uv, "Missing applyTorsoConformalUVs()")
        uv_fn = m_uv.group(0)
        self.assertNotIn("torsoRx * 1.15", uv_fn, "Old UV seam jump regression detected")
        self.assertIn("hasExtendedSleeves", uv_fn)

        m_rx = re.search(r"torsoRx\s*=\s*rangeX\s*\*\s*([0-9.]+)", uv_fn)
        self.assertIsNotNone(m_rx)
        torso_rx_ratio = float(m_rx.group(1))
        self.assertGreaterEqual(torso_rx_ratio, 0.25)
        self.assertLessEqual(torso_rx_ratio, 0.30)

        m_uhalf = re.search(r"const uHalf\s*=\s*isTshirtWithSleeves\s*\?\s*([0-9.]+)", uv_fn)
        self.assertIsNotNone(m_uhalf)
        u_half = float(m_uhalf.group(1))

        # Run actual vertex UV math against tripo_part_2 from female tshirt GLB
        _, _, _, gltf, blob = _parse_glb(FEMALE_TSHIRT_GLB)
        node_map = {n.get("name"): n for n in gltf["nodes"] if n.get("mesh") is not None}
        verts = _get_positions(gltf, blob, gltf["meshes"][node_map["tripo_part_2"]["mesh"]]["primitives"][0])
        xs = [v[0] for v in verts]
        zs = [v[2] for v in verts]
        min_x, max_x = min(xs), max(xs)
        min_z, max_z = min(zs), max(zs)
        range_x, range_z = max_x - min_x, max_z - min_z
        center_x = (min_x + max_x) / 2.0
        center_z = (min_z + max_z) / 2.0
        torso_rx = range_x * torso_rx_ratio
        torso_rz = range_z / 2.0

        def map_front_u(x, z):
            dx = x - center_x
            dz = z - center_z
            abs_dx = abs(dx)
            sign = 1.0 if dx >= 0 else -1.0
            if abs_dx <= torso_rx:
                nx = min(1.0, abs_dx / torso_rx)
                nz = max(0.0, abs(dz) / torso_rz)
                phi = math.atan2(nx, max(1e-4, nz))
                norm_phi = phi / (math.pi / 2.0)
                w = (nz * nz) / (nx * nx + nz * nz + 1e-5)
                t_horiz = min(1.0, max(0.0, w * nx + (1.0 - w) * norm_phi))
                return 0.50 + sign * t_horiz * u_half
            sleeve_start = 0.50 + u_half
            sleeve_width = max(0.04, 0.98 - sleeve_start)
            span_r = max(1e-4, (max_x - center_x) - torso_rx)
            sleeve_t = min(1.0, max(0.0, (dx - torso_rx) / span_r))
            return sleeve_start + sleeve_t * sleeve_width

        # Verify smooth monotonic transition across torso -> right sleeve cuff
        u_before = map_front_u(center_x + torso_rx - 0.0005, center_z)
        u_seam = map_front_u(center_x + torso_rx, center_z)
        u_after = map_front_u(center_x + torso_rx + 0.0005, center_z)
        u_cuff = map_front_u(max_x, center_z)
        self.assertLess(abs(u_before - u_seam), 0.01)
        self.assertLess(abs(u_after - u_seam), 0.01)
        self.assertGreaterEqual(u_after, u_seam)
        self.assertGreater(u_cuff, u_after)
        self.assertLessEqual(u_cuff, 0.99)

    def test_07_all_four_silhouette_and_gender_glbs_valid(self):
        routes = [
            "/static/assets/models/male/trey.glb",
            "/static/assets/models/male/Regular+T-Shirt+Jersey+With+Sleeves.glb",
            "/static/assets/models/female/(Female)+Sleeveless+Basketball+Jersey.glb",
            "/static/assets/models/female/tshirt%20female%20model.glb",
        ]
        for route in routes:
            res = self.client.get(route)
            self.assertEqual(res.status_code, 200, f"Failed serving {route}")
            self.assertTrue(res.content.startswith(b"glTF"), f"Invalid GLB header on {route}")


if __name__ == "__main__":
    unittest.main()
