"""Check controlled English or Turkish statements in local Markdown files, then
print one review row per flagged claim. Does not open publisher URLs."""

import argparse
import json
import subprocess
from hashlib import sha256
from pathlib import Path

RULES = json.loads(Path(__file__).with_name("language.json").read_bytes())


def variants(c):
    value = c["threshold"]
    for lang, rule in RULES.items():
        forms = [value]
        if lang == "tr":
            whole, sep, frac = value.lstrip("-").partition(".")
            sign = "-" if value.startswith("-") else ""
            decimals = "," + frac if sep else ""
            forms = [
                sign + whole + decimals,
                sign + format(int(whole), ",").replace(",", ".") + decimals,
            ]
        for number in dict.fromkeys(forms):
            rendered = rule["units"][c["unit"]].replace("#", number)
            for verb in rule[c["op"]]:
                phrase = c["subject"] + " " + verb.replace("#", rendered) + "."
                for prefix in ("- ", "", "* "):
                    yield prefix + phrase, (lang, phrase)


def match(report, root, *, digests=None):
    if report["version"] != 2:
        raise ValueError("Requires a v2 report")
    docs, found, items = {}, set(), []
    for result in report["findings"]:
        claim = result["predicate"]
        path = (root / claim["document"]).resolve()
        if not path.is_relative_to(root) or path.suffix.lower() != ".md":
            raise ValueError(
                "Only local Markdown files under the given root are accepted"
            )
        line = claim["line"]
        if (path, line) in found:
            raise ValueError("Duplicate document location")
        found.add((path, line))
        if path not in docs:
            if not path.is_file() or path.stat().st_size > 1048576:
                raise ValueError("Missing Markdown file or document exceeds 1 MiB")
            raw = path.read_bytes()
            if digests is not None:
                digests[claim["document"]] = sha256(raw).hexdigest()
            docs[path] = raw.decode("utf-8").splitlines()
        options = dict(variants(claim))
        if line > len(docs[path]) or docs[path][line - 1] not in options:
            raise ValueError(f"Sentence mismatch at {claim['document']} line {line}")
        lang, sentence = options[docs[path][line - 1]]
        if result["review"]:
            items.append(
                dict(
                    document=claim["document"],
                    line=line,
                    claim=claim["id"],
                    language=lang,
                    sentence=sentence,
                    impact=result["impact"],
                    flips=result["flips"],
                    before=result["before"]["status"],
                    after=result["after"]["status"],
                )
            )
    return items


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "panel", type=Path, nargs="?", default=Path("examples/us-brief/panel.json")
    )
    parser.add_argument("--root", type=Path)
    parser.add_argument("--bin", default="target/debug/veribind")
    args = parser.parse_args()
    raw = subprocess.check_output([args.bin, "check", args.panel, "--json"])
    report = json.loads(raw)
    try:
        rows = match(report, (args.root or args.panel.parent).resolve())
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(dict(input_sha256=report["input_sha256"], review=rows), indent=2,ensure_ascii=False))
