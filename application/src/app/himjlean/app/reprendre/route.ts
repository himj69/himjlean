import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/himjlean/supabase";
import { isId } from "@/lib/himjlean/paths";
import { workspaceDestination } from "@/lib/himjlean/workspace-destination";

export async function GET(request: Request) {
  const { client, user } = await requireUser();
  const params = new URL(request.url).searchParams;
  const orgId = params.get("organisation");
  const explicit = orgId !== null && isId(orgId);
  const remembered = (await cookies()).get(`himjlean-organisation-${user.id}`)?.value ?? null;
  redirect(await workspaceDestination(
    explicit ? orgId : remembered,
    explicit ? params.get("projet") : null,
    async id => Boolean((await client.from("himjlean_organisations").select("id").eq("id", id).maybeSingle()).data),
    async (org, id) => Boolean((await client.from("himjlean_projects").select("id").eq("organisation_id", org).eq("id", id).maybeSingle()).data),
  ));
}
