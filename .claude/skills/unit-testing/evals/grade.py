#!/usr/bin/env python3
"""Programmatic grader for the unit-testing skill evals.

Usage: grade.py <case-name> <sandbox-dir> <run-dir>

Runs the produced test file with vitest from the sandbox (which must sit inside
server/test so the server vitest config picks it up), applies one check per
grader file in evals/<case>/graders/, and writes <run-dir>/grading.json. The
assertion text in grading.json is the body of each grader file, so editing a
grader's wording needs no change here; adding a grader needs a CHECKS entry.
"""
import json, re, subprocess, sys
from pathlib import Path

EVALS = Path(__file__).resolve().parent
REPO = EVALS.parents[3]
SERVER = REPO / "server"

TEST_FILE = {
    "relative-time-fixed-clock": ("relative-time.test.ts", "relative-time"),
    "pr-summary-mock-llm": ("pr-summary.test.ts", "pr-summary"),
    "fetch-retry-io-boundary": ("fetch-retry.test.ts", "fetch-retry"),
    "stale-review-fixed-clock": ("stale-review.test.ts", "stale-review"),
}


def strip_comments(src):
    return "\n".join(l for l in src.splitlines() if not l.strip().startswith("//"))


def run_vitest(test_path):
    proc = subprocess.run(
        ["pnpm", "exec", "vitest", "run", str(test_path.relative_to(SERVER))],
        cwd=SERVER, capture_output=True, text=True, timeout=300,
    )
    out = re.sub(r"\x1b\[[0-9;]*m", "", proc.stdout + proc.stderr)
    m = re.search(r"Tests\s+(.*)", out)
    return proc.returncode, (m.group(1).strip() if m else "no Tests line"), out


def comment_coverage(src):
    lines = src.splitlines()
    total = covered = 0
    for i, line in enumerate(lines):
        if not re.match(r"\s*(await\s+)?expect[\.(]", line):
            continue
        total += 1
        j = i - 1
        while j >= 0:
            s = lines[j].strip()
            if s.startswith("//") or s.endswith("*/"):
                covered += 1
                break
            if s == "" or re.search(r"\b(it|test|describe)\s*\(", s):
                break
            j -= 1
    return covered, total


def check(slug, src, code, ctx):
    body = strip_comments(src)
    mod = ctx["module"]
    if slug == "tests-pass":
        return ctx["rc"] == 0 and "passed" in ctx["summary"] and "failed" not in ctx["summary"], f"vitest exit {ctx['rc']}: {ctx['summary']}"
    if slug == "no-snapshots":
        hit = re.search(r"toMatch(Inline)?Snapshot", body)
        return not hit, "no snapshot matchers" if not hit else "found a snapshot matcher"
    if slug == "comment-before-assertions":
        c, t = comment_coverage(src)
        ratio = c / t if t else 0
        return t > 0 and ratio >= 0.8, f"{c}/{t} expect statements have a comment above them ({ratio:.0%})"
    if slug == "comment-before-every-assertion":
        c, t = comment_coverage(src)
        return t > 0 and c == t, f"{c}/{t} expect statements have a comment above them"
    if slug == "restores-timers-after-each":
        ok = re.search(r"afterEach\([\s\S]{0,300}?useRealTimers\(\)", body)
        return bool(ok), "useRealTimers in afterEach" if ok else "useRealTimers not found in an afterEach"
    if slug == "unit-not-mocked":
        hit = re.search(r"vi\.(do)?mock\(\s*['\"]\./" + re.escape(mod), body)
        return not hit, "module under test is imported for real" if not hit else f"vi.mock of ./{mod}"
    if slug == "pins-fixed-clock":
        calls = re.findall(r"setSystemTime\(([^;\n]*)", body)
        literal = re.search(r"['\"`]\d{4}-\d{2}-\d{2}|new Date\(\s*\d{4}\s*,", body)
        ok = "useFakeTimers" in body and calls and literal and not any("Date.now" in a for a in calls)
        return bool(ok), "useFakeTimers + setSystemTime(<literal>)" if ok else "no fake timers pinned to a literal date"
    if slug == "restores-real-timers":
        ok = re.search(r"after(Each|All)\([^)]*\)?[^\n]*\n?[\s\S]{0,200}?useRealTimers", body)
        return bool(ok), "useRealTimers in an after hook" if ok else "useRealTimers not found in an after hook"
    if slug == "no-wallclock-fixtures":
        hits = re.findall(r"Date\.now\(\)|new Date\(\s*\)", body)
        return not hits, "no Date.now()/new Date()" if not hits else f"{len(hits)} wall-clock call(s)"
    if slug == "uses-mock-llm-provider":
        ok = re.search(r"import[^;]*MockLLMProvider[^;]*from\s+['\"][^'\"]*adapters/mocks", body)
        return bool(ok), "imports MockLLMProvider from adapters/mocks" if ok else "MockLLMProvider not imported"
    if slug == "asserts-llm-request":
        ok = re.search(r"\.calls\b|schemaName|mock\.calls|toHaveBeenCalledWith", body)
        return bool(ok), "asserts on the LLM request" if ok else "no assertion on what was sent to the LLM"
    if slug == "deterministic-generated-at":
        ok = "setSystemTime" in body or re.search(r"generatedAt[^\n]*(expect\.any|stringMatching|toMatch\()", body)
        return bool(ok), "clock pinned or generatedAt checked by shape" if ok else "generatedAt depends on the real clock"
    if slug == "no-real-llm":
        hit = re.search(r"adapters/llm|API_KEY|OPENAI|ANTHROPIC_API", body)
        return not hit, "no real adapter or key" if not hit else f"found {hit.group(0)}"
    if slug == "fake-timers-drive-backoff":
        ok = "useFakeTimers" in body and re.search(r"advanceTimersByTime|runAllTimers|advanceTimersToNextTimer|runOnlyPendingTimers", body)
        return bool(ok), "fake timers advanced" if ok else "backoff not driven by fake timers"
    if slug == "no-real-waiting":
        hit = re.search(r"new Promise\([^)]*\)?[^\n]*setTimeout", body)
        return not hit, "no real sleeps" if not hit else "real setTimeout sleep found"
    if slug == "stubs-fetch-and-restores":
        stub = re.search(r"stubGlobal\(\s*['\"]fetch|spyOn\(\s*globalThis\s*,\s*['\"]fetch|globalThis\.fetch\s*=", body)
        restore = re.search(r"unstubAllGlobals|restoreAllMocks|globalThis\.fetch\s*=\s*original|mockRestore", body)
        return bool(stub and restore), f"stub={bool(stub)} restore={bool(restore)}"
    if slug == "env-stub-restored":
        stub = re.search(r"stubEnv\(\s*['\"]DEVDIGEST_FETCH_MAX_ATTEMPTS|process\.env\.DEVDIGEST_FETCH_MAX_ATTEMPTS\s*=", body)
        restore = re.search(r"unstubAllEnvs|delete process\.env\.DEVDIGEST_FETCH_MAX_ATTEMPTS|process\.env\s*=\s*\{?\s*\.\.\.|process\.env\s*=\s*original", body)
        return bool(stub and restore), f"stub={bool(stub)} restore={bool(restore)}"
    if slug == "asserts-exponential-backoff":
        ok = re.search(r"backoffDelay\(", body) or re.search(r"advanceTimersByTime(Async)?\(\s*(199|200|399|400|799|800)", body)
        return bool(ok), "backoff delays checked" if ok else "no check of backoff delays"
    return False, f"no programmatic check for '{slug}'"


def main():
    case, sandbox, run_dir = sys.argv[1], Path(sys.argv[2]).resolve(), Path(sys.argv[3])
    fname, module = TEST_FILE[case]
    test_path = sandbox / fname
    src = test_path.read_text() if test_path.exists() else ""
    rc, summary, log = run_vitest(test_path) if src else (1, "test file missing", "")
    run_dir.mkdir(parents=True, exist_ok=True)
    (run_dir / "vitest.log").write_text(log)
    ctx = {"rc": rc, "summary": summary, "module": module}
    exps = []
    for g in sorted((EVALS / case / "graders").glob("*.md")):
        slug = re.sub(r"^\d+-", "", g.stem)
        text = g.read_text().split("---", 2)[2].strip()
        if not src:
            passed, ev = False, f"{fname} was not produced"
        else:
            passed, ev = check(slug, src, rc, ctx)
        exps.append({"text": text, "passed": bool(passed), "evidence": ev})
    n = sum(e["passed"] for e in exps)
    grading = {"expectations": exps, "summary": {"passed": n, "failed": len(exps) - n, "total": len(exps), "pass_rate": round(n / len(exps), 2)}}
    (run_dir / "grading.json").write_text(json.dumps(grading, indent=2))
    print(f"{case}: {n}/{len(exps)}  ({summary})")


if __name__ == "__main__":
    main()
