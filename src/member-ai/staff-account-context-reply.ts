import type { GymRosterEntry } from '../members/members-roster.js';
import type {
  AthraAiOwnerContext,
  AthraAiTrainerContext,
} from './athra-ai-context.types.js';
import type { MemberAiChatLink } from './member-ai-fallback.js';
import { isMyAccountNameQuestion } from './member-ai-intent.js';

const MAX = 900;

function clip(text: string): string {
  const t = text.trim();
  if (t.length <= MAX) return t;
  return `${t.slice(0, MAX - 1)}…`;
}

type ChatTurn = { role: 'user' | 'assistant'; text: string };

function formatRosterLines(entries: GymRosterEntry[]): string {
  return entries
    .map(
      (m) =>
        `• ${m.name} — ${m.status}, plan ${m.plan}` +
        (m.trainerName ? `, trainer ${m.trainerName}` : ''),
    )
    .join('\n');
}

function rosterFilterFromContext(
  q: string,
  history: ChatTurn[],
): GymRosterEntry['status'] | 'paying' | 'all' {
  const has = (...w: string[]) => w.some((x) => q.includes(x));
  const recentUsers = history
    .filter((t) => t.role === 'user')
    .slice(-3)
    .map((t) => t.text.toLowerCase());
  const blob = [q, ...recentUsers].join(' ');
  const hasB = (...w: string[]) => w.some((x) => blob.includes(x));

  if (hasB('expired', 'expire', 'khatam', 'khatm')) return 'expired';
  if (has('unassigned')) return 'unassigned';
  if (has('frozen')) return 'frozen';
  if (has('trial')) return 'trial';
  if ((has('active') || hasB('active')) && !hasB('expired', 'expire')) {
    return 'paying';
  }
  return 'all';
}

function filterRoster(
  roster: GymRosterEntry[],
  filter: GymRosterEntry['status'] | 'paying' | 'all',
): GymRosterEntry[] {
  if (filter === 'all') return roster;
  if (filter === 'paying') {
    return roster.filter((m) => m.status === 'active' || m.status === 'trial');
  }
  return roster.filter((m) => m.status === filter);
}

function wantsMemberNames(q: string): boolean {
  const has = (...w: string[]) => w.some((x) => q.includes(x));
  return (
    has(
      'name',
      'names',
      'naam',
      'list',
      'who are',
      'who is',
      'kaun',
      'batado',
      'batao',
      'bata do',
      'tell me',
      'tell the',
      'their name',
      'their names',
      'them',
    ) &&
    (has('member', 'members', 'expired', 'active', 'roster', 'plan', 'their', 'them') ||
      q.includes('name of'))
  );
}

const ASKS =
  /\b(what|which|how many|how much|kitna|kitne|kya|kaun|who|when|kab|tell|batao|batado|show|list|count|summary|overview|status|haal|dedo|bata)\b/;

/** Owner gym / roster / money / floor — varied phrasing. */
export function looksLikeOwnerAccountQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s || isMyAccountNameQuestion(s)) return false;

  const gymBiz =
    /\b(member|members|roster|payment|payments|pending|dues|upi|revenue|income|earning|check-in|check in|attendance|floor|expired|expir|trial|active|trainer|assign|gym|dashboard|membership|renew|outstanding|business)\b/.test(
      s,
    );
  const myGym =
    /\b(my gym|mera gym|our gym|hamara gym|my business|mera business|my club)\b/.test(
      s,
    );

  if (myGym) return true;
  if (ASKS.test(s) && gymBiz) return true;
  if (gymBiz && (s.includes('?') || /\b(kitne|kitna|how many)\b/.test(s))) {
    return true;
  }
  return false;
}

/** Trainer clients / schedule / plans — varied phrasing. */
export function looksLikeTrainerAccountQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s || isMyAccountNameQuestion(s)) return false;

  const trainerBiz =
    /\b(client|clients|member|members|assigned|roster|schedule|session|booking|calendar|plan|plans|workout|diet|template|message|messages|chat|inbox|gym)\b/.test(
      s,
    );
  const mine =
    /\b(my|mera|meri|mine|assigned to me|mere|mer)\b/.test(s) ||
    /\bwho am i\b/.test(s);

  if (mine && trainerBiz) return true;
  if (ASKS.test(s) && trainerBiz) return true;
  if (
    trainerBiz &&
    (s.includes('?') || /\b(kitne|kitna|how many|list|kaun)\b/.test(s))
  ) {
    return true;
  }
  return false;
}

export function isGenericOwnerFallbackReply(link: MemberAiChatLink): boolean {
  return link.text.trim().startsWith('Ask about members, payments');
}

export function isGenericTrainerFallbackReply(link: MemberAiChatLink): boolean {
  return link.text.includes('ask about your client list');
}

function ownerSnapshot(ctx: AthraAiOwnerContext): MemberAiChatLink {
  return {
    text: clip(
      `${ctx.gymName}: ${ctx.totalMembers} member accounts — ` +
        `${ctx.membersActive} active, ${ctx.membersTrial} trial, ${ctx.membersExpired} expired. ` +
        `Check-ins today: ${ctx.checkInsToday}. ` +
        `Pending: ${ctx.pendingPaymentsCount} (₹${ctx.outstandingInr}). ` +
        `Revenue MTD: ₹${ctx.revenueMtdInr}. ` +
        `Expiring in 7 days: ${ctx.expiringMemberships7d}.`,
    ),
    href: '/dashboard',
  };
}

export function buildOwnerAccountAnswer(
  input: string,
  ctx: AthraAiOwnerContext,
  history: ChatTurn[] = [],
): MemberAiChatLink | null {
  const q = input.trim().toLowerCase();
  if (!looksLikeOwnerAccountQuestion(q)) return null;

  if (wantsMemberNames(q) && ctx.roster.length) {
    const filter = rosterFilterFromContext(q, history);
    const rows = filterRoster(ctx.roster, filter);
    if (rows.length) {
      const heading =
        filter === 'expired'
          ? `Expired members (${rows.length}):`
          : filter === 'paying'
            ? `Active/trial members (${rows.length}):`
            : `Members (${rows.length}):`;
      return {
        text: clip(`${heading}\n${formatRosterLines(rows)}`),
        href: '/members',
      };
    }
  }

  const lines: string[] = [];
  const has = (...w: string[]) => w.some((x) => q.includes(x));

  if (has('payment', 'pending', 'dues', 'upi', 'outstanding')) {
    lines.push(
      `Pending payments: ${ctx.pendingPaymentsCount}, ₹${ctx.outstandingInr} outstanding.`,
    );
    if (
      ctx.pendingPayments.length &&
      (has('who', 'name', 'kaun', 'list') || wantsMemberNames(q))
    ) {
      lines.push(
        ctx.pendingPayments
          .slice(0, 15)
          .map((p) => `• ${p.memberName}: ₹${p.amountInr}`)
          .join('\n'),
      );
    }
  }
  if (has('revenue', 'mtd', 'income', 'earning')) {
    lines.push(`Revenue this month (paid): ₹${ctx.revenueMtdInr}.`);
  }
  if (has('check-in', 'check in', 'attendance', 'floor', 'aaye', 'aaya')) {
    let line = `Check-ins today at ${ctx.gymName}: ${ctx.checkInsToday}.`;
    if (
      ctx.checkInsTodayNames.length &&
      (has('who', 'name', 'kaun', 'list') || wantsMemberNames(q))
    ) {
      line += `\n${ctx.checkInsTodayNames.map((n) => `• ${n}`).join('\n')}`;
    } else if (ctx.checkInsTodayNames.length) {
      line += ` ${ctx.checkInsTodayNames.join(', ')}.`;
    }
    lines.push(line);
  }

  const askingExpired =
    has('expired', 'expire', 'khatam', 'khatm') ||
    (has('expir') && has('member', 'membership', 'plan'));
  if (askingExpired && !has('expiring', '7 day', 'seven day')) {
    const expiredRows = filterRoster(ctx.roster, 'expired');
    lines.push(
      `Expired memberships: ${ctx.membersExpired} of ${ctx.totalMembers}.`,
    );
    if (expiredRows.length && expiredRows.length <= 20) {
      lines.push(formatRosterLines(expiredRows));
    }
  }
  if (has('expiring', 'expire soon', '7 day', 'seven day', 'renewal')) {
    lines.push(`Expiring in 7 days: ${ctx.expiringMemberships7d}.`);
  }
  if (
    has('active', 'member') &&
    !askingExpired &&
    (has('how many', 'count', 'kitne') || ASKS.test(q))
  ) {
    lines.push(
      `Active/trial on roster: ${ctx.membersActive + ctx.membersTrial} ` +
        `(${ctx.membersActive} active, ${ctx.membersTrial} trial).`,
    );
  }
  if (
    (has('member', 'roster', 'unassigned') || has('total', 'kitne member')) &&
    !askingExpired
  ) {
    lines.push(
      `${ctx.totalMembers} accounts — active ${ctx.membersActive}, trial ${ctx.membersTrial}, ` +
        `expired ${ctx.membersExpired}, unassigned ${ctx.membersUnassigned}.`,
    );
  }
  if (has('trainer', 'assign')) {
    lines.push('Assign trainers under Trainers or each member profile.');
  }
  if (has('dashboard', 'summary', 'overview', 'haal', 'snapshot')) {
    return ownerSnapshot(ctx);
  }

  if (!lines.length) return ownerSnapshot(ctx);

  const href = has('payment', 'dues', 'upi')
    ? '/payments'
    : has('check-in', 'attendance', 'floor')
      ? '/attendance'
      : '/members';

  return { text: clip(lines.join('\n')), href };
}

function trainerSnapshot(ctx: AthraAiTrainerContext): MemberAiChatLink {
  const list = ctx.clients
    .slice(0, 12)
    .map((c) => `• ${c.name}`)
    .join('\n');
  const clientsBlock = ctx.clients.length
    ? `\nAssigned (${ctx.clients.length}):\n${list}`
    : '\nNo clients assigned yet.';
  return {
    text: clip(
      `${ctx.trainerName} at ${ctx.gymName}.${clientsBlock}`,
    ),
    href: '/m/clients',
  };
}

export function buildTrainerAccountAnswer(
  input: string,
  ctx: AthraAiTrainerContext,
): MemberAiChatLink | null {
  const q = input.trim().toLowerCase();
  if (!looksLikeTrainerAccountQuestion(q)) return null;

  const has = (...w: string[]) => w.some((x) => q.includes(x));
  const lines: string[] = [];

  if (
    has('client', 'member', 'assigned', 'roster') ||
    has('kitne', 'how many', 'list', 'kaun', 'name', 'who')
  ) {
    if (!ctx.clients.length) {
      return {
        text: `No assigned members at ${ctx.gymName} yet. Ask the owner to assign clients.`,
        href: '/m/clients',
      };
    }
    const list = ctx.clients
      .slice(0, 15)
      .map((c) => `• ${c.name}`)
      .join('\n');
    lines.push(
      `You have ${ctx.clients.length} assigned member(s) at ${ctx.gymName}:\n${list}`,
    );
  }
  if (has('schedule', 'session', 'booking', 'calendar')) {
    lines.push('Schedule and bookings: open Schedule in the app.');
  }
  if (has('plan', 'workout', 'diet', 'template')) {
    lines.push('Assign workout/diet templates under Plans per client.');
  }
  if (has('message', 'chat', 'dm', 'inbox')) {
    lines.push('Member DMs: Messages — one thread per assigned client.');
  }
  if (/\bgym\b/.test(q) && /\b(which|kaha|kaunsa|my|mera)\b/.test(q)) {
    lines.push(`Your gym: ${ctx.gymName}.`);
  }

  if (!lines.length) return trainerSnapshot(ctx);

  const href = has('schedule', 'session')
    ? '/m/schedule'
    : has('plan', 'workout', 'diet')
      ? '/m/trainer-plans'
      : has('message', 'chat')
        ? '/m/messages'
        : '/m/clients';

  return { text: clip(lines.join('\n')), href };
}