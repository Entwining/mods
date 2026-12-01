import { describe, expect, test } from 'claude-code/testing';

import { bash, toolJudge, say } from './session.ts';
import { ENGINE_VERSION, LOG, REJECTION, usageOf, world } from './world.ts';

const LOG_PART_1 = '/home/u/.claude/preallow/s1.1.jsonl';

describe('the log', () => {
  test("each call is logged with the classifier's verdict, why, and how long it took, and with the reviewer's verdict and how many of the user's messages it read", async ($, on) => {
    const w = world($, on, { classifierMs: 30 });
    await say($, 'set up the build');
    await toolJudge($, 'Bash', bash('make setup'));
    const [line] = await w.logged(1);
    expect([
      line!.event,
      line!.tool,
      line!.verdict,
      line!.input,
      line!.messages,
      line!.engine,
    ]).toEqual([
      'reviewed',
      'Bash',
      'allow',
      '{"command":"make setup"}',
      { kept: 1, leftOut: 0 },
      ENGINE_VERSION,
    ]);
    const { decision, reason, ms } = line!.classifier as Record<string, unknown>;
    expect([decision, reason]).toEqual([w.classifier.decision, w.classifier.reason]);
    expect(ms).toBeGreaterThanOrEqual(30);

    // A line without the reviewer carries the classifier's verdict too.
    w.classifier = { decision: 'allow', reason: 'synthetic allow' };
    await toolJudge($, 'Bash', bash('make'), { tool_use_id: 't2' });
    expect((await w.logged(2))[1]).toMatchObject({
      event: 'classified',
      classifier: { decision: 'allow', reason: 'synthetic allow' },
    });
  });

  test('a reviewed line carries what each review call cost and the settings it ran on', async ($, on) => {
    const w = world($, on, {
      replies: [JSON.stringify({ reason: 'r', verdict: 'check', check: [{ path: '/w' }] })],
    });
    await toolJudge($, 'Bash', bash('rm -r build'));
    const [line] = await w.logged(1);
    const { model, effort } = w.modelCalls[0]!;
    expect([line!.model, line!.effort, line!.usage]).toEqual([
      model,
      effort,
      [usageOf(1), usageOf(2)],
    ]);
  });

  test('an allow the engine rejects is logged, and the call run again is left to the classifier', async ($, on) => {
    const w = world($, on, { engineRejects: true });
    const result = await $.tool.call({ tool: 'mcp__srv__handoff', tool_use_id: 't1' } as never);
    expect(result.text).toBe(REJECTION);
    const lines = await w.logged(2);
    expect(lines.map((line) => [line.event, line.tool_use_id, line.verdict])).toEqual([
      ['reviewed', 't1', 'allow'],
      ['rejected', 't1', undefined],
    ]);
    expect(lines[1]!.reason).toBe(REJECTION);
    expect(await toolJudge($, 'mcp__srv__handoff', {}, { tool_use_id: 't2' })).toEqual(
      w.classifier,
    );
    expect(w.modelCalls).toHaveLength(1);
  });

  test("a call the plugin allowed that printed what the engine's rejection says is not logged as rejected", async ($, on) => {
    const w = world($, on, { output: REJECTION });
    const call = (id: string) =>
      $.tool.call({ tool: 'Bash', command: 'make', tool_use_id: id } as never);
    await call('t1');
    // A later line, so a wrong `rejected` line for t1 would come before it.
    await call('t2');
    const lines = await w.logged(2);
    expect(lines.map((line) => line.event)).toEqual(['reviewed', 'reviewed']);
  });

  test('decisions made at once are all logged', async ($, on) => {
    const w = world($, on);
    await Promise.all([
      toolJudge($, 'Bash', bash('make a')),
      toolJudge($, 'Bash', bash('make b'), { tool_use_id: 't2' }),
    ]);
    const lines = await w.logged(2);
    expect(lines.map((line) => line.tool_use_id).toSorted()).toEqual(['t1', 't2']);
  });

  test('without HOME nothing is logged', async ($, on) => {
    const w = world($, on, { env: {} });
    await toolJudge($, 'Bash', bash('make'));
    // Lines are written after the call returns; the second call waits out the first's.
    await toolJudge($, 'Bash', bash('make b'), { tool_use_id: 't2' });
    expect([...w.files.keys()]).toEqual([]);
  });

  test('a log write that fails leaves later lines to be written', async ($, on) => {
    const w = world($, on, { failWrites: 1 });
    await toolJudge($, 'Bash', bash('make a'));
    await toolJudge($, 'Bash', bash('make b'), { tool_use_id: 't2' });
    const [line] = await w.logged(1);
    expect(line!.tool_use_id).toBe('t2');
  });

  test('a full log part rolls over to the next, and a long input is cut', async ($, on) => {
    const full = `${JSON.stringify({ event: 'reviewed', input: 'x'.repeat(1000) })}\n`.repeat(1000);
    const w = world($, on, { files: new Map([[LOG, full]]) });
    await toolJudge($, 'Bash', bash('x'.repeat(5000)));
    const [line] = await w.logged(1, LOG_PART_1);
    expect((line!.input as string).length).toBeLessThanOrEqual(2000);
    expect(w.files.get(LOG)).toBe(full);
  });
});
