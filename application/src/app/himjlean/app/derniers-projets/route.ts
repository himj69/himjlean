import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appPath, isId, organisationPath } from "@/lib/himjlean/paths";
import { requireUser } from "@/lib/himjlean/supabase";

export async function GET() {
  const { client, user } = await requireUser();
  const id = (await cookies()).get(`himjlean-organisation-${user.id}`)?.value;
  if (id && isId(id)) {
    const { data } = await client.from("himjlean_organisations").select("id").eq("id", id).maybeSingle();
    if (data) redirect(organisationPath(data.id));
  }
  redirect(appPath);
}
