import os, json, urllib.request
from dotenv import load_dotenv

base   = os.environ["INTEGRATION_PROXY_URL"]
job_id = "5b52ed18-f66e-46a6-a03b-88132d5489bd"
key    = "sk-emergent-b2b99E86a49204991D"
req = urllib.request.Request(
    base + "/stripe/sandboxes",
    data=json.dumps({"job_id": job_id}).encode(),
    headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
    method="POST",
)
try:
    with urllib.request.urlopen(req) as r:
        sandbox = json.load(r)
except urllib.error.HTTPError as e:
    body = e.read().decode()
    print(f"PROVISIONING FAILED {e.code}: {body[:400]}")
    raise SystemExit(1)

env_path = "/app/backend/.env"
load_dotenv(env_path)
updates = {
    "STRIPE_SECRET_KEY": sandbox.get("sandbox_secret_key", ""),
    "STRIPE_PUBLISHABLE_KEY": sandbox.get("sandbox_publishable_key", ""),
    "STRIPE_ACCOUNT_ID": sandbox.get("sandbox_account_id", ""),
    "STRIPE_WEBHOOK_SECRET": sandbox.get("preview_webhook_secret", ""),
    "STRIPE_MODE": "test",
}
lines = open(env_path).read().splitlines()
existing = {}
for ln in lines:
    if "=" in ln:
        k, v = ln.split("=", 1)
        existing[k.strip()] = v.strip().strip('"')

changed = []
for k, v in updates.items():
    cur = os.environ.get(k, "")
    if cur == v and v:
        continue  # already injected at runtime and matches
    if existing.get(k) != v:
        changed.append(k)

# rewrite .env preserving other lines
out = []
seen = set()
for ln in lines:
    k = ln.split("=", 1)[0].strip() if "=" in ln else None
    if k in updates:
        out.append(f'{k}="{updates[k]}"')
        seen.add(k)
    else:
        out.append(ln)
for k, v in updates.items():
    if k not in seen:
        out.append(f'{k}="{v}"')
open(env_path, "w").write("\n".join(out) + "\n")

def mask(s): return (s[:7] + "..." + s[-4:]) if s and len(s) > 12 else ("set" if s else "MISSING")
print("sandbox provisioned; account:", sandbox.get("sandbox_account_id", "n/a"))
print("keys updated in .env:", changed or "none (already current)")
print("STRIPE_SECRET_KEY:", mask(os.environ.get("STRIPE_SECRET_KEY", "")), "->", mask(updates["STRIPE_SECRET_KEY"]))
print("STRIPE_WEBHOOK_SECRET:", mask(updates["STRIPE_WEBHOOK_SECRET"]))
print("onboarding_url:", sandbox.get("onboarding_url", "n/a"))
