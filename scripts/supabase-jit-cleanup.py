#!/usr/bin/env python3
"""Remove only the one-hour postgres role added for the current backup run."""
import json
import os
import sys
import time
import urllib.error
import urllib.request

REF = os.environ.get("SUPABASE_PROJECT_REF", "").strip()
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "").strip()
BASE = f"https://api.supabase.com/v1/projects/{REF}"
HEADERS = {
    "Authorization": f"Bearer {TOKEN}",
    "Accept": "application/json",
    "Content-Type": "application/json",
}


def request_json(url, method="GET", payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(url, data=data, method=method, headers=HEADERS)
    with urllib.request.urlopen(request, timeout=60) as response:
        raw = response.read()
    return json.loads(raw) if raw else {}


def fail(message):
    print(message, file=sys.stderr)
    raise SystemExit(1)


def main():
    if not REF or not TOKEN:
        fail("Missing temporary-access cleanup configuration.")
    try:
        profile = request_json("https://api.supabase.com/v1/profile")
        user_id = profile.get("gotrue_id")
        access_list = request_json(BASE + "/database/jit/list")
    except Exception:
        fail("Could not read the current temporary-access mapping; details suppressed.")
    if not user_id or not isinstance(access_list, dict):
        fail("Temporary-access response was incomplete; details suppressed.")
    items = access_list.get("items") or []
    mapping = next((item for item in items if isinstance(item, dict) and item.get("user_id") == user_id), None)
    if not mapping:
        print("No temporary mapping remains for this backup token.")
        return

    roles = mapping.get("user_roles") or []
    now_ms = int(time.time() * 1000)
    candidates = []
    for role in roles:
        if not isinstance(role, dict) or role.get("role") != "postgres":
            continue
        try:
            expiry = int(role.get("expires_at"))
        except (TypeError, ValueError):
            continue
        networks = role.get("allowed_networks") or {}
        cidrs = networks.get("allowed_cidrs") or []
        if now_ms < expiry <= now_ms + 60 * 60 * 1000 and len(cidrs) == 1 and str(cidrs[0].get("cidr", "")).endswith("/32"):
            candidates.append(role)
    if len(candidates) != 1:
        fail("Could not uniquely identify the one-hour runner-scoped postgres grant; no mapping was changed.")

    candidate = candidates[0]
    previous_roles = [role for role in roles if role is not candidate]
    try:
        if previous_roles:
            request_json(BASE + "/database/jit", method="PUT", payload={"user_id": user_id, "roles": previous_roles})
        else:
            try:
                request_json(BASE + "/database/jit/" + user_id, method="DELETE")
            except urllib.error.HTTPError:
                # Empty role mapping is also fail-closed if removal is unavailable.
                request_json(BASE + "/database/jit", method="PUT", payload={"user_id": user_id, "roles": []})
    except Exception:
        fail("Could not remove the temporary role; its one-hour expiry remains active as a fallback.")

    try:
        verified = request_json(BASE + "/database/jit/list")
        current = next((item for item in (verified.get("items") or []) if isinstance(item, dict) and item.get("user_id") == user_id), None)
        remaining_roles = current.get("user_roles") or [] if current else []
        active_postgres = any(
            isinstance(role, dict)
            and role.get("role") == "postgres"
            and (role.get("expires_at") is None or int(role.get("expires_at")) > int(time.time() * 1000))
            for role in remaining_roles
        )
        if active_postgres:
            fail("A postgres role is still active after cleanup; the temporary expiry remains in place.")
    except SystemExit:
        raise
    except Exception:
        fail("Could not verify temporary-role removal; the one-hour expiry remains in place.")
    print("Temporary postgres role revoked; previous non-postgres roles preserved.")


if __name__ == "__main__":
    main()
