import { getMcpConfig } from "@/lib/himjlean/mcp-config";

export function GET() {
  const config = getMcpConfig();
  if (!config) return new Response(null, { status: 404 });
  return Response.json({
    resource: config.resource,
    authorization_servers: [config.issuer],
    bearer_methods_supported: ["header"],
    resource_name: "himjlean",
  });
}
