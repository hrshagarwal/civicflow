export const ROLES = ["admin", "supervisor", "crew", "resident"] as const;
export type Role = typeof ROLES[number];
export type Account = { id: string; name: string; email: string; role: Role; city: "kanpur" | "saharanpur" | null; active: boolean };
export const ROLE_LABELS: Record<Role, string> = { admin: "Administrator", supervisor: "Ward supervisor", crew: "Sanitation crew", resident: "Resident" };
export const canAccessCity = (user: Account, city: string) => user.active && (user.role === "admin" || user.city === city);
export const canPlan = (user: Account | null, city: string) => !!user && canAccessCity(user, city) && ["admin", "supervisor"].includes(user.role);
export const canClear = (user: Account | null, city: string) => !!user && canAccessCity(user, city) && ["admin", "supervisor", "crew"].includes(user.role);
export function canEdit(user: Account, patch: object) {
  if (!user.active) return false;
  if (["admin", "supervisor"].includes(user.role)) return true;
  return user.role === "crew" && Object.keys(patch).every((k) => ["clear", "proof"].includes(k)) && "proof" in patch;
}
