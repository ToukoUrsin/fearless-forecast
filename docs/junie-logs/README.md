# Junie session output

One file per task in [../junie-tasks.md](../junie-tasks.md).

- **Tasks 1-11** (`task-N.log`, some with `.cast` terminal recordings): the terminal output of headless Junie CLI runs.
- **Task 12** (`task-12.md`): also a headless Junie CLI run; its terminal output was not saved, so the file is the session transcript the CLI keeps (`~/.junie/sessions/<session>/transcript.md`).
- **Tasks 13-22** (`task-N.md`): Junie in JetBrains Air, alongside PyCharm. Each file is the session transcript for that task's turns, with a header that names the session, the turns (start and end in UTC, status, from the session's `tasks.json`), the models with their output tokens (from the session's usage record), and the outcome. Air ran two sessions side by side: `session-261206-195546-ffsv` for the engine and board (Tasks 14, 16, 17, 19, 20, 22) and `session-261206-205836-6uex` for the IntelliJ plugin (Tasks 15, 18, 21). Task 13 is `session-261206-171728-x2mm`, Task 12 `session-261206-165307-94pw`.
  - One turn covered two tasks: the second Task 20 turn finished Task 20 and started Task 22 just before the credits ran out. It is in task-20.md; task-22.md says so.
  - **Task 21 was reverted and is not in the product**: the credits ran out before Junie reported, the patch was not committed, and the plugin stayed at 1.0.1 until Task 25.
  - Junie also began Task 23 at the end of `session-261206-195546-ffsv` (reading only, no file edits) when the credits ran out; that turn is not exported.
- **Tasks 23-27** were done by Claude Code after the Junie credits ran out. There is no Junie log for them.

How the files were cleaned: colour codes stripped, and local paths shortened (the repo to `<repo>`, Junie's temporary directory to `<workdir>`, the home directory to `~`). In the task 12-22 transcripts, in addition:

- Cut, marked in place with "[... N lines ... cut ...]": in task-15.md, three tool outputs that listed or printed the build machine's private tooling (313 lines), and one long tool output shortened to its first 15 and last 10 lines to keep the file under 300 KB; in task-13.md, the list of agent skills installed on the build machine (72 lines).
- Redacted as [redacted]: the `FLY_…` placeholder in `drun --help` output (19 times in tasks 12, 13, 15, 16, 17, 21). A scan for tokens, API keys, passwords and e-mail addresses found nothing else.

Nothing else is changed.
