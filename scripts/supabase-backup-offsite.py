#!/usr/bin/env python3
"""Export all Supabase Storage objects for an encrypted off-site recovery archive."""
import base64
import datetime as dt
import hashlib
import json
import os
import sys
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path, PurePosixPath

REF = os.environ.get("SUPABASE_PROJECT_REF", "").strip()
TOKEN = os.environ.get("SUPABASE_ACCESS_TOKEN", "").strip()
OUT = Path(os.environ.get("BACKUP_DIR", "backup-out"))
BASE = f"https://{REF}.supabase.co"
UA = "WaydeanEncryptedBackup/1.0"


def stop(message):
    print(message, file=sys.stderr)
    raise SystemExit(1)


def management_query(sql):
    url = f"https://api.supabase.com/v1/projects/{REF}/database/query"
    payload = json.dumps({"query": sql}).encode("utf-8")
    req = urllib.request.Request(url, data=payload, method="POST", headers={
        "Authorization": f"Bearer {TOKEN}",
        "Accept": "application/json",
        "Content-Type": "application/json",
        "User-Agent": UA,
    })
    try:
        with urllib.request.urlopen(req, timeout=90) as response:
            data = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        stop(f"Could not read Storage inventory from Supabase (HTTP {exc.code}); response suppressed.")
    except Exception:
        stop("Could not read Storage inventory from Supabase; response details suppressed.")
    if isinstance(data, dict):
        for key in ("result", "data", "rows"):
            if isinstance(data.get(key), list):
                data = data[key]
                break
    if not isinstance(data, list):
        stop("Unexpected Storage inventory response; details suppressed.")
    return data


def management_service_key():
    url = f"https://api.supabase.com/v1/projects/{REF}/api-keys?reveal=true"
    req = urllib.request.Request(url, headers={
        "Authorization": f"Bearer {TOKEN}",
        "Accept": "application/json",
        "User-Agent": UA,
    })
    try:
        with urllib.request.urlopen(req, timeout=60) as response:
            rows = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        stop(f"Could not retrieve the project Storage API credential (HTTP {exc.code}); response suppressed.")
    except Exception:
        stop("Could not retrieve the project Storage API credential; details suppressed.")
    if isinstance(rows, dict):
        rows = rows.get("keys") or rows.get("data") or []
    if not isinstance(rows, list):
        stop("Unexpected project API-key response; no credential values were logged.")
    for row in rows:
        if not isinstance(row, dict):
            continue
        candidate = row.get("api_key") or row.get("value") or row.get("key")
        if not isinstance(candidate, str) or candidate.count(".") != 2:
            continue
        try:
            payload = candidate.split(".")[1]
            payload += "=" * (-len(payload) % 4)
            claims = json.loads(base64.urlsafe_b64decode(payload).decode("utf-8"))
        except Exception:
            continue
        if claims.get("role") == "service_role":
            return candidate
    stop("A legacy service-role JWT is unavailable; Storage export stopped without logging key values.")


def safe_relative(name):
    path = PurePosixPath(name)
    if path.is_absolute() or not path.parts or any(part in ("", ".", "..") for part in path.parts):
        stop("Storage contains an unsafe object path; export stopped.")
    return path


def list_inventory():
    rows = management_query("""
        select b.id as bucket_id, b.public,
               o.name as object_name, o.metadata->>'size' as expected_size
        from storage.buckets b
        left join storage.objects o on o.bucket_id = b.id
        order by b.id, o.name
    """)
    buckets = {}
    objects = []
    for row in rows:
        if not isinstance(row, dict) or not isinstance(row.get("bucket_id"), str):
            stop("Storage inventory contains an invalid entry; export stopped.")
        bucket_id = row["bucket_id"]
        if len(safe_relative(bucket_id).parts) != 1:
            stop("Storage inventory contains an invalid bucket id; export stopped.")
        public_value = row.get("public")
        is_public = public_value if isinstance(public_value, bool) else str(public_value).lower() == "true"
        buckets[bucket_id] = is_public
        name = row.get("object_name")
        if name is None:
            continue
        if not isinstance(name, str):
            stop("Storage inventory contains an invalid object path; export stopped.")
        safe_relative(name)
        size = row.get("expected_size")
        objects.append({"bucket": bucket_id, "name": name, "expected_size": int(size) if size is not None else None})
    if not buckets:
        stop("No Storage buckets were returned; refusing to create an empty Storage backup.")
    return buckets, objects


def download_object(bucket_id, object_name, auth, destination):
    encoded_name = urllib.parse.quote(object_name, safe="/")
    url = f"{BASE}/storage/v1/object/{urllib.parse.quote(bucket_id, safe='')}/{encoded_name}"
    req = urllib.request.Request(url, headers=auth)
    digest = hashlib.sha256()
    size = 0
    try:
        with urllib.request.urlopen(req, timeout=300) as response, destination.open("wb") as out:
            while True:
                chunk = response.read(1024 * 1024)
                if not chunk:
                    break
                out.write(chunk)
                digest.update(chunk)
                size += len(chunk)
    except urllib.error.HTTPError as exc:
        stop(f"Storage object download failed (HTTP {exc.code}); object path suppressed.")
    except Exception:
        stop("Storage object download failed; object path and response suppressed.")
    return size, digest.hexdigest()


def main():
    if not REF or not TOKEN:
        stop("Missing required Supabase backup configuration.")
    OUT.mkdir(parents=True, exist_ok=True)
    service_key = management_service_key()
    auth = {"apikey": service_key, "Authorization": f"Bearer {service_key}", "User-Agent": UA}
    buckets, objects = list_inventory()
    manifest = {
        "format": "waydean-storage-manifest-v1",
        "project_ref": REF,
        "exported_at": dt.datetime.now(dt.timezone.utc).isoformat(),
        "buckets": [],
        "objects": [],
    }
    by_bucket = {bucket_id: {"id": bucket_id, "public": public, "object_count": 0, "bytes": 0} for bucket_id, public in buckets.items()}
    total_bytes = 0
    for item in objects:
        bucket_id = item["bucket"]
        bucket_root = OUT / "storage" / bucket_id
        relative = safe_relative(item["name"])
        target = bucket_root.joinpath(*relative.parts)
        bucket_root.mkdir(parents=True, exist_ok=True)
        target.parent.mkdir(parents=True, exist_ok=True)
        if target.exists():
            stop("Duplicate Storage object path detected; export stopped.")
        size, sha256 = download_object(bucket_id, item["name"], auth, target)
        if item["expected_size"] is not None and item["expected_size"] != size:
            stop("Storage object size verification failed; object path suppressed.")
        manifest["objects"].append({"bucket": bucket_id, "name": item["name"], "size": size, "sha256": sha256})
        by_bucket[bucket_id]["object_count"] += 1
        by_bucket[bucket_id]["bytes"] += size
        total_bytes += size
    manifest["buckets"] = sorted(by_bucket.values(), key=lambda x: x["id"])
    manifest["object_count"] = len(manifest["objects"])
    manifest["total_bytes"] = total_bytes
    (OUT / "storage-manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Storage export complete: {manifest['object_count']} objects in {len(buckets)} buckets; {total_bytes} bytes. Object names and contents were not logged.")


if __name__ == "__main__":
    main()


