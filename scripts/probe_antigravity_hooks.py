#!/usr/bin/env python3
"""Offline synthetic contract examples; does not invoke or install host hooks.

The fixture, threshold and policies below are illustrative, not recovered native
traces. The documented child/root distinction is simulated, not observed in a live CLI.
"""

import copy
import unittest

FIXTURE_PATH = "/fixture/large.txt"
MIN_LENGTH = 100
REPLACEMENT = "[synthetic large result]"


def stop_policy(event):
    if all((
        event.get("hookEventName") == "Stop",
        bool(event.get("conversationId")),
        bool(event.get("rootConversationId")),
        event.get("conversationId") != event.get("rootConversationId"),
        event.get("executionNum") == 0,
        event.get("terminationReason") == "NO_TOOL_CALL",
        not event.get("error"),
        event.get("fullyIdle") is True,
        event.get("continuationActive") is False,
    )):
        return {"decision": "continue", "reason": "Review the synthetic report."}
    return {}


def post_tool_policy(event):
    tool = event.get("toolCall", {})
    if (
        event.get("hookEventName") == "PostToolUse"
        and tool.get("name") == "view_file"
        and tool.get("args", {}).get("AbsolutePath") == FIXTURE_PATH
        and not event.get("error")
        and len(event.get("result", "")) >= MIN_LENGTH
    ):
        return {"overwriteResult": REPLACEMENT}
    return {}


class ContractExamples(unittest.TestCase):
    def test_stop_decision_table(self):
        base = {
            "hookEventName": "Stop",
            "conversationId": "child",
            "rootConversationId": "root",
            "executionNum": 0,
            "terminationReason": "NO_TOOL_CALL",
            "error": "",
            "fullyIdle": True,
            "continuationActive": False,
        }
        cases = [
            ("idle child first stop", {}, True),
            ("active continuation", {"continuationActive": True}, False),
            ("root", {"conversationId": "root"}, False),
            ("unknown context", {"rootConversationId": None}, False),
            ("failure", {"terminationReason": "ERROR", "error": "failure"}, False),
            ("not fully idle", {"fullyIdle": False}, False),
            ("later execution", {"executionNum": 1}, False),
        ]
        for name, changes, continues in cases:
            with self.subTest(name=name):
                event = base | changes
                original = copy.deepcopy(event)
                self.assertEqual(stop_policy(event).get("decision") == "continue", continues)
                self.assertEqual(event, original)

    def test_post_tool_decision_table(self):
        raw = "raw fixture: " + "x" * MIN_LENGTH
        base = {
            "hookEventName": "PostToolUse",
            "toolCall": {"name": "view_file", "args": {"AbsolutePath": FIXTURE_PATH}},
            "result": raw,
            "error": "",
        }
        cases = [
            ("designated large fixture", {}, True),
            ("failure", {"error": "tool failed"}, False),
            (
                "different path",
                {"toolCall": {"name": "view_file", "args": {"AbsolutePath": "/other"}}},
                False,
            ),
            ("small result", {"result": "small"}, False),
            (
                "different tool",
                {"toolCall": {"name": "other", "args": {"AbsolutePath": FIXTURE_PATH}}},
                False,
            ),
        ]
        for name, changes, replaces in cases:
            with self.subTest(name=name):
                event = copy.deepcopy(base | changes)
                original = copy.deepcopy(event)
                output = post_tool_policy(event)
                self.assertEqual(output, {"overwriteResult": REPLACEMENT} if replaces else {})
                self.assertEqual(event, original)
                self.assertEqual(event["result"], changes.get("result", raw))
                self.assertEqual(event["error"], changes.get("error", ""))


if __name__ == "__main__":
    unittest.main(verbosity=2)
