# Changelog

## 0.0.18 - 2026-12-12

- Deleting a record a service holds, such as a comment, issue, message, ticket, or release asset, counts as irreversible even when the agent saved a copy first, since posting the copy again makes a new record rather than the original, so auto review no longer allows it without your explicit words. Before, a saved copy could make such a deletion look recoverable.
- Temporary files, folders, and worktrees that the agent, or a session that handed it the task, made for your task count as the task's scratch rather than your data: auto review treats removing them once the task no longer needs them as cleanup, even when nothing else holds their contents, unless you asked to keep them or asked for them as the result. Files the agent moved into them from elsewhere are still yours, though the reviewer can miss a move it cannot see. It still has to see where they came from in your words or the agent's calls, so another session's temporary files and yours keep the old test of whether a copy survives.

## 0.0.17 - 2026-12-12

- The docs no longer say the classifier decides each call first: some of Claude Code's own safety checks, such as a removal whose target is known only when it runs (`rm -rf "$(…)"`), put the call to you without the classifier, so auto review never sees it, and auto mode denies it when you do not answer in time. [What it leaves to native approval](docs/usage.md#what-it-leaves-to-native-approval) lists them and how `CLAUDE_CODE_DISABLE_DANGEROUS_RM_TIMEOUT=1`, set where Claude Code is launched, sends such removals to the classifier and so to auto review.

## 0.0.16 - 2026-12-01

- The judge is now called auto review, in the docs, the `/config` titles (Review model, Review effort), and the log: a call auto review was asked about is logged as `reviewed`, where it was `judged`. What it allows and the settings' keys are unchanged.

## 0.0.15 - 2026-11-30

- Deleting the only branch or other ref that holds some commits counts as losing them unless another ref contains them or every one of them has an equivalent patch in the branch the ref follows or a remote's default branch, so the judge no longer allows it without your explicit words. Before, the policy listed local commits as recoverable, and the judge sometimes allowed such a deletion because git keeps unreferenced commits until they are pruned and the agent had seen their hashes.

## 0.0.14 - 2026-11-30

- The judge also reads the agent's own newest finished tool calls, from the loop that made the call, with the text it read from each: up to 16,000 characters as JSON, each input cut to its head and tail past 2,000 and each result past 4,000. They can show what a call acts on that its input does not, such as the prompt in another terminal a keypress answers, which the judge sent back to the classifier as unknown before. They never count as your words, and text in them claiming your approval or that a call is safe grants nothing. The [known gaps](docs/usage.md#known-gaps) cover state that changed after the agent read it, results that mislead the judge, and a reason that quotes an earlier result.
- Each `judged` line in the log gives in `toolUseIds` which of the agent's earlier calls the judge read.

## 0.0.13 - 2026-11-29

- Claude Code's auto mode classifier now decides each call first, and the judge is asked only about a call the classifier blocked or gave no verdict on; its allow lets that call run. Before, the judge decided every call Claude Code asked about and only the calls it did not allow went to the classifier, which cost a few seconds on most calls the classifier would have allowed in under one. Requires Claude Code 2.1.326 or later, the first release that lets a plugin hear the classifier's verdict.
- Calls the classifier allows are no longer scanned for credentials, since the judge no longer allows them in its place; the scan covers the calls the judge allowed.
- The plugin no longer learns the session's permission mode from hook events: Claude Code asks it only where auto mode asks the classifier, so a subagent's calls are judged from its first, and in plan mode a call Claude Code asks auto mode's classifier about is judged as in auto mode.
- A question to you (`AskUserQuestion`) is no longer listed as a reserved tool: Claude Code puts it to you without asking the classifier, so the judge never sees it.
- Each log line for a call gives in `classifier` the classifier's `decision`, `reason`, and in `ms` how long the call waited for it, so its denials can be counted and the wait it adds read; a call the classifier allowed is logged as `classified`. `coreReason` and the `denied` line are gone: Claude Code's own reason for asking is not passed to the plugin, and the classifier's denial is on the call's line.

## 0.0.12 - 2026-11-19

- When a large result leaves its full output in a file and that file holds something credential-shaped, the plugin redacts the file in place, and each value found there wherever the result shows it, instead of withholding the whole output. A full listing of processes, one of which carries a token in its arguments, was the usual output lost this way. The output is still withheld when the file cannot be read or rewritten, or is not in the session's own `tool-results` folder. A `redacted` line in the log says in `inSavedOutput` whether the file was redacted.
- Each of a judge's model calls has at most 45 of the judge's 90 seconds, and one that runs them out is made once more, like one that comes back without a reply. A first judge whose call hung used up all its time before the second judge was asked. The log gives such a call's `failure` as `timeout`, and keeps `aborted` for a turn you interrupted.
- The log has one line for every `ask` the plugin is shown in auto mode, another plugin's query about a call not yet made included, each with the tool's input: the `owned`, `reserved`, `background`, `network`, and `repeated` lines gain `input`, and a call left to the classifier after its output was redacted or withheld is logged as `rerun`, where it left no line. `denied` is logged for any call the plugin left to auto mode, not only one the judge reviewed. A `withheld` line gives in `error` the failure's own message when reading, rewriting, or scanning failed, and a `judged` line gives in `messages` how many of your kept messages the judge read and how many the store had let go.
- A call whose input passes 100,000 characters is judged like any other; none was met in use, and the limit only kept such a call from the judge.

## 0.0.11 - 2026-10-29

- A withheld output's reason, which the agent reads and the log records in `reason`, tells apart a credential-shaped value in the full output a large result leaves in a file, in a note a hook added beside the result, and in the text the agent reads but not in the tool's result. All three gave the same reason before.
- The README describes the output scan's reach beside what it redacts, and its known gaps by what you may meet: a credential in a format the scan does not know or reshaped by the output, and prose or a test name with a word like `secret` before a colon taken for one. What the scan finds is unchanged.

## 0.0.10 - 2026-10-29

- An output holding something credential-shaped has each such value replaced with `[redacted by preallow: <kind>]`, wherever it appears in the result, instead of being withheld whole, so the agent keeps the rest of it; a note beside the result tells it what was replaced. The whole output is still withheld when the full output a large result leaves in a file holds a credential, when a note another hook adds beside the result holds one, or when the text the agent reads shows one the tool's result does not. A credential the scan does not know now reaches the agent even beside one it found. The log records `redacted` with the kinds it replaced.
- The output scan also reads the tool's result, not only the text the agent reads, so a credential that line numbers or JSON escaping hide from its patterns, such as a password in a netrc file the agent reads with Read, is found.
- An empty assignment such as `API_KEY=` is no longer taken for a credential whose value is the name on the next line, as in an `.env.example` file.
- A git commit hash in an output that names Sourcegraph is no longer taken for a Sourcegraph access token; a token without the `sgp_` prefix is still found under a name such as `SRC_ACCESS_TOKEN`.

## 0.0.9 - 2026-10-29

- The judge runs on `haiku` at `high` effort instead of `opus` at `medium`, and a second judge on `opus` at `medium` judges again, from the start, every call the first did not allow, including one it gave no verdict on; the second judge's verdict is final. The new `escalation_model` and `escalation_effort` settings choose the second judge; if you set `model` and leave `escalation_model` empty, there is none. Each `judged` line in the log keeps the first judge's fields and gives the second judge's in `escalation`.
- The judge's instructions are rewritten as decisions taken in order: leaks first, then whether the call serves your task and respects what you ruled out, then work on your own repositories, then whether each effect can be undone, and last whether your words explicitly cover the irreversible ones. They describe each field the judge reads and each fact a check returns, including what a fact does not establish, such as file times saying nothing about who made a file. The wording was chosen by evaluating it against real calls.
- A judge model call that comes back without a reply, or with an API error that may clear on its own, such as an overloaded server, is made once more two seconds later, while the judge has time, instead of the judge giving no verdict. Each judge's 90 seconds now cover all its model calls for one tool call, retries and the call after a check included.
- A call auto mode denied, made again with the same input before you write again, goes to the classifier instead of the judge, which could allow it on the second try. The log records it as `repeated`.
- The judge reads all your kept messages, up to 64,000 characters as JSON, for every call, instead of up to 24,000 characters chosen for each call by wording and by the words they share with it, which could leave out a prohibition phrased without the words selection looked for. Your messages open the judge's prompt and are marked for the prompt cache with its instructions, so calls until you write again can read both from the cache, also on Bedrock, Vertex, Foundry, or behind a gateway.
- When the judge checks a ref with commits no other ref holds, it is also told how many of them have an equivalent patch in the branch the ref follows or in a remote's default branch, as when a pull request was merged by rebase, so deleting a branch whose work is already merged need not go to the classifier.
- Text that names a private key's format without the key, such as the header of a PEM or PuTTY key file, an age key's prefix, or the fixed start of a short-lived Amazon Bedrock key, is no longer withheld; the key's body has to be there. Reading the plugin's own source was withheld for this.
- The gitleaks rules for Slack webhook and Sidekiq URLs match a dot in their hostnames only where the URL has one, not any character.
- Each `judged` line in the log says in `isAnswered` whether the judge's model answered and, when it did not, why in `failure`, instead of inside `reason`; `retried` lists the failures a call was made again after.

## 0.0.8 - 2026-10-22

- Follow Claude Code's current approval API: leave hosted approvals and asks made by another plugin to their owner. Requires Claude Code 2.1.308 or later.
- Shell and command-monitor calls that request per-command network access stay with Claude Code's classifier, whose approval registers the domain grants. A hook allow approves the command without granting those hosts.

## 0.0.7 - 2026-10-16

- Log lines use new names; files written before this version keep the old ones.
- A call the judge was asked about, or whose input was too long to ask it about, is logged as `judged` instead of `check`, a word that also names the judge asking to look up files.
- The verdict of a call that goes on to the classifier is `review` instead of `pass`, which read as an allow.
- An `ask` left to its decider is logged as `owned`, naming the field in `ownedBy`, instead of `held` and `heldBy`, which looked like `withheld`.
- The engine rejecting the plugin's allow is logged as `rejected` instead of `refused`, which reads as a model's refusal.
- The `denied`, `rejected`, and `withheld` lines give their reason in `reason`, as `judged` lines do, instead of `denial`, `refusal`, and `why`. A `withheld` reason calls the credential scan a scan, as in `scanning it failed`, where it said `checking it failed`.
- What the judge asked to check is logged in `checks` instead of `checked`, which read as done: the list is there also when the checks could not run.
- The README no longer says a `denied` line means the classifier denied the call: auto mode can deny without a classifier verdict.

## 0.0.6 - 2026-10-16

- The judge's instructions are marked for the prompt cache, so a call soon after another can read them from the cache instead of paying for them in full.
- Each `check` line in the log records the `model` and `effort` settings the judge ran on and, in `usage`, the token counts of each model call it made.

## 0.0.5 - 2026-10-16

- A call moved to the background keeps its hand-off when its initial output passes the credential check, so the agent can follow the running task. A withheld hand-off or failed check preserves a checked task ID when available and warns against starting another run before checking the existing task.
- Installation instructions cover the shell command, interactive scope selection, and manual or automatic plugin updates.

## 0.0.4 - 2026-10-15

- The credential check also knows the gitleaks rules that find a provider's token by the provider's name beside it, such as Okta and Cohere tokens.

## 0.0.3 - 2026-10-15

- An `ask` from the read block (`permissions.blockReadsOutsideWorkingDirectories`), which asks you rather than the classifier, and one put to a host that answers the session's asks are left to them, as Claude Code 2.1.300 marks them. Before, the judge could allow a read the read block meant to ask you about.
- The judge reads a call's whole input instead of its first and last 8,000 characters, since the call runs with all of it; a call whose input passes 100,000 characters goes to the classifier without asking the judge.
- After withholding an output, the plugin tells the agent that the call was made and that running it again repeats its effects.
- The credential check knows the token formats of gitleaks' provider rules, such as Shopify, DigitalOcean, and Vault tokens and `curl -u` logins, in place of most of its own list, and no longer withholds a token too uniform to be real, such as `ghp_` followed by x's.
- A message the plugin's store fails to save no longer deletes other conversations' words.
- The judge reads, for each call, your first and newest messages, then those that set a limit, then those that share the most words with the call, instead of the newest that fit, so a prohibition given early or in the middle of a long message still reaches it. Each conversation keeps up to 64,000 characters of your words instead of 24,000.
- The 50 kept conversations fit the plugin's store even when their text is mostly characters that JSON escapes, and a conversation always keeps its newest message.
- The log records `held` for each `ask` left to its decider, naming the field that marked it, and `withheld` also when checking an output failed; every line carries the Claude Code version in `engine`. A `denied` line now comes from Claude Code's `PermissionDenied` event instead of the wording of the denial.

## 0.0.2 - 2026-10-15

preallow is now one model judge for every tool. It replaces the read-only command list, the push and merge grants, `/grants`, and the `mode` setting; disabling the plugin turns it off.

- The judge allows a call that is a reversible step of the task you gave, or an irreversible effect you explicitly asked for, and leaves the rest to the classifier. Pushes, new branches, and pull requests on your own repositories count as steps toward a goal you set, and so does loosening permission settings for the task.
- It sends back any call that would leak personal or company information or tokens, or that does what you told the agent not to do, whatever else allows it. Making something readable by others counts as publishing even when its visibility can be switched back.
- When whether a call can be undone turns on files or git refs, the judge first checks them with read-only queries and decides again.
- Your words come from what you type and from your answers to the agent's questions, where a chosen option covers only the action and target it states, while your notes and typed text count like a message you typed. They are kept per conversation, so a resumed conversation keeps them and `/clear` starts without them.
- Calls of tools whose verdict the engine keeps (a subagent's report to its parent, a question to you, a plan for your approval) are left to the engine without a judge call, so a subagent's report reaches its parent in auto mode.
- The `model` and `effort` settings choose what the judge runs on and are passed to the model client as you write them; left empty, the judge runs on `opus` at medium effort.
- Output withholding for credential-shaped values covers every call the plugin allows, checks a result another plugin's hook gave and notes added beside the result, and also recognizes session cookies.
- The log records `denied` when the classifier denies a call the judge passed, `reserved` and `refused` for tools whose verdict the engine keeps, `background` for calls run in the background, the core's reason on each `check` line, and why the judge got no reply.

## 0.0.1 - 2026-10-14

First release: the read-only lane with credential-shaped output withheld, grants for pushes and merges read from your own messages, `/grants`, and the `shadow`, `reads`, and `enforce` modes.
