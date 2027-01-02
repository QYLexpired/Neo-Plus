import { mkdirSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { fileURLToPath } from 'url';
import { deflateSync } from 'zlib';
import {
  glassDefaults,
  cornerRadii,
  liquidGlassMaterials,
  type CapsuleRefractionMaterial,
  type Corners,
  type GlassMaterial,
  type LensRefractionMaterial,
  type PerimeterRefractionMaterial,
  type RefractionRegions,
} from '../src/modules/liquidglassconfig';
type ResolvedPerimeter = Omit<Required<PerimeterRefractionMaterial>, 'borderRadius' | 'refraction'> & {
  borderRadius: Corners;
  refraction: RefractionRegions;
};
type ResolvedCapsule = Required<CapsuleRefractionMaterial>;
type ResolvedLens = Required<LensRefractionMaterial>;
type ResolvedMaterial = ResolvedPerimeter | ResolvedCapsule | ResolvedLens;
type SliceSide = -1 | 0 | 1;
type DispersionDirection = -1 | 0 | 1;
type Edge = Exclude<keyof RefractionRegions, keyof Corners>;
type Projection = [distance: number, nx: number, ny: number];
interface CornerTransition {
  corner: number;
  horizontal: number;
  vertical: number;
  reach: number;
}
type PerimeterSlice = { start: number; length: number } & (
  | { kind: 'span'; side: 0 }
  | { kind: 'outer'; side: -1 | 1; bezelWidth: number }
  | { kind: 'extension'; side: -1 | 1; bezelWidth: number; share: number; extra: number }
);
type PerimeterTileRole = 'edge' | 'corner' | 'extension' | 'interior';
interface PerimeterPlacement {
  kind: 'perimeter';
  role: PerimeterTileRole;
  x: PerimeterSlice;
  y: PerimeterSlice;
}
type StripPlacement = { kind: 'strip'; edge: Edge; bezelWidth: number; paired: boolean };
type CapsulePlacement = { kind: 'capsule'; vertical: boolean; side: SliceSide };
type TilePlacement = StripPlacement | PerimeterPlacement | CapsulePlacement | { kind: 'fixed' };
interface DisplacementTile<T extends Int8Array | Float64Array> {
  width: number;
  height: number;
  vectors: T;
  dispersionWeights?: Float64Array;
  placement: TilePlacement;
}
type SampledTile = DisplacementTile<Float64Array>;
type QuantizedTile = DisplacementTile<Int8Array>;
type DispersionTile = QuantizedTile & { gains: Float64Array };
interface RefractionMap {
  tiles: QuantizedTile[];
  scale: number;
}
interface DispersionMap {
  tiles: DispersionTile[];
  scale: number;
  ratio: number;
}
const displacementRange = 127;
const displacementNeutral = 128;
const channelMax = 255;
const dispersionThreshold = 0.001;
const quantizationSteps = 2000;
const stripSearchSteps = 3072;
const stripSearchPrecision = 1024;
const stripGradientWeight = 0.15;
const projectionIterations = 32;
const transitionStart = 0.1;
const transitionSpan = 0.88;
const maxOuterSliceRatio = 0.39;
const quadratureOffsets = [0.1127016653792583, 0.5, 0.8872983346207417];
const quadratureWeights = [5 / 18, 8 / 18, 5 / 18];
function resolveRefractionRegions({ refraction, filterId }: PerimeterRefractionMaterial): RefractionRegions {
  const weight = refraction === undefined ? 1 : 0;
  const regions: RefractionRegions = {
    topLeft: weight, top: weight, topRight: weight, right: weight,
    bottomRight: weight, bottom: weight, bottomLeft: weight, left: weight,
  };
  for (const [name, value] of Object.entries(refraction ?? {})) {
    if (!Object.prototype.hasOwnProperty.call(regions, name) || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error('Invalid refraction region: ' + filterId + '.' + name);
    }
    regions[name as keyof RefractionRegions] = value;
  }
  return regions;
}
function resolveCapsuleMaterial(material: CapsuleRefractionMaterial) {
  const { orientation, mapDiameter, bezelRatio } = material;
  if ((orientation !== 'horizontal' && orientation !== 'vertical') ||
      !Number.isSafeInteger(mapDiameter) || mapDiameter < 2 || mapDiameter % 2 !== 0 ||
      !Number.isFinite(bezelRatio) || bezelRatio <= 0 || bezelRatio > 0.5) {
    throw new Error('Invalid capsule refraction material: ' + material.filterId);
  }
  return material;
}
function resolveLensMaterial(material: LensRefractionMaterial) {
  const { width, height, padding, mapWidth, mapHeight, centerScale, rimStrength, rimStart } = material;
  const endStrength = material.endStrength ?? 0;
  if (![width, height, padding, ...centerScale, ...rimStrength, rimStart, endStrength].every(Number.isFinite) ||
      endStrength < 0 || endStrength > 1 ||
      width < height || height <= 0 || padding < 0 || rimStart < 0 || rimStart >= 1 ||
      ![mapWidth, mapHeight].every(size => Number.isSafeInteger(size) && size >= 2)) {
    throw new Error('Invalid lens refraction material: ' + material.filterId);
  }
  return { ...material, endStrength };
}
function resolvePerimeterMaterial(material: PerimeterRefractionMaterial) {
  const { filterId, bezelWidth, sampleScale = glassDefaults.sampleScale } = material;
  if (!Number.isFinite(bezelWidth) || bezelWidth <= 0 || !Number.isSafeInteger(sampleScale) || sampleScale < 1) {
    throw new Error('Invalid refraction material: ' + filterId);
  }
  const {
    superellipseK = glassDefaults.superellipseK,
    normalRadiusScale = glassDefaults.normalRadiusScale,
    transitionWidth = glassDefaults.transitionWidth,
  } = material;
  const borderRadius = cornerRadii(material.borderRadius);
  if (Object.values(borderRadius).some(radius => !Number.isFinite(radius) || radius < 0) ||
      ![superellipseK, normalRadiusScale, transitionWidth].every(Number.isFinite) ||
      superellipseK < 1 || superellipseK > 2.5 || normalRadiusScale < 1 || transitionWidth <= 0) {
    throw new Error('Invalid perimeter refraction material: ' + filterId);
  }
  return {
    ...material, sampleScale, superellipseK, normalRadiusScale, transitionWidth, borderRadius,
    refraction: resolveRefractionRegions(material),
  };
}
function resolveMaterial(material: GlassMaterial): ResolvedMaterial {
  const {
    filterId, refractionAmount,
    dispersion = glassDefaults.dispersion, dispersionLimitPx = glassDefaults.dispersionLimitPx,
  } = material;
  if (!Number.isFinite(refractionAmount) || refractionAmount < 0 ||
      !Number.isFinite(dispersion) || dispersion < 0 || dispersion > 1 ||
      !Number.isFinite(dispersionLimitPx) || dispersionLimitPx <= 0) {
    throw new Error('Invalid refraction material: ' + filterId);
  }
  switch (material.geometry) {
    case 'perimeter': return { ...resolvePerimeterMaterial(material), dispersion, dispersionLimitPx };
    case 'capsule': return { ...resolveCapsuleMaterial(material), dispersion, dispersionLimitPx };
    case 'lens': return { ...resolveLensMaterial(material), dispersion, dispersionLimitPx };
  }
}
function circularFalloffIntegral(x: number): number {
  return x - (x * Math.sqrt(1 - x * x) + Math.asin(x)) / 2;
}
function projectCorner(x: number, y: number, radius: number, exponent: number): Projection {
  if (x >= radius || y >= radius) {
    if (x === y) return [x, Math.SQRT1_2, Math.SQRT1_2];
    return x < y ? [x, 1, 0] : [y, 0, 1];
  }
  const a = 1 - Math.min(x, y) / radius;
  const b = 1 - Math.max(x, y) / radius;
  if (exponent === 2) {
    const length = Math.hypot(a, b);
    const distance = radius * (1 - length);
    return x < y ? [distance, a / length, b / length] : [distance, b / length, a / length];
  }
  let low = 0;
  let high = 1;
  for (let i = 0; i < projectionIterations; i++) {
    const ratio = (low + high) / 2;
    const u = (1 + ratio ** exponent) ** (-1 / exponent);
    const tangentError = u * ratio - b - (u - a) * ratio ** (exponent - 1);
    if (tangentError < 0) low = ratio;
    else high = ratio;
  }
  const ratio = (low + high) / 2;
  const u = (1 + ratio ** exponent) ** (-1 / exponent);
  const slope = ratio ** (exponent - 1);
  const nx = 1 / Math.hypot(1, slope);
  const ny = nx * slope;
  const distance = radius * ((u - a) * nx + (u * ratio - b) * ny);
  return x < y ? [distance, nx, ny] : [distance, ny, nx];
}
function cornerWeight(x: number, y: number, transition: CornerTransition): number {
  const { corner, horizontal, vertical, reach } = transition;
  const edge = x > y ? horizontal : vertical;
  if (edge === corner) return corner;
  const position = Math.abs(x - y) / (reach - Math.min(x, y));
  const t = Math.max(0, Math.min(1, (position - transitionStart) / transitionSpan));
  const fade = t * t * t * (10 + t * (6 * t - 15));
  return corner + (edge - corner) * fade;
}
function sampleCorner(
  size: number,
  sampleScale: number,
  radius: number,
  normalRadius: number,
  exponent: number,
  bezelWidth: number,
  transition?: CornerTransition,
): Float64Array {
  const corner = new Float64Array(size * size * 2);
  const symmetric = !transition || transition.horizontal === transition.vertical;
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < (symmetric ? row + 1 : size); col++) {
      let dx = 0;
      let dy = 0;
      for (let i = 0; i < quadratureOffsets.length; i++) {
        for (let j = 0; j < quadratureOffsets.length; j++) {
          const x = (col + quadratureOffsets[i]) / sampleScale;
          const y = (row + quadratureOffsets[j]) / sampleScale;
          const hit = projectCorner(x, y, radius, exponent);
          const distance = hit[0];
          if (distance >= bezelWidth) continue;
          const [, nx, ny] = normalRadius === radius ? hit : projectCorner(x, y, normalRadius, exponent);
          const t = 1 - Math.max(0, distance) / bezelWidth;
          const falloff = t * t / (1 + Math.sqrt((1 - t) * (1 + t)));
          const gain = transition ? cornerWeight(x, y, transition) : 1;
          const weight = gain * falloff * quadratureWeights[i] * quadratureWeights[j];
          dx += weight * nx;
          dy += weight * ny;
        }
      }
      if (symmetric && col === row) dx = dy = (dx + dy) / 2;
      const index = (row * size + col) * 2;
      corner[index] = dx;
      corner[index + 1] = dy;
      if (symmetric) {
        const mirror = (col * size + row) * 2;
        corner[mirror] = dy;
        corner[mirror + 1] = dx;
      }
    }
  }
  return corner;
}
function stripEdges({ borderRadius, refraction }: ResolvedPerimeter): Edge[] {
  const { topLeft, topRight, bottomLeft, bottomRight, top, right, bottom, left } = refraction;
  if (Object.values(borderRadius).some(Boolean) || topLeft || topRight || bottomLeft || bottomRight) return [];
  if ((top || bottom) && (left || right)) return [];
  const edges: Edge[] = ['top', 'right', 'bottom', 'left'];
  return edges.filter(edge => refraction[edge] > 0);
}
function sampleStrip({ bezelWidth, sampleScale, filterId }: ResolvedPerimeter): Float64Array {
  const count = Math.max(1, Math.round(bezelWidth * sampleScale));
  if (!Number.isSafeInteger(count)) {
    throw new Error('Invalid strip size: ' + filterId);
  }
  const rows = new Float64Array(count);
  let start = 0;
  for (let i = 0; i < count; i++) {
    const end = circularFalloffIntegral((i + 1) / count);
    rows[i] = (end - start) * count;
    start = end;
  }
  return rows;
}
function perimeterSlices(near: number, far: number, bezelWidth: number, sampleScale: number): PerimeterSlice[] {
  const core = Math.ceil(bezelWidth * sampleScale);
  const slices: PerimeterSlice[] = [];
  function appendSide(side: -1 | 1, length: number): void {
    const extra = length - bezelWidth;
    const share = extra / (near + far - 2 * bezelWidth);
    slices.push({ kind: 'outer', side, start: 0, length: core, bezelWidth });
    slices.push({ kind: 'extension', side, start: core, length: length * sampleScale - core, bezelWidth, share, extra });
  }
  appendSide(1, near);
  slices.push({ kind: 'span', side: 0, start: 0, length: 1 });
  appendSide(-1, far);
  return slices;
}
function perimeterTileRole(x: PerimeterSlice, y: PerimeterSlice): PerimeterTileRole | null {
  if (x.kind === 'span') return y.kind === 'outer' ? 'edge' : null;
  if (y.kind === 'span') return x.kind === 'outer' ? 'edge' : null;
  if (x.kind === 'outer' && y.kind === 'outer') return 'corner';
  if (x.kind === 'extension' && y.kind === 'extension') return 'interior';
  return 'extension';
}
const cornerSamples = new Map<string, Float64Array>();
function samplePerimeterCorner(
  material: ResolvedPerimeter,
  name: keyof Corners,
  horizontal: 'top' | 'bottom',
  vertical: 'left' | 'right',
) {
  const { bezelWidth, sampleScale, normalRadiusScale, transitionWidth, superellipseK, refraction } = material;
  const radius = material.borderRadius[name];
  const normalRadius = Math.max(bezelWidth, radius * normalRadiusScale);
  const reach = normalRadius + transitionWidth;
  const extent = Math.max(Math.ceil(reach), Math.ceil(bezelWidth) + 1);
  const size = extent * sampleScale + 1;
  if (!Number.isSafeInteger(size * size * 4)) throw new Error('Invalid tile size: ' + material.filterId);
  const exponent = radius === 0 ? 2 : 2 ** superellipseK;
  const transition = { corner: refraction[name], horizontal: refraction[horizontal], vertical: refraction[vertical], reach };
  const key = [size, sampleScale, radius, normalRadius, exponent, bezelWidth,
    transition.corner, transition.horizontal, transition.vertical, reach].join(',');
  let values = cornerSamples.get(key);
  if (!values) {
    values = sampleCorner(size, sampleScale, radius, normalRadius, exponent, bezelWidth, transition);
    cornerSamples.set(key, values);
  }
  return { extent, size, values };
}
function samplePerimeterTile(
  placement: PerimeterPlacement,
  { size, values }: ReturnType<typeof samplePerimeterCorner>,
): SampledTile {
  const { x, y } = placement;
  const width = x.length;
  const height = y.length;
  const vectors = new Float64Array(width * height * 2);
  for (let row = 0; row < height; row++) {
    const v = y.side ? Math.min(y.start + row, size - 1) : size - 1;
    for (let col = 0; col < width; col++) {
      const u = x.side ? Math.min(x.start + col, size - 1) : size - 1;
      const source = (v * size + u) * 2;
      const dest = (row * width + col) * 2;
      vectors[dest] = x.side * values[source];
      vectors[dest + 1] = y.side * values[source + 1];
    }
  }
  return { width, height, vectors, placement };
}
function samplePerimeterTiles(material: ResolvedPerimeter): SampledTile[] {
  const { bezelWidth, sampleScale } = material;
  const topLeft = samplePerimeterCorner(material, 'topLeft', 'top', 'left');
  const topRight = samplePerimeterCorner(material, 'topRight', 'top', 'right');
  const bottomLeft = samplePerimeterCorner(material, 'bottomLeft', 'bottom', 'left');
  const bottomRight = samplePerimeterCorner(material, 'bottomRight', 'bottom', 'right');
  const columns = perimeterSlices(
    Math.max(topLeft.extent, bottomLeft.extent), Math.max(topRight.extent, bottomRight.extent),
    bezelWidth, sampleScale,
  );
  const rows = perimeterSlices(
    Math.max(topLeft.extent, topRight.extent), Math.max(bottomLeft.extent, bottomRight.extent),
    bezelWidth, sampleScale,
  );
  const edges: SampledTile[] = [];
  const corners: SampledTile[] = [];
  for (const x of columns) {
    for (const y of rows) {
      const role = perimeterTileRole(x, y);
      if (!role) continue;
      const corner = y.side === -1
        ? (x.side === -1 ? bottomRight : bottomLeft)
        : (x.side === -1 ? topRight : topLeft);
      const target = role === 'edge' ? edges : corners;
      target.push(samplePerimeterTile({ kind: 'perimeter', role, x, y }, corner));
    }
  }
  return [...edges, ...corners];
}
function sampleCapsuleTiles(material: ResolvedCapsule): SampledTile[] {
  const { mapDiameter: diameter, orientation, bezelRatio } = material;
  const vertical = orientation === 'vertical';
  const radius = diameter / 2;
  const size = radius + 1;
  const corner = sampleCorner(size, 1, radius, radius, 2, diameter * bezelRatio);
  function tile(side: SliceSide): SampledTile {
    const length = side === 0 ? 1 : radius;
    const width = vertical ? diameter : length;
    const height = vertical ? length : diameter;
    const vectors = new Float64Array(width * height * 2);
    for (let cross = 0; cross < diameter; cross++) {
      const v = Math.min(cross, diameter - 1 - cross);
      const sign = cross < radius ? 1 : -1;
      for (let along = 0; along < length; along++) {
        const u = side === 0 ? radius : side === 1 ? along : radius - 1 - along;
        const source = (v * size + u) * 2;
        const dest = (vertical ? along * width + cross : cross * width + along) * 2;
        const axial = side * corner[source];
        const lateral = sign * corner[source + 1];
        vectors[dest] = vertical ? lateral : axial;
        vectors[dest + 1] = vertical ? axial : lateral;
      }
    }
    return { width, height, vectors, placement: { kind: 'capsule', vertical, side } };
  }
  return [tile(0), tile(1), tile(-1)];
}
function smoothstep(start: number, end: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
function sampleLens(material: ResolvedLens): { tile: SampledTile; peak: number } {
  const { mapWidth: width, mapHeight: height, padding, centerScale, rimStrength, rimStart } = material;
  const halfWidth = material.width / 2;
  const radius = material.height / 2;
  const extentX = halfWidth + padding;
  const extentY = radius + padding;
  const vectors = new Float64Array(width * height * 2);
  const dispersionWeights = new Float64Array(width * height);
  let peak = 0;
  function displacement(position: number, extent: number, axis: 0 | 1, blend: number): number {
    const limit = Math.max(0, extent - 0.3);
    const sample = Math.max(-limit, Math.min(limit, position * centerScale[axis]));
    return (sample - position) * (1 - blend) - position * rimStrength[axis] * blend;
  }
  for (let y = 0; y < height; y++) {
    const py = ((y + 0.5) / height * 2 - 1) * extentY;
    for (let x = 0; x < width; x++) {
      const px = ((x + 0.5) / width * 2 - 1) * extentX;
      const capX = Math.max(0, Math.abs(px) - halfWidth + radius);
      const distance = Math.hypot(capX, py) / radius;
      const blend = smoothstep(rimStart, 1, distance);
      const dx = displacement(px, extentX, 0, blend);
      const endWeight = material.endStrength * smoothstep(0.12, 0.95, capX / radius);
      const dy = displacement(py, extentY, 1, blend) - py * endWeight * (1 - blend);
      const pixel = y * width + x;
      vectors[pixel * 2] = dx;
      vectors[pixel * 2 + 1] = dy;
      dispersionWeights[pixel] = smoothstep(0.26, 0.68, distance);
      peak = Math.max(peak, Math.abs(dx), Math.abs(dy));
    }
  }
  if (peak > 0) {
    for (let i = 0; i < vectors.length; i++) vectors[i] /= peak;
  }
  const tile: SampledTile = { width, height, vectors, dispersionWeights, placement: { kind: 'fixed' } };
  return { tile, peak };
}
function quantizeDisplacementRows(rows: Float64Array): Uint8Array {
  const peak = rows[rows.length - 1];
  const bins = new Uint8Array(rows.length);
  const best = new Uint8Array(rows.length);
  let bestCost = Infinity;
  for (let k = 0; k <= stripSearchSteps; k++) {
    const unit = peak / (displacementRange - k / stripSearchPrecision);
    let cost = 0;
    let sumError = 0;
    let previousError = 0;
    for (let y = 0; y < rows.length; y++) {
      bins[y] = Math.round(rows[y] / unit);
      const error = bins[y] * unit - rows[y];
      cost += error ** 2 + (y ? stripGradientWeight * (error - previousError) ** 2 : 0);
      sumError += error;
      previousError = error;
    }
    cost += sumError ** 2 / rows.length;
    if (cost < bestCost) {
      bestCost = cost;
      best.set(bins);
    }
  }
  return best;
}
function quantizeStrip(material: ResolvedPerimeter, edges: Edge[], rows: Float64Array): RefractionMap {
  const { bezelWidth, refractionAmount, refraction } = material;
  const count = rows.length;
  const bins = quantizeDisplacementRows(rows);
  const meanCode = bins.reduce((sum, value) => sum + value, 0) / count;
  const peakWeight = Math.max(...edges.map(edge => refraction[edge]));
  const tiles = edges.map((edge): QuantizedTile => {
    const horizontal = edge === 'top' || edge === 'bottom';
    const forward = edge === 'top' || edge === 'left';
    const weight = refraction[edge] / peakWeight;
    const vectors = new Int8Array(count * 2);
    for (let i = 0; i < count; i++) {
      const value = Math.round(bins[i] * weight);
      const position = forward ? count - 1 - i : i;
      vectors[2 * position + (horizontal ? 1 : 0)] = forward ? value : -value;
    }
    return {
      width: horizontal ? 1 : count, height: horizontal ? count : 1, vectors,
      placement: { kind: 'strip', edge, bezelWidth, paired: edges.length === 2 },
    };
  });
  const mean = refractionAmount * peakWeight * circularFalloffIntegral(1);
  return { tiles, scale: mean / meanCode * channelMax };
}
function chooseQuantizationRange(tiles: SampledTile[]): number {
  const samples: number[] = [];
  let peak = 0;
  for (const { vectors } of tiles) {
    for (const value of vectors) {
      if (value === 0) continue;
      const magnitude = Math.abs(value);
      peak = Math.max(peak, magnitude);
      samples.push(displacementRange * magnitude);
    }
  }
  if (peak === 0 || peak >= 1) return 1;
  let bestRange = 1;
  let bestCost = Infinity;
  for (let i = 0; i <= quantizationSteps; i++) {
    const range = Math.max(peak, 1 - (1 - peak) * i / quantizationSteps);
    let cost = 0;
    for (const sample of samples) {
      const error = Math.round(sample / range) * range - sample;
      cost += error * error;
      if (cost >= bestCost) break;
    }
    if (cost < bestCost) {
      bestCost = cost;
      bestRange = range;
    }
  }
  return bestRange;
}
function quantizeDisplacementMap(tiles: SampledTile[], refractionAmount: number): RefractionMap {
  const range = chooseQuantizationRange(tiles);
  return {
    tiles: tiles.map(tile => ({
      ...tile,
      vectors: Int8Array.from(tile.vectors, value => Math.sign(value) * Math.round(displacementRange * Math.abs(value) / range)),
    })),
    scale: channelMax * refractionAmount / displacementRange * range,
  };
}
function buildRefractionMap(material: ResolvedMaterial): RefractionMap {
  switch (material.geometry) {
    case 'lens': {
      const { tile, peak } = sampleLens(material);
      return quantizeDisplacementMap([tile], peak * material.refractionAmount);
    }
    case 'capsule':
      return quantizeDisplacementMap(sampleCapsuleTiles(material), material.refractionAmount);
    case 'perimeter': {
      const edges = stripEdges(material);
      if (edges.length) return quantizeStrip(material, edges, sampleStrip(material));
      return quantizeDisplacementMap(samplePerimeterTiles(material), material.refractionAmount);
    }
  }
}
function computeDispersion(map: RefractionMap, strength: number, limitPx: number): DispersionMap {
  const unit = map.scale / channelMax;
  let ratio = 1;
  const tiles = map.tiles.map(tile => {
    const { vectors, dispersionWeights } = tile;
    const gains = new Float64Array(vectors.length / 2);
    for (let i = 0; i < vectors.length; i += 2) {
      const dx = vectors[i];
      const dy = vectors[i + 1];
      const distance = Math.hypot(dx, dy) * unit;
      if (!distance) continue;
      const gain = (7 / 9) * limitPx * Math.tanh(strength * distance / limitPx) / distance;
      gains[i / 2] = gain * (dispersionWeights?.[i / 2] ?? 1);
      ratio = Math.max(ratio, Math.max(Math.abs(dx), Math.abs(dy)) * (1 + gain) / displacementRange);
    }
    return { ...tile, gains };
  });
  return { tiles, scale: map.scale, ratio };
}
function hasDisplacement(tile: QuantizedTile): boolean {
  return tile.vectors.some(value => value !== 0);
}
function isInteriorTile({ placement }: QuantizedTile): boolean {
  return placement.kind === 'perimeter' && placement.role === 'interior';
}
function omitNeutralInterior(tiles: QuantizedTile[]): QuantizedTile[] {
  const interior = tiles.filter(isInteriorTile);
  if (interior.length !== 4 || interior.some(hasDisplacement)) return tiles;
  return tiles.filter(tile => !isInteriorTile(tile));
}
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function pngChunk(type: string, data: Uint8Array): Buffer {
  const chunk = Buffer.alloc(data.length + 12);
  chunk.writeUInt32BE(data.length, 0);
  chunk.write(type, 4, 4, 'ascii');
  chunk.set(data, 8);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, -4)), chunk.length - 4);
  return chunk;
}
function paethPredictor(left: number, above: number, diagonal: number): number {
  const estimate = left + above - diagonal;
  const a = Math.abs(estimate - left);
  const b = Math.abs(estimate - above);
  const c = Math.abs(estimate - diagonal);
  if (a <= b && a <= c) return left;
  return b <= c ? above : diagonal;
}
const pngPredictors: readonly (typeof paethPredictor)[] = [
  () => 0,
  left => left,
  (_, above) => above,
  (left, above) => (left + above) >> 1,
  paethPredictor,
];
function compressPngRows(rgba: Uint8ClampedArray, width: number, height: number, channels: 3 | 4): Buffer {
  const stride = width * channels + 1;
  const rows = Buffer.alloc(stride * height);
  const adaptive = Buffer.alloc(rows.length);
  const costs = new Float64Array(height).fill(Infinity);
  const candidates = pngPredictors.map((predict, type) => {
    for (let y = 0; y < height; y++) {
      const start = y * stride;
      rows[start] = type;
      let cost = 0;
      for (let x = 0; x < width; x++) {
        const pixel = (y * width + x) * 4;
        for (let channel = 0; channel < channels; channel++) {
          const i = pixel + channel;
          const left = x ? rgba[i - 4] : 0;
          const above = y ? rgba[i - width * 4] : 0;
          const diagonal = x && y ? rgba[i - width * 4 - 4] : 0;
          const residual = (rgba[i] - predict(left, above, diagonal)) & 255;
          rows[start + 1 + x * channels + channel] = residual;
          cost += Math.min(residual, 256 - residual);
        }
      }
      if (cost < costs[y]) {
        costs[y] = cost;
        rows.copy(adaptive, start, start, start + stride);
      }
    }
    return deflateSync(rows, { level: 9 });
  });
  candidates.push(deflateSync(adaptive, { level: 9 }));
  return candidates.reduce((best, next) => next.length < best.length ? next : best);
}
function encodePngDataUrl(rgba: Uint8ClampedArray, width: number, height: number): string {
  const full = compressPngRows(rgba, width, height, 4);
  const opaque = rgba.every((value, i) => i % 4 !== 3 || value === 255);
  const rgb = opaque ? compressPngRows(rgba, width, height, 3) : undefined;
  const useRgb = rgb && rgb.length < full.length;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = useRgb ? 2 : 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', useRgb ? rgb : full),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return 'data:image/png;base64,' + png.toString('base64');
}
function encodeTile(
  { width, height, vectors }: QuantizedTile,
  dispersion?: { gains: Float64Array; direction: DispersionDirection; ratio: number },
): string {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let pixel = 0; pixel < width * height; pixel++) {
    const dx = vectors[pixel * 2];
    const dy = vectors[pixel * 2 + 1];
    const factor = dispersion?.direction ? (1 + dispersion.direction * dispersion.gains[pixel]) / dispersion.ratio : 1;
    const offset = pixel * 4;
    rgba[offset] = displacementNeutral + Math.sign(dx) * Math.round(Math.abs(dx) * factor);
    rgba[offset + 1] = displacementNeutral + Math.sign(dy) * Math.round(Math.abs(dy) * factor);
    rgba[offset + 2] = dispersion && (dx || dy) ? channelMax : 0;
    rgba[offset + 3] = channelMax;
  }
  return encodePngDataUrl(rgba, width, height);
}
function stripLayer(url: string, { edge, bezelWidth, paired }: StripPlacement): string {
  const horizontal = edge === 'top' || edge === 'bottom';
  const far = edge === 'bottom' || edge === 'right';
  const extent = paired ? `min(${bezelWidth}px, 50%)` : `${bezelWidth}px`;
  const position = far ? `calc(100% - ${extent})` : '0px';
  const style = horizontal
    ? `y:${position};width:100%;height:${extent}`
    : `x:${position};width:${extent};height:100%`;
  return `<image href="${url}" style="${style}" preserveAspectRatio="none"/>`;
}
function capsuleLayer(url: string, { vertical, side }: CapsulePlacement): string {
  if (side === 0) return `<image width="100%" height="100%" preserveAspectRatio="none" href="${url}"/>`;
  if (vertical) {
    const anchor = side === 1 ? 'xMidYMin' : 'xMidYMax';
    return `<image ${side === -1 ? 'y="50%" ' : ''}width="100%" height="50%" preserveAspectRatio="${anchor} meet" href="${url}"/>`;
  }
  const anchor = side === 1 ? 'xMinYMid' : 'xMaxYMid';
  return `<image ${side === -1 ? 'x="50%" ' : ''}width="50%" height="100%" preserveAspectRatio="${anchor} meet" href="${url}"/>`;
}
function sliceBounds(slice: PerimeterSlice) {
  if (slice.kind === 'span') return { position: '0px', extent: '100%' };
  const outer = `min(${slice.bezelWidth}px, ${maxOuterSliceRatio * 100}%)`;
  if (slice.kind === 'outer') return { position: '0px', extent: outer };
  return {
    position: outer,
    extent: `clamp(0px, ${slice.share} * (100% - 2 * ${outer}), ${slice.extra}px)`,
  };
}
function perimeterLayer(url: string, placement: PerimeterPlacement): string {
  const x = sliceBounds(placement.x);
  const y = sliceBounds(placement.y);
  return `<image href="${url}" preserveAspectRatio="none" ` +
    `style="x:${x.position};y:${y.position};width:${x.extent};height:${y.extent}"/>`;
}
function tileTransform(placement: TilePlacement): string {
  if (placement.kind !== 'perimeter') return '';
  const { x, y } = placement;
  if (x.side !== -1 && y.side !== -1) return '';
  return `scale(${x.side || 1},${y.side || 1})`;
}
function renderLayer<T extends QuantizedTile>(tiles: T[], encode: (tile: T) => string): string {
  let layer = '';
  let transform = '';
  for (const tile of tiles) {
    const { placement } = tile;
    const next = tileTransform(placement);
    if (next !== transform) {
      if (transform) layer += '</g>';
      if (next) layer += `<g style="transform-origin:50% 50%;transform:${next}">`;
      transform = next;
    }
    const url = encode(tile);
    switch (placement.kind) {
      case 'strip': layer += stripLayer(url, placement); break;
      case 'perimeter': layer += perimeterLayer(url, placement); break;
      case 'capsule': layer += capsuleLayer(url, placement); break;
      case 'fixed': throw new Error('Fixed displacement map cannot be tiled');
    }
  }
  return transform ? layer + '</g>' : layer;
}
function encodeMap(layers: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><rect width="100%" height="100%" fill="#808000"/>${layers}</svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
function mixDispersionLayers(base: string, overlay: string): string {
  return encodeMap(`<defs>
    <linearGradient id="left"><stop stop-color="white"/><stop offset="1"/></linearGradient>
    <linearGradient id="right"><stop/><stop offset="1" stop-color="white"/></linearGradient>
    <linearGradient id="down" x2="0" y2="1"><stop stop-opacity="0"/><stop offset="1"/></linearGradient>
    <mask id="fade" x="0" y="0" width="100%" height="100%" mask-type="alpha" maskUnits="userSpaceOnUse">
      <rect width="100%" height="100%" fill="url(#down)"/>
    </mask>
    <mask id="mix" x="0" y="0" width="100%" height="100%" mask-type="luminance" maskUnits="userSpaceOnUse" color-interpolation="sRGB">
      <rect width="100%" height="100%" fill="url(#left)"/>
      <rect width="100%" height="100%" fill="url(#right)" mask="url(#fade)"/>
    </mask>
  </defs>${base}<g mask="url(#mix)">${overlay}</g>`);
}
function fixedTile<T extends QuantizedTile>(tiles: T[]): T | undefined {
  return tiles.length === 1 && tiles[0].placement.kind === 'fixed' ? tiles[0] : undefined;
}
function encodeRefractionMap(tiles: QuantizedTile[]): string {
  const fixed = fixedTile(tiles);
  if (fixed) return encodeTile(fixed);
  return encodeMap(renderLayer(omitNeutralInterior(tiles), encodeTile));
}
function encodeDispersionMaps({ tiles, ratio }: DispersionMap) {
  const fixed = fixedTile(tiles);
  function layer(direction: DispersionDirection): string {
    const encode = (tile: DispersionTile) => encodeTile(tile, { gains: tile.gains, direction, ratio });
    return fixed ? encode(fixed) : renderLayer(tiles, encode);
  }
  const center = layer(0);
  const near = layer(-1);
  const far = layer(1);
  if (fixed) return { center, positive: near, negative: far };
  return {
    center: encodeMap(center),
    positive: mixDispersionLayers(near, far),
    negative: mixDispersionLayers(far, near),
  };
}
function buildDispersionFilter(filterId: string, spectrum: DispersionMap): string {
  const { center, positive, negative } = encodeDispersionMaps(spectrum);
  const { scale, ratio } = spectrum;
  const outerScale = scale * ratio;
  function sample(name: string, map: string, amount: number, r: number, g: number, b: number): string {
    return `<feImage href="${map}" preserveAspectRatio="none" result="${name}Map"/>
      <feDisplacementMap in="SourceGraphic" in2="${name}Map" scale="${amount}" xChannelSelector="R" yChannelSelector="G" result="${name}Sample"/>
      <feColorMatrix in="${name}Sample" type="matrix" values="${r / 343} 0 0 0 0  0 ${g / 343} 0 0 0  0 0 ${b / 343} 0 0  0 0 0 1 0" result="${name}"/>`;
  }
  return `
    <filter id="${filterId}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
      ${sample('positive', positive, outerScale, 261, 57, 0)}
      ${sample('center', center, scale, 10, 271, 49)}
      ${sample('negative', negative, outerScale, 72, 15, 294)}
      <feComposite in="positive" in2="center" operator="arithmetic" k2="1" k3="1" result="pair"/>
      <feComposite in="pair" in2="negative" operator="arithmetic" k2="1" k3="1" result="sum"/>
      <feColorMatrix in="centerMap" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 1 0 0" result="band"/>
      <feComposite in="sum" in2="band" operator="in" result="edge"/>
      <feComposite in="edge" in2="SourceGraphic" operator="over" result="refracted"/>
      <feComposite in="refracted" in2="SourceGraphic" operator="in"/>
    </filter>`;
}
function buildRefractionFilter(filterId: string, { tiles, scale }: RefractionMap): string {
  const mapUrl = encodeRefractionMap(tiles);
  return `
    <filter id="${filterId}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
      <feImage href="${mapUrl}" result="mapSource" preserveAspectRatio="none" />
      <feDisplacementMap in="SourceGraphic" in2="mapSource" scale="${scale}" xChannelSelector="R" yChannelSelector="G" result="refracted" />
      <feComposite in="refracted" in2="SourceGraphic" operator="in" />
    </filter>`;
}
function buildIdentityFilter(filterId: string): string {
  return `
    <filter id="${filterId}" color-interpolation-filters="sRGB" x="0" y="0" width="100%" height="100%">
      <feOffset in="SourceGraphic" dx="0" dy="0"/>
    </filter>`;
}
function buildMaterialFilter(material: GlassMaterial): string {
  const config = resolveMaterial(material);
  const { filterId, refractionAmount, dispersion, dispersionLimitPx } = config;
  if (refractionAmount === 0 || (config.geometry === 'perimeter' && !Object.values(config.refraction).some(Boolean))) {
    return buildIdentityFilter(filterId);
  }
  const map = buildRefractionMap(config);
  if (map.scale === 0 || !map.tiles.some(hasDisplacement)) return buildIdentityFilter(filterId);
  if (dispersion > dispersionThreshold) {
    return buildDispersionFilter(filterId, computeDispersion(map, dispersion, dispersionLimitPx));
  }
  return buildRefractionFilter(filterId, map);
}
function filterTemplate(filters: string[]): string {
  const markup = filters.join('').replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  return `\`${markup}\``;
}
const filterUrls = new Map<string, string>();
function encodeFilterUrl(id: string, filter: string): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg"><defs>${filter}</defs></svg>`;
  return `url("data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}#${id}")`;
}
export function liquidGlassFilterUrl(id: string): string {
  const url = filterUrls.get(id);
  if (!url) throw new Error('Unknown liquid glass data URL: ' + id);
  return url;
}
function generate(): void {
  const outFile = resolve(dirname(fileURLToPath(import.meta.url)), '../src/modules/liquidglassfilter.ts');
  const ids = new Set<string>();
  const groups = Object.entries(liquidGlassMaterials).map(([name, presets]) => {
    const filters: string[] = [];
    for (const preset of presets) {
      const { filterId, output = 'svg' } = preset;
      if (!/^neo-liquidglass-[a-z][a-z0-9-]*$/.test(filterId) || ids.has(filterId)) {
        throw new Error('Invalid or duplicate liquid glass filter: ' + filterId);
      }
      ids.add(filterId);
      const filter = buildMaterialFilter(preset);
      if (output === 'data-url') filterUrls.set(filterId, encodeFilterUrl(filterId, filter));
      else filters.push(filter);
    }
    if (!filters.length) throw new Error('Empty liquid glass group: ' + name);
    return `  ${name}: ${filterTemplate(filters)},`;
  });
  cornerSamples.clear();
  const content = `export const liquidGlassFilters = {
${groups.join('\n')}
};
`;
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, content);
}
generate();
