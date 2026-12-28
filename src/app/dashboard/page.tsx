import { headers } from "next/headers";
import { redirect } from "next/navigation";
import CivicFlow from "@/components/CivicFlow";
import { getSession } from "@/lib/auth";
import type { Account } from "@/lib/roles";

export const dynamic = "force-dynamic";
export default async function Dashboard() {
  const incoming = await headers();
  const response = await getSession(new Request("http://localhost/api/auth/session", { headers: { cookie: incoming.get("cookie") ?? "" } }));
  const { user } = await response.json() as { user?: Account };
  if (!response.ok || !user) redirect("/?signin=1");
  return <CivicFlow dashboard initialUser={user} />;
}
