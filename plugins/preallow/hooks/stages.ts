// Auto review's two stages, each on the session's model client, facts, and
// clock.

import type { EngineInterface, ModelEffort } from 'claude-code';

import { gatherFacts } from './facts.ts';
import { review, type ReviewCase, type Verdict } from './review.ts';

type ReviewStage = { model: string; effort: string };
// The stage that reviews every call, and the one that reviews again a call the
// first did not allow.
export type ReviewSettings = ReviewStage & { escalation?: ReviewStage };

type Reviewed = Verdict & ReviewStage & { ms: number };

async function reviewOn(
  $: EngineInterface,
  { model, effort }: ReviewStage,
  call: ReviewCase & { cwd: string },
): Promise<Reviewed> {
  const started = Date.now();
  return {
    ...(await review(call, {
      complete: (request) =>
        $.model.complete({ ...request, model, effort: effort as ModelEffort, maxTokens: 8192 }),
      gather: async (requests) => {
        const [home, usage] = await Promise.all([$.env.get('HOME'), $.session.usage()]);
        return gatherFacts(
          {
            run: (argv, init) => $.process.run(argv, init),
            exists: (path) => $.fs.exists(path),
            stat: (path) => $.fs.stat(path),
            list: (path) => $.fs.list(path),
            cwd: call.cwd,
            home,
            startedAt: usage.startedAt,
          },
          requests,
        );
      },
      now: () => $.clock.now(),
      sleep: (ms) => $.clock.sleep(ms),
    })),
    model,
    effort,
    ms: Date.now() - started,
  };
}

// A call the first stage did not allow, failures included, is reviewed again
// from the start by the second, whose verdict is final. Each stage has the
// review's whole time limit, since one shared would leave none to review a
// call the first stage ran out of time on.
export async function reviewCall(
  $: EngineInterface,
  settings: ReviewSettings,
  call: ReviewCase & { cwd: string },
): Promise<Reviewed & { escalation?: Reviewed }> {
  const reviewed = await reviewOn($, settings, call);
  if (reviewed.verdict === 'allow' || settings.escalation === undefined) return reviewed;
  return { ...reviewed, escalation: await reviewOn($, settings.escalation, call) };
}
