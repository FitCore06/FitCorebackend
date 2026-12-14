import { Role } from '../auth/auth.types.js';
import type { GymRosterEntry } from '../members/members-roster.js';
import type {
  AthraAiContext,
  AthraAiOwnerContext,
  AthraAiTrainerContext,
} from './athra-ai-context.types.js';
import { isMyAccountNameQuestion } from './member-ai-intent.js';
import {
  buildOwnerAccountAnswer,
  buildTrainerAccountAnswer,
  isGenericOwnerFallbackReply,
  isGenericTrainerFallbackReply,
  looksLikeOwnerAccountQuestion,
  looksLikeTrainerAccountQuestion,
} from './staff-account-context-reply.js';
import {
  memberAiFallbackReply,
  type MemberAiChatLink,
} from './member-ai-fallback.js';

function clip(text: string, max = 900): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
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

function ownerRosterNamesReply(
  ctx: AthraAiOwnerContext,
  q: string,
  history: ChatTurn[],
): MemberAiChatLink | null {
  if (!wantsMemberNames(q)) return null;
  if (!ctx.roster.length) {
    return {
      text: `No member accounts at ${ctx.gymName} yet. Add members from Members.`,
      href: '/members',
    };
  }
  const filter = rosterFilterFromContext(q, history);
  const rows = filterRoster(ctx.roster, filter);
  if (!rows.length) {
    const label =
      filter === 'expired'
        ? 'expired'
        : filter === 'paying'
          ? 'active/trial'
          : String(filter);
    return {
      text: `No members with ${label} status on the roster right now.`,
      href: '/members',
    };
  }
  const heading =
    filter === 'expired'
      ? `Expired members (${rows.length}):`
      : filter === 'paying'
        ? `Active/trial members (${rows.length}):`
        : filter === 'all'
          ? `All members (${rows.length}):`
          : `${filter} members (${rows.length}):`;
  return {
    text: clip(`${heading}\n${formatRosterLines(rows)}`),
    href: '/members',
  };
}

function trainerFallback(
  input: string,
  ctx: AthraAiTrainerContext | null,
): MemberAiChatLink {
  const q = input.trim().toLowerCase();
  const has = (...w: string[]) => w.some((x) => q.includes(x));
  if (!ctx) {
    return {
      text: 'Open Clients to see your roster, or Schedule for sessions.',
      href: '/m/clients',
    };
  }
  if (
    has('client', 'member', 'assigned', 'roster', 'kitne', 'how many') &&
    (has('how many', 'list', 'name', 'who', 'kaun', 'kitne') || q.includes('?'))
  ) {
    if (!ctx.clients.length) {
      return {
        text: `You have no active client assignments at ${ctx.gymName} yet. Ask the owner to assign members.`,
        href: '/m/clients',
      };
    }
    const list = ctx.clients
      .slice(0, 15)
      .map((c) => `• ${c.name}`)
      .join('\n');
    return {
      text: clip(
        `You have ${ctx.clients.length} assigned member(s) at ${ctx.gymName}:\n${list}`,
      ),
      href: '/m/clients',
    };
  }
  if (has('schedule', 'session', 'booking', 'calendar')) {
    return {
      text: 'Your schedule and bookings are under Schedule. Message members from Trainer chat.',
      href: '/m/schedule',
    };
  }
  if (has('plan', 'workout', 'diet', 'template')) {
    return {
      text: 'Build and assign plans under Plans. Pick a client, then assign workout or diet templates.',
      href: '/m/trainer-plans',
    };
  }
  if (has('message', 'chat', 'dm')) {
    return {
      text: 'Trainer chat threads are under Messages — one per assigned member.',
      href: '/m/messages',
    };
  }

  const trainerAccount = buildTrainerAccountAnswer(input, ctx);
  if (trainerAccount) return trainerAccount;

  return {
    text: clip(
      `${ctx.trainerName}, ask about your client list, schedule, plans, or messaging. ` +
        `Right now you have ${ctx.clients.length} assigned member(s).`,
    ),
    href: '/m/clients',
  };
}

function ownerFallback(
  input: string,
  ctx: AthraAiOwnerContext | null,
  history: ChatTurn[] = [],
): MemberAiChatLink {
  const q = input.trim().toLowerCase();
  const has = (...w: string[]) => w.some((x) => q.includes(x));
  if (!ctx) {
    return { text: 'Open Dashboard for live gym stats.', href: '/dashboard' };
  }

  const nameReply = ownerRosterNamesReply(ctx, q, history);
  if (nameReply) return nameReply;

  if (has('pending', 'payment', 'outstanding', 'dues', 'upi')) {
    const detail =
      ctx.pendingPayments.length && wantsMemberNames(q)
        ? `\n${ctx.pendingPayments
            .map((p) => `• ${p.memberName}: ₹${p.amountInr}`)
            .join('\n')}`
        : ctx.pendingPayments.length &&
            has('who', 'name', 'kaun', 'list', 'which')
          ? `\n${ctx.pendingPayments
              .map((p) => `• ${p.memberName}: ₹${p.amountInr}`)
              .join('\n')}`
          : '';
    return {
      text: clip(
        `Pending payments: ${ctx.pendingPaymentsCount} totalling ₹${ctx.outstandingInr}.${detail} Review under Payments.`,
      ),
      href: '/payments',
    };
  }
  if (has('revenue', 'mtd', 'income', 'earning')) {
    return {
      text: `Revenue this month (paid): ₹${ctx.revenueMtdInr}. Full breakdown on Dashboard and Finance.`,
      href: '/dashboard',
    };
  }
  if (has('check-in', 'check in', 'attendance', 'floor')) {
    const who =
      ctx.checkInsTodayNames.length &&
      (has('who', 'name', 'kaun', 'list', 'which') || wantsMemberNames(q))
        ? `\n${ctx.checkInsTodayNames.map((n) => `• ${n}`).join('\n')}`
        : ctx.checkInsTodayNames.length
          ? ` Names: ${ctx.checkInsTodayNames.join(', ')}.`
          : '';
    return {
      text: clip(
        `Check-ins today at ${ctx.gymName}: ${ctx.checkInsToday}.${who} Live view under Attendance.`,
      ),
      href: '/attendance',
    };
  }
  const askingExpired =
    has('expired', 'expire', 'khatam', 'khatm') ||
    (has('expir') && has('plan', 'membership', 'member'));
  const askingExpiringSoon =
    has('expiring', 'expire soon', 'next 7', '7 day', 'seven day', 'renewal');
  if (
    askingExpired &&
    !askingExpiringSoon &&
    (has('how many', 'count', 'kitne') || q.includes('?'))
  ) {
    const expiredRows = filterRoster(ctx.roster, 'expired');
    const names =
      expiredRows.length && expiredRows.length <= 20
        ? `\n${formatRosterLines(expiredRows)}`
        : '';
    return {
      text: clip(
        `Members with expired plan: ${ctx.membersExpired} of ${ctx.totalMembers} ` +
          `(active: ${ctx.membersActive}, trial: ${ctx.membersTrial}).${names}`,
      ),
      href: '/members',
    };
  }
  if (
    askingExpiringSoon &&
    (has('how many', 'count', 'member', 'membership') || q.includes('?'))
  ) {
    return {
      text: `Memberships expiring in the next 7 days: ${ctx.expiringMemberships7d}. Renew from Members or Memberships.`,
      href: '/members',
    };
  }
  if (
    has('active') &&
    has('member') &&
    !askingExpired &&
    (has('how many', 'count', 'kitne') || q.includes('?'))
  ) {
    const paying = ctx.membersActive + ctx.membersTrial;
    return {
      text:
        `Active on roster: ${paying} ` +
        `(${ctx.membersActive} active, ${ctx.membersTrial} trial) of ${ctx.totalMembers} members.`,
      href: '/members',
    };
  }
  if (
    has('member', 'roster', 'unassigned') &&
    (has('how many', 'count', 'kitne') || q.includes('?')) &&
    !askingExpired
  ) {
    return {
      text:
        `${ctx.totalMembers} member accounts — ` +
        `active ${ctx.membersActive}, trial ${ctx.membersTrial}, expired ${ctx.membersExpired}, ` +
        `unassigned ${ctx.membersUnassigned}. Expiring in 7 days: ${ctx.expiringMemberships7d}.`,
      href: '/members',
    };
  }
  if (has('trainer', 'assign')) {
    return {
      text: 'Assign trainers to members under Trainers or each member profile. Clients see the trainer in their app.',
      href: '/trainers',
    };
  }
  if (has('dashboard', 'summary', 'overview')) {
    return {
      text: clip(
        `${ctx.gymName} snapshot: ${ctx.totalMembers} members ` +
          `(${ctx.membersActive} active, ${ctx.membersExpired} expired), ` +
          `${ctx.checkInsToday} check-ins today, ` +
          `${ctx.pendingPaymentsCount} pending payments (₹${ctx.outstandingInr}), ` +
          `₹${ctx.revenueMtdInr} revenue MTD, ${ctx.expiringMemberships7d} expiring in 7 days.`,
      ),
      href: '/dashboard',
    };
  }

  const ownerAccount = buildOwnerAccountAnswer(input, ctx, history);
  if (ownerAccount) return ownerAccount;

  return {
    text: clip(
      `Ask about members, payments, check-ins, expired plans, or expiring soon. ` +
        `Snapshot: ${ctx.membersExpired} expired, ${ctx.membersActive} active, ` +
        `${ctx.pendingPaymentsCount} pending payments.`,
    ),
    href: '/dashboard',
  };
}

export function staffPreferFallbackBeforeLlm(
  ctx: AthraAiContext,
  link: MemberAiChatLink,
  message = '',
): boolean {
  const q = message.trim().toLowerCase();
  if (ctx.role === Role.GYM_ADMIN) {
    if (isGenericOwnerFallbackReply(link)) return false;
    if (q && looksLikeOwnerAccountQuestion(q)) return true;
    return true;
  }
  if (ctx.role === Role.TRAINER) {
    if (isGenericTrainerFallbackReply(link)) return false;
    if (q && looksLikeTrainerAccountQuestion(q)) return true;
    return true;
  }
  return false;
}

function signedInUserNameReply(ctx: AthraAiContext): MemberAiChatLink {
  const gym =
    ctx.owner?.gymName ??
    ctx.trainer?.gymName ??
    ctx.member?.gymName ??
    'your gym';
  const href =
    ctx.role === Role.GYM_ADMIN ? '/dashboard' : '/m/profile';
  return {
    text: clip(`You’re signed in as ${ctx.userName} at ${gym}.`),
    href,
  };
}

export function athraAiFallbackReply(
  input: string,
  ctx: AthraAiContext | null,
  history: ChatTurn[] = [],
): MemberAiChatLink {
  const q = input.trim().toLowerCase();
  if (ctx && q && isMyAccountNameQuestion(q)) {
    if (ctx.role === Role.MEMBER && ctx.member) {
      return memberAiFallbackReply(input, ctx.member);
    }
    return signedInUserNameReply(ctx);
  }
  if (!ctx) return memberAiFallbackReply(input, null);
  if (ctx.role === Role.MEMBER) {
    return memberAiFallbackReply(input, ctx.member);
  }
  if (ctx.role === Role.TRAINER) {
    return trainerFallback(input, ctx.trainer);
  }
  return ownerFallback(input, ctx.owner, history);
}