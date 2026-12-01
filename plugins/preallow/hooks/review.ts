// Auto review: one policy for every tool, applied by a model to the call and to
// what the user said. `review` is one stage and takes the model call, the fact
// reader, and the clock as functions, so an evaluation outside the engine runs
// the same prompt, parsing, retries, and checks; `stages.ts` binds them to the
// session for each stage.

import type {
  EngineInterface,
  ModelApiError,
  ModelCompleteRequest,
  ModelCompleteResult,
  ModelTextBlock,
  ModelUsage,
} from 'claude-code';

import { recentCalls, type ToolCall } from './calls.ts';
import type { FactRequest } from './facts.ts';
import { REVIEW_SYSTEM } from './policy.ts';
import { parseVerdict, type Reply } from './verdict.ts';
import { clip, keptMessages, userMessages, type UserMessages } from './messages.ts';

export type ReviewCase = {
  tool: string;
  input: unknown;
  messages: UserMessages;
  // For a subagent's call, the brief its parent agent gave it.
  brief?: string;
  // The calling agent's own earlier calls, absent when its loop cannot be read.
  toolCalls?: readonly ToolCall[];
  // The directory the call's loop runs in.
  cwd?: string;
  // Answers to the checks the reviewer asked for.
  facts?: unknown;
};

export type Verdict = {
  verdict: 'allow' | 'review';
  reason: string;
  // Whether the model answered, false too when the review's time ran out
  // before the call after a check; when it did not answer, why; and the
  // failures retried before it.
  isAnswered: boolean;
  failure?: string;
  retried?: string[];
  // What the reviewer asked to check, and what it was told.
  checks?: readonly FactRequest[];
  facts?: unknown;
  // What each model call cost.
  usage: ModelUsage[];
};

export type ReviewHost = {
  // One model call; the caller chooses the model, effort, and reply cap.
  complete: (
    request: Pick<ModelCompleteRequest, 'system' | 'prompt' | 'timeoutMs'>,
  ) => Promise<ModelCompleteResult>;
  // Answers the checks; rejects when the facts cannot be read.
  gather: (requests: readonly FactRequest[]) => Promise<unknown>;
  // The clock the review's time limit and the wait before a retry run on.
  now: () => Promise<number>;
  sleep: (ms: number) => Promise<void>;
};

const BRIEF_CHARS = 8000;
// A review that has not answered by then, retries included, answers review,
// which the second stage, if there is one, reviews again.
const REVIEW_TIMEOUT_MS = 90_000;
// A model call that has not answered by then has stalled: one made right
// after it answers in seconds, so it is cut here and made again instead of
// holding the tool call for the review's whole time.
const CALL_TIMEOUT_MS = 45_000;
// Empty replies come between replies to prompts of the same size seconds
// apart, so a call made again shortly after usually gets one. The wait, unlike
// a model call, counts against the hook's own ten-second budget: a stage waits
// at most once per round, so both stages together wait at most four times.
const RETRY_DELAY_MS = 2000;
// The API errors the engine says may clear on their own: overload, rate
// limits, and the server's own failures.
const TRANSIENT = new Set<ModelApiError>(['rate_limit', 'overloaded', 'server_error']);

// One JSON document in two blocks. The user's kept words open it, marked for
// the cache: they stay the same until the user writes again, so later calls
// and the round after a check read them from the cache, and so does the
// policy on Bedrock, Vertex, Foundry, or behind a gateway, where a mark in
// `system` is found only while the prompt opens the same way. The call's
// fields follow. Joined, the blocks are the document, so text inside a
// message cannot pose as another field.
export function reviewPrompt(call: ReviewCase): ModelTextBlock[] {
  const words = { user_messages: keptMessages(call.messages) };
  const document = JSON.stringify(
    {
      ...words,
      ...(call.brief === undefined ? {} : { subagent_brief: clip(call.brief, BRIEF_CHARS) }),
      recent_tool_calls: call.toolCalls,
      cwd: call.cwd,
      tool: call.tool,
      input: call.input,
      facts: call.facts,
    },
    null,
    2,
  );
  // The words' document without its closing `\n}`, where the rest goes on.
  const head = JSON.stringify(words, null, 2).slice(0, -2);
  return [{ text: head, cache: true }, { text: document.slice(head.length) }];
}

type Run = { deadline: number; usage: ModelUsage[]; retried: string[] };

// The model's reply, or why it gave none. A call that failed in a way a later
// call can get past, or ran out its own time, is made once more while the
// review's time lasts; one the person cut short or refused for what it asked
// is not. The engine reports a call cut by its time limit and one cut by the
// person the same way, so the time it took tells them apart.
async function ask(
  host: ReviewHost,
  call: ReviewCase,
  run: Run,
): Promise<Reply | { failure: string }> {
  const prompt = reviewPrompt(call);
  for (let retry = false; ; retry = true) {
    const startedAt = await host.now();
    const timeoutMs = Math.min(run.deadline - startedAt, CALL_TIMEOUT_MS);
    if (timeoutMs <= 0) return { failure: 'timeout' };
    let result: ModelCompleteResult;
    try {
      result = await host.complete({
        system: [{ text: REVIEW_SYSTEM, cache: true }],
        prompt,
        timeoutMs,
      });
    } catch (error) {
      // The engine refused to send it, as for a model or effort it rejects.
      return { failure: String(error) };
    }
    run.usage.push(result.usage);
    if (result.isAnswered) return parseVerdict(result.text);

    const timedOut = result.reason === 'aborted' && (await host.now()) - startedAt >= timeoutMs;
    const failure =
      result.reason === 'api-error'
        ? `api-error ${result.error} (${result.status})`
        : timedOut
          ? 'timeout'
          : result.reason;
    const retryable =
      timedOut ||
      result.reason === 'empty-reply' ||
      (result.reason === 'api-error' && TRANSIENT.has(result.error));
    if (retry || !retryable || (await host.now()) + RETRY_DELAY_MS >= run.deadline)
      return { failure };
    run.retried.push(failure);
    await host.sleep(RETRY_DELAY_MS);
  }
}

// One round of checks at most: the reviewer decides with the facts it asked
// for, and answers review when they cannot be read or still leave it unsure.
export async function review(call: ReviewCase, host: ReviewHost): Promise<Verdict> {
  const run: Run = { deadline: (await host.now()) + REVIEW_TIMEOUT_MS, usage: [], retried: [] };
  const spent = () => ({
    usage: run.usage,
    ...(run.retried.length > 0 ? { retried: run.retried } : {}),
  });

  const first = await ask(host, call, run);
  if ('failure' in first)
    return { verdict: 'review', reason: 'no reply', isAnswered: false, ...first, ...spent() };
  if (first.verdict !== 'check') return { ...first, isAnswered: true, ...spent() };

  const checks = first.check;
  let facts: unknown;
  try {
    facts = await host.gather(checks);
  } catch (error) {
    return {
      verdict: 'review',
      reason: `facts unavailable (${String(error)}): ${first.reason}`,
      isAnswered: true,
      checks,
      ...spent(),
    };
  }

  const second = await ask(host, { ...call, facts }, run);
  if ('failure' in second)
    return {
      verdict: 'review',
      reason: `no reply to the facts: ${first.reason}`,
      isAnswered: false,
      ...second,
      checks,
      facts,
      ...spent(),
    };
  return {
    verdict: second.verdict === 'allow' ? 'allow' : 'review',
    reason: second.verdict === 'check' ? `still unsure: ${second.reason}` : second.reason,
    isAnswered: true,
    checks,
    facts,
    ...spent(),
  };
}

async function loopOf($: EngineInterface, agentId: string | undefined) {
  const rows = await (agentId === undefined
    ? $.session.messages()
    : $.session.messages({ agentId }));
  return Array.isArray(rows) ? rows : undefined;
}

// What the reviewer reads about a call before any check, and the ids of the
// earlier calls it reads, for the log.
export async function reviewCase(
  $: EngineInterface,
  tool: string,
  input: unknown,
  agentId: string | undefined,
): Promise<ReviewCase & { cwd: string; toolUseIds?: string[] }> {
  const [messages, rows, cwd] = await Promise.all([
    userMessages($),
    loopOf($, agentId),
    // Read inside the hook: a subagent's loop may run in a directory of its own.
    $.session.cwd(),
  ]);
  // A subagent's loop opens with the brief its parent gave it.
  const brief = agentId === undefined ? undefined : rows?.find((row) => row.role === 'user')?.text;
  const recent = rows === undefined ? undefined : recentCalls(rows);
  return { tool, input, messages, brief, toolCalls: recent?.calls, cwd, toolUseIds: recent?.ids };
}
