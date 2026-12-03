import { describe, expect, it } from "vitest";
import { parseDateEmargement } from "../dateEmargement.js";

describe("parseDateEmargement", () => {
  it("parse le format AAAAMMJJ HH:MM:SS", () => {
    const iso = parseDateEmargement("20221206 16:09:32");
    expect(iso).not.toBeNull();
    expect(iso).toContain("2022-12-06");
  });

  it("parse le format AAMMJJ HHMMSS", () => {
    const iso = parseDateEmargement("261203 090000");
    expect(iso).toContain("2026-12-03");
  });

  it("parse le format réel JJ/MM/AAAA HH:MM:SS (fichier national CCMMEP de décembre 2026)", () => {
    const iso = parseDateEmargement("03/12/2026 08:01:29");
    expect(iso).not.toBeNull();
    expect(iso).toContain("2026-12-03");
  });

  it("retourne null si absent", () => {
    expect(parseDateEmargement(null)).toBeNull();
    expect(parseDateEmargement("")).toBeNull();
  });
});
