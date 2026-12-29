import { afterEach, expect, it, vi } from "vitest";
import { queryClient } from "./queryClient";
import { ownerPropertiesQuery, startPageData, studentDashboardQuery } from "./dashboardQueries";

afterEach(() => {
  queryClient.clear();
  vi.unstubAllGlobals();
});

it("reuses the property list request when the page finishes loading", async () => {
  const fetcher = vi.fn(async () => Response.json([{ id: "p1" }]));
  vi.stubGlobal("fetch", fetcher);
  const pending = startPageData("/owner/properties");
  const rows = await queryClient.fetchQuery(ownerPropertiesQuery);
  await pending;
  expect(rows).toEqual([{ id: "p1" }]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(fetcher.mock.calls[0]).toContain("/api/owner/properties");
});

it("shares stay data between student pages and honors an invalidation", async () => {
  const fetcher = vi.fn(async () => Response.json({ stay: null }));
  vi.stubGlobal("fetch", fetcher);
  await startPageData("/student");
  await startPageData("/student/stay");
  await startPageData("/messages");
  expect(fetcher).toHaveBeenCalledTimes(1);
  await queryClient.invalidateQueries({ queryKey: studentDashboardQuery.queryKey });
  await startPageData("/student/stay");
  expect(fetcher).toHaveBeenCalledTimes(2);
});
