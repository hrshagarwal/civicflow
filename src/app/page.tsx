import { headers } from "next/headers";
import { redirect } from "next/navigation";
import AuthPage from "@/components/AuthPage";
import { getSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export default async function Home() {
  const incoming = await headers();
  const response = await getSession(new Request("http://localhost/api/auth/session", { headers: { cookie: incoming.get("cookie") ?? "" } }));
  const { user, local } = await response.json();
  if (response.ok && user) redirect(`/dashboard?city=${user.city ?? "kanpur"}`);
  return <AuthPage demoEnabled={response.ok && local === true} />;
}
