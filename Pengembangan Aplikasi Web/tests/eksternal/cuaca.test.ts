import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { ambilCuaca } from "@/lib/eksternal/cuaca";

const balas = (fn: () => Promise<Response>) =>
  vi.stubGlobal("fetch", vi.fn(fn));

describe("ambilCuaca dengan fetch tiruan", () => {
  it("mengembalikan suhu dari respons valid", async () => {
    balas(async () =>
      Response.json({
        current: { time: "2026-11-30T13:30", temperature_2m: 29.4 },
      }),
    );

    expect(await ambilCuaca()).toEqual({
      suhuC: 29.4,
      waktu: "2026-11-30T13:30",
    });
    expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain(
      "current=temperature_2m",
    );
  });

  it("null bila layanan membalas 503", async () => {
    balas(async () => new Response("sibuk", { status: 503 }));
    expect(await ambilCuaca()).toBeNull();
  });

  it("null bila format respons berubah", async () => {
    balas(async () => Response.json({ current: { temp: "panas" } }));
    expect(await ambilCuaca()).toBeNull();
  });

  it("null bila waktu tunggu habis", async () => {
    balas(async () => {
      throw new DOMException("habis", "TimeoutError");
    });
    expect(await ambilCuaca()).toBeNull();
  });
});
