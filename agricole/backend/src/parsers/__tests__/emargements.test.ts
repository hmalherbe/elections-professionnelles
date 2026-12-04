import { describe, expect, it } from "vitest";
import { buildEmargementRow, parseEmargementsJson } from "../emargements.js";

describe("buildEmargementRow — formats de champs établissement/corps", () => {
  it("reconnaît le format initialement supposé (corps/affectation)", () => {
    const [item] = parseEmargementsJson({
      items: [
        {
          nom: "DUPONT",
          prenom: "Marie",
          dateEmargement: "03/12/2026 08:01:29",
          corps: "Enseignants",
          affectation: "Lycée agricole de Test",
          referenceBulletin: "REF1",
        },
      ],
    });
    const row = buildEmargementRow(item, "scrutin1");
    expect(row).toMatchObject({
      nom: "DUPONT",
      prenom: "Marie",
      corps: "Enseignants",
      etablissement: "Lycée agricole de Test",
      votant: 1,
    });
  });

  it("reconnaît le format réel du fichier agricole de décembre 2026 (nomCollege/nomEtablissement, pas corps/affectation)", () => {
    const [item] = parseEmargementsJson({
      items: [
        {
          nomElection: "Election test",
          nomEtablissement: "Lycée agricole de Test",
          nomCollege: "Enseignants",
          nom: "DUPONT",
          prenom: "Marie",
          dateEmargement: "03/12/2026 08:01:29",
          referenceBulletin: "REF1",
        },
      ],
    });
    const row = buildEmargementRow(item, "scrutin1");
    expect(row).toMatchObject({
      nom: "DUPONT",
      prenom: "Marie",
      corps: "Enseignants",
      etablissement: "Lycée agricole de Test",
      votant: 1,
    });
  });

  it("n'invente pas d'établissement/corps quand aucun des deux noms de champs n'est présent", () => {
    const [item] = parseEmargementsJson({
      items: [{ nom: "DUPONT", prenom: "Marie", dateEmargement: null }],
    });
    const row = buildEmargementRow(item, "scrutin1");
    expect(row.corps).toBeNull();
    expect(row.etablissement).toBeNull();
    expect(row.votant).toBe(0);
  });
});
