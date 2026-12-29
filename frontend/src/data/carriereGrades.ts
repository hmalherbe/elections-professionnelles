// Grilles de carrière des enseignants (grade -> échelle -> échelon -> indice)
// extraites de "2026-03-18_Suivi_carriere_enseignants_CCMA_avancement_v_jym.xlsm",
// onglet "Données" (table Grade/Echelle/Degré/Accès lignes 44-69, grilles
// Echelon/Indice/Durée par échelle) — données figées transmises par
// l'administrateur général. Ne couvre que les enseignants (pas les
// personnels des Ogec, absents de ce fichier : voir Strate/Type d'accès au
// grade dans CarriereModal.tsx, laissés en saisie libre faute de grille.

export interface CarriereGrade {
  grade: string;
  echelle: string;
  degre: number;
  accesHorsClasse: boolean;
  accesClasseExceptionnelle: boolean;
}

export interface CarriereEchelon {
  echelon: string;
  suivant: string;
  indice: number;
  duree: number | "MAX";
}

export const CARRIERE_GRADES: CarriereGrade[] = [
  {
    "grade": "AGREGE",
    "echelle": "AGR",
    "degre": 2,
    "accesHorsClasse": true,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "AECE",
    "echelle": "AECE",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "CERTIFIE",
    "echelle": "PROFS",
    "degre": 2,
    "accesHorsClasse": true,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "PEPS",
    "echelle": "PROFS",
    "degre": 2,
    "accesHorsClasse": true,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "PLP",
    "echelle": "PROFS",
    "degre": 2,
    "accesHorsClasse": true,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "Prof. Ecoles",
    "echelle": "PROFS",
    "degre": 1,
    "accesHorsClasse": true,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "CERTIFIE HC",
    "echelle": "HC_PROFS",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": true
  },
  {
    "grade": "PEPS HC",
    "echelle": "HC_PROFS",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": true
  },
  {
    "grade": "PLP HC",
    "echelle": "HC_PROFS",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": true
  },
  {
    "grade": "Prof. Ecoles HC",
    "echelle": "HC_PROFS",
    "degre": 1,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": true
  },
  {
    "grade": "AGREGE HC",
    "echelle": "HC_AGR",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": true
  },
  {
    "grade": "CERTIFIE BI-ADMISSIBLE",
    "echelle": "BI_ADM",
    "degre": 2,
    "accesHorsClasse": true,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "PEPS BI-ADMISSIBLE",
    "echelle": "BI_ADM",
    "degre": 2,
    "accesHorsClasse": true,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "PLP BI-ADMISSIBLE",
    "echelle": "BI_ADM",
    "degre": 2,
    "accesHorsClasse": true,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "PEGC-CE d'EPS",
    "echelle": "PEGC",
    "degre": 2,
    "accesHorsClasse": true,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "Instituteur",
    "echelle": "INSTIT",
    "degre": 1,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "PEGC-CE d'EPS HC",
    "echelle": "HC_PEGC",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": true
  },
  {
    "grade": "MA 1",
    "echelle": "MA_1",
    "degre": 1,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "MA 2",
    "echelle": "MA_2",
    "degre": 1,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "CERTIFIE EXC",
    "echelle": "EXC_PROFS",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "PEPS EXC",
    "echelle": "EXC_PROFS",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "PLP EXC",
    "echelle": "EXC_PROFS",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "Prof. Ecoles EXC",
    "echelle": "EXC_PROFS",
    "degre": 1,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "AGREGE EXC",
    "echelle": "EXC_AGR",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  },
  {
    "grade": "PEGC-CE d'EPS EXC",
    "echelle": "EXC_PEGC",
    "degre": 2,
    "accesHorsClasse": false,
    "accesClasseExceptionnelle": false
  }
];

export const CARRIERE_ECHELLE_GRIDS: Record<string, CarriereEchelon[]> = {
  "AGR": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 455,
      "duree": 1
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 503,
      "duree": 1
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 518,
      "duree": 2
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 547,
      "duree": 2
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 584,
      "duree": 2.5
    },
    {
      "echelon": "6",
      "suivant": "7",
      "indice": 623,
      "duree": 3
    },
    {
      "echelon": "7",
      "suivant": "8",
      "indice": 664,
      "duree": 3
    },
    {
      "echelon": "8",
      "suivant": "9",
      "indice": 715,
      "duree": 3.5
    },
    {
      "echelon": "9",
      "suivant": "10",
      "indice": 762,
      "duree": 4
    },
    {
      "echelon": "10",
      "suivant": "11",
      "indice": 805,
      "duree": 4
    },
    {
      "echelon": "11",
      "suivant": "11",
      "indice": 835,
      "duree": "MAX"
    }
  ],
  "EXC_AGR": [
    {
      "echelon": "1",
      "suivant": "A1",
      "indice": 835,
      "duree": 2.5
    },
    {
      "echelon": "A1",
      "suivant": "A2",
      "indice": 895,
      "duree": 1
    },
    {
      "echelon": "A2",
      "suivant": "A3",
      "indice": 930,
      "duree": 1
    },
    {
      "echelon": "A3",
      "suivant": "B2",
      "indice": 977,
      "duree": 1
    },
    {
      "echelon": "B1",
      "suivant": "B2",
      "indice": 977,
      "duree": 1
    },
    {
      "echelon": "B2",
      "suivant": "B3",
      "indice": 1018,
      "duree": 1
    },
    {
      "echelon": "B3",
      "suivant": "B3",
      "indice": 1072,
      "duree": "MAX"
    }
  ],
  "AECE": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 337,
      "duree": 1
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 355,
      "duree": 1
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 376,
      "duree": 1
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 392,
      "duree": 2
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 410,
      "duree": 3
    },
    {
      "echelon": "6",
      "suivant": "7",
      "indice": 436,
      "duree": 3
    },
    {
      "echelon": "7",
      "suivant": "8",
      "indice": 455,
      "duree": 3
    },
    {
      "echelon": "8",
      "suivant": "9",
      "indice": 481,
      "duree": 3.5
    },
    {
      "echelon": "9",
      "suivant": "10",
      "indice": 511,
      "duree": 3.5
    },
    {
      "echelon": "10",
      "suivant": "11",
      "indice": 542,
      "duree": 4.5
    },
    {
      "echelon": "11",
      "suivant": "11",
      "indice": 565,
      "duree": "MAX"
    }
  ],
  "EXC_PROFS": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 700,
      "duree": 2
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 740,
      "duree": 2
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 780,
      "duree": 2.5
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 835,
      "duree": 3
    },
    {
      "echelon": "5",
      "suivant": "A2",
      "indice": 895,
      "duree": 1
    },
    {
      "echelon": "A2",
      "suivant": "A3",
      "indice": 930,
      "duree": 1
    },
    {
      "echelon": "A3",
      "suivant": "A3",
      "indice": 977,
      "duree": "MAX"
    }
  ],
  "BI_ADM": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 407,
      "duree": 1
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 445,
      "duree": 1
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 452,
      "duree": 2
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 473,
      "duree": 2
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 501,
      "duree": 2.5
    },
    {
      "echelon": "6",
      "suivant": "7",
      "indice": 525,
      "duree": 3
    },
    {
      "echelon": "7",
      "suivant": "8",
      "indice": 551,
      "duree": 3
    },
    {
      "echelon": "8",
      "suivant": "9",
      "indice": 593,
      "duree": 3.5
    },
    {
      "echelon": "9",
      "suivant": "10",
      "indice": 635,
      "duree": 4
    },
    {
      "echelon": "10",
      "suivant": "11",
      "indice": 675,
      "duree": 4
    },
    {
      "echelon": "11",
      "suivant": "11",
      "indice": 703,
      "duree": "MAX"
    }
  ],
  "EXC_PEGC": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 626,
      "duree": 1
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 678,
      "duree": 2.5
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 720,
      "duree": 2.5
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 768,
      "duree": 2.5
    },
    {
      "echelon": "5",
      "suivant": "5",
      "indice": 811,
      "duree": 3
    },
    {
      "echelon": "6",
      "suivant": "6",
      "indice": 821,
      "duree": "MAX"
    }
  ],
  "PROFS": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 395,
      "duree": 1
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 446,
      "duree": 1
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 453,
      "duree": 2
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 466,
      "duree": 2
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 481,
      "duree": 2.5
    },
    {
      "echelon": "6",
      "suivant": "7",
      "indice": 497,
      "duree": 3
    },
    {
      "echelon": "7",
      "suivant": "8",
      "indice": 524,
      "duree": 3
    },
    {
      "echelon": "8",
      "suivant": "9",
      "indice": 562,
      "duree": 3.5
    },
    {
      "echelon": "9",
      "suivant": "10",
      "indice": 595,
      "duree": 4
    },
    {
      "echelon": "10",
      "suivant": "11",
      "indice": 634,
      "duree": 4
    },
    {
      "echelon": "11",
      "suivant": "11",
      "indice": 678,
      "duree": "MAX"
    }
  ],
  "INSTIT": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 361,
      "duree": 0.75
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 371,
      "duree": 0.75
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 383,
      "duree": 1
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 390,
      "duree": 1.5
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 400,
      "duree": 1.5
    },
    {
      "echelon": "6",
      "suivant": "7",
      "indice": 413,
      "duree": 1.5
    },
    {
      "echelon": "7",
      "suivant": "8",
      "indice": 422,
      "duree": 3
    },
    {
      "echelon": "8",
      "suivant": "9",
      "indice": 443,
      "duree": 3.5
    },
    {
      "echelon": "9",
      "suivant": "10",
      "indice": 464,
      "duree": 4
    },
    {
      "echelon": "10",
      "suivant": "11",
      "indice": 499,
      "duree": 4
    },
    {
      "echelon": "11",
      "suivant": "11",
      "indice": 538,
      "duree": "MAX"
    }
  ],
  "PEGC": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 335,
      "duree": 1
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 353,
      "duree": 1.5
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 373,
      "duree": 1.5
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 390,
      "duree": 2.5
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 408,
      "duree": 3
    },
    {
      "echelon": "6",
      "suivant": "7",
      "indice": 429,
      "duree": 3
    },
    {
      "echelon": "7",
      "suivant": "8",
      "indice": 448,
      "duree": 3
    },
    {
      "echelon": "8",
      "suivant": "9",
      "indice": 472,
      "duree": 3.5
    },
    {
      "echelon": "9",
      "suivant": "10",
      "indice": 496,
      "duree": 3.5
    },
    {
      "echelon": "10",
      "suivant": "11",
      "indice": 525,
      "duree": 3.5
    },
    {
      "echelon": "11",
      "suivant": "11",
      "indice": 554,
      "duree": "MAX"
    }
  ],
  "HC_AGR": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 762,
      "duree": 2
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 805,
      "duree": 2
    },
    {
      "echelon": "3",
      "suivant": "A1",
      "indice": 835,
      "duree": 3
    },
    {
      "echelon": "A1",
      "suivant": "A2",
      "indice": 895,
      "duree": 1
    },
    {
      "echelon": "A2",
      "suivant": "A3",
      "indice": 930,
      "duree": 1
    },
    {
      "echelon": "A3",
      "suivant": "A3",
      "indice": 977,
      "duree": "MAX"
    }
  ],
  "HC_PROFS": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 595,
      "duree": 2
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 629,
      "duree": 2
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 673,
      "duree": 2.5
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 720,
      "duree": 2.5
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 768,
      "duree": 3
    },
    {
      "echelon": "6",
      "suivant": "7",
      "indice": 811,
      "duree": 3
    },
    {
      "echelon": "7",
      "suivant": "7",
      "indice": 826,
      "duree": "MAX"
    }
  ],
  "HC_PEGC": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 471,
      "duree": 2
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 495,
      "duree": 3
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 524,
      "duree": 3
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 553,
      "duree": 3
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 626,
      "duree": 3
    },
    {
      "echelon": "6",
      "suivant": "6",
      "indice": 672,
      "duree": "MAX"
    }
  ],
  "MA_1": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 357,
      "duree": 3
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 381,
      "duree": 3
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 400,
      "duree": 3
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 421,
      "duree": 4
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 444,
      "duree": 4
    },
    {
      "echelon": "6",
      "suivant": "7",
      "indice": 465,
      "duree": 4
    },
    {
      "echelon": "7",
      "suivant": "8",
      "indice": 489,
      "duree": 4
    },
    {
      "echelon": "8",
      "suivant": "8",
      "indice": 512,
      "duree": "MAX"
    }
  ],
  "MA_2": [
    {
      "echelon": "1",
      "suivant": "2",
      "indice": 326,
      "duree": 3
    },
    {
      "echelon": "2",
      "suivant": "3",
      "indice": 340,
      "duree": 3
    },
    {
      "echelon": "3",
      "suivant": "4",
      "indice": 356,
      "duree": 3
    },
    {
      "echelon": "4",
      "suivant": "5",
      "indice": 378,
      "duree": 4
    },
    {
      "echelon": "5",
      "suivant": "6",
      "indice": 389,
      "duree": 4
    },
    {
      "echelon": "6",
      "suivant": "7",
      "indice": 400,
      "duree": 4
    },
    {
      "echelon": "7",
      "suivant": "8",
      "indice": 421,
      "duree": 4
    },
    {
      "echelon": "8",
      "suivant": "8",
      "indice": 452,
      "duree": "MAX"
    }
  ]
};

export function echelonsFor(echelle: string): CarriereEchelon[] {
  return CARRIERE_ECHELLE_GRIDS[echelle] ?? [];
}

export function indiceFor(echelle: string, echelon: string): number | null {
  return echelonsFor(echelle).find((e) => e.echelon === echelon)?.indice ?? null;
}

