interface GlassMaterialBase {
  filterId: string;
  refractionAmount: number;
  dispersion?: number;
  dispersionLimitPx?: number;
}
export interface Corners {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}
export interface RefractionRegions extends Corners {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface PerimeterRefractionMaterial extends GlassMaterialBase {
  geometry: 'perimeter';
  bezelWidth: number;
  sampleScale?: number;
  borderRadius: number | Corners;
  refraction?: Partial<RefractionRegions>;
  transitionWidth?: number;
  superellipseK?: number;
  normalRadiusScale?: number;
}
export interface CapsuleRefractionMaterial extends GlassMaterialBase {
  geometry: 'capsule';
  orientation: 'horizontal' | 'vertical';
  mapDiameter: number;
  bezelRatio: number;
}
export interface LensRefractionMaterial extends GlassMaterialBase {
  geometry: 'lens';
  width: number;
  height: number;
  padding: number;
  mapWidth: number;
  mapHeight: number;
  centerScale: [number, number];
  rimStrength: [number, number];
  rimStart: number;
  endStrength?: number;
}
export type GlassMaterial = PerimeterRefractionMaterial | CapsuleRefractionMaterial | LensRefractionMaterial;
export const glassDefaults = {
  sampleScale: 2,
  dispersion: 0,
  dispersionLimitPx: 1.25,
  superellipseK: 1.4,
  normalRadiusScale: 1.5,
  transitionWidth: 6,
} as const;
export function cornerRadii(value: PerimeterRefractionMaterial['borderRadius'], scale = 1): Corners {
  if (typeof value === 'number') {
    const radius = value * scale;
    return { topLeft: radius, topRight: radius, bottomRight: radius, bottomLeft: radius };
  }
  const { topLeft, topRight, bottomRight, bottomLeft } = value;
  return {
    topLeft: topLeft * scale,
    topRight: topRight * scale,
    bottomRight: bottomRight * scale,
    bottomLeft: bottomLeft * scale,
  };
}
function perimeterVariants(
  preset: Omit<PerimeterRefractionMaterial, 'geometry' | 'superellipseK'>,
): PerimeterRefractionMaterial[] {
  const base = { ...preset, geometry: 'perimeter' } as const;
  return [
    { ...base, borderRadius: cornerRadii(preset.borderRadius, glassDefaults.superellipseK) },
    { ...base, filterId: preset.filterId + '-round', superellipseK: 1 },
  ];
}
const capsule = {
  geometry: 'capsule',
  orientation: 'horizontal',
  mapDiameter: 192,
  bezelRatio: 0.32,
  refractionAmount: 12,
} as const;
const dispersionStrength = 0.275;
const thumbLens = {
  geometry: 'lens',
  mapWidth: 150,
  mapHeight: 108,
  refractionAmount: 1,
  dispersion: dispersionStrength,
  dispersionLimitPx: 0.34,
} as const;
const dockStrip = {
  geometry: 'perimeter',
  borderRadius: 0,
  bezelWidth: 16,
  refractionAmount: 18,
} as const;
type FilterGroup = 'glass' | 'preview' | 'superfusion';
type FilterPreset = GlassMaterial & { output?: 'svg' | 'data-url' };
export const liquidGlassMaterials: Record<FilterGroup, readonly FilterPreset[]> = {
  glass: [
    ...perimeterVariants({
      filterId: 'neo-liquidglass-menu',
      borderRadius: 10,
      bezelWidth: 16,
      refractionAmount: 18,
    }),
    ...perimeterVariants({
      filterId: 'neo-liquidglass-tooltip',
      borderRadius: 6,
      bezelWidth: 8,
      refractionAmount: 12,
    }),
    ...perimeterVariants({
      filterId: 'neo-liquidglass-status',
      borderRadius: { topLeft: 6, topRight: 0, bottomRight: 0, bottomLeft: 0 },
      refraction: { topLeft: 1, top: 1, left: 1 },
      bezelWidth: 8,
      refractionAmount: 12,
    }),
    { ...capsule, filterId: 'neo-liquidglass-capsule' },
    {
      ...thumbLens,
      filterId: 'neo-liquidglass-switch',
      width: 23.34375,
      height: 15.1875,
      padding: 3,
      centerScale: [1.38, 1.28],
      rimStrength: [0.36, 0.66],
      rimStart: 0.86,
    },
    {
      ...thumbLens,
      filterId: 'neo-liquidglass-slider',
      output: 'data-url',
      width: 27,
      height: 18,
      padding: 0,
      centerScale: [1.01, 1],
      rimStrength: [0.22, 0.78],
      rimStart: 0.84,
      endStrength: 0.42,
    },
    ...perimeterVariants({
      filterId: 'neo-liquidglass-dialog',
      borderRadius: 14,
      bezelWidth: 20,
      refractionAmount: 21,
    }),
    ...perimeterVariants({
      filterId: 'neo-liquidglass-sheet',
      borderRadius: { topLeft: 14, topRight: 14, bottomRight: 0, bottomLeft: 0 },
      refraction: { topLeft: 1, top: 1, topRight: 1 },
      bezelWidth: 20,
      refractionAmount: 21,
    }),
    ...perimeterVariants({
      filterId: 'neo-liquidglass-dock',
      borderRadius: 8,
      bezelWidth: 14,
      refractionAmount: 18,
    }),
    { ...dockStrip, filterId: 'neo-liquidglass-dock-left', refraction: { right: 1 } },
    { ...dockStrip, filterId: 'neo-liquidglass-dock-right', refraction: { left: 1 } },
    { ...dockStrip, filterId: 'neo-liquidglass-dock-bottom', refraction: { top: 1 } },
  ],
  preview: [
    { ...capsule, filterId: 'neo-liquidglass-preview' },
  ],
  superfusion: [
    {
      filterId: 'neo-liquidglass-superfusion',
      geometry: 'perimeter',
      borderRadius: 0,
      refraction: { bottom: 1 },
      bezelWidth: 20,
      refractionAmount: 21,
      dispersion: dispersionStrength,
    },
  ],
};
