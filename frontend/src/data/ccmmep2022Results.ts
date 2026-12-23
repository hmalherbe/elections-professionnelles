/** Résultats nationaux CCMMEP 2022 (Comité consultatif ministériel des
 * maîtres de l'enseignement privé) — élection unique au niveau national,
 * distincte des académies (jamais agrégée avec elles). Source : onglet
 * « Résultats CCMMEP » du fichier de dépouillement 2022 transmis par
 * l'administrateur général (PV officiel signé). 141 749 inscrits, 46 627
 * votants (32,89 % de participation), 1 009 bulletins blancs/nuls,
 * 45 618 suffrages exprimés, 10 sièges à pourvoir. */
export const CCMMEP_2022_NATIONAL: { entries: Array<{ os: string; votes: number; sieges: number }> } = {
  entries: [
    { os: "CFDT", votes: 14273, sieges: 3 },
    { os: "SPELC", votes: 11893, sieges: 3 },
    { os: "CFTC", votes: 11041, sieges: 3 },
    { os: "CGT", votes: 4303, sieges: 1 },
    { os: "SUNDEP", votes: 1124, sieges: 0 },
    { os: "SYNEP-CFE-CGC", votes: 760, sieges: 0 },
    { os: "SNEP-UNSA", votes: 687, sieges: 0 },
    { os: "SNALC", votes: 669, sieges: 0 },
    { os: "FO", votes: 664, sieges: 0 },
    { os: "STC", votes: 126, sieges: 0 },
    { os: "CNMEP", votes: 78, sieges: 0 },
  ],
};
