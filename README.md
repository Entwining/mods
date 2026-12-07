# Claude Marketplace

Claude Code plugins by Entwining, published as the marketplace `entwining-claude-marketplace`.

## Let task steps run in auto mode

[preallow](plugins/preallow) reviews the calls Claude Code's auto-mode classifier blocks with a model. Calls it allows run anyway. Other calls keep Claude Code's native approval flow.

## Install

```sh
claude plugin install preallow --marketplace Entwining/claude-marketplace
```

Start a new session after installing. Third-party marketplace plugins do not update automatically unless you [enable auto-update](plugins/preallow/docs/usage.md#install).

## Development

Contributors [validate and test mods with the pinned Claude Code engine](docs/development.md). [AGENTS.md](AGENTS.md) defines the constraints for changes to the marketplace and its plugins.

Claude Marketplace is released under the [MIT License](LICENSE).
