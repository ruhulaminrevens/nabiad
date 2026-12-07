"""Bridge 1.8.1: one Supabase sign-in is reused until shortly before it expires (no network)."""
import unittest
from unittest.mock import patch

import bridge

CFG = {"supabase_url": "https://example.invalid", "supabase_anon_key": "anon"}


class LoginCache(unittest.TestCase):
    def setUp(self):
        bridge._TOKENS.clear()
        self.calls = []

    def fake(self, method, url, headers, payload=None, _retry=True):
        self.calls.append(payload)
        return {"access_token": f"t{len(self.calls)}", "expires_in": 3600}

    def test_reused_then_fresh(self):
        with patch("bridge.http_json", self.fake):
            a = bridge.sb_login(CFG, ("b@x", "pw"))
            b = bridge.sb_login(CFG, ("b@x", "pw"))
            self.assertEqual((a["Authorization"], b["Authorization"], len(self.calls)), ("Bearer t1", "Bearer t1", 1))
            self.assertEqual(bridge.sb_login(CFG, ("b@x", "pw"), fresh=True)["Authorization"], "Bearer t2")
            self.assertEqual(bridge.sb_login(CFG, ("b@x", "other"))["Authorization"], "Bearer t3")  # other password, own token

    def test_expired_token_signs_in_again(self):
        with patch("bridge.http_json", self.fake), patch("bridge.time.time", side_effect=[0, 3301, 3301]):
            bridge.sb_login(CFG, ("b@x", "pw"))
            bridge.sb_login(CFG, ("b@x", "pw"))
        self.assertEqual(len(self.calls), 2)

    def test_returned_headers_are_copies(self):
        with patch("bridge.http_json", self.fake):
            h = bridge.sb_login(CFG, ("b@x", "pw")); h["Authorization"] = "x"
            self.assertEqual(bridge.sb_login(CFG, ("b@x", "pw"))["Authorization"], "Bearer t1")


if __name__ == "__main__":
    unittest.main()
