import { redirect } from "next/navigation";
import { appPath, productPath } from "@/lib/himjlean/paths";
import { getUser } from "@/lib/himjlean/supabase";

export async function GET() {
  redirect(await getUser() ? appPath : productPath);
}
