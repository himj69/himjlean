import { expect, test } from "@playwright/test";
import { workspaceDestination } from "../../src/lib/himjlean/workspace-destination";
import { connectionStatus } from "../../src/lib/himjlean/installation";

test("un projet inaccessible retombe sur son organisation sans détour par la liste", async () => {
  const org = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const project = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  expect(await workspaceDestination(org, project, async () => true, async () => false)).toBe("/himjlean/app/organisations/" + org);
  expect(await workspaceDestination(org, project, async () => true, async () => true)).toBe("/himjlean/app/organisations/" + org + "/projets/" + project);
  expect(await workspaceDestination(org, project, async () => false, async () => true)).toBe("/himjlean/app");
});

test("un ancien appel ne présente pas un client révoqué comme connecté", () => {
  const now = Date.parse("2026-11-15T12:00:00Z");
  expect(connectionStatus(false, "2026-11-15T11:00:00Z", now)).toBe("disconnected");
  expect(connectionStatus(true, null, now)).toBe("unused");
  expect(connectionStatus(true, "2026-11-15T11:00:00Z", now)).toBe("recent");
  expect(connectionStatus(true, "2026-11-08T12:00:00Z", now)).toBe("inactive");
});
