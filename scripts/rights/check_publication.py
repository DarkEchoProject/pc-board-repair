"""Verify the declared local publication plan without writing or publishing files."""
import hashlib, json, sys
from pathlib import Path
from rights import evaluate, load

ROOT = Path(__file__).resolve().parents[2]
CONTENT = Path(__file__).resolve().parent
ALLOWED_KINDS = {"technical_page", "original_text", "fact_summary", "site_page", "policy_page"}

def content_digest(data, mode="bytes"):
    if mode == "utf8-lf":
        data.decode("utf8")
        data = data.replace(b"\r\n", b"\n")
    elif mode != "bytes":
        raise ValueError("Unknown hash mode")
    return hashlib.sha256(data).hexdigest()

def verify_plan(repo, plan, records, decisions):
    errors = []
    if not isinstance(plan, list):
        return ["Publication plan must be an array"]
    seen = set()
    for item in plan:
        if not isinstance(item, dict):
            errors.append("Invalid plan entry"); continue
        rid = item.get("id")
        if not isinstance(rid, str) or rid in seen:
            errors.append("Missing or duplicate ID"); continue
        seen.add(rid)
        record = records.get(rid)
        if not record or record.get("kind") not in ALLOWED_KINDS:
            errors.append(rid + ": content type requires separate review"); continue
        path = item.get("path")
        if not isinstance(path, str) or path != record.get("path") or not path.startswith("public/") or "\\" in path or ":" in path or ".." in Path(path).parts:
            errors.append(rid + ": invalid or mismatched path"); continue
        candidate = (repo / path).resolve()
        if not candidate.is_relative_to((repo / "public").resolve()) or not candidate.is_file():
            errors.append(rid + ": file outside public or missing"); continue
        try:
            digest = content_digest(candidate.read_bytes(), record.get("hash_mode", "bytes"))
        except (ValueError, UnicodeError):
            errors.append(rid + ": invalid content hash mode or encoding"); continue
        if digest != record.get("content_sha256"):
            errors.append(rid + ": content hash changed"); continue
        action, purpose, territory = (item.get(k) for k in ("action", "purpose", "territory"))
        if action not in ("display", "host") or purpose not in ("commercial", "noncommercial") or not isinstance(territory,str) or not territory.strip():
            errors.append(rid + ": invalid scope"); continue
        if type(item.get("conditions_met")) is not bool or type(item.get("attribution_met")) is not bool:
            errors.append(rid + ": explicit condition and attribution checks required"); continue
        ok, reason = evaluate(rid, action, purpose, territory, records, decisions, item["conditions_met"], item["attribution_met"])
        if not ok: errors.append(rid + ": " + reason)
    return errors

def main():
    records, decisions = load(CONTENT)
    plan = json.loads((CONTENT / "publication-plan.json").read_text(encoding="utf8"))
    errors = verify_plan(ROOT, plan, records, decisions)
    for error in errors: print(error, file=sys.stderr)
    print("Declared publication entries:", len(plan) if isinstance(plan,list) else "invalid")
    return int(bool(errors))

if __name__ == "__main__":
    try: sys.exit(main())
    except (OSError, ValueError, KeyError, TypeError) as e:
        print(str(e), file=sys.stderr); sys.exit(1)
