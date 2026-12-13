import { Role, type AuthUserPayload } from '../auth/auth.types.js';

const PRIORITY = [Role.GYM_ADMIN, Role.TRAINER, Role.MEMBER] as const;

export type AthraAiRole = (typeof PRIORITY)[number];

export function primaryAthraAiRole(user: AuthUserPayload): AthraAiRole | null {
  for (const role of PRIORITY) {
    if (user.roles.some((r) => r.role === role)) return role;
  }
  return null;
}

export function roleBinding(
  user: AuthUserPayload,
  role: AthraAiRole,
): AuthUserPayload['roles'][number] | undefined {
  return user.roles.find((r) => r.role === role);
}