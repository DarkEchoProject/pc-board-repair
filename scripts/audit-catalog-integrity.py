"""Read-only PCBR catalog audit. Requires Python 3.12 and 7-Zip for archive tests."""
import argparse
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
import csv
import hashlib
import json
import os
from pathlib import Path, PureWindowsPath
import re
import subprocess
from urllib.parse import quote, unquote, urlsplit

BOARD = {".brd", ".bdv", ".fz", ".bvr", ".bv", ".obv", ".pcb", ".cad", ".asc", ".bvw", ".tvw"}
SCHEMATIC = {".sch", ".schdoc", ".dsn", ".schematic"}
FIRMWARE = {".bin", ".rom", ".fd", ".cap", ".hex", ".bio", ".wph"}
ARCHIVE = {".zip", ".rar", ".7z", ".tar", ".gz", ".tgz"}
GITHUB = "https://github.com/DarkEchoProject/pc-board-repair/releases/download/"


def json_read(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def sha256(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def csv_write(path, rows, fields):
    with path.open("x", encoding="utf-8-sig", newline="") as stream:
        writer = csv.DictWriter(stream, fieldnames=fields)
        writer.writeheader()
        writer.writerows(rows)


def relative_file(root, name):
    rel = PureWindowsPath(name)
    if not rel.parts or rel.anchor or any(part == ".." or ":" in part for part in rel.parts):
        raise ValueError(f"Unsafe relative catalog path: {name}")
    path = root.joinpath(*rel.parts)
    if not path.resolve().is_relative_to(root.resolve()):
        raise ValueError(f"Path leaves audit root: {name}")
    return path


def content_type(name):
    ext = PureWindowsPath(name).suffix.lower()
    if ext in BOARD:
        return "boardview_extension"
    if ext in SCHEMATIC:
        return "schematic"
    if ext == ".pdf":
        return "pdf"
    if ext in FIRMWARE:
        return "firmware_extension"
    if ext in ARCHIVE:
        return "nested_archive"
    return "other_attachment"


def run_7z(executable, action, path):
    return subprocess.run(
        [str(executable), action, "-slt", "-bd", "-bsp0", "-sccUTF-8",
         "-pPCBR-audit-no-password", "--", str(path)],
        stdin=subprocess.DEVNULL, capture_output=True, text=True,
        encoding="utf-8", errors="replace", timeout=60,
    )


def inspect_archive(executable, path):
    if path.suffix.lower() not in ARCHIVE:
        return "not_archive", Counter({content_type(path.name): 1}), ""
    try:
        listed = run_7z(executable, "l", path)
        output = listed.stdout.replace("\r\n", "\n").partition("\n----------\n")[2]
        members = []
        encrypted = False
        for block in output.split("\n\n"):
            values = dict(line.split(" = ", 1) for line in block.splitlines() if " = " in line)
            if values.get("Folder") == "+" or values.get("Attributes", "").startswith("D"):
                continue
            if values.get("Path"):
                members.append(values["Path"])
            encrypted |= values.get("Encrypted") == "+"
        profile = Counter(content_type(name) for name in members)
        if encrypted:
            return "unverified_encrypted", profile, ""
        tested = run_7z(executable, "t", path)
        combined = "\n".join((listed.stderr, tested.stderr, tested.stdout))
        evidence = " | ".join(line.strip() for line in combined.splitlines()
                              if re.search(r"(?i)error|unexpected end|wrong password|unsupported", line))[:350]
        if any(term in combined.lower() for term in ("wrong password", "unsupported method")):
            return "unverified_password_or_method", profile, evidence
        if tested.returncode == 0 and listed.returncode == 0:
            return "passed", profile, ""
        if tested.returncode == 2 and re.search(r"(?i)CRC failed|data error|unexpected end|headers error", combined):
            return "damaged_archive", profile, evidence
        return "unverified_tool_result", profile, evidence or f"exit {listed.returncode}/{tested.returncode}"
    except (OSError, subprocess.TimeoutExpired) as error:
        return "unverified_tool_result", Counter(), type(error).__name__


def board_entry(row, key, downloads, executable, tracked):
    path = relative_file(downloads, row["file"])
    if path.parent != downloads:
        raise ValueError(f"Catalog asset direct path required: {row['file']}")
    evidence = "Catalog file identity; Git-tracked public/downloads asset; application fileKey"
    declared = row.get("sha256", "")
    local_hash = proposed = ""
    size = ""
    profile = Counter()
    archive_status = "not_checked"
    if not path.is_file():
        status, evidence = "missing_public_asset", "Expected canonical project asset path absent"
    elif row["file"] not in tracked:
        status, evidence = "unverified_untracked_asset", "Canonical path exists but is not tracked in Git"
    else:
        try:
            local_hash = sha256(path)
            size = path.stat().st_size
            archive_status, profile, tool_evidence = inspect_archive(executable, path)
            if tool_evidence:
                evidence += "; " + tool_evidence
            if declared and local_hash.lower() != declared.lower():
                status = "declared_sha256_mismatch"
            elif row.get("size_bytes") and size != row["size_bytes"]:
                status = "declared_size_mismatch"
            elif archive_status == "damaged_archive":
                status = "damaged_archive"
            elif archive_status not in {"passed", "not_archive"}:
                status = "unverified_archive"
            else:
                status = "verified_existing_sha256" if declared else "confirmed_local_asset"
                if not declared:
                    proposed = local_hash
        except OSError as error:
            status, evidence = "unreadable_public_asset", type(error).__name__
    return dict(file=row["file"], key=key, brand=row["brand"], model=row.get("model", ""),
                board=row.get("board", ""), revision=row.get("revision", ""),
                site_url="https://pcbrlab.com/download/" + key, local_path=str(path),
                size_bytes=size, catalog_sha256=declared, outer_sha256=local_hash,
                candidate_sha256=proposed, archive_test=archive_status,
                member_types=json.dumps(profile, sort_keys=True), status=status,
                confidence="high" if status in {"confirmed_local_asset", "verified_existing_sha256"} else "review",
                evidence=evidence)


def same_asset_url(actual, expected):
    parsed, reference = urlsplit(actual), urlsplit(expected)
    return (
        parsed.scheme == reference.scheme
        and parsed.netloc == reference.netloc
        and not parsed.query and not parsed.fragment
        and [unquote(part) for part in parsed.path.split("/")]
        == [unquote(part) for part in reference.path.split("/")]
    )


def bios_metadata_state(record, release):
    if release is None or release.get("error"):
        return "unresolved_metadata"
    expected = GITHUB + quote(record["release_tag"]) + "/" + quote(record["asset"])
    if release.get("tag_name") != record["release_tag"] or release.get("draft") is not False:
        return "unresolved_release_identity"
    matches = [asset for asset in release["assets"] if asset["name"] == record["asset"]]
    if not matches:
        return "missing_remote_asset"
    if len(matches) != 1:
        return "unresolved_asset_identity"
    asset = matches[0]
    if asset["state"] != "uploaded" or not same_asset_url(asset["browser_download_url"], expected):
        return "unresolved_asset_identity"
    if not same_asset_url(record["download_url"], expected):
        return "catalog_url_mismatch"
    if asset["size"] != record["size"]:
        return "remote_size_mismatch"
    if not asset["digest"]:
        return "missing_remote_digest"
    if asset["digest"].lower() != "sha256:" + record["sha256"].lower():
        return "remote_sha256_mismatch"
    return "verified_remote_metadata"


def duplicates(rows, field):
    groups = defaultdict(list)
    for row in rows:
        if row[field]:
            groups[row[field]].append(row)
    return {key: group for key, group in groups.items() if len(group) > 1}


def bios_audit(project, metadata_path, log_path, roots, dest, executable):
    records = json_read(project / "public/data/bios.json")
    releases = json_read(metadata_path)
    history = defaultdict(set)
    with log_path.open(encoding="utf-8-sig", newline="") as stream:
        for row in csv.DictReader(stream):
            if row["saved_path"] and row["sha256"]:
                history[(row["sha256"].lower(), row["size_bytes"])].add(row["saved_path"])
    audits = []
    available = {}
    for row in records:
        sources = history[(row["sha256"].lower(), str(row["size"]))]
        relative = PureWindowsPath(row["relative_path"])
        if not relative.parts or relative.anchor or any(part == ".." or ":" in part for part in relative.parts):
            raise ValueError(f"Unsafe BIOS relative path: {relative}")
        candidates = {root.joinpath(*relative.parts) for root in roots}
        candidates.update(Path(raw) for raw in sources)
        present = set()
        for candidate in candidates:
            if not any(candidate.is_relative_to(root) for root in roots):
                continue
            directory = candidate.parent
            if directory not in available:
                available[directory] = directory.is_dir()
            if available[directory] and candidate.is_file():
                resolved = candidate.resolve()
                if any(resolved.is_relative_to(root) for root in roots):
                    present.add(resolved)
        present = sorted(present)
        matched = []
        problems = []
        for candidate in present:
            try:
                digest = sha256(candidate)
                if digest.lower() != row["sha256"].lower():
                    problems.append(f"{candidate}: SHA-256 differs")
                else:
                    archive_test, _, detail = inspect_archive(executable, candidate)
                    if archive_test in {"passed", "not_archive"}:
                        matched.append(str(candidate))
                    else:
                        problems.append(f"{candidate}: {archive_test} {detail}")
            except OSError as error:
                problems.append(f"{candidate}: {type(error).__name__}")
        release = releases.get(row["release_tag"])
        remote = bios_metadata_state(row, release)
        asset = next((a for a in (release or {}).get("assets", []) if a["name"] == row["asset"]), {})
        variant = "unresolved_local_payload"
        if matched:
            variant = "confirmed_matching_copy"
        elif present and problems:
            variant = "local_candidate_failed_verification"
        elif not present:
            variant = "local_copy_not_found"
        audits.append(dict(brand=row["brand"], file=row["file"], normalized_name=row["file"].casefold(),
                           relative_path=row["relative_path"], release_tag=row["release_tag"],
                           asset=row["asset"], site_url=row["download_url"], catalog_sha256=row["sha256"],
                           remote_sha256=asset.get("digest") or "", catalog_size=row["size"],
                           remote_size=asset.get("size", ""), metadata_status=remote, local_status=variant,
                           local_path=" | ".join(matched or map(str, present)),
                           historical_paths=" | ".join(sorted(sources)),
                           confidence="high for remote bytes metadata" if remote == "verified_remote_metadata"
                           else "unresolved", evidence=" | ".join(problems) or
                           "GitHub tag, exact asset, URL, size, SHA-256 compared"))
    fields = list(audits[0])
    csv_write(dest / "bios-all.csv", audits, fields)
    groups = duplicates(audits, "normalized_name")
    names = []
    for name, group in sorted(groups.items()):
        signatures = {r["catalog_sha256"].lower() for r in group}
        verified = all(r["metadata_status"] == "verified_remote_metadata" for r in group)
        classification = ("confirmed_same_outer_bytes" if len(signatures) == 1 else
                          "different_outer_bytes_revision_unresolved") if verified else "unresolved_metadata"
        for row in group:
            names.append({**row, "name_group_size": len(group), "classification": classification})
    csv_write(dest / "bios-similar-names.csv", names, fields + ["name_group_size", "classification"])
    csv_write(dest / "bios-remote-exceptions.csv",
              [row for row in audits if row["metadata_status"] != "verified_remote_metadata"], fields)
    csv_write(dest / "bios-local-missing-unresolved.csv",
              [row for row in audits if row["local_status"] != "confirmed_matching_copy"], fields)
    summary = dict(rows=len(audits), name_groups=len(groups), name_members=len(names),
                   excess_same_names=len(names) - len(groups),
                   catalog_sha256_duplicate_groups=len(duplicates(audits, "catalog_sha256")),
                   catalog_url_duplicate_groups=len(duplicates(audits, "site_url")),
                   remote_metadata=Counter(r["metadata_status"] for r in audits),
                   local=Counter(r["local_status"] for r in audits),
                   name_classes=Counter(r["classification"] for r in names))
    (dest / "bios-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary), flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--project", type=Path, default=Path.cwd())
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--seven-zip", type=Path, required=True)
    parser.add_argument("--bios-metadata", type=Path)
    parser.add_argument("--bios-log", type=Path)
    parser.add_argument("--bios-root", type=Path, action="append", default=[])
    args = parser.parse_args()
    root, dest = args.project.resolve(), args.output.resolve()
    if not args.seven_zip.is_file() or dest.is_relative_to(root):
        parser.error("Provide an existing 7-Zip executable and an output directory outside the project.")
    dest.mkdir(parents=True, exist_ok=False)
    if args.bios_metadata:
        if not args.bios_log or not args.bios_root:
            parser.error("BIOS audit requires --bios-log and at least one --bios-root.")
        roots = [path.resolve() for path in args.bios_root]
        if any(dest.is_relative_to(path) or path.is_relative_to(dest) for path in roots):
            parser.error("The BIOS source and output directories must be separate.")
        bios_audit(root, args.bios_metadata, args.bios_log, roots, dest, args.seven_zip)
        return
    rows = json_read(root / "public/data/boards.json")
    keys = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", """
        import fs from 'node:fs';
        import { fileKey } from './public/board-catalog.js';
        const rows=JSON.parse(fs.readFileSync('public/data/boards.json','utf8').replace(/^\\uFEFF/,''));
        console.log(JSON.stringify(rows.map(r=>fileKey(r.file))));
        """], cwd=root, encoding="utf-8"))
    tracked = {p.removeprefix("public/downloads/") for p in
               subprocess.check_output(["git", "ls-files", "-z", "--", "public/downloads"], cwd=root,
                                       encoding="utf-8").split("\0") if p}
    with ThreadPoolExecutor(max_workers=6) as pool:
        audits = []
        pending = pool.map(lambda pair: board_entry(*pair, root / "public/downloads", args.seven_zip, tracked),
                           zip(rows, keys, strict=True))
        for index, row in enumerate(pending, 1):
            audits.append(row)
            if index % 200 == 0:
                print(f"BoardView {index}/{len(rows)}", flush=True)
    fields = list(audits[0])
    csv_write(dest / "boardview-all.csv", audits, fields)
    duplicate_rows = [row for group in duplicates(audits, "outer_sha256").values() for row in group]
    csv_write(dest / "boardview-duplicate-bytes.csv", duplicate_rows, fields)
    exceptions = [r for r in audits if r["confidence"] != "high"]
    csv_write(dest / "boardview-missing-damaged-unresolved.csv", exceptions, fields)
    attachments = [r for r in audits if set(json.loads(r["member_types"])) - {"boardview_extension"}]
    csv_write(dest / "boardview-members-and-attachments.csv", attachments, fields)
    collisions = duplicates(audits, "key")
    csv_write(dest / "boardview-key-collisions.csv",
              [row for group in collisions.values() for row in group], fields)
    summary = dict(rows=len(audits), declared_sha256=sum(bool(r["catalog_sha256"]) for r in audits),
                   fingerprints=sum(bool(r["candidate_sha256"]) for r in audits),
                   status=Counter(r["status"] for r in audits),
                   archive_tests=Counter(r["archive_test"] for r in audits),
                   duplicate_groups=len(duplicates(audits, "outer_sha256")),
                   duplicate_rows=len(duplicate_rows), key_collision_groups=len(collisions),
                   attachments=len(attachments))
    (dest / "boardview-summary.json").write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary), flush=True)


if __name__ == "__main__":
    main()
