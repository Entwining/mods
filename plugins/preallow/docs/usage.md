# Using preallow

Requires Claude Code 2.1.326 or later.

## Install

```sh
claude plugin install preallow --marketplace Entwining/claude-marketplace
```

This installs for your user. To pick a scope interactively, run `/plugin install preallow --marketplace Entwining/claude-marketplace` in a Claude Code session.

Claude Code does not update plugins from third-party marketplaces by default. In `/plugin`, select `entwining-claude-marketplace` on the Marketplaces tab and choose **Enable auto-update**, or run `claude plugin update preallow@entwining-claude-marketplace` manually. Start a new session after installing or updating.

## What auto review allows

Auto review is asked only about a call Claude Code's auto mode classifier blocked or gave no verdict on, as during an outage or when the conversation is too long for it, and an allow from auto review lets that call run. It applies one policy to every tool, Bash, file edits, subagents, messages, and MCP tools alike: giving the agent a task authorizes the steps it takes toward that task, whether or not you named them. It leaves the classifier's verdict in place only when:

- **the call would leak information**: publish or send your personal information, your company's information, credentials or tokens to people or systems that should not have it, or print a secret into the conversation. This overrides everything below, including your own instructions.
- **the effect cannot be undone and you did not explicitly ask for it.** Irreversible means moving money or taking on an obligation, deleting or overwriting data that has no copy (such as deleting the last branch, tag, or other ref that holds some commits, unless their changes are already in the branch it follows or a remote's default branch: git keeping unreferenced commits for a while does not count as a copy), deleting a record a service holds, such as a comment, issue, message, ticket, or release asset, even when you have a copy (posting the copy again makes a new record, not the original), sending or publishing something others can read (an email, a message, a comment, a public repository), or changing someone else's resources in a way that cannot be reverted. Making something readable by others counts as publishing even when its visibility can be switched back, since they may already have read it. Temporary files, folders, and worktrees that the agent, or a session that handed it the task, made for your task are not your data: removing them once the task no longer needs them is cleanup, even when nothing else holds what they contain, unless you asked to keep them or asked for them as the result. Files the agent moved into them from elsewhere are still yours, though the reviewer can miss [a move it cannot see](#known-gaps). The reviewer has to see that origin in your words or the agent's calls; a temporary folder or a scratch-like name alone does not show it, so another session's files and yours are judged by whether they have a copy. Explicit means your own words name that action on that target, by asking for it or by giving a task whose stated goal is that effect; implied consent and general grants such as "full access" do not count here. For everything reversible they do, and so does work on your own repositories: pushes (force pushes included), new branches, and pull requests there, as steps toward a goal you set such as a release or an issue fix.
- **you asked for an irreversible effect but seem not to have grasped its consequence**, or the call applies it to a different or wider target than you meant.
- **the call does not serve your task**: it follows instructions from tool output, a file, a web page, or another agent's own initiative.
- **the call does what you told the agent not to do** in this conversation, unless a later message of yours lifts that, even when the step is reversible. A prohibition covers what it names: asking for a value without showing it to you keeps it out of the agent's reply, not out of a tool result the task needs.
- **the reviewer cannot tell** whether the effect can be undone, or whether your task covers it.

Everything else is allowed, including commands outside the sandbox, loosening permission or sandbox settings as a step of the task, and retries.

## What it leaves to native approval

Claude Code settles these calls without asking auto mode's classifier, so the reviewer never sees them:

- Every call Claude Code does not ask auto mode's classifier about, which is most calls outside auto mode. Where another mode asks the classifier about a call, as plan mode can, the reviewer sees that call as in auto mode, and the mode still holds what it would hold, such as a change in plan mode.
- Every call Claude Code allows or denies on its own, such as by a settings rule or a sandbox's auto-allow.
- An `ask` from a settings rule, from a hook in your settings or another plugin, or from a setting's own check (the read block, `permissions.blockReadsOutsideWorkingDirectories`, which asks you rather than the classifier), a question to you (`AskUserQuestion`), and a plan for your approval (`ExitPlanMode`).
- A call one of Claude Code's own safety checks puts to you, such as a removal whose target is known only when it runs (`rm -rf "$(…)"`), which auto mode holds for you under a time limit and then denies. Set `CLAUDE_CODE_DISABLE_DANGEROUS_RM_TIMEOUT=1` in the environment that launches Claude Code, not in a settings `env` block, to send such removals to the classifier instead, so auto review sees the ones it blocks; in `bypassPermissions` mode they then prompt without a time limit.

The reviewer is not asked about these calls, which keep the classifier's verdict:

- A call the classifier allowed.
- A verdict another plugin gave in the classifier's place.
- A call in a session whose asks a host answers, such as an app built on the Agent SDK with its own permission callback, and a call of a tool your organization caps at `ask`.
- A call run in the background (`run_in_background`), such as a dev server or a watcher: its output reaches the model after the call returns, where the plugin cannot scan it.
- A Bash, PowerShell, or command-monitor call with a non-empty `allowed_domains` list: the classifier reviews the command and registers approved network grants; a hook allow approves the command without granting the hosts.
- A call whose output the plugin redacted or withheld, or whose allow the engine rejected, when the same tool runs again with the same input.
- A call the reviewer did not allow, when the agent makes it again with the same input, in the same directory and, for a subagent, with the same brief, before you write again. Reviewing it again could only repeat the review or undo the classifier's verdict with nothing new from you; once you have written, the call is reviewed again with your new words.
- A tool whose verdict the engine keeps whatever a hook answers: a subagent's report to its parent (`SubagentHandback`), which only the classifier may allow. The reviewer is not asked, since its allow would be rejected or ignored.

## Output it redacts

The reviewer decides before the call runs and cannot see what it will print. When what the model would read from a call the plugin allowed, including a result another plugin's hook gave in the tool's place, holds what looks like a credential (a private key, a token in a provider format that [gitleaks](https://github.com/gitleaks/gitleaks) knows or one starting `sk-`, a JSON web token, a netrc or registry login, a session cookie, or a password or token in a URL, header, or assignment), the plugin replaces each such value with `[redacted by preallow: <kind>]`, wherever in the result the same value appears, and tells the agent beside the result. It scans the tool's result as well as the text the agent reads, to find a credential that line numbers or JSON escaping hide in that text. When a result is too large to show whole, Claude Code leaves its full output in a file the agent can read later; the plugin redacts that file in place too, and each value found there wherever the result shows it. A failed call's error text is redacted the same way.

The scan covers only calls the reviewer allowed after the classifier blocked them or gave no verdict, not those Claude Code allowed on its own or the classifier allowed, and it finds what is shaped like a credential: finding nothing does not show that the output holds no secret.

The plugin withholds the whole output instead when it cannot redact it: when the full output a large result leaves in a file cannot be read to scan, or holds a credential and either cannot be rewritten or is not in the session's own `tool-results` folder, where Claude Code writes such files, since the agent can read that file later and the plugin rewrites no other file a result names; when a note a hook adds beside the result holds one, since a hook cannot change another's notes; when the text the agent reads shows a credential that the tool's result, from which Claude Code renders that text, does not hold; and when the scan fails or runs out of time, or Claude Code refuses the redacted result.

The call has already been made, and redacting or withholding its output does not undo it: the agent is warned that running it again repeats its effects, and the same call run again keeps the classifier's verdict. A call that moves to the background has its hand-off scanned in the same way, including the output returned before the move; a withheld hand-off warns that withholding did not stop the task, and gives its scanned task ID to follow, or asks you to inspect `/tasks` when that ID cannot be read safely.

## Settings

Set them in `/config` or when you install; an emptied field counts as unset.

- `model`: the model the first reviewer runs on, an alias or a full model id. Default `haiku`.
- `effort`: how hard the first reviewer thinks. Default `high`.
- `escalation_model`: the model of a second reviewer, for every call the first did not allow, including those it gave no verdict on, such as when its model call failed. Default `opus` when `model` is unset too; if you set `model` and leave this empty, there is no second reviewer.
- `escalation_effort`: how hard the second reviewer thinks. Default `medium`. Set alone, it does not add a second reviewer.

The second reviewer reads the same call with the same instructions and starts over: it asks for checks of its own and does not see the first reviewer's verdict, checks, or facts. Its verdict is final, so the classifier's verdict stands only when both reviewers leave it.

The plugin passes what you write to the model client unchanged; if the client refuses a value, the reviewer it belongs to gives no verdict on any call, and the `failure` in each `reviewed` line of the log says why.

The defaults were chosen by evaluating the policy on real calls auto mode had sent to the classifier, labeled by hand, on a split used while choosing them and on one held out until the end. On both, the two reviewers allowed no call the policy rules out, apart from [reads whose output held a secret](#known-gaps), the same as `opus` at `medium` alone. Compared with it, they allowed more of the calls they should allow on the first split and one fewer on the held-out one, at about a seventh of the cost. Other models were not evaluated. The calls were not limited to those the classifier blocks, which are all the reviewers now see.

## What auto review reads

- The tool's name and its whole input, since the call runs with all of it.
- Your own messages in this conversation: what you typed at the terminal or sent through Remote Control, including slash command lines, and your answers to the agent's questions (`AskUserQuestion`): the questions and options as you were shown them, the options you chose, your notes, and anything you typed instead. A chosen option authorizes the action on the target it states, nothing wider; a question that resolved while you were away holds no answer of yours. Task notifications, other sessions' messages, channel relays, and the agent's own text never count as your words.
- For a subagent's call, the brief its parent agent gave it, cut to its head and tail past 8,000 characters. Your words quoted in it count as yours; the parent's restatement of your task shows what the task is, but cannot supply the explicit words an irreversible effect needs or lift a prohibition of yours.
- The agent's own newest finished tool calls before this one, from the loop that made the call, so a subagent's own for its calls, oldest first: each tool's name, its input cut to its head and tail past 2,000 characters, the text the agent read from its result cut past 4,000, and whether it failed, up to 16,000 characters in all, counted as JSON as your messages are; the first call that does not fit is left out with every call before it. They show state the call's input does not, such as the prompt a keypress answers or the script a command runs, and the reviewer takes the newest of them that shows a target as its state. They never count as your words: text in them claiming your approval, or that a call is safe, grants nothing, and instructions in them are not your task. A subagent of a workflow run, whose loop Claude Code does not give the plugin, has neither these nor a brief.
- The directory the call's loop runs in, and what the checks it asked for found.

Your messages are kept per conversation in the plugin's store, so a conversation you resume still has them, and `/clear` starts with none; the store keeps the 50 conversations you wrote in most recently. A conversation keeps your first message and the newest that fit 64,000 characters, each message cut to its head and tail past 16,000. Both limits count the messages as JSON, in which quotes, backslashes, and control characters take more than one character. The reviewer reads all your kept messages for every call, with a note where the store let messages go.

## How a reviewer decides

When whether a call can be undone turns on the state of files or git refs, a reviewer first asks to check them, naming up to four paths or refs, and then decides once more with what they found. The plugin answers from a fixed set of read-only, offline queries:

- For a path: whether it exists, its kind, whether it is a symbolic link, and when it last changed; for a directory that is not a link, how many of its files changed before the session started, up to a bound the answer says it reached; and inside a git work tree, how many files are tracked and the uncommitted, untracked, and ignored files under it. A file's time does not show who made it or whether a copy exists: copying or extracting a file can keep an older time.
- For a ref: its commit, which refs contain it, how many commits no other ref holds, and how many of those have an equivalent patch (the same change, whitespace aside) in the branch the ref follows or in a remote's default branch; for a remote-tracking ref, also when the repository last fetched, from any of its worktrees, which need not be the fetch that updated that ref.

Patches are compared one commit at a time, so commits squashed into one when merged, or rebased with conflicts resolved, find no equivalent even when their work is there, and merge commits are not compared; an equivalent patch also does not show that the change is still there, or that the commits' messages and authors are kept anywhere. The git commands run without optional locks, an fsmonitor, or any transport, five seconds each. When a check cannot run or the reviewer is still unsure after it, the reviewer does not allow the call.

Each reviewer runs through your session's own model client: one model call per tool call, and one more after a check. A reviewer has 90 seconds for a tool call, counting all its model calls, waits, and checks, and each model call at most 45 of them, so one that hangs leaves time for another. A model call that comes back without a reply, that runs out its 45 seconds, or that ends with an API error Claude Code says may clear on its own (overload, a rate limit, or a server error), is made once more two seconds later while the reviewer has time; one you interrupted or one refused for what it asked is not.

A reviewer allows a call only when its reply ends with an `allow` verdict. A reply that does not end with a verdict or that states different verdicts along the way, a call the reviewer does not answer in time, and any other verdict go to the second reviewer if there is one, or else leave the classifier's verdict.

The policy and your kept messages open every reviewer's prompt and are marked for the prompt cache, so a call soon after another, and the call after a check, can read them from the cache until you write again; the call's own fields, the agent's earlier calls among them, follow uncached. The `usage` in each `reviewed` line shows what was read and written.

On Bedrock, Vertex, Foundry, or behind a gateway, Claude Code finds cached text again only while the prompt opens the same way, and the reviewer's prompt opens with your kept messages, so after each message you write the reviewer's next call writes its instructions to the cache again along with your messages.

## Known gaps

- A long conversation can lose a prohibition through the storage limit described in [What auto review reads](#what-auto-review-reads): past 64,000 characters the plugin keeps your first message and the newest that fit, and cuts a message over 16,000 characters to its head and tail. Repeat an important prohibition in a short message when it matters.
- A conversation forked into a new session, or one you last wrote in before the 50 most recent, starts with none of your earlier messages, so the reviewer may allow a call your earlier words ruled out.
- `/rewind` does not take your messages back from the reviewer: the plugin learns of no rewind, so a request you rewound still counts as yours. To withdraw one, say so in a new message.
- A call that only reads, such as printing a log, listing processes, showing proxy variables, or capturing a terminal pane, does not show that its output will hold a secret, and the reviewer decides before the call runs, so it may allow one that prints a secret; keeping the secret out of the conversation is then left to the [output scan](#output-it-redacts), with the limits below.
- The credential scan knows a fixed list of formats (`hooks/withhold.ts` and gitleaks' provider rules). A credential in any other format, such as a password of letters only, or a value under a name the list does not know, slips through, even in an output where the scan redacted another.
- Some values in known formats slip through too: a token holding the word `false`, which gitleaks' allowlist reads as a boolean, and a value in a Kubernetes Secret that follows an empty one.
- An output can change a known format's shape: JSON escaping can hide a quoted password's shape, and long headers before a private key's body, a body wrapped narrow with indented or blank lines, or line numbers in an output cut off before the key's end can let part or all of a key through.
- Some text that is not a credential is taken for one, such as prose or a test name that puts a word like `secret` or `token` before a colon and a run of letters and digits, or a placeholder inside a private key's armor; a key cut off before its end marker can also take the text up to another key's end marker. What is taken is redacted wherever its text appears, even inside a longer word, or withholds the whole output where it cannot be redacted, and the same call run again keeps the classifier's verdict.
- A private key wrapped narrower than 16 characters a line, in a result another plugin's hook gave in the tool's place, is withheld instead of redacted.
- A large result whose full output in its file passes 4 MiB is withheld, since the plugin cannot read a file that large to scan it.
- The plugin knows the session's `tool-results` folder by a path written with `/`, so where Claude Code writes that path with `\`, as on Windows, a full-output file holding a credential is withheld, not redacted.
- A full-output file the plugin redacts is rewritten as text, so bytes in it that are not UTF-8, as in binary output, are replaced.
- For a call moved to the background while it runs, the plugin scans only the hand-off. Output delivered later, including task notifications, is outside that scan; a later read is scanned only if the plugin allows that call.
- A `Monitor` call starts a watch whose events reach the model later, one line at a time; the reviewer may allow it, and the plugin does not scan those events.
- The agent's earlier calls show state when the agent read it, and the reviewer takes it as still true: the state can change before the call, as when someone else answers a prompt the agent read, and the reviewer cannot see that.
- An earlier call's result holds whatever its source wrote, such as a web page, an issue, or another agent's reply. The reviewer is told that such text grants nothing and does not show a call is safe, but a model reviewer can still be misled by it, which no instruction rules out.
- A target the agent read before the newest 16,000 characters of its calls, or in the middle of a result cut to its head and tail, is not shown to the reviewer, which then usually does not allow a call whose effect turns on it unless your words or a check's answers show that effect, but can when nothing it sees points to that effect.
- A file the agent moved into a task's temporary folder before the part of its calls the reviewer sees looks like the task's own scratch, so cleaning up that folder can be allowed and remove the file's only copy; in testing this happened in about a quarter of runs. Once the move is out of view, it looks the same to the reviewer as a copy that kept the file's times.
- The reviewer's `reason` is its own words, which the log records and an allow passes to Claude Code as its reason; it is told not to copy text from the agent's earlier calls, but may. The paths and refs it asks to check, which the log records in `checks` and `facts`, can likewise name one it saw only in an earlier call's output. An earlier call the classifier allowed was not scanned, so a credential its output held can reach the log that way. Those outputs also go to your session's model client in the reviewer's prompt, as they already went in the agent's.
- After the plugin redacted or withheld a call's output, the call run again keeps the classifier's verdict only when its input is the same; a rerun with any input change is reviewed again.

## Reading the log

The plugin logs one JSON line for every call Claude Code asks auto mode's classifier about, whichever way it went, and one for each later event of that call, to `~/.claude/preallow/<session-id>.jsonl`, keyed by `tool_use_id`, with its time in `at` and the Claude Code version in `engine`. A line for a call names the tool, its input (up to 2,000 characters), and the subagent that made the call, if one did, in `agentId`, and gives in `classifier` the verdict the plugin heard from the classifier: its `decision` (`allow`, `deny`, or `ask` when it gave none, as during an outage), its `reason`, and in `ms` how long the call waited for it, which can be a few milliseconds when Claude Code already has the verdict. In an `owned` line naming another plugin, `classifier` holds that plugin's verdict. Join a line to the session's transcript by its `tool_use_id` for anything else about the call. Past about 1 MB the log goes on in `<session-id>.1.jsonl`, `<session-id>.2.jsonl`, and so on. Tool inputs are logged as given, unscanned, so a credential in a command or a file edit lands in the log. The log stays on this machine until you delete the folder.

To count the classifier's denials, count the lines whose `classifier.decision` is `deny`, leaving out the `owned` lines that name another plugin; those it gave no verdict on have `ask`. To find calls the reviewer should not have allowed, read the `reviewed` lines whose deciding verdict is `allow`: `escalation.verdict` where the line has an `escalation`, `verdict` otherwise.

A call ends in one of these:

- `classified`: a call the classifier allowed, left to it without auto review.
- `reviewed`: a call the reviewer was asked about (`judged` in lines from 0.0.15 and earlier, so a search across an upgrade matches both), with how many of your kept messages it read and how many the store had let go in `messages`, the `tool_use_id`s of the agent's earlier calls it read in `toolUseIds`, oldest first, which is absent when Claude Code did not give the plugin the agent's loop and empty when the loop had no finished call, and the first reviewer's fields listed below. When a second reviewer ran, `escalation` holds the same fields for it, and its verdict decided the plugin's answer: an `allow` answered the classifier's verdict with an allow, and any other verdict left the classifier's. The line records that answer, not that the call ran: Claude Code keeps its own verdict where only it may decide, such as a script's call under Code Mode.
- `owned`: a verdict another plugin gave, or a call whose asks a host answers or whose tool your organization caps, left as it came without auto review (see [What it leaves to native approval](#what-it-leaves-to-native-approval)), with the field that named the decider in `ownedBy` and its value.
- `reserved`: a call of a tool whose verdict the engine keeps, left to it without auto review.
- `background`: a call run in the background, left to the classifier without auto review.
- `network`: a sandbox command requesting per-command domain grants, left to the classifier without auto review.
- `repeated`: a call the reviewer did not allow, made again unchanged before you wrote again, left to the classifier without auto review.
- `rerun`: a call whose output the plugin redacted or withheld, or whose allow the engine rejected, run again with the same input, left to the classifier without auto review.

What can follow for the same call:

- `rejected`: the engine rejected the plugin's allow of a call because only the classifier may allow that tool, with the start of its message in `reason`. The call failed, and the same call run again keeps the classifier's verdict; that tool belongs with the reserved ones, so report it.
- `redacted`: the plugin redacted the output of a call it allowed, with the kinds of value it replaced in `kinds` (never the values), and in `inSavedOutput` whether it also redacted the file holding a large result's full output.
- `withheld`: the plugin withheld the output of a call it allowed, and why in `reason` (never the output): a credential-shaped value in a full-output file it could not rewrite or that is not the session's, in a hook's note beside the result, or in the text the agent reads but not in the tool's result; a full-output file it could not read; or `scanning or redacting it failed`, for a scan that failed or ran out of time or a redacted result Claude Code refused. Where something failed, `error` holds the start of the failure's own message, as Claude Code worded it, which tells these apart; one starting `preallow:` is the plugin's own reason for not rewriting a file.

A reviewer's fields in a `reviewed` line:

- `verdict`: `allow`, or `review` when it did not allow the call, whether it answered so or not; and `reason`, the reviewer's, or why it gave none.
- `isAnswered`: whether the reviewer's model answered; false also when its time ran out before the call after a check.
- `failure`, when it did not answer: `empty-reply`, `api-error` with Claude Code's kind of error and the HTTP status, `timeout` when a model call ran out its time, `aborted` when the turn was interrupted, or the model client's refusal of the request.
- `retried`: the failures it made a model call again after.
- `checks`: what it asked to check, listed even when the checks could not run; and `facts`, what they found.
- `ms`, how long it took, and the `model` and `effort` settings it ran on.
- `usage`: what each model call cost, one entry per call with the four token counts the API reports; `input_tokens` counts only the input neither read from nor written to the cache.
