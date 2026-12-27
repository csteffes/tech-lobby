"""Bind citations to the record and the exact field being asserted."""
import hashlib
import json
import re


def claims(kind, record):
    record_id = hashlib.sha256(json.dumps([kind, {k: v for k, v in record.items() if k != "_file"}],
                                          sort_keys=True, ensure_ascii=False).encode()).hexdigest()

    def walk(obj, path="", inherited=()):
        if isinstance(obj, dict):
            sources = obj.get("sources", inherited)
            if "source" in obj:
                sources = [obj["source"]]
            for field, val in obj.items():
                target = f"{path}.{field}" if path else field
                if field in ("quote", "requestQuote", "excerpt") or (
                    kind == "comparisons" and field == "text" and path in ("left", "right", "before")
                ):
                    if isinstance(val, str) and val.strip():
                        urls = sorted(set(s["url"] for s in sources or () if isinstance(s, dict) and s.get("url")))
                        yield record_id + "/" + target, val, urls
                elif field not in ("sources", "source"):
                    yield from walk(val, target, sources)
        elif isinstance(obj, list):
            for i, val in enumerate(obj):
                yield from walk(val, f"{path}[{i}]", inherited)
    yield from walk(record)


def valid(proof, urls):
    return (proof.get("status") == "found" and proof.get("url") in urls and
            bool(re.fullmatch("[a-f0-9]{64}", proof.get("sha256", ""))) and
            bool(proof.get("spans")) and bool(proof.get("verifiedAt")))
