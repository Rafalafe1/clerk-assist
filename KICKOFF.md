# Starting the build in Claude Code

1. Unzip this kit into an empty folder. That folder is the repo root. Run `git init`.
2. Open Claude Code there in plan mode: run `claude --permission-mode plan`, or press Shift+Tab until the status bar shows plan mode.
3. Paste the first prompt below. Read the plan Claude proposes, then approve it. The first time, choose the option to review each edit.
4. When a phase is finished and Claude shows the test output, press Shift+Tab to return to plan mode and paste the next-phase prompt.

## First prompt

```
Read CLAUDE.md and PLAN.md, then look through seed/.
Plan Phase 0 only: the files you'll create, the commands you'll run, and the test that proves the phase is done.
Don't start Phase 1. Ask me before adding any dependency that isn't in PLAN.md.
```

## Next-phase prompt (use for Phases 1 to 6)

```
Phase N-1 is approved. Re-read PLAN.md, then plan Phase N only: files, commands, tests, and anything you need from me.
Stop when the phase's "Done when" check passes and show me the output.
```

## Before Phase 3

Create `backend/.env` containing `ANTHROPIC_API_KEY=...` and never commit it. Without a key, the mock provider runs and all tests still pass.
