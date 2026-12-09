// Géographie de Marseille, simplifiée à partir des vraies coordonnées.
// Repère local en mètres : x vers l'est, z vers le sud, origine au Quai des Belges.

const LAT0 = 43.2950, LNG0 = 5.3745;
const MX = 111320 * Math.cos((LAT0 * Math.PI) / 180);
const MZ = 111130;
export const toXZ = (lat, lng) => [(lng - LNG0) * MX, (LAT0 - lat) * MZ];

const N = 43.3160, S = 43.2560, W = 5.3380, E = 5.4050;
const [minX, minZ] = toXZ(N, W);
const [maxX, maxZ] = toXZ(S, E);
export const BOUNDS = { minX, maxX, minZ, maxZ, w: maxX - minX, h: maxZ - minZ };

// Trait de côte du nord (La Joliette) au sud (plages du Prado), Vieux-Port inclus.
const COAST_LL = [
  [43.3165, 5.3560], [43.3100, 5.3578], [43.3040, 5.3598], [43.2998, 5.3612],
  [43.2978, 5.3590], [43.2962, 5.3592], [43.2955, 5.3615], [43.2953, 5.3640],   // J4, MuCEM, fort Saint-Jean
  [43.2959, 5.3670], [43.2962, 5.3700], [43.2962, 5.3725], [43.2957, 5.3742],   // Vieux-Port, rive nord
  [43.2940, 5.3742], [43.2934, 5.3715], [43.2933, 5.3680], [43.2936, 5.3650],   // Quai des Belges, rive sud
  [43.2936, 5.3632], [43.2932, 5.3605], [43.2928, 5.3578], [43.2914, 5.3562],   // fort Saint-Nicolas, Pharo
  [43.2903, 5.3550], [43.2880, 5.3530], [43.2858, 5.3500], [43.2836, 5.3472],   // Catalans, Vallon des Auffes
  [43.2812, 5.3455], [43.2795, 5.3480], [43.2778, 5.3520], [43.2758, 5.3560],   // Malmousque, Corniche
  [43.2735, 5.3598], [43.2710, 5.3625], [43.2684, 5.3652], [43.2655, 5.3686],
  [43.2626, 5.3714], [43.2600, 5.3730], [43.2575, 5.3736], [43.2530, 5.3742],   // Prado, David
];
export const COAST = COAST_LL.map(([a, b]) => toXZ(a, b));
export const LAND = [
  ...COAST,
  toXZ(43.2500, 5.4200),
  toXZ(43.3200, 5.4200),
  toXZ(43.3200, 5.3560),
];

// Décale une polyligne vers l'intérieur des terres (à droite en allant vers le sud).
function offsetLine(pts, d) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    return [p[0] + (dz / L) * d, p[1] - (dx / L) * d];
  });
}

const R = (name, w, ll, extra = {}) => ({ name, w, pts: ll.map(([a, b]) => toXZ(a, b)), ...extra });

export const ROADS = [
  R('La Canebière', 24, [[43.2955, 5.3752], [43.2968, 5.3790], [43.2980, 5.3825], [43.2989, 5.3856]]),
  R('Quai du Port', 16, [[43.2960, 5.3750], [43.2965, 5.3725], [43.2966, 5.3700], [43.2963, 5.3670], [43.2958, 5.3645]]),
  R('Quai des Belges', 20, [[43.2960, 5.3748], [43.2937, 5.3748]]),
  R('Quai de Rive-Neuve', 16, [[43.2937, 5.3747], [43.2930, 5.3715], [43.2929, 5.3680], [43.2931, 5.3650], [43.2931, 5.3630], [43.2928, 5.3605]]),
  R('Boulevard Charles-Livon', 14, [[43.2928, 5.3605], [43.2922, 5.3586], [43.2913, 5.3574]]),
  R('Rue de la République', 18, [[43.2962, 5.3735], [43.2985, 5.3712], [43.3005, 5.3690], [43.3030, 5.3668]]),
  R('Boulevard des Dames', 18, [[43.3030, 5.3668], [43.3036, 5.3720], [43.3040, 5.3775]]),
  R('Boulevard du Littoral', 22, [[43.2985, 5.3625], [43.3030, 5.3612], [43.3090, 5.3592], [43.3150, 5.3575]]),
  R('Boulevard d’Athènes', 14, [[43.2984, 5.3822], [43.3015, 5.3812]]),
  R('Rue de Rome', 14, [[43.2963, 5.3790], [43.2930, 5.3802], [43.2895, 5.3820], [43.2860, 5.3838]]),
  R('Rue Paradis', 13, [[43.2958, 5.3768], [43.2905, 5.3786], [43.2850, 5.3805], [43.2790, 5.3830]]),
  R('Cours Lieutaud', 16, [[43.2978, 5.3818], [43.2930, 5.3836], [43.2885, 5.3848], [43.2860, 5.3840]]),
  R('Avenue du Prado', 30, [[43.2860, 5.3838], [43.2790, 5.3880], [43.2723, 5.3922]]),
  R('Avenue du Prado (plages)', 26, [[43.2723, 5.3922], [43.2680, 5.3858], [43.2640, 5.3800], [43.2603, 5.3745]]),
  R('Boulevard Michelet', 24, [[43.2723, 5.3922], [43.2680, 5.3928], [43.2600, 5.3955]]),
  R('Boulevard Rabatau', 18, [[43.2790, 5.3880], [43.2782, 5.3960], [43.2775, 5.4040]]),
  R('Boulevard Baille', 16, [[43.2860, 5.3838], [43.2880, 5.3920], [43.2890, 5.4030]]),
  R('Boulevard Longchamp', 18, [[43.2989, 5.3856], [43.3012, 5.3900], [43.3040, 5.3938]]),
  R('Boulevard de la Libération', 18, [[43.2989, 5.3856], [43.3005, 5.3950], [43.3010, 5.4040]]),
  R('Montée de la Bonne Mère', 11, [[43.2929, 5.3700], [43.2900, 5.3712], [43.2875, 5.3725], [43.2858, 5.3730], [43.2846, 5.3722]]),
];
// La Corniche Kennedy suit la côte, 30 m à l'intérieur des terres.
ROADS.push({ name: 'Corniche Kennedy', w: 18, corniche: true, pts: offsetLine(COAST.slice(19, 34), 34) });
ROADS.forEach((r) => {
  r.len = [0];
  for (let i = 1; i < r.pts.length; i++) {
    r.len.push(r.len[i - 1] + Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1]));
  }
  r.total = r.len[r.len.length - 1];
});

// Quartiers et lieux (noms affichés + destinations des missions).
const P = (name, lat, lng, r = 220) => { const [x, z] = toXZ(lat, lng); return { name, x, z, r }; };
export const POIS = [
  P('Vieux-Port', 43.2950, 5.3745, 200), P('Le Panier', 43.2985, 5.3690), P('La Major', 43.2995, 5.3655, 150),
  P('MuCEM', 43.2967, 5.3612, 150), P('La Joliette', 43.3040, 5.3660, 300), P('Euroméditerranée', 43.3110, 5.3640, 350),
  P('Gare Saint-Charles', 43.3025, 5.3800, 200), P('Belsunce', 43.3000, 5.3770, 180), P('Noailles', 43.2965, 5.3820, 150),
  P('La Canebière', 43.2975, 5.3800, 150), P('Cours Julien', 43.2940, 5.3845, 180), P('Préfecture', 43.2905, 5.3790, 180),
  P('Castellane', 43.2858, 5.3838, 200), P('Notre-Dame de la Garde', 43.2840, 5.3713, 250), P('Saint-Victor', 43.2905, 5.3655, 180),
  P('Le Pharo', 43.2925, 5.3590, 180), P('Les Catalans', 43.2905, 5.3560, 150), P('Vallon des Auffes', 43.2856, 5.3510, 150),
  P('Malmousque', 43.2810, 5.3475, 200), P('Endoume', 43.2830, 5.3565, 250), P('Roucas-Blanc', 43.2760, 5.3630, 350),
  P('Périer', 43.2790, 5.3830, 300), P('Rond-point du Prado', 43.2723, 5.3922, 180), P('Stade Vélodrome', 43.2697, 5.3958, 250),
  P('Plages du Prado', 43.2600, 5.3740, 300), P('Longchamp', 43.3048, 5.3946, 250), P('Les Réformés', 43.2990, 5.3858, 150),
  P('La Timone', 43.2895, 5.3990, 300), P('Saint-Pierre', 43.2930, 5.4010, 300),
];

// Collines (gaussiennes) : la Bonne Mère domine la ville à ~150 m.
const H = (lat, lng, h, r) => { const [x, z] = toXZ(lat, lng); return { x, z, h, r }; };
export const HILLS = [
  H(43.2840, 5.3713, 146, 300), H(43.2770, 5.3620, 70, 420), H(43.2988, 5.3688, 28, 200),
  H(43.3030, 5.3800, 22, 280), H(43.2940, 5.3850, 30, 300), H(43.2835, 5.3560, 35, 280),
  H(43.2925, 5.3590, 16, 120), H(43.3048, 5.3946, 20, 300), H(43.2900, 5.4000, 25, 400),
];

// Parcs et zones sans immeubles.
const C = (lat, lng, r, kind = 'park') => { const [x, z] = toXZ(lat, lng); return { x, z, r, kind }; };
export const PARKS = [
  C(43.2842, 5.3714, 210, 'hill'), C(43.2925, 5.3588, 95), C(43.3052, 5.3950, 120), C(43.2590, 5.3790, 260),
  C(43.2700, 5.3600, 120, 'hill'), C(43.2785, 5.3600, 90, 'hill'),
];
export const NO_BUILD = [
  ...PARKS,
  C(43.2697, 5.3958, 190, 'site'),  // Vélodrome
  C(43.3030, 5.3805, 120, 'site'),  // Gare Saint-Charles
  C(43.2995, 5.3655, 95, 'site'),   // La Major
  C(43.2962, 5.3612, 110, 'site'),  // MuCEM / fort Saint-Jean
  C(43.2925, 5.3628, 70, 'site'),   // fort Saint-Nicolas
  C(43.2903, 5.3655, 45, 'site'),   // Saint-Victor
  C(43.3005, 5.3735, 35, 'site'),   // Porte d'Aix
  C(43.2990, 5.3858, 40, 'site'),   // Réformés
  C(43.2950, 5.3752, 60, 'site'),   // Ombrière
  C(43.3125, 5.3660, 60, 'site'),   // tour CMA CGM
  C(43.3100, 5.3650, 45, 'site'),   // tour La Marseillaise
];

// Les monuments (positions réelles).
const L = (lat, lng) => toXZ(lat, lng);
export const LANDMARKS = {
  garde: L(43.2840, 5.3713), ombriere: L(43.2950, 5.3752), fortJean: L(43.2957, 5.3622), mucem: L(43.2968, 5.3603),
  major: L(43.2995, 5.3655), fortNicolas: L(43.2925, 5.3630), pharo: L(43.2924, 5.3592), gare: L(43.3032, 5.3805),
  longchamp: L(43.3052, 5.3950), velodrome: L(43.2697, 5.3958), cmacgm: L(43.3125, 5.3660), marseillaise: L(43.3100, 5.3650),
  david: L(43.2603, 5.3738), victor: L(43.2903, 5.3655), porteAix: L(43.3005, 5.3735), reformes: L(43.2990, 5.3858),
  chateauIf: L(43.2799, 5.3254), frioul1: L(43.2870, 5.3080), frioul2: L(43.2770, 5.3050),
};
export const START = toXZ(43.2952, 5.3749); // Quai des Belges, devant l'Ombrière
