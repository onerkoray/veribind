# Veribind SDK · Python

Install the bundled wheel with Python 3.10 or later. The client uses the standard library. Version 1.0.0rc1 corresponds to the 1.0.0-rc.1 protocol. Use the release's Node 24 bundle as shown, or pass a trusted native verifier path. Local replay accepts UTF-8 v2 text and checks its digest.

~~~python
from pathlib import Path
from veribind_sdk import check, Team, TeamError
import os

panel = Path("examples/us-brief/panel.json").read_bytes().decode()
report = check(panel, "dist/veribind-files.cjs")
print([(x["id"], x["flips"]) for x in report["findings"] if x["review"]])
~~~

To work with a configured Team server, set the three environment variables privately. Submission stores the exact panel in the workspace.

~~~python
api = Team(os.environ["VERIBIND_URL"], os.environ["VERIBIND_TOKEN"], os.environ["VERIBIND_WORKSPACE"])
saved = api.submit(panel)
item = api.report(saved["digest"])
print(item["decisions"], api.audit()["valid"])
~~~

Use `api.reports(offset=0)` to page. For a first decision call `api.decide(saved["digest"], "sales_gap", 0, "escalated", "Verify recovery")`. Pass the latest revision for later edits. On `TeamError` with `status == 409` refresh the report and reconcile the other editor's decision. Requests use HTTPS or local loopback HTTP and reject redirects.
