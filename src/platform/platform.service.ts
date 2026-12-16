import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Role, type AuthUserPayload } from '../auth/auth.types.js';
import { AuditService } from '../audit/audit.service.js';
import { validateBase64Image } from '../common/image-upload.js';
import {
  normalizeIndianPhone,
  sendWhatsAppCloudText,
} from '../gym-ops/supplement-bill.messaging.js';
import {
  emptyGymRosterTally,
  rosterPlanAndStatus,
  tallyGymRosterStatuses,
  type GymRosterTally,
} from '../members/members-roster.js';
import { ExpoPushService } from '../notifications/expo-push.service.js';
import { withRlsBypass, type PrismaDb } from '../prisma/prisma-rls.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  CampaignAudienceDto,
  CampaignDraftDto,
  PatchGymAccessDto,
  PatchGymPlanDto,
  PatchGymPromoDto,
  SendCampaignDto,
} from './platform.dto.js';

type GymListRow = {
  gymId: string;
  name: string;
  slug: string;
  status: string;
  createdAt: string;
  directoryListed: boolean;
  directorySubscriptionActive: boolean;
  city: string | null;
  state: string | null;
  partnerPromosOk: boolean;
  planStatus: string;
  paidAt: string | null;
  amountInr: number | null;
  renewsAt: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerPhone: string | null;
  ownerCount: number;
  trainerCount: number;
  memberCount: number;
  roster: GymRosterTally;
  demoLeadCount: number;
  lastCheckInAt: string | null;
  lastPaidAt: string | null;
};

type AudienceTarget = {
  gymIds: string[];
  skippedNoConsent: number;
  owners: { gymId: string; userId: string }[];
  trainers: { gymId: string; userId: string }[];
  members: { gymId: string; userId: string }[];
  trialMembers: { gymId: string; userId: string }[];
  demoLeads: { gymId: string; leadId: string; phone: string }[];
};

@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly expoPush: ExpoPushService,
    private readonly audit: AuditService,
  ) {}

  summary() {
    return withRlsBypass(this.prisma, async (tx) => {
      const gyms = await this.buildGymRows(tx);
      const paidGyms = gyms.filter((g) => g.planStatus === 'paid').length;
      return {
        gymCount: gyms.length,
        paidGymCount: paidGyms,
        directoryGymCount: gyms.filter((g) => g.directoryListed).length,
        ownerCount: gyms.reduce((n, g) => n + g.ownerCount, 0),
        trainerCount: gyms.reduce((n, g) => n + g.trainerCount, 0),
        memberCount: gyms.reduce((n, g) => n + g.memberCount, 0),
        trialMemberCount: gyms.reduce((n, g) => n + g.roster.trial, 0),
        demoLeadCount: gyms.reduce((n, g) => n + g.demoLeadCount, 0),
        promoReadyGymCount: gyms.filter((g) => g.partnerPromosOk).length,
      };
    });
  }

  listGyms() {
    return withRlsBypass(this.prisma, (tx) => this.buildGymRows(tx));
  }

  getGym(gymId: string) {
    return withRlsBypass(this.prisma, async (tx) => {
      const rows = await this.buildGymRows(tx, gymId);
      const gym = rows[0];
      if (!gym) throw new NotFoundException('Gym not found');
      const gymPlan = await tx.athraGymPlan.findUnique({
        where: { gymId },
        select: { notes: true, startedAt: true },
      });
      const [owners, trainers] = await Promise.all([
        tx.userTenantRole.findMany({
          where: { gymId, role: Role.GYM_ADMIN },
          include: { user: { select: { name: true, email: true, phone: true } } },
          orderBy: { createdAt: 'asc' },
        }),
        tx.userTenantRole.findMany({
          where: { gymId, role: Role.TRAINER },
          include: { user: { select: { name: true, email: true, phone: true } } },
          orderBy: { createdAt: 'asc' },
        }),
      ]);
      return {
        ...gym,
        notes: gymPlan?.notes ?? null,
        startedAt: gymPlan?.startedAt?.toISOString() ?? null,
        owners: owners.map((row) => ({
          name: row.user.name,
          email: row.user.email,
          phone: row.user.phone,
        })),
        trainers: trainers.map((row) => ({
          name: row.user.name,
          email: row.user.email,
          phone: row.user.phone,
        })),
      };
    });
  }

  patchPlan(user: AuthUserPayload, gymId: string, dto: PatchGymPlanDto) {
    return withRlsBypass(this.prisma, async (tx) => {
      await this.requireGym(tx, gymId);
      const plan = await tx.athraGymPlan.upsert({
        where: { gymId },
        create: {
          gymId,
          planStatus: dto.planStatus,
          startedAt: toDate(dto.startedAt),
          paidAt: toDate(dto.paidAt),
          amountInr: dto.amountInr ?? null,
          renewsAt: toDate(dto.renewsAt),
          notes: dto.notes?.trim() || null,
        },
        update: {
          planStatus: dto.planStatus,
          startedAt: dto.startedAt === undefined ? undefined : toDate(dto.startedAt),
          paidAt: dto.paidAt === undefined ? undefined : toDate(dto.paidAt),
          amountInr: dto.amountInr === undefined ? undefined : dto.amountInr,
          renewsAt: dto.renewsAt === undefined ? undefined : toDate(dto.renewsAt),
          notes: dto.notes === undefined ? undefined : dto.notes?.trim() || null,
        },
      });
      await this.audit.log({
        userId: user.id,
        gymId,
        action: 'platform.plan.update',
        resource: gymId,
        meta: { planStatus: plan.planStatus, paidAt: plan.paidAt },
      });
      return serializePlan(plan);
    });
  }

  patchAccess(user: AuthUserPayload, gymId: string, dto: PatchGymAccessDto) {
    return withRlsBypass(this.prisma, async (tx) => {
      await this.requireGym(tx, gymId);
      const status = dto.paused ? 'paused' : 'active';
      const tenant = await tx.tenant.update({
        where: { id: gymId },
        data: { status },
        select: { id: true, status: true },
      });
      await this.audit.log({
        userId: user.id,
        gymId,
        action: dto.paused ? 'platform.gym.pause' : 'platform.gym.resume',
        resource: gymId,
        meta: { status: tenant.status },
      });
      return { gymId: tenant.id, status: tenant.status };
    });
  }

  patchPromo(user: AuthUserPayload, gymId: string, dto: PatchGymPromoDto) {
    return withRlsBypass(this.prisma, async (tx) => {
      await this.requireGym(tx, gymId);
      const consent = await tx.gymPromoConsent.upsert({
        where: { gymId },
        create: { gymId, partnerPromosOk: dto.partnerPromosOk },
        update: { partnerPromosOk: dto.partnerPromosOk },
      });
      await this.audit.log({
        userId: user.id,
        gymId,
        action: 'platform.promo.update',
        resource: gymId,
        meta: { partnerPromosOk: consent.partnerPromosOk },
      });
      return { gymId, partnerPromosOk: consent.partnerPromosOk };
    });
  }

  listCampaigns() {
    return withRlsBypass(this.prisma, async (tx) => {
      const rows = await tx.platformCampaign.findMany({
        orderBy: { createdAt: 'desc' },
        take: 50,
      });
      return rows.map(serializeCampaign);
    });
  }

  previewCampaign(dto: CampaignDraftDto) {
    this.assertAudience(dto.audience);
    this.campaignImage(dto);
    return withRlsBypass(this.prisma, async (tx) => {
      const target = await this.resolveAudience(tx, dto);
      return previewFromTarget(target);
    });
  }

  async sendCampaign(user: AuthUserPayload, dto: SendCampaignDto) {
    this.assertAudience(dto.audience);
    const image = this.campaignImage(dto);
    const title = `${dto.brandName.trim()}: ${dto.title.trim()}`;
    const body = dto.ctaUrl?.trim()
      ? `${dto.body.trim()}\n${dto.ctaUrl.trim()}`
      : dto.body.trim();

    const prepared = await withRlsBypass(this.prisma, async (tx) => {
      const target = await this.resolveAudience(tx, dto);
      const campaign = await tx.platformCampaign.create({
        data: {
          brandName: dto.brandName.trim(),
          title: dto.title.trim(),
          body: dto.body.trim(),
          ctaUrl: dto.ctaUrl?.trim() || null,
          imageMimeType: image?.mimeType ?? null,
          imageData: image?.base64 ?? null,
          audience: dto.audience as unknown as Prisma.InputJsonValue,
          gymIds: dto.gymIds?.length
            ? (dto.gymIds as unknown as Prisma.InputJsonValue)
            : undefined,
          status: 'sending',
          createdByUserId: user.id,
        },
      });
      return { campaign, target };
    });

    const inAppUsers = uniqueUsers([
      ...prepared.target.owners,
      ...prepared.target.trainers,
      ...prepared.target.members,
      ...prepared.target.trialMembers,
    ]);

    let inAppCreated = 0;
    if (inAppUsers.length) {
      const created = await withRlsBypass(this.prisma, (tx) =>
        tx.gymNotification.createMany({
          data: inAppUsers.map((row) => ({
            gymId: row.gymId,
            userId: row.userId,
            title,
            body,
            dedupeKey: `campaign:${prepared.campaign.id}:${row.userId}`,
            actionType: 'platform_campaign',
            resourceId: prepared.campaign.id,
          })),
          skipDuplicates: true,
        }),
      );
      inAppCreated = created.count;
    }

    let pushOk = 0;
    for (const chunk of chunks(inAppUsers, 20)) {
      const results = await Promise.all(
        chunk.map((row) =>
          this.expoPush.sendToUser(row.userId, {
            title,
            body,
            data: { campaignId: prepared.campaign.id },
          }),
        ),
      );
      pushOk += results.filter((row) => row.ok).length;
    }

    let whatsappSent = 0;
    let whatsappSkipped = 0;
    let whatsappFailed = 0;
    const whatsappReady = Boolean(
      process.env.WHATSAPP_ACCESS_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim(),
    );
    for (const lead of prepared.target.demoLeads) {
      const digits = normalizeIndianPhone(lead.phone);
      if (!digits) {
        whatsappSkipped += 1;
        continue;
      }
      if (!whatsappReady) {
        whatsappSkipped += 1;
        continue;
      }
      const sent = await sendWhatsAppCloudText(digits, `${title}\n${body}`);
      if (sent.ok) whatsappSent += 1;
      else whatsappFailed += 1;
    }

    const resultCounts = {
      ...previewFromTarget(prepared.target),
      inAppCreated,
      pushOk,
      whatsappSent,
      whatsappSkipped,
      whatsappFailed,
    };

    const saved = await withRlsBypass(this.prisma, (tx) =>
      tx.platformCampaign.update({
        where: { id: prepared.campaign.id },
        data: {
          status: 'sent',
          sentAt: new Date(),
          resultCounts: resultCounts as unknown as Prisma.InputJsonValue,
        },
      }),
    );

    await this.audit.log({
      userId: user.id,
      action: 'platform.campaign.send',
      resource: saved.id,
      meta: resultCounts,
    });

    return serializeCampaign(saved);
  }

  private campaignImage(dto: CampaignDraftDto) {
    if (!dto.imageBase64?.trim()) return null;
    const parsed = validateBase64Image({
      base64: dto.imageBase64,
      mimeType: dto.imageMimeType,
      maxBytes: 400_000,
      label: 'Campaign image',
    });
    return { mimeType: parsed.mimeType, base64: parsed.base64 };
  }

  private assertAudience(audience: CampaignAudienceDto) {
    if (
      !audience.owners &&
      !audience.trainers &&
      !audience.members &&
      !audience.trialMembers &&
      !audience.demoLeads
    ) {
      throw new BadRequestException('Select at least one audience');
    }
  }

  private async requireGym(tx: PrismaDb, gymId: string) {
    const gym = await tx.tenant.findUnique({
      where: { id: gymId },
      select: { id: true },
    });
    if (!gym) throw new NotFoundException('Gym not found');
  }

  private async buildGymRows(
    tx: PrismaDb,
    gymId?: string,
  ): Promise<GymListRow[]> {
    const tenants = await tx.tenant.findMany({
      where: gymId ? { id: gymId } : undefined,
      include: {
        directoryProfile: { select: { isListed: true, city: true, state: true } },
        athraPlan: true,
        promoConsent: true,
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!tenants.length) return [];
    const ids = tenants.map((row) => row.id);

    const [roles, trialLeads, checkIns, payments, assignments, memberships] =
      await Promise.all([
        tx.userTenantRole.findMany({
          where: { gymId: { in: ids } },
          include: {
            user: { select: { name: true, email: true, phone: true } },
          },
          orderBy: { createdAt: 'asc' },
        }),
        tx.trialLead.groupBy({
          by: ['gymId'],
          where: { gymId: { in: ids } },
          _count: { id: true },
        }),
        tx.memberCheckIn.groupBy({
          by: ['gymId'],
          where: { gymId: { in: ids } },
          _max: { checkInAt: true },
        }),
        tx.gymPayment.groupBy({
          by: ['gymId'],
          where: { gymId: { in: ids }, status: 'paid' },
          _max: { createdAt: true },
        }),
        tx.memberTrainerAssignment.findMany({
          where: { gymId: { in: ids }, active: true },
          include: { trainer: { select: { name: true } } },
        }),
        tx.memberMembership.findMany({
          where: { gymId: { in: ids } },
          include: { plan: { select: { name: true } } },
          orderBy: { updatedAt: 'desc' },
        }),
      ]);

    const trialByGym = new Map(trialLeads.map((row) => [row.gymId, row._count.id]));
    const checkInByGym = new Map(
      checkIns.map((row) => [row.gymId, row._max.checkInAt]),
    );
    const paidByGym = new Map(
      payments.map((row) => [row.gymId, row._max.createdAt]),
    );

    return tenants.map((tenant) => {
      const gymRoles = roles.filter((row) => row.gymId === tenant.id);
      const owners = gymRoles.filter((row) => row.role === Role.GYM_ADMIN);
      const trainers = gymRoles.filter((row) => row.role === Role.TRAINER);
      const members = gymRoles.filter((row) => row.role === Role.MEMBER);
      const memberIds = members.map((row) => row.userId);
      const assignmentByMember = new Map(
        assignments
          .filter((row) => row.gymId === tenant.id)
          .map((row) => [row.memberUserId, row]),
      );
      const membershipByMember = new Map<
        string,
        (typeof memberships)[number]
      >();
      for (const row of memberships) {
        if (row.gymId !== tenant.id) continue;
        if (!membershipByMember.has(row.memberUserId)) {
          membershipByMember.set(row.memberUserId, row);
        }
      }
      const owner = owners[0]?.user;
      return {
        gymId: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        status: tenant.status,
        createdAt: tenant.createdAt.toISOString(),
        directoryListed: Boolean(tenant.directoryProfile?.isListed),
        directorySubscriptionActive: tenant.directorySubscriptionActive,
        city: tenant.directoryProfile?.city || null,
        state: tenant.directoryProfile?.state || null,
        partnerPromosOk: Boolean(tenant.promoConsent?.partnerPromosOk),
        planStatus: tenant.athraPlan?.planStatus ?? 'trial',
        paidAt: tenant.athraPlan?.paidAt?.toISOString() ?? null,
        amountInr: tenant.athraPlan?.amountInr ?? null,
        renewsAt: tenant.athraPlan?.renewsAt?.toISOString() ?? null,
        ownerName: owner?.name ?? null,
        ownerEmail: owner?.email ?? null,
        ownerPhone: owner?.phone ?? null,
        ownerCount: owners.length,
        trainerCount: trainers.length,
        memberCount: members.length,
        roster: memberIds.length
          ? tallyGymRosterStatuses(
              memberIds,
              membershipByMember,
              assignmentByMember,
            )
          : emptyGymRosterTally(),
        demoLeadCount: trialByGym.get(tenant.id) ?? 0,
        lastCheckInAt: checkInByGym.get(tenant.id)?.toISOString() ?? null,
        lastPaidAt: paidByGym.get(tenant.id)?.toISOString() ?? null,
      };
    });
  }

  private async resolveAudience(
    tx: PrismaDb,
    dto: CampaignDraftDto,
  ): Promise<AudienceTarget> {
    const selected = dto.gymIds?.filter(Boolean) ?? [];
    const tenants = await tx.tenant.findMany({
      where: selected.length ? { id: { in: selected } } : undefined,
      include: { promoConsent: true },
    });
    const opted = tenants.filter(
      (row) => row.promoConsent?.partnerPromosOk && row.status === 'active',
    );
    const skippedNoConsent = tenants.length - opted.length;
    const gymIds = opted.map((row) => row.id);
    const empty: AudienceTarget = {
      gymIds,
      skippedNoConsent,
      owners: [],
      trainers: [],
      members: [],
      trialMembers: [],
      demoLeads: [],
    };
    if (!gymIds.length) return empty;

    const roles = await tx.userTenantRole.findMany({
      where: { gymId: { in: gymIds } },
      select: { gymId: true, userId: true, role: true },
    });

    if (dto.audience.owners) {
      empty.owners = roles
        .filter((row) => row.role === Role.GYM_ADMIN)
        .map((row) => ({ gymId: row.gymId, userId: row.userId }));
    }
    if (dto.audience.trainers) {
      empty.trainers = roles
        .filter((row) => row.role === Role.TRAINER)
        .map((row) => ({ gymId: row.gymId, userId: row.userId }));
    }

    if (dto.audience.members || dto.audience.trialMembers) {
      const memberRoles = roles.filter((row) => row.role === Role.MEMBER);
      const memberIds = memberRoles.map((row) => row.userId);
      const [assignments, memberships] = await Promise.all([
        tx.memberTrainerAssignment.findMany({
          where: { gymId: { in: gymIds }, active: true },
          include: { trainer: { select: { name: true } } },
        }),
        tx.memberMembership.findMany({
          where: { gymId: { in: gymIds }, memberUserId: { in: memberIds } },
          include: { plan: { select: { name: true } } },
          orderBy: { updatedAt: 'desc' },
        }),
      ]);
      const assignmentByMember = new Map(
        assignments.map((row) => [row.memberUserId, row]),
      );
      const membershipByMember = new Map<string, (typeof memberships)[number]>();
      for (const row of memberships) {
        if (!membershipByMember.has(row.memberUserId)) {
          membershipByMember.set(row.memberUserId, row);
        }
      }
      for (const row of memberRoles) {
        const status = rosterPlanAndStatus(
          membershipByMember.get(row.userId),
          assignmentByMember.get(row.userId),
        ).status;
        if (status === 'trial') {
          if (dto.audience.trialMembers) {
            empty.trialMembers.push({ gymId: row.gymId, userId: row.userId });
          }
        } else if (dto.audience.members) {
          empty.members.push({ gymId: row.gymId, userId: row.userId });
        }
      }
    }

    if (dto.audience.demoLeads) {
      const leads = await tx.trialLead.findMany({
        where: { gymId: { in: gymIds } },
        select: { id: true, gymId: true, phone: true },
      });
      empty.demoLeads = leads.map((row) => ({
        gymId: row.gymId,
        leadId: row.id,
        phone: row.phone,
      }));
    }

    return empty;
  }
}

function previewFromTarget(target: AudienceTarget) {
  const inAppUsers = uniqueUsers([
    ...target.owners,
    ...target.trainers,
    ...target.members,
    ...target.trialMembers,
  ]);
  return {
    gymsTargeted: target.gymIds.length,
    gymsSkippedNoConsent: target.skippedNoConsent,
    owners: target.owners.length,
    trainers: target.trainers.length,
    members: target.members.length,
    trialMembers: target.trialMembers.length,
    demoLeads: target.demoLeads.length,
    inAppUsers: inAppUsers.length,
  };
}

function uniqueUsers(rows: { gymId: string; userId: string }[]) {
  const seen = new Set<string>();
  const out: { gymId: string; userId: string }[] = [];
  for (const row of rows) {
    if (seen.has(row.userId)) continue;
    seen.add(row.userId);
    out.push(row);
  }
  return out;
}

function chunks<T>(rows: T[], size: number) {
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

function toDate(value: string | null | undefined) {
  if (!value) return null;
  return new Date(value);
}

function serializePlan(plan: {
  gymId: string;
  planStatus: string;
  startedAt: Date | null;
  paidAt: Date | null;
  amountInr: number | null;
  renewsAt: Date | null;
  notes: string | null;
}) {
  return {
    gymId: plan.gymId,
    planStatus: plan.planStatus,
    startedAt: plan.startedAt?.toISOString() ?? null,
    paidAt: plan.paidAt?.toISOString() ?? null,
    amountInr: plan.amountInr,
    renewsAt: plan.renewsAt?.toISOString() ?? null,
    notes: plan.notes,
  };
}

function serializeCampaign(row: {
  id: string;
  brandName: string;
  title: string;
  body: string;
    ctaUrl: string | null;
    imageMimeType?: string | null;
    imageData?: string | null;
    audience: Prisma.JsonValue;
  gymIds: Prisma.JsonValue;
  status: string;
  resultCounts: Prisma.JsonValue;
  createdAt: Date;
  sentAt: Date | null;
}) {
  return {
    id: row.id,
    brandName: row.brandName,
    title: row.title,
    body: row.body,
    ctaUrl: row.ctaUrl,
    hasImage: Boolean(row.imageData),
    audience: row.audience,
    gymIds: row.gymIds,
    status: row.status,
    resultCounts: row.resultCounts,
    createdAt: row.createdAt.toISOString(),
    sentAt: row.sentAt?.toISOString() ?? null,
  };
}
