import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch
from fastapi import FastAPI
from fastapi.testclient import TestClient
from dashboard import plugin_api

class PluginTest(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory()
        self.addCleanup(self.folder.cleanup)
        patcher = patch.object(plugin_api, "db_path", lambda:Path(self.folder.name) / "projects.db")
        patcher.start()
        self.addCleanup(patcher.stop)
        app = FastAPI()
        app.include_router(plugin_api.router)
        self.client = TestClient(app)

    def test_lifecycle_and_profile_isolation(self):
        path = "/index"
        payload = {"name":"Oracle VPS","description":"Sandbox operations","drive":"https://drive.google.com/drive/folders/example","sessions":["s-1","s-1","s-2"]}
        r = self.client.post(path, json=payload, params={"profile":"operations"})
        self.assertEqual(r.status_code,201,r.text)
        item = path + "/" + r.json()["id"]
        self.assertEqual(self.client.get(path,params={"profile":"other"}).json(),{"projects":[]})
        self.assertEqual(self.client.get(path,params={"profile":"operations"}).json()["projects"][0]["sessions"],["s-1","s-2"])
        self.assertEqual(self.client.put(item,json=payload,params={"profile":"other"}).status_code,404)
        self.assertEqual(self.client.put(item,json={**payload,"sessions":["s-2"]},params={"profile":"operations"}).status_code,200)
        self.assertEqual(self.client.get(path,params={"profile":"operations"}).json()["projects"][0]["sessions"],["s-2"])
        self.assertEqual(self.client.delete(item,params={"profile":"other"}).status_code,404)
        self.assertEqual(self.client.delete(item,params={"profile":"operations"}).status_code,200)
        self.assertEqual(self.client.get(path,params={"profile":"operations"}).json(),{"projects":[]})

    def test_concurrent_drops_and_duplicate_links(self):
        profile = {"profile":"ops"}
        key = self.client.post("/index", params=profile, json={"name":"Stress"}).json()["id"]
        route = f"/index/{key}/link"
        def drop(n):
            return plugin_api.add_link(key, plugin_api.SessionLink(session=f"s-{n}"), "ops")
        with ThreadPoolExecutor(max_workers=12) as pool:
            list(pool.map(drop, [*range(200), *range(100)]))
        sessions = self.client.get("/index", params=profile).json()["projects"][0]["sessions"]
        self.assertEqual(len(sessions), 200)
        self.assertEqual(set(sessions), {f"s-{i}" for i in range(200)})
        self.assertEqual(self.client.post(route,params={"profile":"other"},json={"session":"s-200"}).status_code,404)
        self.assertEqual(self.client.post(route,params=profile,json={"session":"../invalid"}).status_code,422)

    def test_rejects_invalid_inputs(self):
        for url in ("javascript:alert(1)", "https://drive.google.com@evil.example/", "http://drive.google.com"):
            self.assertEqual(self.client.post("/index",json={"name":"test","drive":url}).status_code,422)
        self.assertEqual(self.client.post("/index",json={"name":"  "}).status_code,422)
        self.assertEqual(self.client.post("/index?profile=../other",json={"name":"test"}).status_code,422)

if __name__ == "__main__":
    unittest.main()
