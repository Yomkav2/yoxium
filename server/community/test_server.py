import concurrent.futures
import datetime as dt
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path
from http.server import BaseHTTPRequestHandler
from server import ApiError, Handler, Service, ThreadingHTTPServer, TZ, PREFIX


class CommunityTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.service = Service(str(Path(self.directory.name) / "test.sqlite3"), "http://unused/session")
        self.premium = {"discordId": "101", "displayName": "Listener <script>", "hasPremium": True}
        self.free = {"discordId": "202", "displayName": "Free", "hasPremium": False}
        self.tracks = [{"id": "123", "provider": "yandex", "title": "Song", "artist": "Artist", "streamRef": {"token": "MUST_NOT_LEAK"}, "token": "MUST_NOT_LEAK", "durationMs": 123000, "cover": "https://127.0.0.1/private"}]

    def tearDown(self):
        self.directory.cleanup()

    def test_premium_only_publishing_but_anonymous_reading_and_distinct_provider_links(self):
        with self.assertRaises(ApiError) as denied:
            self.service.publish(self.free, {"provider": "yandex", "tracks": self.tracks})
        self.assertEqual(denied.exception.status, 403)
        first = self.service.publish(self.premium, {"provider": "yandex", "tracks": self.tracks})
        shared = self.service.share(first["id"])
        self.assertNotIn("MUST_NOT_LEAK", json.dumps(shared))
        self.assertIsNone(shared["tracks"][0]["cover"])
        self.assertEqual(shared["title"], "Liked by Listener <script>")
        second = self.service.publish(self.premium, {"provider": "soundcloud", "tracks": [{**self.tracks[0], "provider": "soundcloud"}]})
        self.assertNotEqual(first["id"], second["id"])
        with self.assertRaises(ApiError):
            self.service.publish(self.premium, {"provider": "all", "tracks": self.tracks})

    def test_concurrent_republish_preserves_the_original_public_link(self):
        def publish(_):
            return self.service.publish(self.premium, {"provider": "yandex", "tracks": self.tracks})["id"]
        with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
            ids = list(pool.map(publish, range(8)))
        self.assertEqual(len(set(ids)), 1)
        self.assertEqual(self.service.share(ids[0])["tracks"][0]["title"], "Song")

    def test_real_session_contract_bearer_auth_and_expiry_vs_gateway_errors(self):
        premium = self.premium
        class SessionHandler(BaseHTTPRequestHandler):
            def log_message(self, *_):
                pass
            def do_GET(self):
                auth = self.headers.get("Authorization", "")
                if auth == "Bearer valid_premium_test_token_000":
                    status, body = 200, {"ok": True, **premium}
                elif auth == "Bearer expired_test_token_00000000":
                    status, body = 401, {"error": "invalid_token"}
                else:
                    status, body = 503, {"error": "internal_error"}
                self.send_response(status)
                self.end_headers()
                self.wfile.write(json.dumps(body).encode())
        server = ThreadingHTTPServer(("127.0.0.1", 0), SessionHandler)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.service.session_url = f"http://127.0.0.1:{server.server_port}/api/yoxium/session"
        try:
            account = self.service.authenticate("valid_premium_test_token_000")
            self.assertEqual(account["discordId"], "101")
            self.assertTrue(account["hasPremium"])
            for token, status, code in [("expired_test_token_00000000", 401, "session_expired"), ("gateway_test_token_00000000", 503, "session_unavailable")]:
                with self.assertRaises(ApiError) as failed:
                    self.service.authenticate(token)
                self.assertEqual((failed.exception.status, failed.exception.code), (status, code))
        finally:
            server.shutdown()
            server.server_close()

    def test_real_ranks_periods_retry_and_two_devices_do_not_double_count(self):
        today = dt.datetime.now(TZ).date()
        this_day, old_day = today.isoformat(), (today.replace(day=1) - dt.timedelta(days=1)).isoformat()
        self.service.sync(self.premium, {"days": {this_day: 3600, old_day: 7200}})
        self.service.sync(self.premium, {"days": {this_day: 3600, old_day: 7200}})
        self.service.sync(self.free, {"days": {this_day: 5000}})
        month = self.service.leaderboard("month", "101")
        self.assertEqual(month["me"]["seconds"], 3600)
        self.assertEqual(month["me"]["rank"], 2)
        all_time = self.service.leaderboard("all-time", "101")
        self.assertEqual(all_time["me"]["seconds"], 10800)
        self.assertEqual(all_time["me"]["rank"], 1)
        self.service.sync(self.premium, {"days": {this_day: 1000}})
        self.assertEqual(self.service.leaderboard("month", "101")["me"]["seconds"], 3600)
        with self.assertRaises(ApiError):
            self.service.sync(self.free, {"days": {this_day: 86401}})
        with self.assertRaises(ApiError):
            self.service.sync(self.free, {"days": {this_day.replace("-", ""): 3600}})

    def test_http_premium_gate_anonymous_import_and_html_escaping(self):
        self.service.authenticate = lambda token: self.free if token == "free" else self.premium
        server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        server.service = self.service
        threading.Thread(target=server.serve_forever, daemon=True).start()
        base = f"http://127.0.0.1:{server.server_port}"
        try:
            data = json.dumps({"provider": "yandex", "tracks": self.tracks}).encode()
            request = urllib.request.Request(base + PREFIX + "/shares", data=data, headers={"Authorization": "Bearer free"})
            with self.assertRaises(urllib.error.HTTPError) as denied:
                urllib.request.urlopen(request)
            self.assertEqual(denied.exception.code, 403)
            denied.exception.close()
            request = urllib.request.Request(base + PREFIX + "/shares", data=data, headers={"Authorization": "Bearer premium"})
            with urllib.request.urlopen(request) as response:
                published = json.load(response)
            with urllib.request.urlopen(base + PREFIX + "/shares/" + published["id"]) as response:
                self.assertEqual(len(json.load(response)["tracks"]), 1)
            with urllib.request.urlopen(base + "/yoxium/liked/" + published["id"]) as response:
                page = response.read().decode()
            self.assertIn("&lt;script&gt;", page)
            self.assertNotIn("<script>", page)
            self.assertIn("yoxium://liked/" + published["id"], page)
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
