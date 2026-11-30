# preallow

preallow lets Claude Code auto mode run task steps its classifier blocks when a model judge allows them. It requires Claude Code 2.1.326 or later.

## Judge what the classifier blocks

Claude Code's auto mode classifier decides each call first, and the calls it allows run as before. When it blocks a call or gives no verdict, the judge [applies one policy to every tool](docs/usage.md#what-the-judge-allows). It allows task steps that can be undone and irreversible effects you explicitly requested. Leaks, calls outside your task, and calls that violate your instructions keep the classifier's verdict.

## Keep native approval boundaries

preallow never changes an `allow`, and it changes only a verdict the classifier gave. [Settings rules, other approval owners, and calls it cannot cover](docs/usage.md#what-it-leaves-to-native-approval) keep native approval. Disabling the plugin restores Claude Code's native flow.

## Redact credential-shaped output

For calls the judge allowed, preallow [redacts credential-shaped values or withholds output it cannot redact](docs/usage.md#output-it-redacts). The scan can miss credentials and redact text that is not a credential. It does not scan calls Claude Code or the classifier allowed.

## Configure the judges

You can [choose the models and effort in `/config`](docs/usage.md#settings). A second judge can review calls the first did not allow. Each judge reads [your kept messages, the call's input, and the agent's recent tool calls](docs/usage.md#what-the-judge-reads), which can show what a call acts on but never grant it.

## Install

```sh
claude plugin install preallow --marketplace Entwining/mods
```

Start a new session after installing or updating. Third-party marketplace plugins require [enabling auto-update or updating manually](docs/usage.md#install).

## Know the limits

The judge can lose earlier instructions, take state the agent read earlier as still true, or be misled by a tool result, and output delivered later can escape the scan. The [known gaps](docs/usage.md#known-gaps) describe these limits and the scan's misses and false positives.

Tool inputs are logged without scanning. A credential in a command or file edit lands in the local log. The [log records the classifier's verdicts, the judge's, failures, and redaction events](docs/usage.md#reading-the-log).

preallow is released under the [MIT License](LICENSE).
