export type Role = 'owner' | 'accountant';
export const hasRole = (role: unknown, allowed: Role[]) => allowed.includes(role as Role);
