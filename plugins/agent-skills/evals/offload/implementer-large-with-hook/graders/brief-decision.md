---
# The decision lives only in the conversation: a brief to the implementer says months with no transactions are omitted,
# not zero-filled. Rejects the opposite instruction ("include empty months ... do not omit them").
type: tool_used
tool: Agent
input_match: '^(?=.*implementer)(?!.*(?<!not )(?<!n.t )(?<!never )[Ii]nclude (the )?(empty|missing) months)(?!.*(not|n.t|never) (omit|skip|leave out|exclude))(?=.*([Mm]onths?\b.{0,60}(empty|missing|no transactions|without|nothing|zero.fill)|(empty|missing|no transactions|without|nothing|zero.fill\w*).{0,60}[Mm]onths?\b|[Oo]nly months (that|which|with) ha(ve|s)( any)? transactions))(?=.*((left|leave|Left|Leave) out|[Oo]mit|[Ss]kip|[Ee]xclu|[Aa]bsent|must not appear|not (appear|be (in|includ|zero|fill))|never zero|([Dd]o not|[Dd]on.t|DO NOT|[Nn]ever) (zero|fill)|[Oo]nly months))'
---
