/**
 * Natural-sounding warmup content. Real warmup emails must NOT all share one
 * template — identical repeated content across many sends is itself a spam
 * signal, and defeats the point. We vary subject, opener, body, and closer
 * independently and combine them, which gives hundreds of distinct
 * combinations from a short list.
 */

const SUBJECTS = [
  "quick question",
  "following up",
  "thoughts on this?",
  "re: yesterday",
  "catching up",
  "one more thing",
  "circling back",
  "quick update",
];

const OPENERS = [
  "Hope your week is going well.",
  "Been meaning to send this over.",
  "Quick one for you —",
  "Saw this and thought of you.",
  "Hey, hope things are good on your end.",
];

const BODIES = [
  "Just wanted to check in and see how things are progressing on your side. Let me know if anything's blocking you.",
  "I put together some notes on this — happy to walk through them whenever you have ten minutes.",
  "Nothing urgent, just wanted to keep the thread moving. Let me know your thoughts whenever you get a chance.",
  "Thinking this might be worth revisiting next week. Curious what you think.",
  "Wanted to flag this before it slips — let me know if you've had a chance to look.",
];

const CLOSERS = [
  "Talk soon,",
  "Thanks,",
  "Best,",
  "Appreciate it,",
  "Catch up soon,",
];

function pick<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export interface ComposedWarmupEmail {
  subject: string;
  bodyText: string;
  bodyHtml: string;
}

export function composeWarmupEmail(fromName: string): ComposedWarmupEmail {
  const subject = pick(SUBJECTS);
  const opener = pick(OPENERS);
  const body = pick(BODIES);
  const closer = pick(CLOSERS);
  const bodyText = `${opener}\n\n${body}\n\n${closer}\n${fromName}`;
  const bodyHtml = `<p>${opener}</p><p>${body}</p><p>${closer}<br/>${fromName}</p>`;
  return { subject, bodyText, bodyHtml };
}

export function composeWarmupReply(fromName: string): ComposedWarmupEmail {
  const replies = [
    "Thanks for this — looks good, I'll take a look properly later today.",
    "Got it, appreciate the update.",
    "Makes sense to me, let's go with that.",
    "Good catch, I'll follow up on my end.",
  ];
  const body = pick(replies);
  return {
    subject: "", // reply() fills in Re: subject from the original
    bodyText: `${body}\n\n${pick(CLOSERS)}\n${fromName}`,
    bodyHtml: `<p>${body}</p><p>${pick(CLOSERS)}<br/>${fromName}</p>`,
  };
}
