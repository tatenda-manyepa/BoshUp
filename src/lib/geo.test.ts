import { afterEach, describe, expect, it, vi } from "vitest";
import { checkPostcode, lookupPostcode, normalisePostcode } from "./geo";

function reply(status: number, body: unknown = {}) {
  return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe("postcodes", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("normalises the format", () => {
    expect(normalisePostcode("m11ae")).toBe("M1 1AE");
    expect(normalisePostcode("not a postcode")).toBeNull();
  });

  it("finds a real postcode", async () => {
    vi.stubGlobal("fetch", reply(200, { result: { latitude: 53.48, longitude: -2.24, postcode: "M1 1AE" } }));
    expect(await checkPostcode("m1 1ae")).toEqual({ status: "found", lat: 53.48, lng: -2.24, postcode: "M1 1AE" });
  });

  it("says when Royal Mail doesn't list it", async () => {
    vi.stubGlobal("fetch", reply(404, { error: "Postcode not found" }));
    expect(await checkPostcode("ZZ1 1ZZ")).toEqual({ status: "not_found" });
    expect(await lookupPostcode("ZZ1 1ZZ")).toBeNull();
  });

  it("doesn't block people when the service is down", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await checkPostcode("M1 1AE")).toEqual({ status: "unavailable" });
  });

  it("rejects a badly formed postcode without calling out", async () => {
    const f = reply(200);
    vi.stubGlobal("fetch", f);
    expect(await checkPostcode("12345")).toEqual({ status: "invalid" });
    expect(f).not.toHaveBeenCalled();
  });
});
