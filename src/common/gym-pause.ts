import type { Request } from 'express';

export const GYM_PAUSED_STATUS = 'paused';
export const GYM_ACTIVE_STATUS = 'active';
export const GYM_PAUSED_MESSAGE = 'This gym account is paused';

export function isGymActive(status: string | null | undefined) {
  return !status || status === GYM_ACTIVE_STATUS;
}

export function isPauseExemptPath(path: string) {
  const clean = path.split('?')[0] ?? path;
  return (
    clean.includes('/auth/') ||
    clean.endsWith('/auth') ||
    clean.includes('/platform') ||
    clean.includes('/health') ||
    clean.includes('/public/') ||
    clean.includes('/payments/razorpay') ||
    clean.includes('/automation') ||
    clean.includes('/monitoring')
  );
}

export function gymSlugFromRequest(req: Request) {
  const query = req.query?.gymSlug;
  if (typeof query === 'string' && query.trim()) return query.trim().toLowerCase();
  const params = req.params?.gymSlug;
  if (typeof params === 'string' && params.trim()) return params.trim().toLowerCase();
  const body = req.body as { gymSlug?: unknown } | undefined;
  if (typeof body?.gymSlug === 'string' && body.gymSlug.trim()) {
    return body.gymSlug.trim().toLowerCase();
  }
  return null;
}
