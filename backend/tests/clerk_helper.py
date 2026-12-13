"""Creates/reuses Clerk dev test users and prints a fresh session JWT. Never prints secrets."""
import os, sys, json, urllib.request, urllib.error
from dotenv import load_dotenv; load_dotenv("/app/backend/.env")
SK = os.environ["CLERK_SECRET_KEY"]
def bapi(path, body=None, method="POST"):
    req = urllib.request.Request("https://api.clerk.com/v1" + path, data=json.dumps(body).encode() if body is not None else None, method=method,
        headers={"Authorization": "Bearer " + SK, "Content-Type": "application/json", "User-Agent": "emergent-test"})
    return json.load(urllib.request.urlopen(req))
def user(email, first, last):
    found = bapi(f"/users?email_address={urllib.parse.quote(email)}", method="GET")
    if found: return found[0]
    return bapi("/users", {"email_address": [email], "password": "Nexus-Test-2025!", "skip_password_checks": True, "first_name": first, "last_name": last})
import urllib.parse
email, first, last, what = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
u = user(email, first, last)
if what == "ticket":
    print(bapi("/sign_in_tokens", {"user_id": u["id"], "expires_in_seconds": 900})["token"])
else:
    s = bapi("/sessions", {"user_id": u["id"]})
    print(bapi(f"/sessions/{s['id']}/tokens", {"expires_in_seconds": 900})["jwt"])
