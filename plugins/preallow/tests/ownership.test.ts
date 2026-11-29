import { describe, expect, test } from 'claude-code/testing';

import { bash, toolJudge } from './session.ts';
import { world } from './world.ts';

describe('approval ownership', () => {
  test("a host that answers the session's asks, or an organization's ceiling, keeps the classifier's verdict, and it is logged", async ($, on) => {
    const w = world($, on);
    const calls: Array<Record<string, unknown>> = [{ approver: 'host' }, { ceiling: 'ask' }];
    for (const [i, call] of calls.entries())
      expect(await toolJudge($, 'Bash', bash('make'), { tool_use_id: `t${i}`, ...call })).toEqual(
        w.classifier,
      );
    expect(w.modelCalls).toHaveLength(0);
    const lines = await w.logged(2);
    expect(lines.map((line) => [line.event, line.ownedBy, line[line.ownedBy as string]])).toEqual([
      ['owned', 'approver', 'host'],
      ['owned', 'ceiling', 'ask'],
    ]);
  });

  test(
    "another plugin's verdict is handed up as it came",
    {
      plugins: [
        {
          name: 'gate',
          tier: 'append',
          register(on) {
            on('tool.judge', async (_$, e, next) => {
              await next(e);
              return { decision: 'deny', reason: 'synthetic plugin denial' };
            });
          },
        },
      ],
    },
    async ($, on) => {
      const w = world($, on);
      expect(await toolJudge($, 'Bash', bash('make'))).toEqual({
        decision: 'deny',
        plugin: 'gate',
        reason: 'synthetic plugin denial',
      });
      expect(w.modelCalls).toHaveLength(0);
      expect((await w.logged(1))[0]).toMatchObject({
        event: 'owned',
        ownedBy: 'plugin',
        plugin: 'gate',
        classifier: { decision: 'deny', reason: 'synthetic plugin denial' },
      });
    },
  );
});
