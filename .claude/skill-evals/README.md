# Skill evals

A reusable way to test a project skill (`.claude/skills/<skill>/`) by running the same tasks **with** and **without** the skill and comparing the results.

## Layout

```
.claude/
├── skill-evals/                     # shared harness (this folder)
│   ├── README.md
│   ├── prepare.sh                   # copy a case's fixtures into a sandbox
│   └── collect.sh                   # move a run's output to the workspace, delete the sandbox
└── skills/<skill>/
    └── evals/
        ├── grade.py                 # skill-specific programmatic grader (optional)
        └── <case-name>/             # one folder per test case (claude plugin eval format)
            ├── prompt.md            # settings block, then the task exactly as a user would type it
            ├── case.yaml            # name + expected outcome
            ├── place-files.sh       # copies files/ into the CLI's working dir
            ├── graders/NN-slug.md   # one assertion per file
            └── files/               # fixtures: plain code, no hint comments
```

Results go in `.claude/skills/<skill>-workspace/iteration-N/<case>/{with_skill,without_skill}/` (this folder is disposable; don't commit it).

## Rules for fixtures

- Fixtures are small, realistic functions that need tests. They must not contain comments that hint at what to test or how. The point is to see whether the skill, not the fixture, steers the result.
- Each case targets a few of the skill's rules, so the cases between them cover the whole skill.
- Every grader is one objectively checkable statement. If `grade.py` checks it, add a `check()` branch keyed by the grader's slug (`NN-<slug>.md`).

## Running an iteration

1. **Prepare a sandbox per case and configuration.** It must sit where the target package's test runner finds it. For server unit tests that is `server/test/`:
   ```sh
   .claude/skill-evals/prepare.sh .claude/skills/<skill>/evals/<case> server/test/_skill-evals/<case>__with_skill
   .claude/skill-evals/prepare.sh .claude/skills/<skill>/evals/<case> server/test/_skill-evals/<case>__without_skill
   ```
2. **Write `eval_metadata.json`** in `iteration-N/<case>/` (`eval_name`, `prompt`, `assertions` from the grader bodies).
3. **Spawn both runs in the same turn**, one subagent per sandbox:
   - *with_skill*: "First read `.claude/skills/<skill>/SKILL.md` and follow it."
   - *without_skill*: "Do NOT use the Skill tool and do NOT read `.claude/skills/` or `.claude/agents/`." Skills are auto-listed for subagents, so the baseline must be told explicitly.
   - Both: work only inside the sandbox, don't change the fixture, no git, no installs.
4. **Save `timing.json`** in each run dir from the task notification (`total_tokens`, `duration_ms`).
5. **Grade, then collect** (grade first: it runs vitest inside the sandbox):
   ```sh
   python3 .claude/skills/<skill>/evals/grade.py <case> server/test/_skill-evals/<case>__<cfg> <workspace>/iteration-N/<case>/<cfg>
   .claude/skill-evals/collect.sh server/test/_skill-evals/<case>__<cfg> <workspace>/iteration-N/<case>/<cfg>/outputs
   ```
   Check that `server/test/_skill-evals/` is gone afterwards; otherwise the server suite will pick the sandbox tests up.
6. **Aggregate and review** with skill-creator's scripts:
   ```sh
   cd <skill-creator-dir>
   python -m scripts.aggregate_benchmark <workspace>/iteration-N --skill-name <skill>
   python eval-viewer/generate_review.py <workspace>/iteration-N --skill-name <skill> \
     --benchmark <workspace>/iteration-N/benchmark.json [--previous-workspace <workspace>/iteration-N-1]
   ```

The same case folders also run under `claude plugin eval . --scaffold --allow-tools Write,Edit,Bash` from the skill directory (Claude Code v2.1.269+). That uses LLM judging, not `grade.py`, and costs real model runs.

## Adding a skill

Copy the case-folder layout into `.claude/skills/<new-skill>/evals/`. Write a `grade.py` only if the assertions can be checked by script; otherwise grade with skill-creator's `agents/grader.md`.
