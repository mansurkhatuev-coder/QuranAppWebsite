#!/usr/bin/env bash
# Supplemental export of public.* rows and auth.users metadata through the
# Supabase Management API. This is not a full or restore-tested database backup.
# Requires SUPABASE_ACCESS_TOKEN.
#
# Writes JSON files under BACKUP_DIR (default ./backup-out).
# Uses curl (not Python urllib) — api.supabase.com blocks urllib via Cloudflare.
set -euo pipefail

REF="${SUPABASE_PROJECT_REF:-rivjkiksknnesahrvamf}"
BACKUP_DIR="${BACKUP_DIR:-backup-out}"
PAGE_SIZE="${BACKUP_PAGE_SIZE:-1000}"
UA="Mozilla/5.0 (compatible; WaydeanBackup/1.0; +https://waydean.ru)"

if [[ -z "${SUPABASE_ACCESS_TOKEN:-}" ]]; then
  echo "Missing SUPABASE_ACCESS_TOKEN" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
SUMMARY_FILE="$BACKUP_DIR/.tables.tsv"
: >"$SUMMARY_FILE"
BODY="$(mktemp)"
RESP="$(mktemp)"
HDRS="$(mktemp)"
trap 'rm -f "$BODY" "$RESP" "$HDRS"' EXIT

mgmt_query() {
  local sql="$1"
  python3 -c 'import json,sys; json.dump({"query": sys.stdin.read()}, sys.stdout, ensure_ascii=False)' <<<"$sql" >"$BODY"
  local code
  code="$(
    curl -sS -o "$RESP" -w "%{http_code}" \
      -X POST "https://api.supabase.com/v1/projects/${REF}/database/query" \
      -H "Authorization: Bearer ${SUPABASE_ACCESS_TOKEN}" \
      -H "Content-Type: application/json" \
      -H "Accept: application/json" \
      -H "User-Agent: ${UA}" \
      --data-binary @"$BODY"
  )"
  if [[ "$code" != "200" && "$code" != "201" ]]; then
    echo "Management API HTTP $code for query:" >&2
    head -c 2000 "$RESP" >&2 || true
    echo >&2
    return 1
  fi
}

# Fallback if discovery fails (known Waydean tables).
FALLBACK_TABLES=(
  academy_answers
  academy_course_feedback
  academy_final_exam_entries
  academy_giveaway_settings
  academy_lesson_teachers
  academy_lessons
  academy_org_members
  academy_orgs
  academy_participants
  academy_public_hub_lessons
  academy_public_hubs
  academy_questions
  academy_session_hosts
  academy_sessions
  academy_students
  academy_teachers
  analytics_daily
  analytics_events
  analytics_installations
  analytics_social_daily
  app_release
  ce_locale_draft
  content_manifest
  drewo_presence
  drewo_tree_stats
  dua_items
  home_announcements
  home_daily_pools
  store_download_days
  store_download_meta
)

echo "Discovering public tables…"
TABLES=()
if mgmt_query "select tablename from pg_tables where schemaname = 'public' order by 1;"; then
  mapfile -t TABLES < <(python3 - "$RESP" <<'PY'
import json, sys
raw = open(sys.argv[1], encoding="utf-8").read()
data = json.loads(raw)
# API may return a bare list or {"result":[...]} / nested shapes.
if isinstance(data, dict):
    for key in ("result", "data", "rows"):
        if isinstance(data.get(key), list):
            data = data[key]
            break
if not isinstance(data, list):
    raise SystemExit("unexpected table-list response shape")
for row in data:
    if isinstance(row, dict):
        name = row.get("tablename") or row.get("table_name")
        if name:
            print(name)
PY
) || TABLES=()
fi

if [[ ${#TABLES[@]} -eq 0 ]]; then
  echo "Discovery empty/failed — using fallback table list"
  TABLES=("${FALLBACK_TABLES[@]}")
fi

echo "Tables (${#TABLES[@]}): ${TABLES[*]}"

python3 - "$BACKUP_DIR/meta.json" "$REF" <<'PY'
import json, sys, datetime
path, ref = sys.argv[1], sys.argv[2]
meta = {
    "exported_at": datetime.datetime.now(datetime.timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
    "project_ref": ref,
    "version": 1,
    "format": "json-tables",
    "note": "Supplemental table export only. Database schema, roles, functions, Storage object bodies, and auth password hashes are not included. Do not treat this as a full or restore-tested backup.",
}
with open(path, "w", encoding="utf-8") as f:
    json.dump(meta, f, ensure_ascii=False, indent=2)
    f.write("\n")
PY

export_table() {
  local schema="$1"
  local table="$2"
  local out="$3"
  local fq="${schema}.${table}"
  local use_keyset=0
  local snapshot_at=""
  echo "Export ${fq}"

  local total
  if [[ "$fq" == "public.analytics_events" ]]; then
    use_keyset=1
    mgmt_query "select count(*)::bigint as n, max(created_at) as snapshot_at from public.analytics_events;"
    local snapshot_summary
    snapshot_summary="$(python3 - "$RESP" <<'PY'
import json, sys
data = json.loads(open(sys.argv[1], encoding="utf-8").read())
if isinstance(data, dict):
    for key in ("result", "data", "rows"):
        if isinstance(data.get(key), list):
            data = data[key]
            break
if not isinstance(data, list) or not data or not isinstance(data[0], dict):
    raise SystemExit("unexpected analytics_events count response")
row = data[0]
snapshot_at = row.get("snapshot_at")
if int(row.get("n") or 0) and not snapshot_at:
    raise SystemExit("analytics_events snapshot boundary is missing")
print(f"{int(row.get('n') or 0)}\t{snapshot_at or ''}")
PY
)"
    IFS=$'\t' read -r total snapshot_at <<<"$snapshot_summary"
  else
    local count_sql="select count(*)::bigint as n from ${schema}.\"${table}\";"
    mgmt_query "$count_sql"
    total="$(python3 - "$RESP" <<'PY'
import json, sys
data = json.loads(open(sys.argv[1], encoding="utf-8").read())
if isinstance(data, dict):
    for key in ("result", "data", "rows"):
        if isinstance(data.get(key), list):
            data = data[key]
            break
if isinstance(data, list) and data:
    row = data[0]
    print(int(row.get("n") or row.get("count") or 0))
else:
    print(0)
PY
 )"
  fi
  echo "  rows: ${total}"

  : >"$out.ndjson"
  local offset=0
  local page=0
  local exported=0
  local last_id=""
  while (( (use_keyset == 1 && exported < total) || (use_keyset == 0 && offset < total) || (total == 0 && page == 0) )); do
    local sql
    if [[ "$use_keyset" == "1" ]]; then
      local cursor_filter="where created_at <= '${snapshot_at}'::timestamptz"
      if (( total == 0 )); then
        cursor_filter="where false"
      fi
      if [[ -n "$last_id" ]]; then
        cursor_filter+=" and id > '${last_id}'::uuid"
      fi
      sql="select row_to_json(t) as row from (
        select * from public.analytics_events ${cursor_filter}
        order by id limit ${PAGE_SIZE}
      ) t;"
    else
      # Smaller tables use ctid pages because their schemas have varied keys.
      sql="select row_to_json(t) as row from (
        select * from ${schema}.\"${table}\" order by ctid
        limit ${PAGE_SIZE} offset ${offset}
      ) t;"
    fi
    mgmt_query "$sql"
    local got
    local next_id=""
    local page_result
    page_result="$(python3 - "$RESP" "$out.ndjson" "$use_keyset" <<'PY'
import json, sys
import uuid
src, dest = sys.argv[1], sys.argv[2]
use_keyset = sys.argv[3] == "1"
data = json.loads(open(src, encoding="utf-8").read())
if isinstance(data, dict):
    for key in ("result", "data", "rows"):
        if isinstance(data.get(key), list):
            data = data[key]
            break
if not isinstance(data, list):
    raise SystemExit("unexpected page response")
n = 0
last_id = ""
with open(dest, "a", encoding="utf-8") as f:
    for item in data:
        row = item.get("row", item) if isinstance(item, dict) else item
        json.dump(row, f, ensure_ascii=False)
        f.write("\n")
        if use_keyset:
            if not isinstance(row, dict) or not row.get("id"):
                raise SystemExit("analytics_events row is missing its UUID cursor")
            last_id = str(uuid.UUID(str(row["id"])))
        n += 1
print(f"{n}\t{last_id}" if use_keyset else n)
PY
)"
    if [[ "$use_keyset" == "1" ]]; then
      IFS=$'\t' read -r got next_id <<<"$page_result"
    else
      got="$page_result"
    fi
    echo "  page ${page}: ${got} rows (offset ${offset})"
    if [[ "$got" -eq 0 ]]; then
      break
    fi
    exported=$((exported + got))
    if [[ "$use_keyset" == "1" ]]; then
      if [[ -z "$next_id" ]]; then
        echo "Missing analytics_events page cursor" >&2
        return 1
      fi
      last_id="$next_id"
    else
      offset=$((offset + got))
    fi
    page=$((page + 1))
    if (( got < PAGE_SIZE )); then
      break
    fi
  done

  python3 - "$out.ndjson" "$out" "$total" "$exported" "$fq" <<'PY'
import json, sys
ndjson, out, total, row_count, fq = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
written = 0
with open(out, "w", encoding="utf-8") as dest:
    dest.write('{"table":')
    json.dump(fq, dest, ensure_ascii=False)
    dest.write(f',"row_count":{row_count},"expected_count":{total},"rows":[')
    first = True
    with open(ndjson, encoding="utf-8") as source:
        for line in source:
            line = line.strip()
            if not line:
                continue
            if not first:
                dest.write(",")
            dest.write(line)
            first = False
            written += 1
    dest.write("]}\n")
if written != row_count or row_count != total:
    raise SystemExit(f"{fq} export incomplete: {written} rows, expected {total}")
PY
  rm -f "$out.ndjson"
  printf '%s\t%s\t%s\t%s\n' "$(basename "$out")" "$fq" "$exported" "$total" >>"$SUMMARY_FILE"
}

for table in "${TABLES[@]}"; do
  export_table "public" "$table" "$BACKUP_DIR/${table}.json"
done

# Auth users without password hashes (enough to re-invite / map ids).
echo "Export auth.users (metadata, no password hashes)"
AUTH_OUT="$BACKUP_DIR/auth_users.json"
: >"$AUTH_OUT.ndjson"
offset=0
page=0
mgmt_query "select count(*)::bigint as n from auth.users;"
auth_total="$(python3 - "$RESP" <<'PY'
import json, sys
data = json.loads(open(sys.argv[1], encoding="utf-8").read())
if isinstance(data, dict):
    for key in ("result", "data", "rows"):
        if isinstance(data.get(key), list):
            data = data[key]
            break
print(int(data[0].get("n") or 0) if isinstance(data, list) and data else 0)
PY
)"
auth_exported=0
while (( offset < auth_total || (auth_total == 0 && page == 0) )); do
  mgmt_query "select row_to_json(t) as row from (
    select id, email, phone, role, created_at, updated_at, last_sign_in_at,
           email_confirmed_at, phone_confirmed_at, banned_until, raw_app_meta_data,
           raw_user_meta_data, is_anonymous
    from auth.users
    order by created_at nulls last, id
    limit ${PAGE_SIZE} offset ${offset}
  ) t;"
  got="$(python3 - "$RESP" "$AUTH_OUT.ndjson" <<'PY'
import json, sys
src, dest = sys.argv[1], sys.argv[2]
data = json.loads(open(src, encoding="utf-8").read())
if isinstance(data, dict):
    for key in ("result", "data", "rows"):
        if isinstance(data.get(key), list):
            data = data[key]
            break
n = 0
with open(dest, "a", encoding="utf-8") as f:
    for item in data if isinstance(data, list) else []:
        row = item.get("row", item) if isinstance(item, dict) else item
        json.dump(row, f, ensure_ascii=False)
        f.write("\n")
        n += 1
print(n)
PY
)"
  echo "  auth page ${page}: ${got}"
  [[ "$got" -eq 0 ]] && break
  auth_exported=$((auth_exported + got))
  offset=$((offset + got))
  page=$((page + 1))
  (( got < PAGE_SIZE )) && break
done
python3 - "$AUTH_OUT.ndjson" "$AUTH_OUT" "$auth_total" "$auth_exported" <<'PY'
import json, sys
ndjson, out, total, row_count = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
written = 0
with open(out, "w", encoding="utf-8") as dest:
    dest.write('{"table":"auth.users","row_count":')
    dest.write(str(row_count))
    dest.write(f',"expected_count":{total},"rows":[')
    first = True
    with open(ndjson, encoding="utf-8") as source:
        for line in source:
            line = line.strip()
            if not line:
                continue
            if not first:
                dest.write(",")
            dest.write(line)
            first = False
            written += 1
    dest.write("]}\n")
if written != row_count or row_count != total:
    raise SystemExit(f"auth.users export incomplete: {written} rows, expected {total}")
PY
rm -f "$AUTH_OUT.ndjson"
printf '%s\t%s\t%s\t%s\n' "$(basename "$AUTH_OUT")" "auth.users" "$auth_exported" "$auth_total" >>"$SUMMARY_FILE"

python3 - "$BACKUP_DIR/meta.json" "$SUMMARY_FILE" <<'PY'
import json, sys
meta_path, summary_path = sys.argv[1], sys.argv[2]
summary = []
with open(summary_path, encoding="utf-8") as source:
    for line in source:
        filename, table, row_count, expected_count = line.rstrip("\n").split("\t")
        summary.append({
            "file": filename,
            "table": table,
            "row_count": int(row_count),
            "expected_count": int(expected_count),
        })
with open(meta_path, encoding="utf-8") as source:
    meta = json.load(source)
meta["tables"] = summary
with open(meta_path, "w", encoding="utf-8") as dest:
    dest.write(json.dumps(meta, ensure_ascii=False, indent=2) + "\n")
print(json.dumps(summary, ensure_ascii=False, indent=2))
PY
rm -f "$SUMMARY_FILE"

echo "Export complete → ${BACKUP_DIR}"
