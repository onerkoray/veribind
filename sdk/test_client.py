import os
from pathlib import Path

from veribind_sdk import Team, TeamError, check

env = os.environ
panel = Path("panel.json").read_bytes().decode()
args = env["URL"], env["TOKEN"], env["WORKSPACE"]
api = Team(*args)
local = check(panel, env["NATIVE"])
assert check(panel, env["BUNDLE"]) == local
receipt = api.submit(panel)
digest = receipt["digest"]
assert receipt["created"] and receipt["attention"] == 5
assert not api.submit(panel)["created"]
assert api.reports()[0]["digest"] == digest
assert api.report(digest)["report"] == local
assert (
    api.decide(digest, "sales_gap", 0, "escalated", "İkinci kontrol")["revision"] == 1
)
try:
    api.decide(digest, "sales_gap", 0, "reviewed")
except TeamError as e:
    assert e.status == 409
else:
    raise AssertionError("stale update accepted")
assert api.audit()["valid"]
for call in (
    lambda: Team("http://example.org", "fake", "ws"),
    lambda: api.report(".."),
):
    try:
        call()
    except ValueError:
        continue
    raise AssertionError("invalid origin or component accepted")
