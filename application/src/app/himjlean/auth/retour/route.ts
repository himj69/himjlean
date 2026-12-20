import type { NextRequest } from "next/server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { appPath, callbackPath, invitationPath, isInvitationToken, isMcpAuthorizationId, loginPath } from "@/lib/himjlean/paths";
import { getSupabase } from "@/lib/himjlean/supabase";

export async function GET(request: NextRequest) {
  const client = await getSupabase();
  const jar = await cookies();
  const mcp = jar.get("himjlean-mcp-return")?.value;
  const invitation = jar.get("himjlean-invitation-return")?.value;
  function finish() {
    jar.set("himjlean-mcp-return", "", { path: callbackPath, maxAge: 0 });
    jar.set("himjlean-invitation-return", "", { path: callbackPath, maxAge: 0 });
    if (mcp && isMcpAuthorizationId(mcp)) redirect(`/himjlean/auth/mcp?authorization_id=${mcp}`);
    redirect(isInvitationToken(invitation) ? invitationPath(invitation) : appPath);
  }
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  if (client && code) {
    const { error } = await client.auth.exchangeCodeForSession(code);
    if (!error) finish();
  }
  if (client && tokenHash) {
    const { error } = await client.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
    if (!error) finish();
  }
  redirect(`${loginPath}?erreur=lien`);
}
