// What a session raises at the plugin, and what the reviewer was asked.

import type { Engine } from 'claude-code/testing';
import type { ToolJudgeResult } from 'claude-code';

import type { World } from './world.ts';

// Auto mode about to ask its classifier about a call.
export function toolJudge(
  $: Engine,
  tool: string,
  input: Record<string, unknown>,
  call: Record<string, unknown> = {},
): Promise<ToolJudgeResult> {
  return $.tool.judge({ tool, input, tool_use_id: 't1', ...call });
}

export const bash = (command: string) => ({ command });

export function say(
  $: Engine,
  text: string,
  kind = 'composer',
  extra: Record<string, unknown> = {},
) {
  return $.prompt.submit({ text, wait: false, origin: { kind }, ...extra } as never);
}

export function promptOf(w: World, index = -1) {
  return JSON.parse(w.modelCalls.at(index)!.prompt) as {
    user_messages: string[];
    subagent_brief?: string;
    recent_tool_calls?: unknown[];
    tool: string;
    input: unknown;
    facts?: { answers: unknown[] };
  };
}

// The user's words the store keeps for a conversation.
export const turnsOf = (w: World, session = 's1') =>
  (w.store.get(`turns:${session}`) as { turns: string[] } | undefined)?.turns;
