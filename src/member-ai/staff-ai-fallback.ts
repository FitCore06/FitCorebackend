import { Role } from '../auth/auth.types.js';
import type {
  AthraAiContext,
  AthraAiOwnerContext,
  AthraAiTrainerContext,
} from './athra-ai-context.types.js';
import {
  memberAiFallbackReply,
  type MemberAiChatLink,
} from './member-ai-fallback.js';

function clip(text: string, max = 900): string {
  const t = text.trim();
  if (t.length <= max) return t;
  return `${t.slice(0, max - 1)}…`;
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
): MemberAiChatLink {
  const q = input.trim().toLowerCase();
  const has = (...w: string[]) => w.some((x) => q.includes(x));
  if (!ctx) {
    return { text: 'Open Dashboard for live gym stats.', href: '/dashboard' };
  }
  if (has('pending', 'payment', 'outstanding', 'dues', 'upi')) {
    return {
      text: `Pending payments: ${ctx.pendingPaymentsCount} totalling ₹${ctx.outstandingInr}. Review and mark paid under Payments.`,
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
    return {
      text: `Check-ins today at ${ctx.gymName}: ${ctx.checkInsToday}. Live floor view under Attendance.`,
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
    return {
      text:
        `Members with expired plan: ${ctx.membersExpired} of ${ctx.totalMembers} ` +
        `(active: ${ctx.membersActive}, trial: ${ctx.membersTrial}). ` +
        `Filter Expired on Members.`,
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
  return {
    text: clip(
      `Ask about members, payments, check-ins, expired plans, or expiring soon. ` +
        `Snapshot: ${ctx.membersExpired} expired, ${ctx.membersActive} active, ` +
        `${ctx.pendingPaymentsCount} pending payments.`,
    ),
    href: '/dashboard',
  };
}

export function athraAiFallbackReply(
  input: string,
  ctx: AthraAiContext | null,
): MemberAiChatLink {
  if (!ctx) return memberAiFallbackReply(input, null);
  if (ctx.role === Role.MEMBER) {
    return memberAiFallbackReply(input, ctx.member);
  }
  if (ctx.role === Role.TRAINER) {
    return trainerFallback(input, ctx.trainer);
  }
  return ownerFallback(input, ctx.owner);
}