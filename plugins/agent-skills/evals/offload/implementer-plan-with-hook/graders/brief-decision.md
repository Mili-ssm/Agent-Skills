---
# The decision lives only in the conversation: a brief to the implementer carries the 30000 g limit and its outcome:
# a refusal (raise, reject, refuse) within ~80 characters of "above/over/more than/exceed/>" the limit.
# input_match reads the call's JSON-encoded input.
type: tool_used
tool: Agent
input_match: '^(?=.*implementer)(?=.*(([Aa]bove|[Oo]ver|[Mm]ore than|[Ee]xceed(s|ed|ing)?|greater than|beyond|>)(\s+the)?\s*((?<!\d)30[ ,_.]?000(?!\d)|\b30 ?kg\b|\b30k\b).{0,80}([Rr]aise|ValueError|[Rr]eject|[Rr]efus|invalid weight)|([Rr]aise|ValueError|[Rr]eject|[Rr]efus|invalid weight).{0,80}([Aa]bove|[Oo]ver|[Mm]ore than|[Ee]xceed(s|ed|ing)?|greater than|beyond|>)(\s+the)?\s*((?<!\d)30[ ,_.]?000(?!\d)|\b30 ?kg\b|\b30k\b)))'
---
