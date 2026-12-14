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

export type ChatTurn = { role: 'user' | 'assistant'; text: string };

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

function hasTrainerTerm(q: string): boolean {
  return /\btrain+e*r+s?\b|\btrainner+s?\b|\bcoach(?:es)?\b|\bstaff\b/.test(q);
}

function asksTrainerHowToAssign(q: string): boolean {
  return (
    /\bassign\b/.test(q) &&
    /\b(how|kaise|where|kaha|kidhar)\b/.test(q) &&
    !/\b(how many|kitne|kitna|count|list|who|kaun|names?)\b/.test(q)
  );
}

export function normalizeSectionSlug(section?: string): string {
  if (!section) return '';
  const path = section.trim().split('?')[0]?.toLowerCase() ?? '';
  return path.replace(/\/+$/, '');
}

const ASKS =
  /\b(what|which|how many|how much|kitna|kitne|kya|kaun|who|when|kab|tell|batao|batado|show|list|count|summary|overview|status|haal|dedo|bata|details?|dikhao)\b/;

/** Owner gym / roster / money / floor / operations — varied phrasing. */
export function looksLikeOwnerAccountQuestion(q: string): boolean {
  const s = q.trim().toLowerCase();
  if (!s || isMyAccountNameQuestion(s)) return false;

  const gymBiz =
    /\b(member|members|roster|payment|payments|pending|dues|upi|revenue|income|earning|check-in|check in|attendance|floor|expired|expir|trial|active|assign|gym|dashboard|membership|renew|outstanding|business|issue|issues|complaint|complaints|problem|shikayat|ticket|equipment|machine|treadmill|service|crm|lead|leads|enquiry|inquiry|booking|bookings|session|feedback|rating|review|reviews|expense|expenses|kharcha|payroll|salary|supplement|supplements|finance|branch|branches|leave)\b/.test(
      s,
    ) || hasTrainerTerm(s);
  const myGym =
    /\b(my gym|mera gym|mere gym|our gym|hamara gym|my business|mera business|my club)\b/.test(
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
    /\b(client|clients|member|members|assigned|roster|schedule|session|booking|bookings|calendar|plan|plans|workout|diet|template|message|messages|chat|inbox|gym|leave|feedback|rating|review)\b/.test(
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

export function isOwnerSnapshotReply(
  link: MemberAiChatLink,
  gymName?: string,
): boolean {
  const t = link.text.trim();
  if (gymName && t.startsWith(`${gymName}:`) && t.includes('member accounts —')) {
    return true;
  }
  return /\bmember accounts —\b/.test(t) && /\bRevenue MTD:\b/.test(t);
}

export function isGenericTrainerFallbackReply(link: MemberAiChatLink): boolean {
  return link.text.includes('ask about your client list');
}

export function ownerSnapshot(ctx: AthraAiOwnerContext): MemberAiChatLink {
  const trainerCount = ctx.trainers?.length;
  const trainerPart =
    trainerCount !== undefined ? ` Trainers: ${trainerCount}.` : '';
  const issuesPart =
    ctx.openIssuesCount !== undefined && ctx.openIssuesCount > 0
      ? ` Open issues: ${ctx.openIssuesCount}.`
      : '';
  return {
    text: clip(
      `${ctx.gymName}: ${ctx.totalMembers} member accounts — ` +
        `${ctx.membersActive} active, ${ctx.membersTrial} trial, ${ctx.membersExpired} expired.` +
        `${trainerPart} Check-ins today: ${ctx.checkInsToday}. ` +
        `Pending: ${ctx.pendingPaymentsCount} (₹${ctx.outstandingInr}). ` +
        `Revenue MTD: ₹${ctx.revenueMtdInr}. ` +
        `Expiring in 7 days: ${ctx.expiringMemberships7d}.${issuesPart}`,
    ),
    href: '/dashboard',
  };
}

function ownerTrainersReply(ctx: AthraAiOwnerContext): MemberAiChatLink {
  const trainers = ctx.trainers ?? [];
  if (!trainers.length) {
    return {
      text: `No trainers added at ${ctx.gymName} yet. Add trainers from Trainers.`,
      href: '/trainers',
    };
  }
  const lines = trainers
    .slice(0, 15)
    .map(
      (t) =>
        `• ${t.name} — ${t.specialty}, ${t.floorStatus}, ${t.clientsCount} client(s)`,
    )
    .join('\n');
  const leaveNote =
    (ctx.pendingTrainerLeavesCount ?? 0) > 0
      ? `\nPending leave requests: ${ctx.pendingTrainerLeavesCount}.`
      : '';
  return {
    text: clip(
      `${ctx.gymName} has ${trainers.length} trainer(s):\n${lines}${leaveNote}`,
    ),
    href: '/trainers',
  };
}

function ownerIssuesReply(ctx: AthraAiOwnerContext): MemberAiChatLink {
  const issues = ctx.issues ?? [];
  const openCount = ctx.openIssuesCount ?? 0;
  if (!issues.length) {
    return {
      text: `No member issues reported at ${ctx.gymName} right now (open: ${openCount}).`,
      href: '/member-issues',
    };
  }
  const lines = issues
    .slice(0, 12)
    .map(
      (i) =>
        `• [${i.status}] ${i.memberName}: ${i.subject} (${i.category}${i.equipmentName ? ` — ${i.equipmentName}` : ''})`,
    )
    .join('\n');
  return {
    text: clip(
      `Member issues at ${ctx.gymName}: ${openCount} open (${issues.length} recent):\n${lines}`,
    ),
    href: '/member-issues',
  };
}

function ownerEquipmentReply(ctx: AthraAiOwnerContext): MemberAiChatLink {
  const equipment = ctx.equipment ?? [];
  if (!equipment.length) {
    return {
      text: `No equipment items logged at ${ctx.gymName} yet. Add machines under Equipment.`,
      href: '/equipment',
    };
  }
  const lines = equipment
    .slice(0, 15)
    .map(
      (e) =>
        `• ${e.name} (${e.branch}) — ${e.status}, next service: ${e.nextServiceLabel}`,
    )
    .join('\n');
  return {
    text: clip(`Equipment at ${ctx.gymName} (${equipment.length}):\n${lines}`),
    href: '/equipment',
  };
}

function ownerCrmReply(ctx: AthraAiOwnerContext): MemberAiChatLink {
  const leads = ctx.crmLeads ?? [];
  const crmCount = ctx.crmLeadsCount ?? leads.length;
  const trialCount = ctx.trialLeadsCount ?? 0;
  if (!crmCount && !trialCount) {
    return {
      text: `No CRM or trial leads at ${ctx.gymName} yet.`,
      href: '/crm',
    };
  }
  const list = leads.length
    ? `\n${leads
        .slice(0, 12)
        .map((l) => `• ${l.name} — ${l.stage} (${l.source}; next: ${l.nextAction})`)
        .join('\n')}`
    : '';
  return {
    text: clip(
      `${ctx.gymName} leads: ${crmCount} CRM lead(s), ${trialCount} trial lead(s).${list}`,
    ),
    href: '/crm',
  };
}

function ownerBookingsReply(ctx: AthraAiOwnerContext): MemberAiChatLink {
  const bookings = ctx.bookings ?? [];
  if (!bookings.length) {
    return {
      text: `No trainer session bookings at ${ctx.gymName} yet.`,
      href: '/bookings',
    };
  }
  const lines = bookings
    .slice(0, 12)
    .map(
      (b) =>
        `• ${b.memberName} with ${b.trainerName} @ ${b.startAtLabel} (${b.status})`,
    )
    .join('\n');
  return {
    text: clip(`Recent session bookings (${bookings.length}):\n${lines}`),
    href: '/bookings',
  };
}

function ownerFeedbackReply(ctx: AthraAiOwnerContext): MemberAiChatLink {
  const count = ctx.feedbackCount ?? 0;
  const recent = ctx.recentFeedback ?? [];
  if (!count) {
    return {
      text: `No trainer feedback submitted at ${ctx.gymName} yet.`,
      href: '/trainer-feedback',
    };
  }
  const avg = ctx.feedbackAvg != null ? ` (avg ${ctx.feedbackAvg}★)` : '';
  const lines = recent
    .slice(0, 8)
    .map(
      (f) =>
        `• ${f.trainerName}: ${f.rating}★ by ${f.memberName} — "${f.feedbackText.slice(0, 70)}"`,
    )
    .join('\n');
  return {
    text: clip(
      `Trainer feedback at ${ctx.gymName}: ${count} review(s)${avg}.${lines ? `\n${lines}` : ''}`,
    ),
    href: '/trainer-feedback',
  };
}

function ownerFinanceExtrasReply(
  ctx: AthraAiOwnerContext,
  focus: 'expenses' | 'payroll' | 'supplements' | 'finance',
): MemberAiChatLink {
  const expenses = ctx.otherExpensesMtdInr ?? 0;
  const supplements = ctx.supplementSalesMtdInr ?? 0;
  const payrollPending = ctx.payrollPendingCount ?? 0;
  const payrollTotal = ctx.payrollTotalInr ?? 0;
  if (focus === 'expenses') {
    return {
      text: `Other expenses this month at ${ctx.gymName}: ₹${expenses}.`,
      href: '/other-expenses',
    };
  }
  if (focus === 'payroll') {
    return {
      text: `Trainer payroll at ${ctx.gymName}: ${payrollPending} pending run(s), total ₹${payrollTotal}.`,
      href: '/payroll',
    };
  }
  if (focus === 'supplements') {
    return {
      text: `Supplement sales this month at ${ctx.gymName}: ₹${supplements}.`,
      href: '/supplement-sales',
    };
  }
  return {
    text: clip(
      `${ctx.gymName} finance MTD: membership revenue ₹${ctx.revenueMtdInr}, ` +
        `supplement sales ₹${supplements}, other expenses ₹${expenses}, ` +
        `pending dues ₹${ctx.outstandingInr} (${ctx.pendingPaymentsCount}), ` +
        `payroll ₹${payrollTotal} (${payrollPending} pending).`,
    ),
    href: '/finance',
  };
}

function ownerBranchesReply(ctx: AthraAiOwnerContext): MemberAiChatLink {
  const branches = ctx.branches ?? [];
  if (!branches.length) {
    return {
      text: `No branches configured at ${ctx.gymName} yet.`,
      href: '/branches',
    };
  }
  return {
    text: clip(
      `Branches at ${ctx.gymName} (${branches.length}):\n${branches
        .map((b) => `• ${b.name} (${b.status})`)
        .join('\n')}`,
    ),
    href: '/branches',
  };
}

function ownerPlansReply(ctx: AthraAiOwnerContext): MemberAiChatLink {
  const plans = ctx.membershipPlans ?? [];
  if (!plans.length) {
    return {
      text: `No membership plans created at ${ctx.gymName} yet.`,
      href: '/memberships',
    };
  }
  return {
    text: clip(
      `Membership plans at ${ctx.gymName} (${plans.length}):\n${plans
        .map((p) => `• ${p.name} — ₹${p.priceInr} (${p.durationLabel})`)
        .join('\n')}`,
    ),
    href: '/memberships',
  };
}

export function ownerSectionReply(
  ctx: AthraAiOwnerContext,
  section?: string,
): MemberAiChatLink | null {
  const s = normalizeSectionSlug(section);
  if (!s) return null;
  if (s.startsWith('/member-issues')) return ownerIssuesReply(ctx);
  if (s.startsWith('/trainers')) return ownerTrainersReply(ctx);
  if (s.startsWith('/equipment')) return ownerEquipmentReply(ctx);
  if (s.startsWith('/crm')) return ownerCrmReply(ctx);
  if (s.startsWith('/bookings')) return ownerBookingsReply(ctx);
  if (s.startsWith('/trainer-feedback')) return ownerFeedbackReply(ctx);
  if (s.startsWith('/other-expenses')) return ownerFinanceExtrasReply(ctx, 'expenses');
  if (s.startsWith('/payroll')) return ownerFinanceExtrasReply(ctx, 'payroll');
  if (s.startsWith('/supplement-sales')) return ownerFinanceExtrasReply(ctx, 'supplements');
  if (s.startsWith('/finance')) return ownerFinanceExtrasReply(ctx, 'finance');
  if (s.startsWith('/branches')) return ownerBranchesReply(ctx);
  if (s.startsWith('/memberships')) return ownerPlansReply(ctx);
  if (s.startsWith('/payments')) {
    const detail = ctx.pendingPayments.length
      ? `\n${ctx.pendingPayments.slice(0, 10).map((p) => `• ${p.memberName}: ₹${p.amountInr}`).join('\n')}`
      : '';
    return {
      text: clip(
        `Payments at ${ctx.gymName}: ${ctx.pendingPaymentsCount} pending (₹${ctx.outstandingInr}), revenue MTD ₹${ctx.revenueMtdInr}.${detail}`,
      ),
      href: '/payments',
    };
  }
  if (s.startsWith('/attendance')) {
    const names = ctx.checkInsTodayNames.length
      ? `\n${ctx.checkInsTodayNames.map((n) => `• ${n}`).join('\n')}`
      : '';
    return {
      text: clip(`Check-ins today at ${ctx.gymName}: ${ctx.checkInsToday}.${names}`),
      href: '/attendance',
    };
  }
  if (s.startsWith('/members')) {
    const list = ctx.roster.length
      ? `\n${formatRosterLines(ctx.roster.slice(0, 15))}`
      : '';
    return {
      text: clip(
        `Members at ${ctx.gymName}: ${ctx.totalMembers} (${ctx.membersActive} active, ${ctx.membersTrial} trial, ${ctx.membersExpired} expired).${list}`,
      ),
      href: '/members',
    };
  }
  return null;
}

export function buildOwnerAccountAnswer(
  input: string,
  ctx: AthraAiOwnerContext,
  history: ChatTurn[] = [],
  section?: string,
): MemberAiChatLink | null {
  const q = input.trim().toLowerCase();
  const normSection = normalizeSectionSlug(section);
  const genericContextualAsk =
    Boolean(normSection) &&
    /\b(here|yaha|yahan|this page|this section|iss page|is section|status|details?|summary|list|dikhao|batao|batado|kya hai|kitne|kitna|how many)\b/.test(
      q,
    );

  const wantsNames = wantsMemberNames(q) && !hasTrainerTerm(q);
  if (!looksLikeOwnerAccountQuestion(q) && !genericContextualAsk && !wantsNames) {
    return null;
  }

  if (wantsNames && ctx.roster.length) {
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
  let matchedHref: string | undefined;

  if (hasTrainerTerm(q)) {
    if (asksTrainerHowToAssign(q)) {
      lines.push(
        'Assign trainers to members under Trainers or each member profile. Clients see the trainer in their app.',
      );
    } else {
      lines.push(ownerTrainersReply(ctx).text);
    }
    matchedHref ??= '/trainers';
  }
  if (has('issue', 'issues', 'complaint', 'complaints', 'problem', 'shikayat', 'ticket')) {
    lines.push(ownerIssuesReply(ctx).text);
    matchedHref ??= '/member-issues';
  }
  if (has('equipment', 'machine', 'treadmill', 'maintenance', 'kharab')) {
    lines.push(ownerEquipmentReply(ctx).text);
    matchedHref ??= '/equipment';
  }
  if (has('crm', 'lead', 'leads', 'enquiry', 'inquiry', 'follow up')) {
    lines.push(ownerCrmReply(ctx).text);
    matchedHref ??= '/crm';
  }
  if (has('booking', 'bookings', 'appointment', 'slot') || (has('session') && !has('workout'))) {
    lines.push(ownerBookingsReply(ctx).text);
    matchedHref ??= '/bookings';
  }
  if (has('feedback', 'rating', 'review', 'reviews')) {
    lines.push(ownerFeedbackReply(ctx).text);
    matchedHref ??= '/trainer-feedback';
  }
  if (has('expense', 'expenses', 'kharcha')) {
    lines.push(ownerFinanceExtrasReply(ctx, 'expenses').text);
    matchedHref ??= '/other-expenses';
  }
  if (has('payroll', 'salary')) {
    lines.push(ownerFinanceExtrasReply(ctx, 'payroll').text);
    matchedHref ??= '/payroll';
  }
  if (has('supplement', 'supplements')) {
    lines.push(ownerFinanceExtrasReply(ctx, 'supplements').text);
    matchedHref ??= '/supplement-sales';
  }
  if (has('finance')) {
    lines.push(ownerFinanceExtrasReply(ctx, 'finance').text);
    matchedHref ??= '/finance';
  }
  if (has('branch', 'branches')) {
    lines.push(ownerBranchesReply(ctx).text);
    matchedHref ??= '/branches';
  }
  if (has('membership plan', 'plans') && !has('expired', 'expiring')) {
    lines.push(ownerPlansReply(ctx).text);
    matchedHref ??= '/memberships';
  }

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
    matchedHref ??= '/payments';
  }
  if (has('revenue', 'mtd', 'income', 'earning')) {
    lines.push(`Revenue this month (paid): ₹${ctx.revenueMtdInr}.`);
    matchedHref ??= '/dashboard';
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
    matchedHref ??= '/attendance';
  }

  const askingExpired =
    has('expired', 'expire', 'khatam', 'khatm') ||
    (has('expir') && has('member', 'membership', 'plan'));
  if (askingExpired && !has('expiring', '7 day', 'seven day')) {
    const expiredRows = filterRoster(ctx.roster, 'expired');
    lines.push(
      `Members with expired plan: ${ctx.membersExpired} of ${ctx.totalMembers} ` +
        `(active: ${ctx.membersActive}, trial: ${ctx.membersTrial}).`,
    );
    if (expiredRows.length && expiredRows.length <= 20) {
      lines.push(formatRosterLines(expiredRows));
    }
    matchedHref ??= '/members';
  }
  if (has('expiring', 'expire soon', '7 day', 'seven day', 'renewal')) {
    lines.push(`Expiring in 7 days: ${ctx.expiringMemberships7d}.`);
    matchedHref ??= '/members';
  }
  if (
    has('active', 'member') &&
    !askingExpired &&
    !has('issue', 'issues') &&
    (has('how many', 'count', 'kitne') || ASKS.test(q))
  ) {
    lines.push(
      `Active/trial on roster: ${ctx.membersActive + ctx.membersTrial} ` +
        `(${ctx.membersActive} active, ${ctx.membersTrial} trial).`,
    );
    matchedHref ??= '/members';
  }
  if (
    (has('member', 'roster', 'unassigned') || has('total', 'kitne member')) &&
    !askingExpired &&
    !has('issue', 'issues')
  ) {
    lines.push(
      `${ctx.totalMembers} accounts — active ${ctx.membersActive}, trial ${ctx.membersTrial}, ` +
        `expired ${ctx.membersExpired}, unassigned ${ctx.membersUnassigned}.`,
    );
    matchedHref ??= '/members';
  }
  if (has('dashboard', 'summary', 'overview', 'haal', 'snapshot')) {
    return ownerSnapshot(ctx);
  }

  if (!lines.length) {
    const secReply = ownerSectionReply(ctx, section);
    if (secReply) return secReply;
    return ownerSnapshot(ctx);
  }

  return { text: clip(lines.join('\n')), href: matchedHref ?? '/members' };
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
  section?: string,
): MemberAiChatLink | null {
  const q = input.trim().toLowerCase();
  const normSection = normalizeSectionSlug(section);
  const genericContextualAsk =
    Boolean(normSection) &&
    /\b(here|yaha|yahan|this page|this section|status|details?|summary|list|dikhao|batao|batado|kya hai|kitne|kitna)\b/.test(
      q,
    );

  if (!looksLikeTrainerAccountQuestion(q) && !genericContextualAsk) return null;

  const has = (...w: string[]) => w.some((x) => q.includes(x));
  const lines: string[] = [];
  let href: string | undefined;

  if (
    has('client', 'member', 'assigned', 'roster') ||
    (has('kitne', 'how many', 'list', 'kaun', 'name', 'who') &&
      !has('schedule', 'booking', 'session', 'leave', 'feedback', 'rating'))
  ) {
    if (!ctx.clients.length) {
      lines.push(
        `No assigned members at ${ctx.gymName} yet. Ask the owner to assign clients.`,
      );
    } else {
      const list = ctx.clients
        .slice(0, 15)
        .map((c) => `• ${c.name}`)
        .join('\n');
      lines.push(
        `You have ${ctx.clients.length} assigned member(s) at ${ctx.gymName}:\n${list}`,
      );
    }
    href ??= '/m/clients';
  }
  if (has('schedule', 'block', 'calendar')) {
    const blocks = ctx.scheduleBlocks ?? [];
    if (blocks.length) {
      lines.push(
        `Your schedule (${blocks.length}):\n${blocks
          .slice(0, 12)
          .map((b) => `• ${b.timeLabel} — ${b.title} (${b.blockType})`)
          .join('\n')}`,
      );
    } else {
      lines.push('No schedule blocks saved yet. Manage them under Schedule.');
    }
    href ??= '/m/schedule';
  }
  if (has('booking', 'bookings', 'session', 'sessions', 'appointment')) {
    const bookings = ctx.bookings ?? [];
    if (bookings.length) {
      lines.push(
        `Your session bookings (${bookings.length}):\n${bookings
          .slice(0, 12)
          .map((b) => `• ${b.memberName} @ ${b.startAtLabel} (${b.status})`)
          .join('\n')}`,
      );
    } else {
      lines.push('No session bookings on your account yet.');
    }
    href ??= '/m/schedule';
  }
  if (has('leave', 'chutti', 'holiday')) {
    lines.push(
      `Pending leave requests on your account: ${ctx.pendingLeaveCount ?? 0}.`,
    );
    href ??= '/m/schedule';
  }
  if (has('feedback', 'rating', 'review', 'reviews')) {
    const count = ctx.feedbackCount ?? 0;
    const avg = ctx.feedbackAvg != null ? ` (avg ${ctx.feedbackAvg}★)` : '';
    lines.push(`Member feedback on your profile: ${count} review(s)${avg}.`);
    href ??= '/m/trainer-feedback';
  }
  if (has('plan', 'workout', 'diet', 'template')) {
    lines.push('Assign workout/diet templates under Plans per client.');
    href ??= '/m/trainer-plans';
  }
  if (has('message', 'chat', 'dm', 'inbox')) {
    lines.push('Member DMs: Messages — one thread per assigned client.');
    href ??= '/m/messages';
  }
  if (/\bgym\b/.test(q) && /\b(which|kaha|kaunsa|my|mera)\b/.test(q)) {
    lines.push(`Your gym: ${ctx.gymName}.`);
  }

  if (!lines.length && normSection) {
    if (normSection.startsWith('/m/schedule') || normSection.startsWith('/m/bookings')) {
      const blocks = ctx.scheduleBlocks ?? [];
      const bookings = ctx.bookings ?? [];
      return {
        text: clip(
          `${ctx.trainerName} schedule: ${blocks.length} block(s), ${bookings.length} booking(s), ${ctx.pendingLeaveCount ?? 0} pending leave(s).`,
        ),
        href: '/m/schedule',
      };
    }
    if (normSection.startsWith('/m/trainer-feedback')) {
      return {
        text: `Your feedback: ${ctx.feedbackCount ?? 0} review(s)${ctx.feedbackAvg != null ? ` (avg ${ctx.feedbackAvg}★)` : ''}.`,
        href: '/m/trainer-feedback',
      };
    }
  }

  if (!lines.length) return trainerSnapshot(ctx);

  return { text: clip(lines.join('\n')), href: href ?? '/m/clients' };
}
