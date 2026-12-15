"""Prompt-file helpers shared by the checker (scripts/validate.py) and the generators (scripts/port.py, portkit/).

Frontmatter mini-parser and the agent-frontmatter rules (ADR 0010, 0061). Standard library plus promptkit.models.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from promptkit.models import CATALOG, load_catalog

if TYPE_CHECKING:
    from pathlib import Path

AGENT_MODELS = frozenset(m.key for m in load_catalog(CATALOG).models("claude")) | {"inherit"}
AGENT_EFFORTS = frozenset({"low", "medium", "high"})
FULL_MODEL_ID = re.compile(r"^claude-[a-z0-9][a-z0-9.-]*$")
# Frontmatter keys whose `[a, b]` value is a list; elsewhere brackets stay text (argument-hint).
LIST_KEYS = {"tools", "disallowedTools", "skills"}
BLOCK_SCALAR = re.compile(r"^[|>][+-]?\d?$")
QUOTE_PAIR_LEN = 2  # opening and closing quote

# Parsed frontmatter: text values, or a list of names for list keys.
Frontmatter = dict


class FrontmatterError(ValueError):
    """Frontmatter that the mini-parser would misread."""


def unquote(value: str) -> str:
    """Strip one pair of matching quotes around a scalar (YAML allows 'x' and "x")."""
    if (
        len(value) >= QUOTE_PAIR_LEN
        and value[0] == value[-1]
        and value[0] in "'\""
        and value[0] not in value[1:-1]
    ):
        return value[1:-1]
    return value


def frontmatter_lines(text: str) -> list[str]:
    """Lines between the opening and closing '---'; FrontmatterError when either is missing."""
    if not text.startswith("---\n"):
        raise FrontmatterError("missing frontmatter: the file must start with '---'")
    end = text.find("\n---", 4)
    if end == -1:
        raise FrontmatterError("unterminated frontmatter: no closing '---'")
    return text[4:end].splitlines()


def assign_frontmatter_value(data: Frontmatter, key: str, value: str) -> str | None:
    """Store one `key: value`; return the key when it opens a block list."""
    if BLOCK_SCALAR.match(value):
        raise FrontmatterError(
            f"'{key}' uses a YAML block scalar ('{value}'): write the value on one line"
        )
    if key in LIST_KEYS and value.startswith("[") and value.endswith("]"):
        # Inline list: [a, b, c]
        data[key] = [unquote(v.strip()) for v in value[1:-1].split(",") if v.strip()]
        return None
    if not value:
        # Start of a block list.
        data[key] = []
        return key
    data[key] = unquote(value)
    return None


def parse_frontmatter_line(raw: str, data: Frontmatter, current_list: str | None) -> str | None:
    """Apply one frontmatter line to `data`; return the key still collecting "- item" lines."""
    line = raw.rstrip()
    if not line or line.lstrip().startswith("#"):
        return current_list
    # Continuation item of a block list ("  - foo").
    if current_list and line.lstrip().startswith("- "):
        data[current_list].append(unquote(line.lstrip()[2:].strip()))  # type: ignore[union-attr]
        return current_list
    if line[0] in " \t":
        raise FrontmatterError(
            f"cannot read indented line '{line.strip()}': keep each value on one line"
        )
    key, sep, value = line.partition(":")
    if not sep:
        raise FrontmatterError(f"cannot read line '{line}': expected 'key: value'")
    return assign_frontmatter_value(data, key.strip(), value.strip())


def parse_frontmatter(text: str) -> Frontmatter:
    """Parse the YAML subset used here: `key: value`, `key: [a, b]` and `- item` lists, quotes stripped.

    Raises FrontmatterError for what it cannot read faithfully: block scalars (`|`, `>`), values
    continued on indented lines, lines that are not `key: value`, a missing or unterminated block.
    """
    data: Frontmatter = {}
    current_list: str | None = None  # key currently collecting "- item" lines
    for raw in frontmatter_lines(text):
        current_list = parse_frontmatter_line(raw, data, current_list)
    return data


def as_list(value: object) -> list[str]:
    """Frontmatter list value (`[a, b]`, `- a` lines, or a comma-separated string) as a list of names."""
    if isinstance(value, list):
        return [v for v in value if v]
    if isinstance(value, str):
        return [v.strip() for v in value.split(",") if v.strip()]
    return []


def is_true(value: object) -> bool:
    """YAML true as the mini-parser sees it."""
    return isinstance(value, str) and value.lower() == "true"


def check_agent_rules(rel: Path, fm: Frontmatter, skill_names: set[str], errors: list[str]) -> None:
    """ADR 0010: the agent-frontmatter rules shared with scripts/port.py: model, effort, maxTurns, omitClaudeMd, preloads."""
    model = fm.get("model")
    if not isinstance(model, str) or not (model in AGENT_MODELS or FULL_MODEL_ID.match(model)):
        allowed = " | ".join(sorted(AGENT_MODELS))
        errors.append(f"{rel}: 'model' must be {allowed} or a full claude- id (got {model!r})")
    effort = fm.get("effort")
    if not effort:
        errors.append(f"{rel}: missing 'effort'")
    elif not isinstance(effort, str) or effort not in AGENT_EFFORTS:
        errors.append(
            f"{rel}: 'effort' must be {' | '.join(sorted(AGENT_EFFORTS))} (got {effort!r})"
        )
    turns = fm.get("maxTurns")
    if turns is not None and not (
        isinstance(turns, str) and re.fullmatch(r"[0-9]+", turns) and int(turns) > 0
    ):
        errors.append(f"{rel}: 'maxTurns' must be a positive integer (got {turns!r})")
    if fm.get("omitClaudeMd") not in {None, "true", "false"}:
        errors.append(f"{rel}: 'omitClaudeMd' must be true or false")
    errors.extend(
        f"{rel}: preloads unknown skill '{skill}'"
        for skill in as_list(fm.get("skills"))
        if skill not in skill_names
    )


GENERAL_WORKER_DENIES = {"Agent", "AskUserQuestion", "Skill"}
WORKER_DENIES = {
    "general-worker": GENERAL_WORKER_DENIES,
    "implementer": GENERAL_WORKER_DENIES,
    "operator": GENERAL_WORKER_DENIES | {"Edit", "Write", "NotebookEdit"},
}
GENERAL_WORKER_TOOLS = ("Read", "Grep", "Glob", "Bash", "Edit", "Write")


def inherits_worker_tools(fm: dict) -> bool:
    """Agents allowed to inherit Claude's available tools."""
    denied = as_list(fm.get("disallowedTools"))
    expected = WORKER_DENIES.get(fm.get("name", ""))
    return (
        expected is not None
        and "tools" not in fm
        and len(denied) == len(expected)
        and set(denied) == expected
    )


def check_agent_tools(rel: Path, name: str, fm: dict, own: bool, errors: list[str]) -> None:
    """Validate the agent-skills inheritance exception and ordinary explicit tools."""
    if own and name in WORKER_DENIES:
        if not inherits_worker_tools(fm):
            errors.append(f"{rel}: {name} must omit tools and deny {sorted(WORKER_DENIES[name])}")
    elif not fm.get("tools"):
        errors.append(f"{rel}: missing 'tools'")
