export const Role = {
  GYM_ADMIN: 'GYM_ADMIN',
  MEMBER: 'MEMBER',
  TRAINER: 'TRAINER',
} as const;

export type RoleValue = (typeof Role)[keyof typeof Role];

export const PLATFORM_ROLE_HQ = 'ATHRA_HQ';

export type AuthUserPayload = {
  id: string;
  email: string;
  name: string;
  phone?: string | null;
  platformRole?: typeof PLATFORM_ROLE_HQ | null;
  roles: {
    gymId: string;
    gymSlug: string;
    gymName: string;
    gymStatus?: string;
    role: string;
  }[];
};

export type AuthTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

export type AuthSession = { user: AuthUserPayload } & AuthTokens;