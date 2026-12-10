# pi-exts/ — global Pi extensions

Versioned Pi extensions symlinked into `~/.pi/agent/extensions/` so every Pi
session (TUI, Lody/ACP/RPC, print mode, and nested `runToolCall`) loads them
automatically.

## Extensions

| file | purpose |
| --- | --- |
| `bash-timeout.ts` | Injects a default 180s (3 min) timeout on `bash` / `powershell` tool calls when `timeout` is omitted, banning infinite-timeout shell calls. Override with `PI_BASH_DEFAULT_TIMEOUT` and optional ceiling `PI_BASH_MAX_TIMEOUT` (seconds). |

## Install

```sh
sh pi-exts/link.sh
```

The script is idempotent and refuses to clobber a real file or a foreign symlink.
