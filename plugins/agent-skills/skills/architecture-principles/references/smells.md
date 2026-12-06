# Architecture smells

| Smell | Signal | Violates | Remedy |
|---|---|---|---|
| Cyclic dependency | Modules import each other (directly or transitively) | ADP | Extract shared abstraction; invert one edge (DIP) |
| God module | Huge file, high fan-in and fan-out, many reasons to change | SRP, cohesion | Split by responsibility/actor |
| Hub-like dependency | Everything depends on it and it depends on everything | SDP | Separate stable core from volatile parts |
| Mixed abstraction levels | A file or folder holds orchestration beside low-level helpers; a module imports a sibling's internals | SLAP, cohesion | Move the detail into a child module or the orchestration into the parent |
| Leaky abstraction | Callers handle implementation details (SQL errors in UI) | Information hiding | Translate at the boundary; own error types |
| Shallow module | Interface as complex as implementation; pass-through layers | Deep modules | Merge layers; hide more |
| Anemic domain | Entities are data bags; logic in services | Information expert | Move behavior next to data |
| Shotgun surgery | One change touches many modules | CCP, locality | Co-locate what changes together |
| Divergent change | One module changes for many reasons | SRP | Split |
| Scattered config / magic values | Same literal in many places | Connascence of meaning | Central typed config |
| Infrastructure in domain | Domain imports ORM, HTTP, framework | DIP | Ports & adapters |
| Distributed monolith | Services deploy together; synchronous call chains | Independence | Merge, or async contracts |
| Shared database across modules | Many modules write the same tables | Encapsulation | Module owns its data; API between modules |
| Unstable dependency | Stable module depends on volatile one | SDP | Invert via interface |
| Speculative generality | One-implementation abstractions, unused hooks | YAGNI | Inline until the second variant |
| Missing boundary validation | Invalid data travels deep before failing | Parse, don't validate | Typed parsing at the edge |
| Golden hammer | One tool/pattern applied everywhere | Fit to problem | Choose per quality attribute |
| Flat sprawl | Dozens of modules in one folder; names sharing a prefix (`billing_*.py`) stand in for packages; agents navigate by grep and outline, so a package `__init__` docstring with one line per module, kept true by a test, can serve as its map, and a test can keep it true | CCP, locality | Group by feature into packages; keep helpers and tests beside their users |
| Big ball of mud | No discernible structure | All of the above | Strangle by feature; enforce new boundaries with fitness functions |

## File size: a balance, not a limit

Studies of size against defects disagree (Hatton 1997, Koru 2008, Fenton and Ohlsson 2000), and none gives a per-file line count. Mature codebases rarely enforce a file limit and tolerate a wide spread; norms vary by language and project type, so compare with well-known projects in the same language. Examples counted 2026-11: the CPython 3.14 standard library (593 non-test modules) has a median of 269 lines, p90 1,165, p99 3,409; rustc's tidy caps files at 3,000 lines with a per-file opt-out; seven large Python repos checked set no limit. Big files keep helpers in view but concentrate changes and make an LLM read more than needed; hundreds of tiny files scatter what changes together. Split by cohesion (what changes together, one level of abstraction per file), or ahead of time where a part is likely to grow or churn; merge small parts that rarely change. Before splitting along sections, measure the call graph: sections that look independent often form cycles.

## Churn-hotspot analysis (Tornhill, *Your Code as a Crime Scene*)

```bash
# Files changed most in the last year: refactoring candidates when also complex.
git log --since="12 months ago" --name-only --format="" | sort | uniq -c | sort -rn | head -20
```

Churn hotspot = high churn × high complexity (size, nesting). Remedies pay off there; smells in cold, stable code rarely do. Also check change coupling: files that always change together but live apart.
