"""Build an opt-in Codex routing profile in a new directory."""

import argparse
import json
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def sections(text, headings):
    positions = []
    text = "\n" + text
    for heading in headings:
        marker = heading + "\n"
        if text.count("\n" + marker) != 1:
            raise ValueError(f"expected exactly one heading: {heading}")
        positions.append(text.index("\n" + marker) + 1)
    if positions != sorted(positions):
        raise ValueError("headings are reordered")
    return [
        text[start:end].strip()
        for start, end in zip(positions, [*positions[1:], len(text)], strict=True)
    ]


def copy_plugin(source, output, hook):
    plugin = output / "agent-skills"
    shutil.copytree(source, plugin)
    (plugin / "hooks/offload-policy.md").write_bytes(hook)
    config_path = plugin / "hooks/codex.json"
    config = json.loads(config_path.read_text(encoding="utf-8"))
    config["description"] = (
        "Prints core skills routing instructions at session start unless disabled"
    )
    config_path.write_text(json.dumps(config, indent=2) + "\n", encoding="utf-8")
    return plugin


def read_profile(plugin, host):
    suffix = ".codex" if host == "codex" else ""
    routing = (ROOT / f"user-config/routing{suffix}.md").read_text(encoding="utf-8")
    offload = (ROOT / f"user-config/offload-policy{suffix}.md").read_text(encoding="utf-8")
    core = (ROOT / f"user-config/core-skills{suffix}.md").read_bytes()
    hook = (ROOT / "user-config/core-skills-hook.codex.md").read_bytes()
    route, plans, loop, reviews, workers = sections(
        routing,
        [
            "## Routing: which skill, agent or command for which need",
            "### Plans that survive the context",
            "### Plan loop",
            "### Reviews and proof of done",
            "### Worker reports and models",
        ],
    )
    (offload,) = sections(offload, ["## Offload policy (main conversation only)"])
    skill_root = "ports/codex/agent-skills" if host == "codex" else "plugins/agent-skills"
    installed = (ROOT / skill_root / "skills/plan-loop/SKILL.md").read_text(encoding="utf-8")
    if loop.partition("\n")[2].strip() not in installed:
        raise ValueError("plan loop does not match installed plan-loop skill")
    profiles = {
        "delegation": (
            "Choose and brief agents and models when delegating work.",
            "For routing and reviews, see workflow-routing and review-workflow.",
            offload + "\n\n" + workers,
        ),
        "workflow-routing": (
            "Route work to skills and agents and maintain plans.",
            "For delegation and reviews, see delegation and review-workflow; use the installed plan-loop skill for the loop.",
            route + "\n\n" + plans,
        ),
        "review-workflow": (
            "Review changes and verify completion before closing work.",
            "For delegation and routing, see delegation and workflow-routing; use the installed plan-loop skill for the loop.",
            reviews,
        ),
    }
    return profiles, core, hook


def write_metadata(destination, output, hook, core):
    (destination / "skills/workflow-routing/reminder.md").write_bytes(hook)
    (output / "core-skills.md").write_bytes(core)


def validate_host(parser, args):
    if args.host == "claude" and args.plugin:
        parser.error("--plugin is only available for Codex")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    parser.add_argument("--plugin", action="store_true")
    parser.add_argument("--host", choices=("codex", "claude"), default="codex")
    args = parser.parse_args()
    validate_host(parser, args)
    source = ROOT / "ports/codex/agent-skills"
    if args.output.resolve().is_relative_to(source.resolve()):
        parser.error("output cannot be inside the plugin source")
    if args.output.exists() or args.output.is_symlink():
        parser.error(f"output already exists: {args.output}")
    try:
        profiles, core, hook = read_profile(args.plugin, args.host)
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    args.output.mkdir()
    try:
        destination = copy_plugin(source, args.output, hook) if args.plugin else args.output
        for name, (description, navigation, body) in profiles.items():
            folder = destination / "skills" / name
            folder.mkdir(parents=True)
            (folder / "SKILL.md").write_text(
                f"---\nname: {name}\ndescription: {description}\n---\n\n{navigation}\n\n{body}\n",
                encoding="utf-8",
            )
        write_metadata(destination, args.output, hook, core)
    except (OSError, ValueError):
        shutil.rmtree(args.output)
        raise


if __name__ == "__main__":
    main()
