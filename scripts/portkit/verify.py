"""`--check`: drift against a fresh generation, then field-level equivalence with the Claude sources."""

from __future__ import annotations

import json
import re
import tempfile
from pathlib import Path
from typing import TYPE_CHECKING, Unpack

from promptkit.fragments import strip_markers
from promptkit.frontmatter import as_list

from portkit import core
from portkit.core import (
    ARGUMENTS_TEXT,
    ASK_USER_TEXT,
    BASE_DIR_LINE,
    CLAUDE_ONLY_LINE,
    CLAUDE_PLUGINS,
    DELEGATION_RULE,
    PLUGIN_ROOT_VAR,
    POLICY_BANNER,
    PORTS,
    ROUTING_BANNER,
    SKILL_DIR_VAR,
    Check,
    catalog_plugins,
    is_executable,
    skill_file_bytes,
    source_files,
    stale_token,
    swap_all,
)
from portkit.generate import sync
from portkit.targets import TARGETS, role_dirs

if TYPE_CHECKING:
    from portkit.core import (
        Blob,
        Doc,
        FileKind,
        Loaded,
        Sources,
        Target,
    )


def drift(fresh: Path) -> list[str]:
    """Compare a freshly generated tree with the repo: missing, extra and changed files."""
    errors: list[str] = []
    generated = sorted(p for p in fresh.rglob("*") if p.is_file())
    wanted = {p.relative_to(fresh).as_posix() for p in generated}
    for path in generated:
        rel = path.relative_to(fresh).as_posix()
        disk = core.ROOT / rel
        if not disk.is_file():
            errors.append(f"{rel}: missing; run python3 scripts/port.py")
        elif disk.read_bytes() != path.read_bytes():
            errors.append(f"{rel}: differs from the generated version; run python3 scripts/port.py")
        elif is_executable(disk) != is_executable(path):
            errors.append(f"{rel}: executable bit differs; run python3 scripts/port.py")
    errors.extend(
        f"{p.relative_to(core.ROOT).as_posix()}: extra file, not generated; run python3 scripts/port.py"
        for folder in (PORTS, *role_dirs())
        for p in sorted((core.ROOT / folder).rglob("*"))
        if p.is_file() and p.relative_to(core.ROOT).as_posix() not in wanted
    )
    return errors


def expected_text(text: str, target: Target, agents: set[str], **kind: Unpack[FileKind]) -> str:
    """What `text` must become for `target`, as an ordered list of swaps (independent of the generator)."""
    swaps = [
        (SKILL_DIR_VAR, f"{target.root}/skills/{kind.get('skill')}"),
        (PLUGIN_ROOT_VAR, target.root),
        (CLAUDE_PLUGINS, target.base),
    ]
    swaps += target.invocation_swaps
    text = strip_markers(text, target.fragment_overrides)
    text = swap_all(text, list(target.rewrites.get(kind.get("rewrites", ""), ())))
    text = swap_all(text, swaps)
    text = _expected_agent_names(text, agents)
    if kind.get("command"):
        text = CLAUDE_ONLY_LINE.sub("", text)
    return swap_all(text, _expected_kind_swaps(target, kind))


def _expected_agent_names(text: str, agents: set[str]) -> str:
    """`agent-skills:<agent>` -> `<agent>` for the known agents, written as a split instead of a substitution."""
    pieces = re.split(r"((?<![\w-])agent-skills:[a-z0-9-]+(?!\w))", text)
    for i in range(1, len(pieces), 2):
        name = pieces[i].removeprefix("agent-skills:")
        pieces[i] = name if name in agents else pieces[i]
    return "".join(pieces)


def _expected_kind_swaps(target: Target, kind: FileKind) -> list[tuple[str, str]]:
    """The swaps applied after the agent names: command, agent, built-in names and Codex model labels."""
    swaps: list[tuple[str, str]] = []
    if kind.get("command"):
        swaps.append(("$ARGUMENTS", ARGUMENTS_TEXT))
    if kind.get("agent"):
        swaps.append((DELEGATION_RULE, target.delegation))
    swaps += [("`Explore`", target.explore), ("`AskUserQuestion`", ASK_USER_TEXT)]
    return swaps + list(target.label_swaps)


def _banner_line(text: str, target: Target) -> str:
    """The first line after the target's preamble; the preamble itself must open the file."""
    preamble = target.policy_preamble
    if not text.startswith(preamble):
        return f"(missing preamble {preamble[:40]!r})"
    return text[len(preamble) :].split("\n", 1)[0]


def read_generated_frontmatter(text: str) -> tuple[dict, str] | None:
    """Parse a generated frontmatter block (JSON strings, JSON lists, true/false) and the body below it."""
    end = text.find("\n---\n", 3)
    if not text.startswith("---\n") or end == -1:
        return None
    data: dict = {}
    for line in text[4:end].splitlines():
        key, sep, value = line.partition(": ")
        if not sep:
            return None
        try:
            data[key] = (
                json.loads(value)
                if value[:1] in '"['
                else {"true": True, "false": False}.get(value, value)
            )
        except json.JSONDecodeError:
            return None
    return data, text[end + 5 :].removeprefix("\n")


class Verifier:
    """Checks the files on disk against the Claude sources, field by field."""

    def __init__(self, src: Sources) -> None:
        self.src = src
        self.agents = set(src.agents)
        self.errors: list[str] = []

    def read(self, rel: str) -> str | None:
        """File text, or None after reporting it missing."""
        path = core.ROOT / rel
        if not path.is_file():
            self.errors.append(f"{rel}: missing; run python3 scripts/port.py")
            return None
        return path.read_text(encoding="utf-8")

    def frontmatter(self, rel: str, target: Target) -> Loaded | None:
        """(check, frontmatter fields, body, whole text) of a generated Markdown file, or None."""
        text = self.read(rel)
        if text is None:
            return None
        check = Check(self.errors, rel)
        parsed = read_generated_frontmatter(text)
        check.ok(parsed is not None, "frontmatter unreadable")
        if parsed is None:
            return None
        stale = stale_token(text, target)
        check.ok(stale is None, f"still contains the Claude-only token '{stale}'")
        return check, parsed[0], parsed[1], text

    def want(self, text: str, target: Target, **kind: Unpack[FileKind]) -> str:
        """`expected_text` with this run's agent names."""
        return expected_text(text, target, self.agents, **kind)

    def common(self, check: Check, doc: Doc, target: Target, instructions: str) -> None:
        """Body first, every preloaded skill in order, the turn-limit rule iff `maxTurns` is set."""
        fm = doc.fm
        check.ok(
            instructions.startswith(
                self.want(doc.body, target, agent=True, rewrites=f"agents/{doc.name}.md")
            ),
            "instructions do not start with the transformed Claude body",
        )
        pos = 0
        for skill in as_list(fm.get("skills")):
            chunk = f"## Preloaded skill: {skill}\n\n"
            chunk += BASE_DIR_LINE.format(root=target.root, skill=skill) + "\n\n"
            chunk += self.want(self.src.skills[skill].body, target, skill=skill)
            found = instructions.find(chunk, pos)
            check.ok(found != -1, f"preloaded skill '{skill}' is missing or out of order")
            pos = max(pos, found + len(chunk))
        limit = "Stop and report what you have after "
        turns = f"{limit}{int(fm['maxTurns'])} turns." if fm.get("maxTurns") else None
        check.ok(
            (turns in instructions) if turns else (limit not in instructions),
            f"turn limit rule {'missing' if turns else 'present without maxTurns'}",
        )

    def skill(self, doc: Doc, target: Target) -> None:
        for path in source_files(doc.path.parent):
            inside = path.relative_to(doc.path.parent).as_posix()
            rel = f"{target.dir}/skills/{doc.name}/{inside}"
            text = self.read(rel)
            if text is None:
                continue
            check = Check(self.errors, rel)
            key = f"skills/{doc.name}/{inside}"
            if inside != "SKILL.md" and not (path.suffix == ".md" and key in target.rewrites):
                check.ok(
                    (core.ROOT / rel).read_bytes() == skill_file_bytes(path, target),
                    "differs from the Claude source",
                )
                continue
            if inside != "SKILL.md":
                source = path.read_text(encoding="utf-8")
                check.ok(
                    text == self.want(source, target, skill=doc.name, rewrites=key),
                    "is not the transformed Claude file",
                )
                stale = stale_token(text, target)
                check.ok(stale is None, f"still contains the Claude-only token '{stale}'")
                continue
            check.ok(
                text == self.want(doc.text, target, skill=doc.name, rewrites=key),
                "is not the transformed Claude SKILL.md",
            )
            stale = stale_token(text, target)
            check.ok(stale is None, f"still contains the Claude-only token '{stale}'")

    def command(self, doc: Doc, target: Target) -> None:
        fm, name = doc.fm, doc.name
        rel = f"{target.dir}/skills/{name}/SKILL.md"
        loaded = self.frontmatter(rel, target)
        if loaded is None:
            return
        check, got, body, text = loaded
        check.eq("name", got.get("name"), name)
        check.eq(
            "description",
            got.get("description"),
            target.command_prefix
            + self.want(fm["description"], target, rewrites=f"commands/{name}.md:description"),
        )
        check.ok("$ARGUMENTS" not in text, "still contains $ARGUMENTS")
        check.ok(
            self.want(doc.body, target, command=True, rewrites=f"commands/{doc.name}.md") in body,
            "does not contain the transformed command body",
        )
        target.check_command(self, doc, loaded)

    def json_file(self, rel: str) -> dict | None:
        text = self.read(rel)
        if text is None:
            return None
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            self.errors.append(f"{rel}: not valid JSON ({exc})")
            return None
        return data if isinstance(data, dict) else None

    def catalog(self, target: Target) -> None:
        """The catalog lists exactly the target's plugins; each source folder exists and is the expected one."""
        if target.catalog is None:
            return
        got = self.json_file(target.catalog)
        if got is None:
            return
        check = Check(self.errors, target.catalog)
        plugins = got.get("plugins")
        listed = plugins if isinstance(plugins, list) else []
        check.eq("name", got.get("name"), self.src.marketplace.get("name"))
        expected = catalog_plugins(target)
        check.eq("listed plugins", [p.get("name") for p in listed], [name for name, _ in expected])
        for entry, (_, folder) in zip(listed, expected, strict=False):
            source = entry.get("source")
            path = str(source.get("path") if isinstance(source, dict) else source)
            check.ok((core.ROOT / path).is_dir(), f"source {path!r} is not a folder")
            check.eq("source", path.removeprefix("./"), folder)

    def policy(self, target: Target) -> None:
        text = self.read(target.policy)
        if text is None:
            return
        check = Check(self.errors, target.policy)
        check.eq("first line", _banner_line(text, target), POLICY_BANNER)
        left = [n for n in sorted(self.agents) if re.search(rf"agent-skills:{n}(?![\w-])", text)]
        check.eq("agent-skills:<agent> references left", left, [])
        check.ok("`Explore`" not in text, "still names `Explore`")
        check.ok(
            (target.explore in text) == ("`Explore`" in self.src.policy),
            f"built-in explorer name {target.explore} is missing or unexpected",
        )

    def routing(self, target: Target) -> None:
        text = self.read(target.routing)
        if text is None:
            return
        check = Check(self.errors, target.routing)
        check.eq("first line", _banner_line(text, target), ROUTING_BANNER)
        left = [n for n in sorted(self.agents) if re.search(rf"agent-skills:{n}(?![\w-])", text)]
        check.eq("agent-skills:<agent> references left", left, [])
        check.ok(stale_token(text, target) is None, "still has a Claude-only token")

    def forbidden_files(self) -> None:
        """Claude Code loads CLAUDE.md and AGENTS.md; each target adds the files shadowing its own lookup paths."""
        for path in sorted((core.ROOT / PORTS).rglob("*")):
            if path.name in {"CLAUDE.md", "AGENTS.md"}:
                rel = path.relative_to(core.ROOT).as_posix()
                self.errors.append(f"{rel}: Claude Code would load this file; delete it")
        for target in TARGETS:
            target.check_repo(self)

    def source_plugin_agents(self) -> None:
        """The roles each target generates from the agents of its source plugins."""
        for plugin, agents in self.src.source_agents.items():
            for target in TARGETS:
                folder = dict(target.source_plugins).get(plugin)
                if folder is None:
                    continue
                for doc in agents.values():
                    target.check_agent(self, doc, f"{folder}/{target.roles_dir}")

    def agent_files(self) -> None:
        """Every target's agent files, then the roles generated into source plugins."""
        for doc in self.src.agents.values():
            for target in TARGETS:
                target.check_agent(self, doc, f"{target.dir}/{target.agents_dir}")
        self.source_plugin_agents()

    def run(self) -> list[str]:
        self.agent_files()
        for target in TARGETS:
            for doc in self.src.skills.values():
                self.skill(doc, target)
            for doc in self.src.commands.values():
                self.command(doc, target)
            self.catalog(target)
            self.policy(target)
            self.routing(target)
        for target in TARGETS:
            target.check_manifest(self, self.src.plugin)
        self.forbidden_files()
        return self.errors


def check(src: Sources, files: dict[str, Blob]) -> list[str]:
    """Drift (regenerate into a temp dir, compare byte for byte) plus field-level equivalence."""
    with tempfile.TemporaryDirectory() as tmp:
        sync(files, Path(tmp))
        errors = drift(Path(tmp))
    errors += Verifier(src).run()
    return list(dict.fromkeys(errors))
