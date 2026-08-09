import './style.css';
import {
  ArcRotateCamera, Camera, Color3, CubeTexture, DirectionalLight, DynamicTexture, Engine,
  HemisphericLight, Mesh, MeshBuilder, PBRMaterial, PointLight, Scene,
  ShadowGenerator, Texture, Vector3, VertexData,
} from '@babylonjs/core';
import { GLTF2Export } from '@babylonjs/serializers/glTF/2.0/glTFSerializer';
import { CreateScreenshotUsingRenderTargetAsync } from '@babylonjs/core/Misc/screenshotTools';

type Stage = 'drops' | 'spread' | 'settle' | 'impress' | 'final';
type Config = { color: string; metallic: number; shimmer: number; diameter: number; edgeRatio: number; depth: number; irregularity: number; gloss: number; seed: number; svg: string };
type WaxColor = { name: string; color: string; metallic: number; shimmer: number };

const waxColors: WaxColor[] = [
  { name: "Ruby", color: "#7e1736", metallic: 0, shimmer: 12 },
  { name: "Sapphire", color: "#103b80", metallic: 0, shimmer: 13 },
  { name: "Emerald", color: "#075d42", metallic: 0, shimmer: 12 },
  { name: "Amethyst", color: "#552778", metallic: 0, shimmer: 13 },
  { name: "Garnet", color: "#561129", metallic: 0, shimmer: 11 },
  { name: "Deep teal", color: "#075a67", metallic: 0, shimmer: 12 },
  { name: "Antique gold", color: "#a56f20", metallic: 72, shimmer: 22 },
  { name: "Silver", color: "#9ea8b5", metallic: 84, shimmer: 20 },
  { name: "Copper", color: "#944820", metallic: 76, shimmer: 21 },
  { name: "Rose gold", color: "#a95c69", metallic: 68, shimmer: 20 },
];

const defaultSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="white"/><path fill="black" d="M100 22l13 43 45-1-36 27 13 43-35-26-35 26 13-43-36-27 45 1z"/><circle cx="100" cy="100" r="76" fill="none" stroke="black" stroke-width="9"/><circle cx="100" cy="100" r="8" fill="white"/></svg>`;
const canvas = document.querySelector<HTMLCanvasElement>('#render-canvas')!;
const preview = document.querySelector<HTMLElement>('#svg-preview')!;
const status = document.querySelector<HTMLElement>('#status')!;
const stageName = document.querySelector<HTMLElement>('#stage-name')!;
const inputs = {
  diameter: document.querySelector<HTMLInputElement>('#diameter')!, edgeRatio: document.querySelector<HTMLInputElement>('#edge-ratio')!,
  depth: document.querySelector<HTMLInputElement>('#depth')!, irregularity: document.querySelector<HTMLInputElement>('#irregularity')!, gloss: document.querySelector<HTMLInputElement>('#gloss')!,
};
const colorPalette = document.querySelector<HTMLElement>("#color-palette")!;
const customColorDialog = document.querySelector<HTMLDialogElement>("#custom-color-dialog")!;
const customColorInput = document.querySelector<HTMLInputElement>("#custom-rgb")!;
const customMetallicInput = document.querySelector<HTMLInputElement>("#custom-metallic")!;
const customShimmerInput = document.querySelector<HTMLInputElement>("#custom-shimmer")!;
const customColorPreview = document.querySelector<HTMLElement>("#custom-color-preview")!;
let customColors: WaxColor[] = [];
let config: Config = { color: "#7e1736", metallic: 0, shimmer: 12, diameter: 42, edgeRatio: 1.34, depth: 1.1, irregularity: 36, gloss: 72, seed: 481516, svg: defaultSvg };
let selectedStage: Stage = 'final';
let mask: Float32Array | undefined;
let wax: Mesh | undefined;
let waxMaterial: PBRMaterial | undefined;

const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: true });
const scene = new Scene(engine);
scene.clearColor.set(0.07, 0.035, 0.027, 1);
scene.environmentTexture = CubeTexture.CreateFromPrefilteredData('https://assets.babylonjs.com/environments/environmentSpecular.env', scene);
scene.environmentIntensity = .6;
scene.imageProcessingConfiguration.exposure = 1.08;
scene.imageProcessingConfiguration.contrast = 1.04;
const camera = new ArcRotateCamera('camera', -Math.PI / 2.15, 1.0, 7.1, new Vector3(0, 0.08, 0), scene);
camera.lowerRadiusLimit = 4.2; camera.upperRadiusLimit = 10; camera.lowerBetaLimit = 0.48; camera.upperBetaLimit = 1.42; camera.wheelPrecision = 50;
camera.attachControl(canvas, true);
const hemi = new HemisphericLight('ambient', new Vector3(0, 1, 0), scene); hemi.intensity = .82; hemi.groundColor = Color3.FromHexString('#45251e');
const key = new DirectionalLight('key', new Vector3(-.95, -.7, -.2), scene); key.position = new Vector3(6, 5, 2); key.intensity = 1;
const fill = new PointLight('soft fill', new Vector3(-4, 3.5, -3), scene); fill.diffuse = Color3.FromHexString('#f2c0a0'); fill.intensity = .28; fill.radius = 3.5;
const shadows = new ShadowGenerator(2048, key); shadows.useBlurExponentialShadowMap = true; shadows.blurKernel = 30;
const paper = MeshBuilder.CreateGround('paper', { width: 12, height: 12, subdivisions: 2 }, scene);
const paperMaterial = new PBRMaterial('paper', scene); paperMaterial.albedoColor = Color3.FromHexString('#a7835f').toLinearSpace(); paperMaterial.metallic = 0; paperMaterial.roughness = .94; paper.material = paperMaterial; paper.receiveShadows = true;

function smooth(a: number, b: number, x: number) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
function hexColor(hex: string) { return Color3.FromHexString(hex).toLinearSpace(); }
function sameFinish(finish: WaxColor) { return finish.color.toLowerCase() === config.color.toLowerCase() && finish.metallic === config.metallic && finish.shimmer === config.shimmer; }
function selectWaxColor(finish: WaxColor) {
  config.color = finish.color; config.metallic = finish.metallic; config.shimmer = finish.shimmer;
  renderColorPalette(); updateOutputs(); createWax(selectedStage);
  status.textContent = `${finish.name} wax selected.`;
}
function updateCustomColorPreview() {
  const metallic = Number(customMetallicInput.value), shimmer = Number(customShimmerInput.value);
  (document.querySelector("#custom-metallic-out")!).textContent = `${metallic}%`;
  (document.querySelector("#custom-shimmer-out")!).textContent = `${shimmer}%`;
  customColorPreview.style.setProperty("--custom-color", customColorInput.value);
  customColorPreview.style.setProperty("--preview-metallic", String(metallic / 100));
  customColorPreview.style.setProperty("--preview-shimmer", String(shimmer / 100));
}
function openCustomColorDialog() {
  customColorInput.value = config.color; customMetallicInput.value = String(config.metallic); customShimmerInput.value = String(config.shimmer);
  updateCustomColorPreview(); customColorDialog.showModal();
}
function renderColorPalette() {
  colorPalette.replaceChildren();
  for (const finish of [...waxColors, ...customColors]) {
    const button = document.createElement("button");
    button.type = "button"; button.className = "wax-swatch"; button.title = `${finish.name} — metallic ${finish.metallic}%, shimmer ${finish.shimmer}%`;
    button.setAttribute("aria-label", button.title); button.setAttribute("aria-pressed", String(sameFinish(finish)));
    button.classList.toggle("active", sameFinish(finish)); button.classList.toggle("metallic", finish.metallic > 15);
    button.style.setProperty("--swatch-color", finish.color); button.addEventListener("click", () => selectWaxColor(finish));
    const chip = document.createElement("span"); chip.className = "swatch-chip"; button.append(chip); colorPalette.append(button);
  }
  const add = document.createElement("button"); add.type = "button"; add.className = "wax-swatch add-swatch"; add.title = "Add a custom wax colour"; add.setAttribute("aria-label", add.title); add.textContent = "+";
  add.addEventListener("click", openCustomColorDialog); colorPalette.append(add);
}

let waxMicroTexture: DynamicTexture | undefined;
function getWaxMicroTexture() {
  if (waxMicroTexture) return waxMicroTexture;
  const size = 256;
  waxMicroTexture = new DynamicTexture('wax micro surface', { width: size, height: size }, scene, false);
  const ctx = waxMicroTexture.getContext();
  const pixels = ctx.getImageData(0, 0, size, size);
  const grain = (x: number, y: number) => { const value = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return value - Math.floor(value); };
  const height = (x: number, y: number) => .72 * grain(x, y) + .2 * grain(Math.floor(x / 3), Math.floor(y / 3)) + .08 * grain(Math.floor(x / 9), Math.floor(y / 9));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = height(x + 1, y) - height(x - 1, y), dy = height(x, y + 1) - height(x, y - 1), i = (y * size + x) * 4;
    pixels.data[i] = 128 - dx * 9; pixels.data[i + 1] = 128 + dy * 9; pixels.data[i + 2] = 255; pixels.data[i + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0); waxMicroTexture.update(false);
  waxMicroTexture.wrapU = waxMicroTexture.wrapV = Texture.WRAP_ADDRESSMODE;
  waxMicroTexture.uScale = waxMicroTexture.vScale = 2.4;
  return waxMicroTexture;
}

/** Rasterizes artwork and makes an inexpensive signed distance field in pixel units. */
async function prepareMask(svg: string) {
  const img = new Image(); const isSvg = svg.trimStart().startsWith('<svg'); const url = isSvg ? URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' })) : svg;
  await new Promise<void>((resolve, reject) => { img.onload = () => resolve(); img.onerror = () => reject(new Error('That artwork could not be rendered.')); img.src = url; });
  const size = 384, off = document.createElement('canvas'); off.width = off.height = size; const ctx = off.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, size, size);
  if (isSvg) {
    ctx.drawImage(img, 0, 0, size, size);
    URL.revokeObjectURL(url);
  } else {
    // PNG canvases often include generous white margins. Find the dark artwork itself,
    // then center and fit its complete bounding box inside the circular stamp face.
    const analysisSize = 1024;
    const analysis = document.createElement("canvas"); analysis.width = analysis.height = analysisSize;
    const analysisCtx = analysis.getContext("2d", { willReadFrequently: true })!;
    analysisCtx.fillStyle = "#fff"; analysisCtx.fillRect(0, 0, analysisSize, analysisSize);
    const sourceScale = Math.min(analysisSize / img.naturalWidth, analysisSize / img.naturalHeight);
    const sourceWidth = img.naturalWidth * sourceScale, sourceHeight = img.naturalHeight * sourceScale;
    const sourceX = (analysisSize - sourceWidth) / 2, sourceY = (analysisSize - sourceHeight) / 2;
    analysisCtx.drawImage(img, sourceX, sourceY, sourceWidth, sourceHeight);
    const pixels = analysisCtx.getImageData(0, 0, analysisSize, analysisSize).data;
    let minX = analysisSize, minY = analysisSize, maxX = -1, maxY = -1;
    for (let y = 0; y < analysisSize; y++) for (let x = 0; x < analysisSize; x++) {
      const p = (y * analysisSize + x) * 4;
      const luminance = pixels[p] * .2126 + pixels[p + 1] * .7152 + pixels[p + 2] * .0722;
      if (pixels[p + 3] > 20 && luminance < 128) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    }
    if (maxX < minX || maxY < minY) throw new Error("Use artwork with both black and white areas.");
    const artworkCenterX = (minX + maxX) / 2, artworkCenterY = (minY + maxY) / 2;
    const halfWidth = (maxX - minX + 1) / 2, halfHeight = (maxY - minY + 1) / 2;
    const artworkRadius = Math.hypot(halfWidth, halfHeight);
    const fitScale = size * .365 / Math.max(1, artworkRadius);
    ctx.save();
    ctx.translate(size / 2, size / 2);
    ctx.scale(fitScale, fitScale);
    ctx.translate(-artworkCenterX, -artworkCenterY);
    ctx.drawImage(analysis, 0, 0);
    ctx.restore();
  }
  const raw = ctx.getImageData(0, 0, size, size).data, inside = new Uint8Array(size * size); let count = 0;
  for (let i = 0; i < inside.length; i++) { const p = i * 4; inside[i] = raw[p + 3] > 20 && (raw[p] * .2126 + raw[p + 1] * .7152 + raw[p + 2] * .0722) < 128 ? 1 : 0; count += inside[i]; }
  if (!count || count === inside.length) throw new Error('Use artwork with both black and white areas.');
  const distance = (target: number) => {
    const infinity = 1e12, intermediate = new Float64Array(size * size), out = new Float32Array(size * size);
    const transform = (values: Float64Array) => {
      const length = values.length, sites = new Int32Array(length), boundaries = new Float64Array(length + 1), result = new Float64Array(length);
      let k = 0; sites[0] = 0; boundaries[0] = -Infinity; boundaries[1] = Infinity;
      for (let q = 1; q < length; q++) {
        let separation = ((values[q] + q * q) - (values[sites[k]] + sites[k] * sites[k])) / (2 * (q - sites[k]));
        while (separation <= boundaries[k]) { k--; separation = ((values[q] + q * q) - (values[sites[k]] + sites[k] * sites[k])) / (2 * (q - sites[k])); }
        k++; sites[k] = q; boundaries[k] = separation; boundaries[k + 1] = Infinity;
      }
      k = 0;
      for (let q = 0; q < length; q++) { while (boundaries[k + 1] < q) k++; const delta = q - sites[k]; result[q] = delta * delta + values[sites[k]]; }
      return result;
    };
    for (let y = 0; y < size; y++) {
      const row = new Float64Array(size); for (let x = 0; x < size; x++) row[x] = inside[y * size + x] === target ? 0 : infinity;
      const transformed = transform(row); for (let x = 0; x < size; x++) intermediate[y * size + x] = transformed[x];
    }
    for (let x = 0; x < size; x++) {
      const column = new Float64Array(size); for (let y = 0; y < size; y++) column[y] = intermediate[y * size + x];
      const transformed = transform(column); for (let y = 0; y < size; y++) out[y * size + x] = Math.sqrt(transformed[y]);
    }
    return out;
  };
  const toBlack = distance(1), toWhite = distance(0), sdf = new Float32Array(size * size); for (let i = 0; i < sdf.length; i++) sdf[i] = inside[i] ? -toWhite[i] : toBlack[i];
  mask = sdf;
}
function sampleSdf(x: number, y: number) {
  if (!mask) return 999;
  const size = 384;
  const fx = Math.max(0, Math.min(size - 1, (x * .5 + .5) * (size - 1)));
  const fy = Math.max(0, Math.min(size - 1, (1 - (y * .5 + .5)) * (size - 1)));
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(size - 1, x0 + 1), y1 = Math.min(size - 1, y0 + 1);
  const tx = fx - x0, ty = fy - y0;
  const top = mask[y0 * size + x0] * (1 - tx) + mask[y0 * size + x1] * tx;
  const bottom = mask[y1 * size + x0] * (1 - tx) + mask[y1 * size + x1] * tx;
  return top * (1 - ty) + bottom * ty;
}
function stageLabel(stage: Stage) { return ({ drops: 'Drops', spread: 'Spreading wax', settle: 'Settling wax', impress: 'Seal impression', final: 'Final seal' })[stage]; }

function smoothTopNormals(positions: number[], normals: number[], radial: number, segments: number) {
  normals[0] = 0; normals[1] = 1; normals[2] = 0;
  const span = 3;
  for (let ring = 1; ring < radial; ring++) for (let s = 0; s < segments; s++) {
    const vertex = 1 + (ring - 1) * segments + s;
    const previous = 1 + (ring - 1) * segments + (s + segments - span) % segments;
    const next = 1 + (ring - 1) * segments + (s + span) % segments;
    const innerRing = Math.max(0, ring - span), outerRing = Math.min(radial, ring + span);
    const inner = innerRing === 0 ? 0 : 1 + (innerRing - 1) * segments + s;
    const outerVertex = 1 + (outerRing - 1) * segments + s;
    const ax = positions[next * 3] - positions[previous * 3], ay = positions[next * 3 + 1] - positions[previous * 3 + 1], az = positions[next * 3 + 2] - positions[previous * 3 + 2];
    const rx = positions[outerVertex * 3] - positions[inner * 3], ry = positions[outerVertex * 3 + 1] - positions[inner * 3 + 1], rz = positions[outerVertex * 3 + 2] - positions[inner * 3 + 2];
    let nx = ay * rz - az * ry, ny = az * rx - ax * rz, nz = ax * ry - ay * rx;
    const length = Math.hypot(nx, ny, nz) || 1; nx /= length; ny /= length; nz /= length;
    if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
    normals[vertex * 3] = nx; normals[vertex * 3 + 1] = ny; normals[vertex * 3 + 2] = nz;
  }
}

function createWax(stage: Stage) {
  wax?.dispose(); waxMaterial?.dispose();
  const radial = 320, segments = 640, positions: number[] = [], indices: number[] = [];
  const scale = config.diameter / 42, pressedRadius = 1.383 * scale, outer = pressedRadius * config.edgeRatio, artworkScale = 1.695 * scale, edgeBulge = .12 * scale, depth = config.depth / 10, irr = config.irregularity / 100;
  const stageFactor = stage === 'drops' ? .46 : stage === 'spread' ? .76 : 1;
  const surface = (r: number, a: number) => {
    const lobe = irr * (.048 * Math.sin(a * 3 + config.seed) + .024 * Math.sin(a * 5 - config.seed * .7) + .011 * Math.sin(a * 9 + config.seed * .31));
    const pourPerimeter = outer * stageFactor * (1 + lobe);
    const perimeter = Math.max(.2, pourPerimeter);
    const isPressed = stage === 'impress' || stage === 'final';
    const pressedBreak = .6;
    let rr: number;
    if (isPressed && r <= pressedBreak) rr = r / pressedBreak * pressedRadius;
    else if (isPressed) {
      const u = (r - pressedBreak) / (1 - pressedBreak);
      const clustered = u < .5 ? 2 * u * u : 1 - 2 * (1 - u) * (1 - u);
      rr = pressedRadius + (perimeter - pressedRadius) * clustered;
    } else rr = r * perimeter;
    const edgeStart = stage === 'drops' ? .70 : stage === 'spread' ? .76 : .82;
    const edgeT = smooth(edgeStart, 1, r);
    const roundEdge = Math.sqrt(Math.max(0, 1 - edgeT * edgeT));
    const crown = stage === 'drops' ? .23 : stage === 'spread' ? .185 : .155;
    const micro = .0045 * Math.sin(a * 7 + r * 17 + config.seed) * irr * (1 - smooth(.65, 1, r));
    const base = .016 + (crown - .016) * roundEdge + micro;
    let z = base;
    if (stage === 'drops') { const dx = rr * Math.cos(a), dy = rr * Math.sin(a); z += .20 * Math.exp(-((dx + .42) ** 2 + (dy - .15) ** 2) / .12) + .14 * Math.exp(-((dx - .45) ** 2 + (dy + .22) ** 2) / .1); }
    if (isPressed) {
      const x = rr * Math.cos(a), y = rr * Math.sin(a), q = Math.hypot(x, y) / outer;
      const outerQ = Math.max(.92, perimeter / outer);
      const innerQ = pressedRadius / outer;
      const ringT = Math.max(0, Math.min(1, (q - innerQ) / (outerQ - innerQ)));
      const circularArc = Math.sqrt(Math.max(0, 1 - Math.pow(ringT * 2 - 1, 2)));
      const floorHeight = .095 + (.165 - .095) * ringT;
      const shoulderMicro = micro * smooth(innerQ, outerQ, q);
      z = floorHeight + .19 * circularArc + shoulderMicro;
      const sx = x / artworkScale, sy = y / artworkScale;
      const distanceFromCenter = Math.hypot(x, y);
      const stampField = 1 - smooth(pressedRadius - .067 * scale, pressedRadius, distanceFromCenter);
      const reliefHeight = .046 + depth * .46;
      const emboss = (1 - smooth(-8, -1, sampleSdf(sx, sy))) * stampField;
      z += reliefHeight * emboss;
    }
    return { x: rr * Math.cos(a), y: rr * Math.sin(a), z, perimeter };
  };
  // top: center plus concentric rings
  const center = surface(0, 0); positions.push(center.x, center.z, center.y);
  for (let ring = 1; ring <= radial; ring++) for (let s = 0; s < segments; s++) { const p = surface(ring / radial, s / segments * Math.PI * 2); positions.push(p.x, p.z, p.y); }
  for (let s = 0; s < segments; s++) indices.push(0, 1 + s, 1 + (s + 1) % segments);
  for (let ring = 1; ring < radial; ring++) for (let s = 0; s < segments; s++) { const n = (s + 1) % segments, a = 1 + (ring - 1) * segments + s, b = 1 + (ring - 1) * segments + n, c = 1 + ring * segments + s, d = 1 + ring * segments + n; indices.push(a, c, b, b, c, d); }
  const wallRings = 9, bottomCurveRings = 6, sideRings = wallRings + bottomCurveRings;
  const bottomY = .002, bottomCorner = .02;
  let previousRow = 1 + (radial - 1) * segments;
  for (let sideRing = 1; sideRing <= sideRings; sideRing++) {
    const rowStart = positions.length / 3;
    for (let s = 0; s < segments; s++) {
      const a = s / segments * Math.PI * 2, edge = surface(1, a);
      let radiusOffset: number, wallY: number;
      if (sideRing <= wallRings) {
        const t = sideRing / wallRings;
        radiusOffset = 0;
        wallY = edge.z + (bottomY + bottomCorner - edge.z) * t;
      } else {
        const angle = (sideRing - wallRings) / bottomCurveRings * Math.PI / 2;
        radiusOffset = -edgeBulge * (1 - Math.cos(angle));
        wallY = bottomY + bottomCorner * (1 - Math.sin(angle));
      }
      const radius = edge.perimeter + radiusOffset;
      positions.push(radius * Math.cos(a), wallY, radius * Math.sin(a));
    }
    for (let s = 0; s < segments; s++) { const n = (s + 1) % segments, a = previousRow + s, b = previousRow + n, c = rowStart + s, d = rowStart + n; indices.push(a, c, b, b, c, d); }
    previousRow = rowStart;
  }
  const bottomCenter = positions.length / 3; positions.push(0, bottomY, 0);
  for (let s = 0; s < segments; s++) { const n = (s + 1) % segments; indices.push(bottomCenter, previousRow + n, previousRow + s); }
  const uvs: number[] = []; for (let i = 0; i < positions.length / 3; i++) uvs.push(positions[i * 3] / (outer * 2) + .5, positions[i * 3 + 2] / (outer * 2) + .5);
  wax = new Mesh('wax-seal', scene); const vd = new VertexData(); vd.positions = positions; vd.indices = indices; vd.normals = []; vd.uvs = uvs; VertexData.ComputeNormals(positions, indices, vd.normals); smoothTopNormals(positions, vd.normals, radial, segments); vd.applyToMesh(wax);
  waxMaterial = new PBRMaterial('wax', scene);
  const metallic = config.metallic / 100, shimmer = config.shimmer / 100;
  waxMaterial.albedoColor = hexColor(config.color).scale(.96 + metallic * .08);
  waxMaterial.metallic = metallic;
  waxMaterial.roughness = Math.max(.24, .6 - config.gloss / 500 - metallic * .15);
  waxMaterial.indexOfRefraction = 1.46;
  waxMaterial.microSurface = .74;
  waxMaterial.bumpTexture = getWaxMicroTexture(); waxMaterial.bumpTexture.level = .006 + shimmer * .035;
  waxMaterial.subSurface.isTranslucencyEnabled = true;
  waxMaterial.subSurface.translucencyIntensity = .065 * (1 - metallic * .92);
  waxMaterial.subSurface.useAlbedoToTintTranslucency = true;
  waxMaterial.subSurface.tintColor = hexColor(config.color);
  waxMaterial.subSurface.minimumThickness = .2; waxMaterial.subSurface.maximumThickness = .9;
  waxMaterial.clearCoat.isEnabled = true; waxMaterial.clearCoat.intensity = .08 + config.gloss / 600 + shimmer * .06; waxMaterial.clearCoat.roughness = Math.max(.3, .48 - metallic * .12);
  waxMaterial.sheen.isEnabled = true; waxMaterial.sheen.intensity = .05 + shimmer * .32; waxMaterial.sheen.color = hexColor(config.color).add(new Color3(.1 + shimmer * .16, .08 + shimmer * .13, .06 + shimmer * .1));
  waxMaterial.iridescence.isEnabled = shimmer > 0; waxMaterial.iridescence.intensity = shimmer * .6; waxMaterial.iridescence.indexOfRefraction = 1.3; waxMaterial.iridescence.minimumThickness = 220; waxMaterial.iridescence.maximumThickness = 380;
  wax.material = waxMaterial; wax.receiveShadows = false; shadows.addShadowCaster(wax);
}
function updateOutputs() { (document.querySelector('#color-value')!).textContent = config.color.toUpperCase(); (document.querySelector('#diameter-out')!).textContent = `${config.diameter} mm`; (document.querySelector("#edge-ratio-out")!).textContent = `${config.edgeRatio.toFixed(2)}×`; (document.querySelector("#depth-out")!).textContent = `${config.depth.toFixed(1)} mm`; (document.querySelector('#irregularity-out')!).textContent = `${config.irregularity}%`; (document.querySelector('#gloss-out')!).textContent = `${config.gloss}%`; }
function renderArtwork() { preview.replaceChildren(); if (config.svg.trimStart().startsWith('<svg')) preview.innerHTML = config.svg; else { const image = new Image(); image.alt = 'Current PNG artwork'; image.src = config.svg; preview.append(image); } }
function readAsDataUrl(file: File) { return new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error('The PNG could not be read.')); reader.readAsDataURL(file); }); }
async function regenerate(message = 'Wax poured and impressed.') { try { status.textContent = 'Preparing the stamp artwork…'; await prepareMask(config.svg); createWax(selectedStage); renderArtwork(); updateOutputs(); status.textContent = message; } catch (error) { status.textContent = error instanceof Error ? error.message : 'The artwork could not be used.'; } }
function download(blob: Blob, filename: string) { const link = document.createElement("a"); link.href = URL.createObjectURL(blob); link.download = filename; link.click(); URL.revokeObjectURL(link.href); }
async function exportOverheadPng() {
  if (!wax) return;
  status.textContent = "Rendering transparent 4K overhead image…";
  const previousClearColor = scene.clearColor.clone(), paperWasEnabled = paper.isEnabled();
  const previousLighting = { keyEnabled: key.isEnabled(), fillEnabled: fill.isEnabled(), hemiIntensity: hemi.intensity, environmentIntensity: scene.environmentIntensity, exposure: scene.imageProcessingConfiguration.exposure, contrast: scene.imageProcessingConfiguration.contrast };
  const exportCamera = new ArcRotateCamera("overhead-export-camera", -Math.PI / 2, .001, 10 * config.diameter / 42, Vector3.Zero(), scene);
  exportCamera.lowerBetaLimit = 0; exportCamera.beta = .001; exportCamera.mode = Camera.ORTHOGRAPHIC_CAMERA;
  const sealScale = config.diameter / 42;
  const frameRadius = 1.383 * sealScale * config.edgeRatio * 1.12;
  exportCamera.orthoLeft = -frameRadius; exportCamera.orthoRight = frameRadius; exportCamera.orthoTop = frameRadius; exportCamera.orthoBottom = -frameRadius;
  exportCamera.minZ = .1; exportCamera.maxZ = 100;
  try {
    paper.setEnabled(false); scene.clearColor.set(0, 0, 0, 0);
    key.setEnabled(false); fill.setEnabled(false); hemi.intensity = 1;
    scene.environmentIntensity = .42; scene.imageProcessingConfiguration.exposure = .82; scene.imageProcessingConfiguration.contrast = 1;
    const dataUrl = await CreateScreenshotUsingRenderTargetAsync(engine, exportCamera, { width: 4096, height: 4096 }, "image/png", 1, true);
    const blob = await (await fetch(dataUrl)).blob();
    download(blob, "wax-seal-overhead-4k.png");
    status.textContent = "Transparent 4K overhead PNG exported.";
  } catch {
    status.textContent = "The 4K PNG could not be rendered on this device.";
  } finally {
    paper.setEnabled(paperWasEnabled); scene.clearColor.copyFrom(previousClearColor);
    key.setEnabled(previousLighting.keyEnabled); fill.setEnabled(previousLighting.fillEnabled); hemi.intensity = previousLighting.hemiIntensity;
    scene.environmentIntensity = previousLighting.environmentIntensity; scene.imageProcessingConfiguration.exposure = previousLighting.exposure; scene.imageProcessingConfiguration.contrast = previousLighting.contrast;
    exportCamera.dispose();
  }
}

for (const [key, input] of Object.entries(inputs)) input.addEventListener("input", () => { const k = key as keyof typeof inputs; config[k] = Number(input.value) as never; updateOutputs(); createWax(selectedStage); });
for (const input of [customColorInput, customMetallicInput, customShimmerInput]) input.addEventListener("input", updateCustomColorPreview);
document.querySelector("#custom-color-form")!.addEventListener("submit", event => {
  event.preventDefault();
  const finish: WaxColor = { name: `Custom ${customColors.length + 1}`, color: customColorInput.value, metallic: Number(customMetallicInput.value), shimmer: Number(customShimmerInput.value) };
  customColors.push(finish); customColorDialog.close(); selectWaxColor(finish);
});
document.querySelector("#custom-color-close")!.addEventListener("click", () => customColorDialog.close());
document.querySelector("#custom-color-cancel")!.addEventListener("click", () => customColorDialog.close());
customColorDialog.addEventListener("click", event => { if (event.target === customColorDialog) customColorDialog.close(); });
document.querySelector('#regenerate')!.addEventListener('click', () => { config.seed = Math.floor(Math.random() * 1e9); regenerate(); });
document.querySelector('#randomize')!.addEventListener('click', () => { config.seed = Math.floor(Math.random() * 1e9); createWax(selectedStage); status.textContent = 'A new pour character is ready.'; });
document.querySelector('#reset-camera')!.addEventListener('click', () => camera.setPosition(new Vector3(0, 4.8, -5.5)));
document.querySelectorAll<HTMLButtonElement>('[data-stage]').forEach(button => button.addEventListener('click', () => { selectedStage = button.dataset.stage as Stage; document.querySelectorAll('[data-stage]').forEach(b => b.classList.toggle('active', b === button)); stageName.textContent = stageLabel(selectedStage); createWax(selectedStage); }));
document.querySelector<HTMLInputElement>('#logo-file')!.addEventListener('change', async event => { const file = (event.target as HTMLInputElement).files?.[0]; if (!file) return; const isSvg = /svg/i.test(file.type) || file.name.toLowerCase().endsWith('.svg'), isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png'); if (!isSvg && !isPng) { status.textContent = 'Please choose an SVG or PNG file.'; return; } config.svg = isSvg ? await file.text() : await readAsDataUrl(file); regenerate('Artwork is ready to impress.'); });
const upload = document.querySelector<HTMLElement>('#upload-zone')!; ['dragenter','dragover'].forEach(e => upload.addEventListener(e, ev => { ev.preventDefault(); upload.classList.add('drag'); })); ['dragleave','drop'].forEach(e => upload.addEventListener(e, ev => { ev.preventDefault(); upload.classList.remove('drag'); })); upload.addEventListener('drop', async event => { const file = event.dataTransfer?.files[0]; if (!file) return; const isSvg = /svg/i.test(file.type) || file.name.toLowerCase().endsWith('.svg'), isPng = file.type === 'image/png' || file.name.toLowerCase().endsWith('.png'); if (isSvg || isPng) { config.svg = isSvg ? await file.text() : await readAsDataUrl(file); regenerate('Artwork is ready to impress.'); } else status.textContent = 'Drop a black-and-white SVG or PNG file.'; });
document.querySelector('#export-png')!.addEventListener('click', exportOverheadPng);
document.querySelector('#export-glb')!.addEventListener('click', async () => { if (!wax) return; status.textContent = 'Packaging GLB…'; try { const glb = await GLTF2Export.GLBAsync(scene, 'wax-seal', { shouldExportNode: node => node === wax }); const file = glb.glTFFiles['wax-seal.glb']; download(file instanceof Blob ? file : new Blob([file], { type: 'model/gltf-binary' }), 'wax-seal.glb'); status.textContent = 'GLB exported.'; } catch { status.textContent = 'GLB export could not be completed.'; } });
engine.runRenderLoop(() => scene.render()); window.addEventListener('resize', () => engine.resize());
renderColorPalette(); renderArtwork(); updateOutputs(); regenerate('Ready to impress.');
