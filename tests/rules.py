"""Runs docs/tests.html in several headless pages at once.  python rules.py <profile folder> [runs per page] [pages] [first seed]"""
import sys, time
from cdp import Browser

prof = sys.argv[1]
runs, pages, first = [int(sys.argv[i]) if len(sys.argv) > i else d for i, d in ((2, 14), (3, 2), (4, 0))]
b = Browser(prof, 9555, "600,400")
bad = 0
try:
    ps = [b.page() for _ in range(pages)]
    for i, p in enumerate(ps):
        # 127.0.0.1 and localhost are separate sites, so Edge gives the pages separate processes.
        p.cmd("Page.navigate", url="http://%s:8765/tests.html?runs=%d&from=%d" % ("localhost" if i % 2 else "127.0.0.1", runs, first + i * runs))
    for p in ps:
        t0 = time.time()
        while time.time() - t0 < 150:
            time.sleep(1)
            if p.js("return document.title") in ("PASSED", "FAILED"):
                break
        text = p.js("return document.getElementById('out').textContent").split("\n")
        print("\n".join(line for line in text if not line.startswith("run ")))
        bad += p.js("return document.title") != "PASSED"
finally:
    b.close()
sys.exit(1 if bad else 0)
