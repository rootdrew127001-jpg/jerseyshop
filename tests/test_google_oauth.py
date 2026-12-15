import unittest
from urllib.parse import urlparse, parse_qs
from app.services.google_auth_service import get_google_auth_url
from app.core.config import GOOGLE_CLIENT_ID, GOOGLE_REDIRECT_URI

def resolve_coroutine(coro):
    try:
        coro.send(None)
    except StopIteration as e:
        return e.value
    import asyncio
    return asyncio.run(coro)

class TestGoogleOAuthAccountChooser(unittest.TestCase):
    def test_google_auth_url_structure_and_parameters(self):
        url = resolve_coroutine(get_google_auth_url())
        self.assertTrue(url.startswith("https://accounts.google.com/o/oauth2/v2/auth?"))
        self.assertNotIn(" ", url)

        parsed_url = urlparse(url)
        params = parse_qs(parsed_url.query)

        self.assertIn("prompt", params)
        self.assertEqual(params["prompt"][0], "select_account consent")

        self.assertIn("access_type", params)
        self.assertEqual(params["access_type"][0], "offline")

        self.assertIn("include_granted_scopes", params)
        self.assertEqual(params["include_granted_scopes"][0], "true")

        self.assertIn("scope", params)
        self.assertEqual(params["scope"][0], "openid email profile")

        self.assertIn("client_id", params)
        self.assertEqual(params["client_id"][0], GOOGLE_CLIENT_ID)

        self.assertIn("redirect_uri", params)
        self.assertEqual(params["redirect_uri"][0], GOOGLE_REDIRECT_URI)

        self.assertIn("response_type", params)
        self.assertEqual(params["response_type"][0], "code")

if __name__ == "__main__":
    unittest.main()
