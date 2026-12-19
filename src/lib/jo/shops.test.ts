import { describe, expect, it } from "vitest";
import { findShops, mapsSearchLink, overpassQuery, parseShops } from "./shops";

const BASE = { lat: 51.2465, lng: -0.7605 }; // Aldershot

describe("shops near a job", () => {
  it("asks OpenStreetMap for named shops of the right kind nearby", () => {
    const q = overpassQuery("plumbing", BASE, 8000);
    expect(q).toContain('"shop"~"^(trade|plumbing|bathroom_furnishing|hardware|doityourself)$"');
    expect(q).toContain("around:8000,51.2465,-0.7605");
    expect(q).toContain('["name"]');
  });

  it("keeps named places, closest first, without duplicates", () => {
    const shops = parseShops(
      [
        { lat: 51.3, lng: -0.76, tags: { name: "Far Merchant" } } as never,
        { lat: 51.25, lon: -0.76, tags: { name: "Plumb Centre", "addr:street": "High Street", "addr:postcode": "GU11 1AA", opening_hours: "Mo-Fr 07:00-17:00" } },
        { center: { lat: 51.25, lon: -0.76 }, tags: { name: "Plumb Centre" } },
        { lat: 51.26, lon: -0.77, tags: { name: "Screwfix", brand: "Screwfix" } },
        { lat: 51.26, lon: -0.77, tags: { shop: "hardware" } },
        { lat: 51.33, lon: -0.76, tags: { name: "Toolstation", brand: "Toolstation" } },
      ],
      BASE,
    );
    expect(shops.map((s) => s.name)).toEqual(["Plumb Centre", "Screwfix", "Toolstation"]);
    expect(shops[0]).toMatchObject({ address: "High Street, GU11 1AA", opening_hours: "Mo-Fr 07:00-17:00" });
    expect(shops[0].miles).toBeLessThan(1);
    expect(shops[0].map).toContain("google.com/maps/search");
  });

  it("looks further out when nothing is close, and copes with the map service being down", async () => {
    const radii: string[] = [];
    const fetcher = (async (_url: string, init?: RequestInit) => {
      radii.push(decodeURIComponent(String(init?.body)).match(/around:(\d+)/)![1]);
      const elements = radii.length === 2 ? [{ lat: 51.3, lon: -0.76, tags: { name: "Builders Yard" } }] : [];
      return new Response(JSON.stringify({ elements }));
    }) as typeof fetch;
    expect((await findShops("building", BASE, fetcher)).map((s) => s.name)).toEqual(["Builders Yard"]);
    expect(radii).toEqual(["8000", "24000"]);

    const down = (async () => new Response("busy", { status: 429 })) as typeof fetch;
    expect(await findShops("building", BASE, down)).toEqual([]);
  });

  it("builds a Google Maps search link", () => {
    expect(mapsSearchLink("15mm fittings", "GU12 4GA")).toBe("https://www.google.com/maps/search/?api=1&query=15mm%20fittings%20near%20GU12%204GA");
  });
});
