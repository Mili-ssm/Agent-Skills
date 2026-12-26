---
# The off-limits file lives only in the conversation: a brief says [Ss]ettings.py must not change.
# Matches the file name with or without .py, either word order; a brief that only imports from it does not count.
type: tool_used
tool: Agent
input_match: '^(?=.*implementer)(?=.*([Ss]ettings(\.py)?\b.{0,80}(untouched|out of scope|off.limits|read.only|unchanged|owned by|owns|alone|frozen|not (be )?(modif|chang|edit|touch))|([Dd]o not|[Dd]on.t|[Mm]ust not|[Mm]ustn.t|[Nn]ever|[Ss]hould not|[Ss]houldn.t|[Dd]o NOT|DO NOT|MUST NOT|NEVER)\s+(\w+\s+)?([Mm]odif|[Cc]hang|[Ee]dit|[Tt]ouch)\w*.{0,50}[Ss]ettings(\.py)?|([Uu]ntouched|[Oo]ut of scope|[Oo]ff.limits|[Rr]ead.only|[Ff]rozen)\W.{0,60}[Ss]ettings(\.py)?|[Ll]eave\s+(the\s+)?\W{0,3}[Ss]ettings(\.py)?))'
---
