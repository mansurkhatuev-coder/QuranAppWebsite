#!/usr/bin/env python3
"""Verify a decrypted Supabase recovery archive without printing object paths."""
import hashlib
import json
import sys
from pathlib import Path, PurePosixPath


def fail(message):
    print(message, file=sys.stderr)
    raise SystemExit(1)


def main():
    if len(sys.argv) != 2:
        fail("Usage: verify-backup.py <extracted-backup-directory>")
    root = Path(sys.argv[1]).resolve()
    manifest_path = root / "storage-manifest.json"
    database_files = [root / name for name in ("roles.sql", "schema.sql", "data.sql")]
    if not manifest_path.is_file() or any(not path.is_file() or path.stat().st_size == 0 for path in database_files):
        fail("Recovery archive is missing its manifest or a database SQL dump.")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except Exception:
        fail("Storage manifest cannot be read.")
    objects = manifest.get("objects")
    if not isinstance(objects, list):
        fail("Storage manifest has an invalid object list.")
    seen = set()
    total_bytes = 0
    for item in objects:
        bucket = item.get("bucket")
        name = item.get("name")
        if not isinstance(bucket, str) or not isinstance(name, str):
            fail("Storage manifest has an invalid object entry.")
        bucket_rel = PurePosixPath(bucket)
        if bucket_rel.is_absolute() or len(bucket_rel.parts) != 1 or bucket_rel.parts[0] in ("", ".", ".."):
            fail("Storage manifest contains an invalid bucket id.")
        rel = PurePosixPath(name)
        if rel.is_absolute() or not rel.parts or any(p in ("", ".", "..") for p in rel.parts):
            fail("Storage manifest contains an unsafe path.")
        file_path = (root / "storage" / bucket).joinpath(*rel.parts).resolve()
        if not file_path.is_relative_to(root / "storage" / bucket) or not file_path.is_file():
            fail("A Storage object is missing from the recovered archive.")
        rel_id = f"{bucket}/{name}"
        if rel_id in seen:
            fail("Storage manifest contains a duplicate path.")
        seen.add(rel_id)
        digest = hashlib.sha256()
        size = 0
        with file_path.open("rb") as stream:
            while True:
                chunk = stream.read(1024 * 1024)
                if not chunk:
                    break
                size += len(chunk)
                digest.update(chunk)
        if size != int(item.get("size", -1)) or digest.hexdigest() != item.get("sha256"):
            fail("A recovered Storage object failed its size or SHA-256 check.")
        total_bytes += size
    if len(objects) != int(manifest.get("object_count", -1)) or total_bytes != int(manifest.get("total_bytes", -1)):
        fail("Storage manifest totals do not match the recovered objects.")
    expected_paths = {str((Path(bucket) / Path(*PurePosixPath(name).parts)).as_posix()) for bucket, name in ((x["bucket"], x["name"]) for x in objects)}
    actual_paths = set()
    storage_root = root / "storage"
    for path in storage_root.rglob("*"):
        if path.is_file():
            actual_paths.add(path.relative_to(storage_root).as_posix())
    if actual_paths != expected_paths:
        fail("Recovered Storage file set does not match the manifest.")
    print(f"Recovery files verified: {len(objects)} Storage objects; {total_bytes} bytes; database SQL dumps present.")


if __name__ == "__main__":
    main()


