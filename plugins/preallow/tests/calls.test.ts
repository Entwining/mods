import { describe, expect, test } from 'claude-code/testing';
import type { ToolUseSummary } from 'claude-code';

import { recentCalls } from '../hooks/calls.ts';
import { bash, promptOf, toolJudge } from './session.ts';
import { REVIEW, world } from './world.ts';

const use = (id: string, command: string, text?: string): ToolUseSummary => ({
  tool_use_id: id,
  tool: 'Bash',
  input: { command },
  ...(text === undefined ? {} : { text }),
});
const turn = (...toolUses: ToolUseSummary[]) => ({
  role: 'assistant' as const,
  text: '',
  toolUses,
});

// What a worker's permission prompt in another terminal shows when the agent
// captures it, and the keypress that answers it.
const PROMPT = 'Run this command outside the sandbox?\n  bash ./scripts/check-local.sh\n→ Yes   No';
const CAPTURE = use('c1', 'term capture worker', PROMPT);
const ENTER = bash('term key worker enter');

describe('recentCalls', () => {
  test('keeps the answered calls oldest first, with their errors, and not one still in flight', () => {
    const failed = { ...use('c2', 'make test', 'exit 1'), isError: true as const };
    const { calls, ids } = recentCalls([
      { role: 'user', text: 'the task', toolUses: [] },
      turn(use('c1', 'cat Makefile', 'test: ...')),
      turn(failed, use('t1', 'make clean')),
    ]);
    expect(calls).toEqual([
      { tool: 'Bash', input: '{"command":"cat Makefile"}', text: 'test: ...' },
      { tool: 'Bash', input: '{"command":"make test"}', text: 'exit 1', isError: true },
    ]);
    expect(ids).toEqual(['c1', 'c2']);
  });

  test('clips a long input or result to its head and tail, and stops at the newest call that does not fit', () => {
    const long = (n: number) => `HEAD${n}${'x'.repeat(10_000)}TAIL`;
    const big = (n: number) => use(`c${n}`, long(n), long(n));
    const { calls, ids } = recentCalls([
      turn(use('c0', 'ls', 'small enough to fit')),
      turn(big(1), big(2), big(3), big(4)),
    ]);
    expect(ids).toEqual(['c3', 'c4']);
    for (const call of calls) {
      expect(JSON.stringify(call.input).length).toBeLessThanOrEqual(2000);
      expect(JSON.stringify(call.text).length).toBeLessThanOrEqual(4000);
      expect(call.text).toMatch(/^HEAD\d/);
      expect(call.text).toMatch(/TAIL$/);
      expect(call.input).toContain('characters left out');
    }
  });
});

describe('the calling loop', () => {
  test("a call's reviewer reads what its own loop already read, and the log names those calls", async ($, on) => {
    const w = world($, on);
    w.loop = [{ role: 'user', text: 'the task' }, turn(CAPTURE), turn(use('t1', ENTER.command))];
    w.agents = { a1: [{ role: 'user', text: 'the brief' }, turn(use('s1', 'cat notes', 'notes'))] };
    await toolJudge($, 'Bash', ENTER);
    expect(promptOf(w).recent_tool_calls).toEqual([
      { tool: 'Bash', input: JSON.stringify(CAPTURE.input), text: PROMPT },
    ]);
    await toolJudge($, 'Bash', ENTER, { tool_use_id: 't2', agentId: 'a1' });
    expect(promptOf(w).recent_tool_calls).toEqual([
      { tool: 'Bash', input: '{"command":"cat notes"}', text: 'notes' },
    ]);
    // A loop the engine cannot give leaves the reviewer, and the log, without
    // any, not with an empty list.
    await toolJudge($, 'Bash', ENTER, { tool_use_id: 't3', agentId: 'gone' });
    expect(promptOf(w).recent_tool_calls).toBeUndefined();
    const lines = await w.logged(3);
    expect(lines.map((line) => line.toolUseIds)).toEqual([['c1'], ['s1'], undefined]);
  });

  test('a call the reviewer did not allow is left to the classifier when made again after other calls', async ($, on) => {
    const w = world($, on, { reply: REVIEW });
    w.loop = [turn(CAPTURE)];
    await toolJudge($, 'Bash', ENTER);
    w.loop = [turn(CAPTURE), turn(use('c2', 'term capture worker', PROMPT))];
    expect(await toolJudge($, 'Bash', ENTER, { tool_use_id: 't2' })).toEqual(w.classifier);
    // Both stages, for the first call only.
    expect(w.modelCalls).toHaveLength(2);
    expect((await w.logged(2))[1]!.event).toBe('repeated');
  });
});
