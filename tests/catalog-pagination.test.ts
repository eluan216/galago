import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  pruneStaleOffers,
  syncCatalogActivation,
} from "../lib/catalog/sync-cleanup";
import {
  catalogActivationPlan,
  isStaleCatalogOffer,
  liveOfferCodeSet,
  staleCatalogOfferIds,
} from "../lib/providers/owlet-catalog";
import { fetchAllRows, PAGE_SIZE } from "../lib/supabase/paginate";

type Row = Record<string, unknown> & { id: string };

type Filter =
  | { kind: "eq"; column: string; value: unknown }
  | { kind: "in"; column: string; values: unknown[] };

class FakeQuery {
  private filters: Filter[] = [];
  private orderBy: { column: string; ascending: boolean } | null = null;
  private rangeFrom: number | null = null;
  private rangeTo: number | null = null;
  private mode: "select" | "update" = "select";
  private updateValues: Record<string, unknown> | null = null;

  constructor(
    private readonly table: Row[],
    private readonly maxRows: number
  ) {}

  select(_columns?: string) {
    this.mode = "select";
    return this;
  }

  update(values: Record<string, unknown>) {
    this.mode = "update";
    this.updateValues = values;
    return this;
  }

  eq(column: string, value: unknown) {
    this.filters.push({ kind: "eq", column, value });
    return this;
  }

  in(column: string, values: unknown[]) {
    this.filters.push({ kind: "in", column, values });
    return this;
  }

  order(column: string, options?: { ascending?: boolean }) {
    this.orderBy = { column, ascending: options?.ascending !== false };
    return this;
  }

  range(from: number, to: number) {
    this.rangeFrom = from;
    this.rangeTo = to;
    return this;
  }

  then<TResult1 = { data: Row[] | null; error: null }, TResult2 = never>(
    resolve?:
      | ((value: { data: Row[] | null; error: null }) => TResult1 | PromiseLike<TResult1>)
      | null,
    reject?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null
  ) {
    return this.execute().then(resolve, reject);
  }

  private matchingRows() {
    return this.table.filter((row) =>
      this.filters.every((filter) => {
        if (filter.kind === "eq") return row[filter.column] === filter.value;
        return filter.values.includes(row[filter.column]);
      })
    );
  }

  private async execute(): Promise<{ data: Row[] | null; error: null }> {
    const matched = this.matchingRows();
    if (this.mode === "update") {
      for (const row of matched) {
        Object.assign(row, this.updateValues);
      }
      return { data: matched, error: null };
    }

    const ordered = [...matched];
    if (this.orderBy) {
      const { column, ascending } = this.orderBy;
      ordered.sort((a, b) => {
        const left = String(a[column] ?? "");
        const right = String(b[column] ?? "");
        return ascending ? left.localeCompare(right) : right.localeCompare(left);
      });
    }

    const start = this.rangeFrom ?? 0;
    const requestedEnd =
      this.rangeTo == null ? start + this.maxRows - 1 : this.rangeTo;
    const cappedEnd = Math.min(requestedEnd, start + this.maxRows - 1);
    return { data: ordered.slice(start, cappedEnd + 1), error: null };
  }
}

function createFakeAdmin(tables: {
  offers: Row[];
  services: Row[];
  platforms: Row[];
}): SupabaseClient {
  return {
    from(table: "offers" | "services" | "platforms") {
      return new FakeQuery(tables[table], PAGE_SIZE);
    },
  } as unknown as SupabaseClient;
}

function padId(prefix: string, index: number) {
  return `${prefix}-${String(index).padStart(5, "0")}`;
}

test("fetchAllRows walks every PostgREST page past the 1,000-row cap", async () => {
  const source = Array.from({ length: 2350 }, (_, index) => ({
    id: padId("row", index),
  }));
  const seenRanges: Array<[number, number]> = [];

  const rows = await fetchAllRows<(typeof source)[number]>(async (from, to) => {
    seenRanges.push([from, to]);
    return { data: source.slice(from, to + 1), error: null };
  });

  assert.equal(PAGE_SIZE, 1000);
  assert.equal(rows.length, 2350);
  assert.equal(rows[0]?.id, "row-00000");
  assert.equal(rows[1000]?.id, "row-01000");
  assert.equal(rows[2349]?.id, "row-02349");
  assert.deepEqual(seenRanges, [
    [0, 999],
    [1000, 1999],
    [2000, 2999],
  ]);
});

test("stale pruning deactivates missing codes and null NGN rates", () => {
  const live = liveOfferCodeSet(["10", "11"]);
  assert.equal(
    isStaleCatalogOffer({ provider_code: "10", rate_ngn: 4.5 }, live),
    false
  );
  assert.equal(
    isStaleCatalogOffer({ provider_code: "99", rate_ngn: 4.5 }, live),
    true
  );
  assert.equal(
    isStaleCatalogOffer({ provider_code: "10", rate_ngn: null }, live),
    true
  );

  const staleIds = staleCatalogOfferIds(
    [
      { id: "keep", provider_code: "10", rate_ngn: 4.5 },
      { id: "gone", provider_code: "99", rate_ngn: 4.5 },
      { id: "legacy", provider_code: "10", rate_ngn: null },
    ],
    ["10", "11"]
  );
  assert.deepEqual(staleIds, ["gone", "legacy"]);
});

test("activation restores services and platforms that still have live offers", () => {
  const plan = catalogActivationPlan({
    activeOffers: [{ service_id: "svc-live" }, { service_id: "svc-page2" }],
    services: [
      { id: "svc-live", platform_id: "apple-music", is_active: true },
      { id: "svc-page2", platform_id: "quora", is_active: false },
      { id: "svc-empty", platform_id: "empty-net", is_active: true },
    ],
    platforms: [
      { id: "apple-music", is_active: true },
      { id: "quora", is_active: false },
      { id: "empty-net", is_active: true },
    ],
  });

  assert.deepEqual(plan.activateServiceIds, ["svc-page2"]);
  assert.deepEqual(plan.deactivateServiceIds, ["svc-empty"]);
  assert.deepEqual(plan.activatePlatformIds, ["quora"]);
  assert.deepEqual(plan.deactivatePlatformIds, ["empty-net"]);
});

test("cleanup pagination sees page 2+ offers, services, and platforms", async () => {
  const liveCodes = Array.from({ length: 1100 }, (_, index) => String(index + 1));
  const offers: Row[] = [];
  const services: Row[] = [];
  const platforms: Row[] = [];

  for (let i = 0; i < 1100; i += 1) {
    platforms.push({
      id: padId("plat", i),
      // Page-2 platforms were invisible to the unpaginated cleanup read.
      is_active: i < 1000,
    });
  }

  for (let i = 0; i < 1100; i += 1) {
    const serviceId = padId("svc", i);
    const platformId = padId("plat", i);
    services.push({
      id: serviceId,
      name: `Service ${i}`,
      platform_id: platformId,
      // Page-2 services were wrongly deactivated by the 1,000-row read.
      is_active: i < 1000,
    });
    offers.push({
      id: padId("off", i),
      provider_code: String(i + 1),
      rate_ngn: 5 + (i % 7),
      service_id: serviceId,
      is_active: true,
    });
  }

  // Empty catalogue rows that should stay or become inactive.
  services.push({
    id: padId("svc", 1100),
    name: "Empty service",
    platform_id: padId("plat", 1100),
    is_active: true,
  });
  platforms.push({
    id: padId("plat", 1100),
    is_active: true,
  });

  // 33 leftover active offers from before NGN pricing, all on page 2+.
  for (let i = 0; i < 33; i += 1) {
    offers.push({
      id: padId("old", i),
      provider_code: `legacy-${i}`,
      rate_ngn: null,
      service_id: padId("svc", 1042),
      is_active: true,
    });
  }

  // A live offer whose service and platform sit on page 2 of those tables.
  const page2Service = services[1042]!;
  page2Service.is_active = false;
  const page2Platform = platforms[1042]!;
  page2Platform.is_active = false;

  const admin = createFakeAdmin({ offers, services, platforms });

  const unpaginatedOffers = offers.filter((row) => row.is_active === true).slice(0, PAGE_SIZE);
  assert.equal(unpaginatedOffers.length, PAGE_SIZE);
  assert.equal(
    unpaginatedOffers.some((row) => String(row.provider_code).startsWith("legacy-")),
    false,
    "legacy offers must sit past the first PostgREST page"
  );

  const pruned = await pruneStaleOffers(admin, liveCodes);
  assert.equal(pruned, 33);
  assert.equal(
    offers.filter((row) => String(row.provider_code).startsWith("legacy-") && row.is_active)
      .length,
    0
  );
  assert.equal(
    offers.filter((row) => row.is_active === true).length,
    1100
  );

  await syncCatalogActivation(admin);

  assert.equal(page2Service.is_active, true);
  assert.equal(page2Platform.is_active, true);
  assert.equal(services.find((row) => row.id === padId("svc", 1100))?.is_active, false);
  assert.equal(platforms.find((row) => row.id === padId("plat", 1100))?.is_active, false);

  for (let i = 0; i < 1100; i += 1) {
    assert.equal(
      services[i]?.is_active,
      true,
      `service ${services[i]?.id} still has an active offer`
    );
    assert.equal(
      platforms[i]?.is_active,
      true,
      `platform ${platforms[i]?.id} still has an active offer`
    );
  }
});

test("catalog sync source pages cleanup reads and batches id updates", () => {
  const route = readFileSync("app/api/catalog/sync/route.ts", "utf8");
  const cleanup = readFileSync("lib/catalog/sync-cleanup.ts", "utf8");
  const helper = readFileSync("lib/supabase/paginate.ts", "utf8");

  assert.match(helper, /export const PAGE_SIZE = 1000/);
  assert.match(helper, /from \+ PAGE_SIZE - 1/);
  assert.match(cleanup, /\.order\("id", \{ ascending: true \}\)/);
  assert.match(cleanup, /\.range\(from, to\)/);
  assert.match(cleanup, /rate_ngn/);
  assert.match(cleanup, /chunkIds/);
  assert.match(route, /fetchCatalogServiceKeys/);
  assert.match(route, /pruneStaleOffers/);
  assert.match(route, /syncCatalogActivation/);
  assert.doesNotMatch(
    route,
    /\.from\("offers"\)\s*\n\s*\.select\([^)]+\)\s*\n\s*\.eq\("is_active", true\);/
  );
});
