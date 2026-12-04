import * as THREE from "three";

/** Uniforms shared by every underwater material, updated once per frame by the engine. */
export const sharedUniforms = {
  uTime: { value: 0 },
  uCausticStrength: { value: 1 },
  uCausticColor: { value: new THREE.Color("#bff6ff") },
  uSurfaceY: { value: 12 },
};

export interface UnderwaterOptions {
  caustics?: boolean;
  causticBoost?: number;
  growth?: number;
  growthColor?: THREE.ColorRepresentation;
  sway?: { amount: number; speed: number; height: number };
  swim?: boolean;
  /** Fine stone mottling (0–1). */
  mottle?: number;
  /** Procedural bed of tightly packed cobbles, for the lake floor. */
  gravel?: boolean;
  /** Olive-gold algae film on upward faces, in the same drifts as the lake floor (0–1). */
  algae?: number;
}

const COMMON_GLSL = /* glsl */ `
varying vec3 vUwPos;
varying float vUwUp;
uniform float uTime;
`;

const FRAG_FUNCS = /* glsl */ `
uniform float uCausticStrength;
uniform vec3 uCausticColor;
uniform float uSurfaceY;
uniform float uCausticBoost;
uniform float uGrowth;
uniform vec3 uGrowthColor;
uniform float uMottle;
uniform float uAlgae;
vec3 uwBedN = vec3(0.0);

float uwHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float uwNoise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(uwHash(i), uwHash(i + vec2(1.0, 0.0)), u.x),
             mix(uwHash(i + vec2(0.0, 1.0)), uwHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec3 uwCell(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p);
  float d1 = 8.0; float d2 = 8.0; float id = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = 0.12 + 0.76 * vec2(uwHash(i + g), uwHash(i + g + 17.3));
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = uwHash(i + g + 3.7); }
      else if (d < d2) { d2 = d; }
    }
  }
  return vec3(sqrt(d1), sqrt(d2), id);
}
vec3 uwStone(float id) {
  vec3 a = vec3(0.46, 0.45, 0.42);
  vec3 b = vec3(0.30, 0.30, 0.29);
  vec3 c = vec3(0.56, 0.48, 0.37);
  vec3 d = vec3(0.41, 0.42, 0.33);
  vec3 e = vec3(0.50, 0.40, 0.31);
  return id < 0.24 ? a : id < 0.44 ? b : id < 0.64 ? c : id < 0.84 ? d : e;
}
// Voronoi stone: x = distance to the stone's centre, y = distance to its edge, z = id; dir points to the centre.
vec3 uwCobble(vec2 p, out vec2 dir) {
  vec2 i = floor(p); vec2 f = fract(p);
  float d1 = 8.0; float d2 = 8.0; float id = 0.0; dir = vec2(0.0);
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = 0.1 + 0.8 * vec2(uwHash(i + g), uwHash(i + g + 17.3));
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; id = uwHash(i + g + 3.7); dir = r; }
      else if (d < d2) { d2 = d; }
    }
  }
  return vec3(sqrt(d1), sqrt(d2) - sqrt(d1), id);
}
vec3 uwStoneTint(float id) {
  vec3 base = uwStone(id);
  // Some stones are cool blue-grey or pale, as in clear mountain water.
  float t = fract(id * 7.31);
  base = mix(base, vec3(0.42, 0.50, 0.52), step(0.72, t) * 0.7);
  base = mix(base, vec3(0.6, 0.57, 0.5), step(0.92, fract(id * 3.17)) * 0.45);
  return base * (0.8 + 0.4 * fract(id * 11.3));
}
// Where algae grows: broad drifts, heavier in the sunlit shallows.
float uwAlgaeMask(vec3 wp) {
  float drift = uwNoise(wp.xz * 0.06 + 11.0) * 0.65 + uwNoise(wp.xz * 0.23 - 3.0) * 0.35;
  float shallow = 0.45 + 0.55 * smoothstep(-24.0, 6.0, wp.y);
  return smoothstep(0.34, 0.62, drift) * shallow * (1.0 - smoothstep(11.9, 12.3, wp.y));
}
vec3 uwAlgaeColor(vec3 wp) {
  float n = uwNoise(wp.xz * 1.7 + wp.y);
  return mix(vec3(0.33, 0.29, 0.08), vec3(0.2, 0.28, 0.09), n) * (0.75 + 0.5 * uwNoise(wp.xz * 6.0));
}
float uwCaustic(vec2 uv, float t) {
  vec2 p = mod(uv * 6.28318, 6.28318) - 250.0;
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 3; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 3.0;
  c = 1.17 - pow(c, 1.4);
  return pow(abs(c), 8.0);
}
`;

const VERT_SWAY = /* glsl */ `
#ifdef UW_SWAY
  float uwSw = pow(clamp(position.y / uSwayHeight, 0.0, 1.0), 1.6);
  float uwPh = aPhase + position.y * 0.45;
  transformed.x += sin(uTime * uSwaySpeed + uwPh) * uSwayAmount * uwSw;
  transformed.z += cos(uTime * uSwaySpeed * 0.8 + uwPh * 1.3) * uSwayAmount * 0.6 * uwSw;
#endif
#ifdef UW_SWIM
  float uwTail = smoothstep(0.25, -1.1, position.z);
  transformed.x += sin(uTime * (7.0 + aSpeed * 4.0) + aPhase - position.z * 3.2) * 0.16 * uwTail;
#endif
`;

const VERT_WORLD = /* glsl */ `
vec4 uwP = vec4(transformed, 1.0);
vec3 uwN = objectNormal;
#ifdef USE_INSTANCING
  uwP = instanceMatrix * uwP;
  uwN = mat3(instanceMatrix) * uwN;
#endif
uwP = modelMatrix * uwP;
vUwPos = uwP.xyz;
vUwUp = normalize(mat3(modelMatrix) * uwN).y;
`;

export function patchUnderwater<T extends THREE.Material>(material: T, options: UnderwaterOptions = {}): T {
  const {
    caustics = true,
    causticBoost = 1,
    growth = 0,
    growthColor = "#4f7a3e",
    sway,
    swim = false,
  } = options;

  const local = {
    uCausticBoost: { value: caustics ? causticBoost : 0 },
    uGrowth: { value: growth },
    uGrowthColor: { value: new THREE.Color(growthColor) },
    uMottle: { value: options.mottle ?? 0 },
    uAlgae: { value: options.algae ?? 0 },
    uSwayAmount: { value: sway?.amount ?? 0 },
    uSwaySpeed: { value: sway?.speed ?? 0 },
    uSwayHeight: { value: sway?.height ?? 1 },
  };

  const defines: string[] = [];
  if (sway) defines.push("#define UW_SWAY");
  if (swim) defines.push("#define UW_SWIM");
  if (growth > 0) defines.push("#define UW_GROWTH");
  if (caustics) defines.push("#define UW_CAUSTICS");
  if (options.mottle) defines.push("#define UW_MOTTLE");
  if (options.gravel) defines.push("#define UW_GRAVEL");
  if (options.algae) defines.push("#define UW_ALGAE");
  const defineBlock = defines.join("\n");

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, sharedUniforms, local);

    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
${defineBlock}
${COMMON_GLSL}
#ifdef UW_SWAY
uniform float uSwayAmount; uniform float uSwaySpeed; uniform float uSwayHeight;
#endif
#if defined(UW_SWAY) || defined(UW_SWIM)
attribute float aPhase;
#endif
#ifdef UW_SWIM
attribute float aSpeed;
#endif`,
      )
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_SWAY}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n${VERT_WORLD}`);

    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${defineBlock}\n${COMMON_GLSL}\n${FRAG_FUNCS}`)
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
#ifdef UW_GROWTH
  float uwN1 = uwNoise(vUwPos.xz * 0.45 + vUwPos.y * 0.3);
  float uwN2 = uwNoise(vUwPos.xz * 2.1 - vUwPos.y * 0.8);
  float uwGrow = uGrowth * smoothstep(0.15, 0.75, vUwUp * 0.55 + uwN1 * 0.65 + uwN2 * 0.2 - 0.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, uGrowthColor * (0.65 + 0.7 * uwN2), clamp(uwGrow, 0.0, 1.0));
  diffuseColor.rgb *= 0.82 + 0.18 * uwN1;
#endif
#ifdef UW_GRAVEL
  {
    // A bed of tightly packed, rounded cobbles with dark crevices; larger stones sit on top.
    vec2 wp = vUwPos.xz + (vec2(uwNoise(vUwPos.xz * 0.9), uwNoise(vUwPos.xz * 0.9 + 31.0)) - 0.5) * 0.35;
    float dist = length(vUwPos - cameraPosition);
    float detail = 1.0 - smoothstep(30.0, 70.0, dist);
    vec2 dir; vec2 dirB;
    // Fine pebbles and grit fill the gaps between cobbles.
    vec3 f = uwCobble(wp * 9.0 + 2.1, dirB);
    float fr = 0.3 + 0.2 * fract(f.z * 4.3);
    float fBody = 1.0 - smoothstep(fr * 0.8, fr, f.x);
    vec3 bed = mix(vec3(0.15, 0.16, 0.14), uwStoneTint(f.z) * (0.3 + 0.5 * sqrt(max(0.0, 1.0 - f.x / fr))), fBody) * 0.75;
    vec2 tilt = vec2(0.0);
    float top = 0.0;

    // Two overlapping layers of rounded cobbles, then scattered larger stones.
    for (int L = 0; L < 3; L++) {
      float sc = L == 0 ? 3.1 : (L == 1 ? 2.2 : 1.0);
      vec3 c = uwCobble(wp * sc + float(L) * 5.3, dir);
      float rad = L == 2 ? 0.2 + 0.24 * fract(c.z * 5.7) : 0.3 + 0.2 * fract(c.z * 5.7);
      float on = L == 2 ? step(fract(c.z * 9.1), 0.5) : step(fract(c.z * 9.1), 0.88);
      float rr = clamp(c.x / rad, 0.0, 1.0);
      // Round outline, squeezed slightly where it meets a neighbour.
      float body = (1.0 - smoothstep(0.86, 1.0, rr)) * smoothstep(0.0, 0.07, c.y) * on;
      float dome = sqrt(1.0 - rr * rr);
      vec3 stone = uwStoneTint(fract(c.z * (1.0 + float(L) * 1.3))) * (0.28 + 0.8 * dome) * (0.86 + 0.28 * uwNoise(wp * (4.0 + sc * 2.0)));
      bed *= 1.0 - 0.55 * on * (1.0 - smoothstep(1.0, 1.4, c.x / rad)) * (1.0 - body);
      bed = mix(bed, stone, body);
      tilt = mix(tilt, -dir / rad * rr * 1.1, body);
      top = mix(top, dome, body);
    }

    float algae = uwAlgaeMask(vUwPos) * smoothstep(0.1, 0.6, top);
    bed = mix(bed, uwAlgaeColor(vUwPos) * (0.55 + 0.6 * top), algae * 0.95);

    float tone = dot(diffuseColor.rgb, vec3(0.333));
    vec3 wetBed = bed * (0.5 + tone * 0.72);
    wetBed = mix(vec3(dot(wetBed, vec3(0.333))) * vec3(0.95, 1.0, 0.95), wetBed, 0.35 + 0.65 * detail);
    float wet = 1.0 - smoothstep(12.2, 13.2, vUwPos.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, wetBed, wet);
    uwBedN = vec3(tilt.x, 0.0, tilt.y) * wet * detail;
  }
#endif
#ifdef UW_ALGAE
  {
    float film = uwAlgaeMask(vUwPos) * smoothstep(-0.05, 0.55, vUwUp) * uAlgae;
    diffuseColor.rgb = mix(diffuseColor.rgb, uwAlgaeColor(vUwPos) * (0.75 + 0.5 * vUwUp), film);
  }
#endif
#ifdef UW_MOTTLE
  {
    float m1 = uwNoise(vUwPos.xz * 2.7 + vUwPos.y * 1.9);
    float m2 = uwNoise(vec2(vUwPos.z, vUwPos.y) * 7.3 + vUwPos.x * 3.1);
    float m3 = uwNoise(vec2(vUwPos.x, vUwPos.y) * 15.0 + vUwPos.z);
    diffuseColor.rgb *= mix(1.0, 0.74 + 0.36 * m1 + 0.18 * (m2 - 0.5) + 0.1 * (m3 - 0.5), uMottle);
  }
#endif`,
      )
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
#ifdef UW_GRAVEL
  normal = normalize(normal + mat3(viewMatrix) * uwBedN);
#endif`,
      )
      .replace(
        "#include <fog_fragment>",
        `#ifdef UW_CAUSTICS
  float uwFacing = clamp(vUwUp, 0.0, 1.0);
  float uwDepth = clamp(1.0 - (uSurfaceY - vUwPos.y) / 90.0, 0.12, 1.0);
  float uwC = uwCaustic(vUwPos.xz * 0.045, uTime * 0.45);
  gl_FragColor.rgb += uCausticColor * uwC * uCausticStrength * uCausticBoost * uwFacing * uwDepth * 0.55;
#endif
#include <fog_fragment>`,
      );
  };

  material.customProgramCacheKey = () => `uw:${defines.join("|")}`;
  return material;
}

export function underwaterLambert(
  params: THREE.MeshLambertMaterialParameters,
  options?: UnderwaterOptions,
): THREE.MeshLambertMaterial {
  return patchUnderwater(new THREE.MeshLambertMaterial(params), options);
}

export function underwaterStandard(
  params: THREE.MeshStandardMaterialParameters,
  options?: UnderwaterOptions,
): THREE.MeshStandardMaterial {
  return patchUnderwater(new THREE.MeshStandardMaterial(params), options);
}
