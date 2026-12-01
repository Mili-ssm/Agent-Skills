# Test practices: state of the art against this repository

Date: 2026-11-28 · Plan: [2026-11-28-test-practices](../superpowers/plans/done/2026-11-28-test-practices.md) · Owner request 2026-11-28

## Conclusion

The suites are correct and green but organized and run below current practice. The gap is mostly **management**, not test design: no pytest configuration, no tiers, no affected-test selection, a flat test folder that mirrors the pre-ADR-0034 engine, real processes sharing the user's uv cache, patches of private names, and about 200 tests (mods, studies) that no hook runs. Duplication is low: in the engine, an AST scan found 55 near-duplicate tests (1.5% of 3,692 collected), and the audit estimates 3–5% mergeable by parametrize and 1–2% deletable from a sample, unmeasured by mutation; no tautological tests were found, so the size ratio (test 45.7k lines against engine 36.7k) points at per-file setup and process-level tests (inferred, not measured).

## Practice: what current sources say

| Topic | Practice | Sources (strength) |
|---|---|---|
| Shape | Most tests small and fast on behavior, few end-to-end; pyramid fits a library/CLI engine, trophy fits web wiring, honeycomb microservices; choose by where defects occur | [Fowler, Practical Test Pyramid](https://martinfowler.com/articles/practical-test-pyramid.html) (high); [Dodds](https://kentcdodds.com/blog/write-tests), [Spotify](https://engineering.atspotify.com/2018/01/testing-of-microservices) (medium, other contexts) |
| Value of a test | Regression protection, resistance to refactoring, fast feedback, maintainability; test observable behavior, not structure | Khorikov 2020 (secondary summary only); [Test Desiderata](https://testdesiderata.com) (medium) |
| Doubles | Real objects first, then fakes, then mocks; mock only out-of-process dependencies the system does not control; mocks between in-process classes couple tests to implementation; `autospec`/`spec_set` keep doubles honest; patch where the name is looked up, or pass the dependency in | [Fowler, Mocks Aren't Stubs](https://martinfowler.com/articles/mocksArentStubs.html) (high); [Khorikov, When to mock](https://enterprisecraftsmanship.com/posts/when-to-mock/) (high, opinion); [unittest.mock](https://docs.python.org/3/library/unittest.mock.html), [pytest monkeypatch](https://docs.pytest.org/en/stable/how-to/monkeypatch.html) (high); [Spadini et al. EMSE 2019](https://link.springer.com/article/10.1007/s10664-018-9663-0) (medium, abstract) |
| Layout and fixtures | `tests/` tree, `importlib` import mode for new projects; fixtures in the nearest `conftest.py`, narrowest scope that works | [pytest good practices](https://docs.pytest.org/en/stable/explanation/goodpractices.html), [fixtures](https://docs.pytest.org/en/stable/how-to/fixtures.html) (high) |
| Configuration | pytest 9 (2025-11-05): `[tool.pytest]` in `pyproject.toml` or `pytest.toml`; `strict = true` turns on strict config, markers, parametrize ids and xfail; `filterwarnings = error` | [pytest changelog 9.0.0](https://docs.pytest.org/en/stable/changelog.html), [warnings](https://docs.pytest.org/en/stable/how-to/capture-warnings.html) (high) |
| Speed | xdist `worksteal` for widely varying durations, `loadgroup` to pin expensive groups; `--durations`; measure before optimizing | [xdist distribution](https://pytest-xdist.readthedocs.io/en/latest/distribution.html) (high); memory `m:measure-before-optimizing-slow-tests-one-11-minute` |
| Selection | Dev loop runs affected tests; full suite is the gate before push. `pytest-testmon` selects by coverage dependencies but does not track data files, network or subprocess-launched code (subprocess and xdist behavior unverified); `pytest-picked` is file-level from git; `--lf`/`--sw` built in. Path-group filters suffice for small suites | [testmon](https://testmon.org/) (high), [pytest-picked](https://pypi.org/project/pytest-picked/), [pytest cache](https://docs.pytest.org/en/stable/how-to/cache.html) (high) |
| Flakiness | Random order (`pytest-randomly`) exposes order dependence; retries hide defects; isolate shared caches and temp dirs | [pytest-rerunfailures](https://pytest-rerunfailures.readthedocs.io/) (medium) |
| Pruning | Coverage is a weak signal of effectiveness once suite size is controlled; reducing by coverage alone loses fault detection, mutation-aware reduction is safer; diff-based mutation testing works at scale | [Inozemtseva & Holmes ICSE 2014](https://www.cs.ubc.ca/~rtholmes/papers/icse_2014_inozemtseva.pdf) (high); [Gligoric et al. FSE 2014](http://mir.cs.illinois.edu/gyori/pubs/fse14reduction.pdf) (medium); [Google mutation testing](https://research.google/pubs/state-of-mutation-testing-at-google/) (medium) |
| Agents and tests | Give the agent a pass/fail check and ask for evidence; agents write large, implementation-coupled tests, add redundant assertions, encode bugs as oracles, and edit or delete tests to pass; guards: failing test first, never edit a test to make it pass, review test diffs, mutation testing, data files read-only to the agent | [Claude Code best practices](https://code.claude.com/docs/en/best-practices) (high; no TDD loop on the current page); [Beck, persistent prompting](https://newsletter.kentbeck.com/p/persistent-prompting) (high for quoted rules); [Vaccari, Tests as data](https://martinfowler.com/articles/tests-as-data.html) (medium); [LLM test smells, 20,505 suites](https://arxiv.org/html/2410.10628v2) (high for figures); [EvilGenie](https://arxiv.org/html/2511.21654v1) (medium) |

| What deserves a test | Test as little as possible to reach a given confidence (Beck, 2008, quoted secondhand); unit-test domain logic and algorithms, skip trivial code, test controllers through few integration tests (Khorikov quadrant, secondary); "one sign you are testing too much is if your tests are slowing you down", and many test edits for a simple change signal duplication in tests; suspect any 100% coverage target | [Fowler, TestCoverage](https://martinfowler.com/bliki/TestCoverage.html) (high, read in full); [Khorikov ch. 1 excerpt](https://enterprisecraftsmanship.com/files/Unit-Testing-Chapter-1-Excerpt.pdf) (high for names only); [Google TotT, test behaviors not methods](https://testing.googleblog.com/2014/04/testing-on-toilet-test-behaviors-not.html) (medium, snippet) |
| Doubles that must not be forgotten | Small (unit) tests have no network and, per secondary sources, no subprocess, sleep or real I/O outside a temp dir; enforce rather than trust: `pytest-socket` fails any socket, `pytest-subprocess` fails unregistered commands, `time-machine` 3.6.0 / `freezegun` 1.5.5 fix the clock, `pytest-timeout` 2.4.0 (2.5.0 yanked) caps runaway tests | [Google test sizes](https://testing.googleblog.com/2010/12/test-sizes.html) (low, snippet); [pytest-socket](https://github.com/miketheman/pytest-socket), [pytest-subprocess](https://github.com/aklajnert/pytest-subprocess) (high for behavior); PyPI pages (high for versions) |
| Affected tests only | `pytest-testmon` 2.4.1 (PyPI, 2026-11-26) is the only coverage-dependency selector; xdist support since 1.4 (blog title only); subprocess-launched code is invisible unless Coverage.py measures subprocesses (`[run] patch = subprocess`, which testmon's docs never mention): verify both before relying on it; at scale, Meta's predictive selection ran about a third of tests and caught over 99.9% of regressions (blog) with a periodic full run | [testmon](https://testmon.org/), [PyPI](https://pypi.org/project/pytest-testmon/#history) (medium); [coverage subprocess](https://coverage.readthedocs.io/en/latest/subprocess.html) (high); [Meta PTS](https://engineering.fb.com/2018/11/21/developer-tools/predictive-test-selection/) (medium) |

Disputed: strict test-first with agents (Beck, Willison for; Vaccari calls it hard); coverage as a sensor (weak per ICSE 2014, useful per Fowler's site). Not read in full: the Google SWE book test chapters, Khorikov's book; claims resting on them are medium at best.

Unreachable on 2026-11-28: `abseil.io` (Google SWE book chapters 11–13, connection timeout), Khorikov's full text and Stack Overflow; claims resting on them are secondhand.

## This repository against the practice

Measured 2026-11-28 by two `qa-engineer` audits; claims marked ✔ were rechecked against the files.

| Practice | Memory engine (`plugins/memory/engine/tests`) | Other suites |
|---|---|---|
| Configuration | None ✔: no markers, no strict mode, no `testpaths`; `uv` skip defined three ways in 10+ places | None ✔; a bare `pytest` at the root aborts collection on a basename clash (`test_offload_hook.py` exists in `scripts/tests` and the engine suite) |
| Tiers and speed | 3,686 tests; 96 take ≥1 s; one test runs a whole harness in a subprocess (`test_auto_trial_harness.py` ✔, 22.8 s idle) and sets the wall floor; 20 files launch real `bin/*` or `uv` | 275 + 41 pytest tests in about 2.5 s; mods 156 + 9 in 25 s via `claude plugin test` |
| Isolation | Every test points `UV_CACHE_DIR` at the user's real cache ✔ (`conftest.py`), the inferred cause of the known flakes | Real temp git trees (`mini_repo`): sound |
| Layout | 84 top-level test files (58% of lines with their helpers) beside package folders; cross-imports between test files block moves (`from test_find_new import write_note` ×8 and others) | Flat but small |
| Duplication | 31 near-duplicate pairs (55 tests, AST scan, floor); 184 of 2,585 test functions parametrized; `run`/`world`/`_store` helpers redefined per file (`world` about ×10, five signatures) | About 10–15% mergeable (validator cases differing in one field) |
| Doubles | 237 `monkeypatch.setattr`, zero `autospec`; boundary fakes are good (`fake-claude`, `codex_fake.py`); private names patched or called (`curate._decisions` ×14, `sources._download` ×7); `patching.patch_all` patches every binding in `sys.modules` | Appropriate (fakes at the model boundary) |
| Wording | About 500 substring and 43 long exact-string assertions | 49 exact validator messages (the message is the owner-facing output) |
| Selection | None; packages mirror `engine/<pkg>/` for about 40% of tests | None; hook runs `scripts/tests` only ✔ |
| Gate | Engine suite runs manually (not in `pre-push`) | `pre-push` skips mod and study suites ✔; release gate (`check_release_tag`, `check_tag_manifest`, `latest_tag`) has no test ✔ |

Wall time: 73 s on an idle machine (load about 2, `-n auto`, 2026-11-28), against about 30 s recorded after review Q4 (#193): the suite has grown since. The 22.8 s harness test alone is a third of it.

## Rules this study supports

1. **Behavior over structure:** assert outputs, exit codes and files through the public entry (function or CLI), never private names; pin exact text only where the text is the contract, in golden tests.
2. **Doubles at boundaries:** real objects and `tmp_path` inside the process; fakes for processes, network, model calls; `autospec=True` when replacing a function; a seam (argument, env var) instead of patching a private.
3. **One home per behavior:** each behavior tested at the lowest level that can show it; one end-to-end path per command; variants via `parametrize`; shared setup in `conftest.py` or a `support/` module, not redefined per file.
4. **Tiers by marker:** `slow` for tests that spawn the engine or take ≥1 s (exact reading: ADR 0040 Review 2026-11-29); the inner loop runs `-m "not slow"` on affected paths; `pre-push` runs everything.
5. **Configured and strict:** `strict = true`, `testpaths`, `-ra`, warnings as errors, one marker registry; random order run periodically.
6. **Hermetic:** no shared user caches, clocks injected where time matters, no `sleep`.
7. **Prune with proof:** delete or merge only with per-file counts before and after, a name-by-name audit and, for high-risk modules, a mutation run; a test that no mutant kills is a deletion candidate.
8. **Agent guards:** failing test first; never edit a test to make it pass; review test diffs as code; prefer fewer, sharper tests to many near-copies.
9. **Layout mirrors the source:** `tests/<pkg>/` beside `engine/<pkg>/` (ADR 0034), helpers in `support/`, so path-to-test selection works.

## After the reorganization (2026-11-29)

Measurable rows of the table above for the memory engine, after Tasks 1–23 on `feat/test-reorg` ([plan](../superpowers/plans/done/2026-11-28-test-reorganization.md); ADR [0040](../adr/0040-test-suites-are-managed-for-cost-and-selective-runs.md), [0041](../adr/0041-engine-tests-have-a-support-package-an-import-rule-and-in-process-launchers.md), [0042](../adr/0042-mem-stops-serving-moved-names-to-tests.md) Reviews 2026-11-29). Times: `-n auto`, load 2–5.

| Practice | Before | After |
|---|---|---|
| Configuration | none | `engine/tests/pytest.ini`: `strict = true`, `testpaths`, `-ra`, marker `slow`, `pythonpath`; the `uv` skip is one marker in `support/markers.py` |
| Tiers and speed | 3,686 passed in 73 s idle; 96 tests ≥ 1 s; the 22.8 s harness test set the floor | full suite, fast tier and `slow` count: figures in ADR 0040 Review 2026-11-29 (measured there once) |
| Isolation | user's real uv cache; raw `git` in tests could write to the pushed branch | per-session uv cache, fast tier passes offline; `GIT_*` and session variables dropped for every test |
| Layout | 84 top-level test files beside package folders; test-to-test imports | none at the top level but `conftest.py`; one folder per package or launcher; import ban with an empty allowlist |
| Duplication | 31 near-duplicate pairs | Task 23: 33 engine and 46 `scripts/` test functions merged into parametrize ids, 0 deleted, collected counts unchanged; shared `world` and `run` helpers in `support/` or package-local modules |
| Coverage (engine, with subprocesses) | line 94.3%, branch-point 91.4% | line 95.0% (978 of 19,695 statements missed), branch-point 91.9% (483 partial of 5,936); `scripts/` not comparable (1,786 statements measured against the audit's 2,652) |
| Per-suite time (`-n auto`, load 6–7) | — | engine full and fast tier: ADR 0040 Review 2026-11-29; `scripts/tests` 1.9–2.0 s, studies 0.1–0.3 s |
| Doubles | 237 `monkeypatch.setattr`, 0 `autospec`; `patch_all` patched every binding | 257 `setattr`, 2 `autospec`; `patch_all` deleted, doubles patch the defining module; shared claude and codex fakes in `support/fakes/` |
| Selection | none; `pre-push` skipped the engine | `scripts/affected_tests.py --run` maps changed paths to test folders |
| Gate | engine suite manual | `pre-push` runs every suite, the full engine suite included |

Entries covered by launcher tests lowered to in-process calls: `entry/settle.py` coverage 51 → 91% (fast tier), `auto` fast tests 1 → 43 of 47, `research` 76 → 102 of 106. `mem.py` 1,380 → 1,188 lines.

Not measured here: the duplication count by the audit's AST scan. Coverage was measured with `coverage run -m pytest` and subprocess patching (pytest-cov under `-n auto` recorded no arcs).
