"""Index only candidate matches from the multi-GB FEC individual contribution file."""

from __future__ import annotations

from functools import lru_cache
import hashlib
import json
import re
import zipfile


def index_individuals(sources, entities, executives):
    """Cache a filtered stream by reviewed identity rules and source digest.

    Keep the employer and aggregate attributes, never addresses or ordinary employees' names.
    The raw FEC archive and this narrow index stay outside the public data tree.
    """
    archive = f"indiv{sources.cycle % 100:02}.zip"
    signature = [3, sources.loaded[archive]["sha256"], entities, executives]
    key = hashlib.sha256(json.dumps(signature, sort_keys=True).encode()).hexdigest()
    output = sources.cache / f"selected-{key}.jsonl"
    if not output.is_file():
        super_pacs = {cid for e in entities if e["type"] == "super-pac" for cid in e["fec"]}
        orgs = [re.compile(e["match"], re.I) for e in entities if e.get("match")]
        employers = [re.compile(e["employerMatch"], re.I) for e in entities if e.get("employerMatch")]
        names = re.compile("|".join(e["match"] for e in executives), re.I)

        @lru_cache(maxsize=100000)
        def employer(value):
            return any(rx.fullmatch(value) for rx in employers)

        @lru_cache(maxsize=50000)
        def organization(value):
            return any(rx.search(value) for rx in orgs)

        tmp = output.with_suffix(".partial")
        try:
            with zipfile.ZipFile(sources.cache / archive) as z, z.open("itcont.txt") as stream, tmp.open("w") as out:
                for raw in stream:
                    p = raw.decode("latin-1").rstrip("\r\n").split("|")
                    if len(p) != 21:
                        raise ValueError("Unexpected FEC INDIV columns")
                    if p[18] == "X":
                        continue
                    tracked = p[0] in super_pacs
                    executive = p[6] == "IND" and names.match(p[7])
                    if not tracked and not executive:
                        if p[6] == "IND":
                            if not p[11] or not employer(p[11].strip()):
                                continue
                            p[7] = p[12] = ""
                        elif float(p[14] or "0") < 5000 or not organization(p[7]):
                            continue
                    p[8:11] = ["", "", ""]
                    out.write(json.dumps(p, separators=(",", ":")) + "\n")
            if not tmp.stat().st_size:
                raise ValueError("Empty FEC individual match index requires review")
            tmp.replace(output)
        finally:
            tmp.unlink(missing_ok=True)
    with output.open() as entries:
        for line in entries:
            yield json.loads(line)
