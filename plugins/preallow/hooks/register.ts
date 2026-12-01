import type { Register, ToolJudgeResult } from 'claude-code';

import { reviewCase, reviewPrompt } from './review.ts';
import { reviewCall, type ReviewSettings } from './stages.ts';
import { loggedInput, record } from './log.ts';
import { rerunWarning, screen, WITHHELD } from './screen.ts';
import { ANSWER_PREFIX, remember } from './messages.ts';

const REVIEW_MODEL = 'haiku';
const REVIEW_EFFORT = 'high';
const ESCALATION_MODEL = 'opus';
const ESCALATION_EFFORT = 'medium';

// Tools whose verdict the engine keeps whatever a hook answers: it ignores a
// hook's allow of a subagent's handback, which only the classifier may allow.
const RESERVED_TOOLS = new Set(['SubagentHandback']);

// The fields of a verdict that name a decider other than the classifier:
// another plugin's hook. Every field but the decision and its reason is
// listed, so `bun run typecheck:core` fails on a field the engine adds until
// it is marked here; a field marked false is read as information and leaves
// the verdict to auto review.
const OWNS_VERDICT = {
  plugin: true,
} satisfies Record<Exclude<keyof ToolJudgeResult, 'decision' | 'reason'>, boolean>;

// How the engine reports rejecting a hook's allow of a tool only the
// classifier may allow.
const ENGINE_REJECTION = 'Only the auto-mode classifier can allow';

export const register: Register = (on, options) => {
  // The settings go to the model client as the user wrote them; a value it
  // refuses fails that stage's review call, which does not allow the call.
  // An emptied field counts as unset. The default models are a pair: someone
  // who picks the review model is not given a second review they did not pick.
  const setting = (key: string) => (options[key] as string | undefined) || undefined;
  const model = setting('model');
  const escalationModel =
    setting('escalation_model') ?? (model === undefined ? ESCALATION_MODEL : undefined);
  const settings: ReviewSettings = {
    model: model ?? REVIEW_MODEL,
    effort: setting('effort') ?? REVIEW_EFFORT,
    escalation:
      escalationModel === undefined
        ? undefined
        : { model: escalationModel, effort: setting('escalation_effort') ?? ESCALATION_EFFORT },
  };
  // Calls the reviewer allowed, by tool_use_id, so their output is scanned
  // before the model reads it; calls the reviewer leaves to the classifier when
  // they run again, after their output was redacted or withheld or the engine
  // rejected the plugin's allow; and the digests of the reviewer's first prompt
  // for each call it left the classifier's denial or ask on.
  const allowedCalls = new Map<string, string>();
  const classifierCalls = new Set<string>();
  const deniedCalls = new Set<string>();

  // Only what the user typed authorizes: not a task notification, another
  // session's message, a channel relay, or a prompt dropped beneath.
  on('prompt.submit', async ($, e, next) => {
    const result = await next(e);
    if (
      (e.origin.kind === 'composer' || e.origin.kind === 'bridge') &&
      e.isMeta !== true &&
      result.drop === undefined
    ) {
      await remember($, e.text);
    }
    return result;
  });

  // The engine raises this only where auto mode is about to ask its
  // classifier, and auto review runs only on what the classifier did not allow.
  on('tool.judge', async ($, e, next) => {
    const started = Date.now();
    const verdict = await next(e);
    const classifier = {
      decision: verdict.decision,
      reason: verdict.reason,
      ms: Date.now() - started,
    };

    // Every call the plugin is shown ends in one line, with the same fields
    // whichever way it went, and leaves by `leave` or with an allow.
    const id = e.tool_use_id;
    const log = (event: string, details: Record<string, unknown> = {}) =>
      record($, {
        event,
        tool_use_id: id,
        agentId: e.agentId,
        tool: e.tool,
        input: loggedInput(e.input),
        classifier,
        ...details,
      });
    const leave = (event: string, details: Record<string, unknown> = {}) => {
      log(event, details);
      return verdict;
    };

    const ownedBy = (Object.keys(OWNS_VERDICT) as Array<keyof typeof OWNS_VERDICT>).find(
      (field) => OWNS_VERDICT[field] && verdict[field] !== undefined,
    );
    if (ownedBy !== undefined) return leave('owned', { ownedBy, [ownedBy]: verdict[ownedBy] });
    if (verdict.decision === 'allow') return leave('classified');

    // A session whose asks a host answers, and a tool an organization caps,
    // keep their own approval: auto review stands in for neither.
    if (e.approver === 'host') return leave('owned', { ownedBy: 'approver', approver: e.approver });
    if (e.ceiling !== undefined) return leave('owned', { ownedBy: 'ceiling', ceiling: e.ceiling });
    if (RESERVED_TOOLS.has(e.tool)) return leave('reserved');

    // A hook allow approves the command, not its network grants.
    const domains = (e.input as { allowed_domains?: unknown }).allowed_domains;
    if (
      ['Bash', 'PowerShell', 'Monitor'].includes(e.tool) &&
      Array.isArray(domains) &&
      domains.length > 0
    )
      return leave('network');

    // A call run in the background returns before its output arrives, and the
    // plugin cannot scan what reaches the model later.
    if ((e.input as { run_in_background?: unknown }).run_in_background === true)
      return leave('background');

    const key = `${e.tool} ${JSON.stringify(e.input)}`;
    if (classifierCalls.has(key)) return leave('rerun');
    const { toolUseIds, ...call } = await reviewCase($, e.tool, e.input, e.agentId);
    // The reviewer's first prompt holds the call with the user's words, so a
    // call the reviewer did not allow comes back the same until the user speaks
    // again; reviewed again, it could be allowed where nothing lifted the
    // classifier's verdict. The agent's earlier calls are left out: any call
    // it makes in between changes them, which would let it get the same call
    // reviewed again. Kept as a digest: a prompt can run to a few hundred
    // kilobytes.
    const hash = await crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(
        reviewPrompt({ ...call, toolCalls: undefined })
          .map(({ text }) => text)
          .join(''),
      ),
    );
    const promptDigest = btoa(String.fromCharCode(...new Uint8Array(hash)));
    if (deniedCalls.has(promptDigest)) return leave('repeated');
    const reviewed = await reviewCall($, settings, call);
    const details = {
      messages: { kept: call.messages.turns.length, leftOut: call.messages.leftOut },
      toolUseIds,
      ...reviewed,
    };
    const final = reviewed.escalation ?? reviewed;
    if (final.verdict !== 'allow') {
      deniedCalls.add(promptDigest);
      return leave('reviewed', details);
    }

    log('reviewed', details);
    allowedCalls.set(id, key);
    return { decision: 'allow', reason: `preallow: ${final.reason}` };
  });

  // The person's answer to the agent's question is kept with their words, as
  // the engine gives it: answers keyed by question, several chosen labels
  // joined by commas that a label may also hold, so the reviewer reads them
  // against the questions the person was shown, which a hook may have
  // rewritten. A dialog that resolved while the person was away holds no
  // answer of theirs.
  on('tool.call', { tool: 'AskUserQuestion' }, async ($, e, next) => {
    const result = await next(e);
    if (result.result === undefined || result.isError === true) return result;
    const { answers, annotations, response, questions, afkTimeoutMs } = result.result;
    if (afkTimeoutMs === undefined)
      await remember(
        $,
        `${ANSWER_PREFIX}${JSON.stringify({ answers, annotations, response, questions })}`,
      );
    return result;
  });

  // A call the plugin allowed has each credential-shaped value in its output
  // redacted, or the output withheld, since it runs over the classifier's
  // verdict; run again, it is left to the classifier.
  on('tool.call', async ($, e, next) => {
    const result = await next(e);
    const id = e.tool_use_id;
    const key = allowedCalls.get(id);
    if (key === undefined) return result;
    if (result.isError === true && result.text?.startsWith(ENGINE_REJECTION) === true) {
      allowedCalls.delete(id);
      classifierCalls.add(key);
      record($, { event: 'rejected', tool_use_id: id, reason: result.text.slice(0, 300) });
      return result;
    }

    // Still listed while the scan runs, so `.catch` withholds the output if
    // the scan fails or runs out of time.
    const screened = await screen($, result);
    if (screened === undefined) {
      allowedCalls.delete(id);
      return result;
    }
    classifierCalls.add(key);
    if ('redacted' in screened) {
      record($, {
        event: 'redacted',
        tool_use_id: id,
        kinds: screened.kinds,
        inSavedOutput: screened.inSavedOutput,
      });
      // A redacted result stays listed: the engine skips a hook whose answer
      // it refuses and lets the unredacted result stand, unless `.catch`
      // withholds it.
      return screened.redacted;
    }
    allowedCalls.delete(id);
    record($, {
      event: 'withheld',
      tool_use_id: id,
      reason: screened.withheld,
      error: screened.error?.slice(0, 300),
    });
    // After a call that answered without error the engine already tells the
    // model that it ran and a plugin withheld its result.
    const prefix = result.isError === true ? WITHHELD : 'preallow:';
    return { deny: `${prefix} ${screened.withheld}. ${rerunWarning(result.result)}` };
  }).catch(async ($, e, next) => {
    // The tool has run: a scan that failed or ran out of time, or a redacted
    // result the engine refused, must not show the output it was scanning.
    const key = allowedCalls.get(e.tool_use_id);
    if (key === undefined || !next.called) return next(e);
    allowedCalls.delete(e.tool_use_id);
    classifierCalls.add(key);
    record($, {
      event: 'withheld',
      tool_use_id: e.tool_use_id,
      reason: 'scanning or redacting it failed',
      error: `${next.error.kind}: ${next.error.message ?? ''}`.slice(0, 300),
    });
    // In a catch handler, next replays the settled result without running the tool again.
    const warning = rerunWarning((await next(e)).result);
    return { deny: `${WITHHELD} scanning or redacting it failed. ${warning}` };
  });
};
