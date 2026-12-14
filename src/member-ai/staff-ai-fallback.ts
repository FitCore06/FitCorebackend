import { Role } from '../auth/auth.types.js';
import type {
  AthraAiContext,
  AthraAiOwnerContext,
  AthraAiTrainerContext,
} from './athra-ai-context.types.js';
import { isMyAccountNameQuestion } from './member-ai-intent.js';
import {
  buildOwnerAccountAnswer,
  buildTrainerAccountAnswer,
  type ChatTurn,
  isGenericOwnerFallbackReply,
  isGenericTrainerFallbackReply,
  isOwnerSnapshotReply,
  looksLikeOwnerAccountQuestion,
  looksLikeTrainerAccountQuestion,
  normalizeSectionSlug,
  ownerSectionReply,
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

function trainerFallback(
  input: string,
  ctx: AthraAiTrainerContext | null,
  section?: string,
): MemberAiChatLink {
  const q = input.trim().toLowerCase();
  const has = (...w: string[]) => w.some((x) => q.includes(x));
  if (!ctx) {
    return {
      text: 'Open Clients to see your roster, or Schedule for sessions.',
      href: '/m/clients',
    };
  }

  const trainerAccount = buildTrainerAccountAnswer(input, ctx, section);
  if (trainerAccount) return trainerAccount;

  if (has('schedule', 'session', 'booking', 'calendar')) {
    const blocks = ctx.scheduleBlocks ?? [];
    const bookings = ctx.bookings ?? [];
    if (blocks.length || bookings.length) {
      return {
        text: clip(
          `${ctx.trainerName} schedule: ${blocks.length} block(s), ${bookings.length} booking(s). Open Schedule for details.`,
        ),
        href: '/m/schedule',
      };
    }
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

function bareOwnerTopicReply(
  q: string,
  ctx: AthraAiOwnerContext,
): MemberAiChatLink | null {
  const has = (...w: string[]) => w.some((x) => q.includes(x));
  if (/\btrain+e*r+s?\b|\btrainner+s?\b|\bcoach(?:es)?\b/.test(q)) {
    return ownerSectionReply(ctx, '/trainers');
  }
  if (has('issue', 'complaint', 'shikayat', 'ticket')) {
    return ownerSectionReply(ctx, '/member-issues');
  }
  if (has('equipment', 'machine', 'treadmill')) {
    return ownerSectionReply(ctx, '/equipment');
  }
  if (has('crm', 'lead', 'trial')) {
    return ownerSectionReply(ctx, '/crm');
  }
  if (has('booking', 'session')) {
    return ownerSectionReply(ctx, '/bookings');
  }
  if (has('feedback', 'rating', 'review')) {
    return ownerSectionReply(ctx, '/trainer-feedback');
  }
  if (has('expense', 'kharcha')) {
    return ownerSectionReply(ctx, '/other-expenses');
  }
  if (has('payroll', 'salary')) {
    return ownerSectionReply(ctx, '/payroll');
  }
  if (has('supplement')) {
    return ownerSectionReply(ctx, '/supplement-sales');
  }
  if (has('finance')) {
    return ownerSectionReply(ctx, '/finance');
  }
  if (has('branch')) {
    return ownerSectionReply(ctx, '/branches');
  }
  if (has('payment', 'pending', 'dues', 'upi')) {
    return ownerSectionReply(ctx, '/payments');
  }
  if (has('check-in', 'check in', 'attendance')) {
    return ownerSectionReply(ctx, '/attendance');
  }
  return null;
}

function ownerFallback(
  input: string,
  ctx: AthraAiOwnerContext | null,
  history: ChatTurn[] = [],
  section?: string,
): MemberAiChatLink {
  if (!ctx) {
    return { text: 'Open Dashboard for live gym stats.', href: '/dashboard' };
  }

  const trimmed = input.trim();
  const q = trimmed.toLowerCase();

  const ownerAccount = buildOwnerAccountAnswer(trimmed, ctx, history, section);
  if (ownerAccount) return ownerAccount;

  if (q) {
    const topicReply = bareOwnerTopicReply(q, ctx);
    if (topicReply) return topicReply;
  }

  if (trimmed) {
    const secReply = ownerSectionReply(ctx, section);
    if (secReply) return secReply;
  }

  const normSection = normalizeSectionSlug(section);
  return {
    text: clip(
      `Ask about members, trainers, payments, check-ins, issues, bookings, or equipment. ` +
        `Snapshot: ${ctx.membersExpired} expired, ${ctx.membersActive} active, ` +
        `${ctx.pendingPaymentsCount} pending payments.`,
    ),
    href: normSection.startsWith('/') ? normSection : '/dashboard',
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
    if (isOwnerSnapshotReply(link, ctx.owner?.gymName)) {
      return /\b(dashboard|summary|overview|snapshot|haal)\b/.test(q);
    }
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
  section?: string,
): MemberAiChatLink {
  const q = input.trim().toLowerCase();
  if (ctx && q && isMyAccountNameQuestion(q)) {
    if (ctx.role === Role.MEMBER && ctx.member) {
      return memberAiFallbackReply(input, ctx.member, section);
    }
    return signedInUserNameReply(ctx);
  }
  if (!ctx) return memberAiFallbackReply(input, null, section);
  if (ctx.role === Role.MEMBER) {
    return memberAiFallbackReply(input, ctx.member, section);
  }
  if (ctx.role === Role.TRAINER) {
    return trainerFallback(input, ctx.trainer, section);
  }
  return ownerFallback(input, ctx.owner, history, section);
}
