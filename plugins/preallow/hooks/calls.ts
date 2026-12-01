// The calling agent's own earlier tool calls: what it has already read of the
// state a call acts on, such as the prompt a keypress answers. The reviewer
// weighs them as evidence of that state and never as the user's words.

import type { SessionMessage } from 'claude-code';

import { clipJson } from './messages.ts';

export type ToolCall = { tool: string; input: string; text: string; isError?: true };

const INPUT_CHARS = 2000;
const TEXT_CHARS = 4000;
// Several times one call's limits, so the newest call always fits.
const CALLS_CHARS = 16_000;

// The newest answered calls that fit, oldest first, with their ids for the
// log. A call still in flight, the reviewed one among them, has no text yet.
// The first call that does not fit ends the list, so an older call never
// stands in for a newer one that may contradict it.
export function recentCalls(rows: readonly SessionMessage[]): {
  calls: ToolCall[];
  ids: string[];
} {
  const calls: ToolCall[] = [];
  const ids: string[] = [];
  let room = CALLS_CHARS;
  for (const use of rows.flatMap((row) => row.toolUses).toReversed()) {
    if (use.text === undefined) continue;
    const call: ToolCall = {
      tool: use.tool,
      input: clipJson(JSON.stringify(use.input), INPUT_CHARS),
      text: clipJson(use.text, TEXT_CHARS),
      ...(use.isError === true ? { isError: true } : {}),
    };
    // Each kept call also costs the comma that separates it.
    const size = JSON.stringify(call).length + 1;
    if (size > room) break;
    room -= size;
    calls.unshift(call);
    ids.unshift(use.tool_use_id);
  }
  return { calls, ids };
}
