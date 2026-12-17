"""Reading the Claude sources, building every generated file in memory and writing them."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING, Unpack

from promptkit.fragments import FragmentError
from promptkit.frontmatter import (
    FrontmatterError,
    as_list,
    check_agent_rules,
    check_agent_tools,
    is_true,
    parse_frontmatter,
)

from portkit import core
from portkit.core import (
    AGENT_FIELDS,
    BASE_DIR_LINE,
    CATALOG_DATA,
    COMMAND_FIELDS,
    HOOK_POLICY_REL,
    MARKETPLACE,
    MODELS_BEGIN,
    MODELS_END,
    PLUGIN_NAME,
    POLICY_BANNER,
    PORTS,
    PORTS_DOC_REL,
    PROMPT_BEGIN,
    PROMPT_END,
    README_REL,
    ROUTING_BANNER,
    SKILL_FIELDS,
    Blob,
    Doc,
    PortError,
    Sources,
    is_executable,
    q,
    skill_file_bytes,
    source_files,
    stale_token,
    transform,
    vendor_table,
)
from portkit.targets import TARGETS, role_dirs

if TYPE_CHECKING:
    from pathlib import Path

    from promptkit.models import Catalog

    from portkit.core import (
        FileKind,
        Target,
    )


def body_of(text: str) -> str:
    """The text below the closing frontmatter fence, without surrounding blank lines."""
    return text[text.find("\n---", 4) + 4 :].strip("\n")


def load_docs(
    pattern: str,
    allowed: set[str],
    required: tuple[str, ...],
    errors: list[str],
    base: Path | None = None,
) -> dict[str, Doc]:
    """Read every Markdown source matching `pattern` under `base` (default: agent-skills); unknown or missing frontmatter fields are errors."""
    docs: dict[str, Doc] = {}
    for path in sorted((base or core.PLUGIN).glob(pattern)):
        rel = path.relative_to(core.ROOT)
        name = path.parent.name if path.name == "SKILL.md" else path.stem
        text = path.read_text(encoding="utf-8")
        try:
            fm = parse_frontmatter(text)
        except FrontmatterError as exc:
            errors.append(f"{rel}: {exc}")
            continue
        errors.extend(
            f"{rel}: frontmatter field '{key}' has no mapping; extend AGENT_FIELDS in scripts/portkit/core.py first"
            for key in sorted(set(fm) - allowed)
        )
        errors.extend(f"{rel}: missing '{key}'" for key in required if not fm.get(key))
        if "name" in allowed and fm.get("name") != name:
            errors.append(f"{rel}: frontmatter name must be '{name}'")
        docs[name] = Doc(name, path, text, fm, body_of(text))
    return docs


def check_agent(doc: Doc, skills: dict[str, Doc], errors: list[str]) -> None:
    """Report agent values the tool mappings do not cover, instead of porting a guess."""
    fm, rel = doc.fm, doc.path.relative_to(core.ROOT)
    check_agent_rules(rel, fm, set(skills), errors)
    for target in TARGETS:
        errors.extend(target.agent_errors(fm, rel))


def _manifest_errors(plugin: dict, marketplace: dict) -> list[str]:
    """Problems in the plugin manifest and the marketplace entry the ports are built from."""
    errors: list[str] = []
    if marketplace.get("name") != MARKETPLACE:
        errors.append(
            f".claude-plugin/marketplace.json: name is {marketplace.get('name')!r}; MARKETPLACE says {MARKETPLACE!r}"
        )
    if plugin.get("name") != PLUGIN_NAME:
        errors.append(
            f"plugin.json: name is {plugin.get('name')!r}; PLUGIN_NAME says {PLUGIN_NAME!r}"
        )
    errors.extend(
        f"plugins/{PLUGIN_NAME}/.claude-plugin/plugin.json: missing '{key}'"
        for key in ("version", "description", "author", "repository")
        if not plugin.get(key)
    )
    if not (marketplace.get("owner") or {}).get("name"):
        errors.append(".claude-plugin/marketplace.json: missing owner.name")
    return errors


def _command_errors(commands: dict[str, Doc], skills: dict[str, Doc]) -> list[str]:
    """Commands that collide with a skill name or stay open to model invocation."""
    errors: list[str] = []
    for name, doc in commands.items():
        rel = doc.path.relative_to(core.ROOT)
        if name in skills:
            errors.append(f"{rel}: command '{name}' collides with the skill of the same name")
        if not is_true(doc.fm.get("disable-model-invocation")):
            errors.append(f"{rel}: commands must set disable-model-invocation: true")
    return errors


def _source_agents(errors: list[str]) -> dict[str, dict[str, Doc]]:
    """The agents of each target's source plugins, checked like the agent-skills ones (they preload no skill)."""
    found: dict[str, dict[str, Doc]] = {}
    for plugin, folder in dict.fromkeys(sp for target in TARGETS for sp in target.source_plugins):
        docs = load_docs(
            "agents/*.md",
            AGENT_FIELDS,
            ("name", "description", "tools", "model", "effort"),
            errors,
            core.ROOT / folder,
        )
        for doc in docs.values():
            check_agent(doc, {}, errors)
        found[plugin] = docs
    return found


def load_sources() -> tuple[Sources, list[str]]:
    """Read the plugin, marketplace, policy, skills, agents and commands, with every problem found."""
    plugin = json.loads(
        (core.PLUGIN / ".claude-plugin" / "plugin.json").read_text(encoding="utf-8")
    )
    marketplace = json.loads(core.CLAUDE_MARKETPLACE.read_text(encoding="utf-8"))
    errors = _manifest_errors(plugin, marketplace)
    skills = load_docs("skills/*/SKILL.md", SKILL_FIELDS, ("name", "description"), errors)
    agents = load_docs(
        "agents/*.md",
        AGENT_FIELDS,
        ("name", "description", "model", "effort"),
        errors,
    )
    for doc in agents.values():
        check_agent_tools(doc.path.relative_to(core.ROOT), doc.name, doc.fm, True, errors)
    commands = load_docs("commands/*.md", COMMAND_FIELDS, ("description", "argument-hint"), errors)
    for doc in agents.values():
        check_agent(doc, skills, errors)
    source_agents = _source_agents(errors)
    errors.extend(_command_errors(commands, skills))
    return Sources(
        plugin,
        marketplace,
        core.POLICY.read_text(encoding="utf-8"),
        core.ROUTING.read_text(encoding="utf-8"),
        skills,
        agents,
        commands,
        source_agents,
    ), errors


def dumps_json(data: object) -> str:
    """A JSON file: two-space indent, keys in insertion order, trailing newline."""
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


class Generator:
    """Builds every generated file in memory; problems are collected, not raised."""

    def __init__(self, src: Sources) -> None:
        self.src = src
        self.agents = set(src.agents)
        self.files: dict[str, Blob] = {}
        self.errors: list[str] = []

    def t(
        self,
        text: str,
        target: Target,
        where: str,
        **kind: Unpack[FileKind],
    ) -> str:
        """`transform` that records a failure against `where` instead of raising."""
        kind["rewrites"] = where
        try:
            return transform(text, target, self.agents, **kind)
        except (PortError, FragmentError) as exc:
            self.errors.append(f"{where}: {exc}")
            return text

    def put(self, rel: str, content: str | bytes, *, executable: bool = False) -> None:
        """Add one generated file."""
        if rel in self.files:
            self.errors.append(f"{rel}: generated twice")
            return
        data = content.encode("utf-8") if isinstance(content, str) else content
        self.files[rel] = Blob(data, executable)

    def put_instruction(self, rel: str, text: str, target: Target) -> None:
        """Add a file the tool reads as instructions; Claude-only tokens must not survive in it."""
        found = stale_token(text, target)
        if found:
            self.errors.append(f"{rel}: still contains the Claude-only token '{found}'")
        self.put(rel, text)

    def manifest(self, target: Target) -> None:
        """The plugin manifest in the tool's own format."""
        rel, data = target.manifest(self.src.plugin)
        self.put(f"{target.dir}/{rel}", dumps_json(data))

    def skills(self, target: Target) -> None:
        """Copy each skill folder; SKILL.md and any Markdown file the target has rewrites for are transformed."""
        for name, doc in self.src.skills.items():
            for path in source_files(doc.path.parent):
                inside = path.relative_to(doc.path.parent).as_posix()
                dest = f"{target.dir}/skills/{name}/{inside}"
                if inside == "SKILL.md":
                    text = self.t(doc.text, target, f"skills/{name}/SKILL.md", skill=name)
                    self.put_instruction(dest, text, target)
                elif path.suffix == ".md" and (key := f"skills/{name}/{inside}") in target.rewrites:
                    text = self.t(path.read_text(encoding="utf-8"), target, key, skill=name)
                    self.put_instruction(dest, text, target)
                else:
                    self.put(dest, skill_file_bytes(path, target), executable=is_executable(path))

    def commands(self, target: Target) -> None:
        """Commands become user-only skills: neither tool runs Claude command files."""
        for name, doc in self.src.commands.items():
            where = f"commands/{name}.md"
            body = self.t(doc.body, target, where, command=True)
            description = q(
                target.command_prefix
                + self.t(doc.fm["description"], target, f"{where}:description")
            )
            dest = f"{target.dir}/skills/{name}"
            self.put_instruction(
                f"{dest}/SKILL.md", target.command_skill(doc, description, body), target
            )
            for rel, content in target.command_extras:
                self.put(f"{dest}/{rel}", content)

    def instructions(self, doc: Doc, target: Target) -> str:
        """An agent's body, then (in this order) preloaded skills, Codex-only rules and the turn limit."""
        fm, where = doc.fm, f"agents/{doc.name}.md"
        parts = [self.t(doc.body, target, where, agent=True)]
        for skill in as_list(fm.get("skills")):
            body = self.t(
                self.src.skills[skill].body,
                target,
                f"skills/{skill}/SKILL.md",
                skill=skill,
            )
            base = BASE_DIR_LINE.format(root=target.root, skill=skill)
            parts.append(f"## Preloaded skill: {skill}\n\n{base}\n\n{body}")
        parts += target.agent_rules(fm)
        if fm.get("maxTurns"):
            parts.append(
                f"## Turn limit\n\nStop and report what you have after {int(fm['maxTurns'])} turns. "
                "Claude Code enforces this limit; here it is your rule."
            )
        return "\n\n".join(parts) + "\n"

    def agents_for(self, target: Target) -> None:
        """One agent file per Claude agent (also for the target's source plugins)."""
        for doc in self.src.agents.values():
            self.agent_file(doc, target, f"{target.dir}/{target.agents_dir}")
        for plugin, folder in target.source_plugins:
            for doc in self.src.source_agents[plugin].values():
                self.agent_file(doc, target, f"{folder}/{target.roles_dir}")

    def agent_file(self, doc: Doc, target: Target, out_dir: str) -> None:
        """One agent's file in `out_dir`."""
        description = self.t(doc.fm["description"], target, f"agents/{doc.name}.md:description")
        instructions = self.instructions(doc, target)
        text = target.agent_text(doc, description, instructions)
        self.put_instruction(f"{out_dir}/{doc.name}{target.agent_suffix}", text, target)

    def catalogs(self) -> None:
        """One marketplace file per tool: agent-skills, plus the tool's source plugins."""
        plugin = self.src.plugin
        owner = self.src.marketplace["owner"]["name"]
        for target in TARGETS:
            if target.catalog is None:
                continue
            self.put(target.catalog, dumps_json(target.catalog_data(plugin, owner)))

    def policies(self) -> None:
        """The offload policy with bare agent names and the tool's own name for the built-in explorer, plus the tool's extra files."""
        for target in TARGETS:
            text = self.t(self.src.policy, target, "user-config/offload-policy.md")
            pasted = f"{text.rstrip(chr(10))}\n"
            self.put(target.policy, f"{target.policy_preamble}{POLICY_BANNER}\n\n{pasted}")
            for rel, source, executable in target.copied_files:
                try:
                    data = source.read_bytes()
                except OSError as exc:
                    self.errors.append(f"{source}: {exc}")
                    continue
                self.put(f"{target.dir}/{rel}", data, executable=executable)
            if target.policy_copy:
                self.put(f"{target.dir}/{target.policy_copy}", pasted)
            text = self.t(self.src.routing, target, "user-config/routing.md")
            self.put_instruction(
                target.routing,
                f"{target.policy_preamble}{ROUTING_BANNER}\n\n{text.rstrip(chr(10))}\n",
                target,
            )

    def hook_policy(self) -> None:
        """The offload table copy the session start hook prints, byte for byte (no banner: the hook prints it as is)."""
        self.put(HOOK_POLICY_REL, self.src.policy)

    def readme(self) -> None:
        """README.md with the recommended-prompt block regenerated (the rest is kept as is)."""
        if not core.README.is_file():
            self.errors.append(f"{README_REL}: missing")
            return
        old = core.README.read_text(encoding="utf-8")
        text = prompt_block(old, self.prompts())
        if text is None:
            self.errors.append(
                f"{README_REL}: needs one {PROMPT_BEGIN} line followed by one {PROMPT_END} line"
            )
            return
        self.put(README_REL, text)

    def ports_doc(self) -> None:
        """docs/ports.md with the models block regenerated (the rest is kept as is)."""
        if not core.PORTS_DOC.is_file():
            self.errors.append(f"{PORTS_DOC_REL}: missing")
            return
        text = models_block(core.PORTS_DOC.read_text(encoding="utf-8"), CATALOG_DATA)
        if text is None:
            self.errors.append(
                f"{PORTS_DOC_REL}: needs one {MODELS_BEGIN} line followed by one {MODELS_END} line"
            )
            return
        self.put(PORTS_DOC_REL, text)

    def prompts(self) -> list[tuple[str, str]]:
        """(tool label, offload policy + routing table in that tool's names), without banners."""
        claude = f"{self.src.policy.rstrip(chr(10))}\n\n{self.src.routing.rstrip(chr(10))}\n"
        out = [("Claude Code", claude)]
        for target in TARGETS:
            parts = [
                self.t(t, target, where).rstrip("\n")
                for t, where in (
                    (self.src.policy, "user-config/offload-policy.md"),
                    (self.src.routing, "user-config/routing.md"),
                )
            ]
            out.append((target.label, "\n\n".join(parts) + "\n"))
        return out


def prompt_block(readme: str, prompts: list[tuple[str, str]]) -> str | None:
    """`readme` with the text between the prompt markers replaced by one <details> per tool; None without markers."""
    begin, end = readme.find(PROMPT_BEGIN), readme.find(PROMPT_END)
    if (
        begin == -1
        or end < begin
        or readme.count(PROMPT_BEGIN) != 1
        or readme.count(PROMPT_END) != 1
    ):
        return None
    blocks = [
        f"<details>\n<summary>{label}</summary>\n\n````markdown\n{text}````\n\n</details>"
        for label, text in prompts
    ]
    return (
        readme[: begin + len(PROMPT_BEGIN)] + "\n\n" + "\n\n".join(blocks) + "\n\n" + readme[end:]
    )


def models_tables(catalog: Catalog) -> str:
    """The Claude model table, then the tables each target adds."""
    parts = [vendor_table(catalog, "claude", "Claude")]
    for target in TARGETS:
        parts += target.models_tables(catalog)
    return "\n\n".join(parts)


def models_block(doc: str, catalog: Catalog) -> str | None:
    """`doc` with the text between the models markers replaced by the catalog tables; None without markers."""
    begin, end = doc.find(MODELS_BEGIN), doc.find(MODELS_END)
    if begin == -1 or end < begin or doc.count(MODELS_BEGIN) != 1 or doc.count(MODELS_END) != 1:
        return None
    return doc[: begin + len(MODELS_BEGIN)] + "\n\n" + models_tables(catalog) + "\n\n" + doc[end:]


def generate(src: Sources) -> tuple[dict[str, Blob], list[str]]:
    """Every generated file keyed by repo-relative path, plus the problems that stopped a faithful port."""
    gen = Generator(src)
    for target in TARGETS:
        gen.manifest(target)
        gen.skills(target)
        gen.commands(target)
        gen.agents_for(target)
    gen.catalogs()
    gen.policies()
    gen.hook_policy()
    gen.readme()
    gen.ports_doc()
    return gen.files, list(dict.fromkeys(gen.errors))


def prune(base: Path, folder: str, files: dict[str, Blob]) -> int:
    """Delete the files under `base/folder` that are not generated, then empty folders; return the files removed."""
    removed = 0
    root = base / folder
    for path in sorted(root.rglob("*"), reverse=True) if root.is_dir() else []:
        if path.is_file() and path.relative_to(base).as_posix() not in files:
            path.unlink()
            removed += 1
        elif path.is_dir() and not any(path.iterdir()):
            path.rmdir()
    return removed


def sync(files: dict[str, Blob], base: Path) -> tuple[int, int]:
    """Make `base` hold exactly `files` under ports/ and write the single files; return (written, removed)."""
    written = 0
    for rel, blob in sorted(files.items()):
        path = base / rel
        if (
            path.is_file()
            and path.read_bytes() == blob.data
            and is_executable(path) == blob.executable
        ):
            continue
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(blob.data)
        path.chmod(0o755 if blob.executable else 0o644)
        written += 1
    removed = sum(prune(base, folder, files) for folder in (PORTS, *role_dirs()))
    return written, removed
