import * as THREE from "three";
import { mulberry32 } from "../math";
import { SURFACE_Y } from "../timeline";
import { sharedUniforms } from "./materials";

export interface WaterUniforms {
  uTop: { value: THREE.Color };
  uBottom: { value: THREE.Color };
  uHorizon: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
  uGlow: { value: number };
}

export function createWaterDome(): { mesh: THREE.Mesh; uniforms: WaterUniforms } {
  const uniforms: WaterUniforms = {
    uTop: { value: new THREE.Color("#6fd6e6") },
    uBottom: { value: new THREE.Color("#06324a") },
    uHorizon: { value: new THREE.Color("#1d8ea8") },
    uSunDir: { value: new THREE.Vector3(0.25, 1, -0.35).normalize() },
    uGlow: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms },
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_Position.z = gl_Position.w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop; uniform vec3 uBottom; uniform vec3 uHorizon;
      uniform vec3 uSunDir; uniform float uGlow;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        vec3 col = y > 0.0
          ? mix(uHorizon, uTop, smoothstep(0.0, 0.85, y))
          : mix(uHorizon, uBottom, smoothstep(0.0, -0.6, y));
        float sun = max(dot(d, normalize(uSunDir)), 0.0);
        col += uTop * (pow(sun, 6.0) * 0.45 + pow(sun, 40.0) * 0.6) * uGlow;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(380, 32, 16), mat);
  mesh.name = "water-dome";
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return { mesh, uniforms: mat.uniforms as unknown as WaterUniforms };
}

export interface SurfaceUniforms {
  uVisibility: { value: number };
  uFogColor: { value: THREE.Color };
  uSky: { value: THREE.Color };
}

/**
 * The lake surface seen from below: a bright, rippled "Snell's window" overhead,
 * turning into a darker mirror of the water at grazing angles.
 */
export function createSurface(): { mesh: THREE.Mesh; uniforms: SurfaceUniforms } {
  const uniforms: SurfaceUniforms = {
    uVisibility: { value: 1 },
    uFogColor: { value: new THREE.Color("#3f9a98") },
    uSky: { value: new THREE.Color("#e8fbf4") },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...uniforms, uTime: sharedUniforms.uTime },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uVisibility; uniform vec3 uFogColor; uniform vec3 uSky;
      varying vec3 vWorld;
      float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float n(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
      void main() {
        vec3 toSurf = vWorld - cameraPosition;
        float dist = length(toSurf);
        vec3 dir = toSurf / dist;
        vec2 p = vWorld.xz * 0.22;
        float r1 = n(p + vec2(uTime * 0.07, uTime * 0.04));
        float r2 = n(p * 2.7 - vec2(uTime * 0.11, -uTime * 0.05));
        float ripple = r1 * 0.6 + r2 * 0.4;

        if (cameraPosition.y > vWorld.y) {
          // Seen from the air: clear water close by, sky reflection toward the horizon.
          float cosI = clamp(-dir.y + (ripple - 0.5) * 0.06, 0.0, 1.0);
          float fresnel = 0.02 + 0.98 * pow(1.0 - cosI, 5.0);
          float shimmer = smoothstep(0.62, 0.86, r2 * 0.7 + r1 * 0.5) * (0.4 + 0.6 * fresnel);
          vec3 tint = vec3(0.06, 0.36, 0.3);
          vec3 col = mix(tint, uSky, fresnel) + shimmer * 0.18;
          float alpha = mix(0.14, 0.95, fresnel) + shimmer * 0.15;
          float haze = 1.0 - exp(-dist * 0.004);
          col = mix(col, uSky, haze * 0.6);
          gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
          #include <colorspace_fragment>
          return;
        }

        // Fine wind ripples, stretched along one direction.
        vec2 rp = vWorld.xz * vec2(0.55, 1.9);
        float fine = n(rp + vec2(uTime * 0.18, uTime * 0.05)) * 0.6 + n(rp * 2.3 - uTime * 0.12) * 0.4;
        float tilt = (ripple - 0.5) * 0.1 + (fine - 0.5) * 0.05;
        float window = smoothstep(0.62, 0.72, dir.y + tilt);
        float glints = smoothstep(0.66, 0.9, fine) * window;
        // Outside Snell's window the surface mirrors the stone bed: dark teal-olive with pale streaks.
        vec3 bedTone = mix(uFogColor * 0.62, vec3(0.34, 0.36, 0.2), 0.35 * n(vWorld.xz * 0.12 + (fine - 0.5) * 2.0));
        float streak = smoothstep(0.55, 0.85, fine * 0.7 + r2 * 0.4);
        vec3 mirror = bedTone * (0.8 + 0.5 * ripple) + uFogColor * streak * 0.55;
        vec3 col = mix(mirror, uSky * (0.8 + ripple * 0.25), window) + glints * 0.3;
        float fade = exp(-dist * 0.011);
        col = mix(uFogColor, col, fade);
        gl_FragColor = vec4(col, (0.8 + 0.2 * window) * uVisibility * max(fade, 0.35));
      }
    `,
  });
  const geo = new THREE.PlaneGeometry(600, 600, 1, 1);
  geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = SURFACE_Y;
  mesh.name = "lake-surface";
  mesh.frustumCulled = false;
  mesh.renderOrder = -5;
  return { mesh, uniforms: mat.uniforms as unknown as SurfaceUniforms };
}

export interface LightRays {
  group: THREE.Group;
  update: (camera: THREE.Camera, intensity: number) => void;
}

export function createLightRays(count: number): LightRays {
  const rand = mulberry32(71);
  const group = new THREE.Group();
  group.name = "light-rays";
  const geo = new THREE.PlaneGeometry(1, 1, 1, 1);
  geo.translate(0, -0.5, 0);
  const cell = 70;

  const rays = Array.from({ length: count }, (_, i) => {
    const uniforms = {
      uIntensity: { value: 1 },
      uPhase: { value: rand() * 10 },
      uEdge: { value: 1 },
      uTime: sharedUniforms.uTime,
    };
    const mat = new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform float uIntensity; uniform float uPhase; uniform float uTime; uniform float uEdge;
        varying vec2 vUv;
        void main() {
          float across = sin(vUv.x * 3.14159);
          across *= across;
          float streak = 0.65 + 0.35 * sin(vUv.x * 18.0 + uPhase + uTime * 0.35);
          float down = pow(vUv.y, 1.6);
          float shimmer = 0.7 + 0.3 * sin(uTime * 0.6 + uPhase * 3.0);
          float a = across * streak * down * shimmer * uIntensity * uEdge * 0.16;
          gl_FragColor = vec4(vec3(0.75, 0.97, 1.0) * a, a);
        }
      `,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    const width = 2.5 + rand() * 6;
    const length = 55 + rand() * 40;
    mesh.scale.set(width, length, 1);
    group.add(mesh);
    return {
      mesh,
      uniforms,
      offsetX: (i / count) * cell + rand() * (cell / count),
      offsetZ: rand() * cell,
      tilt: (rand() - 0.5) * 0.25,
    };
  });

  const wrap = (v: number) => ((v % cell) + cell) % cell;
  const camPos = new THREE.Vector3();

  return {
    group,
    update(camera, intensity) {
      camera.getWorldPosition(camPos);
      group.visible = intensity > 0.01;
      if (!group.visible) return;
      for (const r of rays) {
        const lx = wrap(r.offsetX - camPos.x) - cell / 2;
        const lz = wrap(r.offsetZ - camPos.z) - cell / 2;
        const x = camPos.x + lx;
        const z = camPos.z + lz;
        r.mesh.position.set(x, SURFACE_Y + 2, z);
        r.mesh.rotation.set(0, Math.atan2(camPos.x - x, camPos.z - z), r.tilt);
        const edge = 1 - Math.max(Math.abs(lx), Math.abs(lz)) / (cell / 2);
        const near = Math.min(1, Math.hypot(lx, lz) / 6);
        r.uniforms.uEdge.value = Math.min(1, edge * 2.5) * near;
        r.uniforms.uIntensity.value = intensity;
      }
    },
  };
}

export interface ParticleField {
  points: THREE.Points;
  uniforms: { uCamera: { value: THREE.Vector3 }; uOpacity: { value: number }; uMotion: { value: number } };
}

export interface ParticleOptions {
  count: number;
  box: number;
  size: number;
  color: THREE.ColorRepresentation;
  seed: number;
  /** 0 = suspended silt drifting slowly, 1 = small insects that dart about. */
  jitter: number;
  additive: boolean;
}

export function createParticles(opts: ParticleOptions): ParticleField {
  const { count, box } = opts;
  const rand = mulberry32(opts.seed);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    positions[i * 3] = rand() * box;
    positions[i * 3 + 1] = rand() * box;
    positions[i * 3 + 2] = rand() * box;
    seeds[i] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));

  const uniforms = {
    uCamera: { value: new THREE.Vector3() },
    uOpacity: { value: 1 },
    uMotion: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uTime: sharedUniforms.uTime,
      uSurfaceY: sharedUniforms.uSurfaceY,
      uBox: { value: box },
      uPixelRatio: { value: 1 },
      uSize: { value: opts.size },
      uJitter: { value: opts.jitter },
      uColor: { value: new THREE.Color(opts.color) },
    },
    transparent: true,
    depthWrite: false,
    blending: opts.additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    vertexShader: /* glsl */ `
      uniform vec3 uCamera; uniform float uTime; uniform float uBox; uniform float uMotion; uniform float uPixelRatio;
      uniform float uSize; uniform float uJitter; uniform float uSurfaceY;
      attribute float aSeed;
      varying float vAlpha;
      void main() {
        float t = uTime * uMotion;
        vec3 drift = vec3(sin(t * 0.13 + aSeed * 30.0) * 0.6, t * (0.03 + aSeed * 0.05), cos(t * 0.11 + aSeed * 20.0) * 0.6);
        float dart = floor(t * (0.6 + aSeed) + aSeed * 10.0);
        vec3 hop = vec3(sin(dart * 12.9 + aSeed * 7.0), sin(dart * 4.1 + aSeed * 3.0) * 0.4, cos(dart * 7.7 + aSeed * 5.0));
        drift += hop * uJitter * 0.6 + vec3(sin(t * 9.0 + aSeed * 50.0), cos(t * 7.0 + aSeed * 40.0), 0.0) * uJitter * 0.03;
        vec3 p = mod(position + drift - uCamera + uBox * 0.5, uBox) - uBox * 0.5;
        vec3 world = p + uCamera;
        vec4 mv = modelViewMatrix * vec4(world, 1.0);
        float d = -mv.z;
        float edge = 1.0 - smoothstep(uBox * 0.32, uBox * 0.5, length(p));
        float nearFade = smoothstep(0.6, 2.5, d);
        vAlpha = edge * nearFade * (0.35 + aSeed * 0.65) * step(world.y, uSurfaceY - 0.05);
        gl_PointSize = (1.0 + aSeed * 2.0) * uSize * uPixelRatio * (36.0 / max(d, 0.5));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.05, r) * vAlpha * uOpacity * 0.6;
        gl_FragColor = vec4(uColor * a, a);
      }
    `,
  });
  if (!opts.additive) {
    mat.fragmentShader = mat.fragmentShader.replace("gl_FragColor = vec4(uColor * a, a);", "gl_FragColor = vec4(uColor, a);");
  }
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.name = "particles";
  points.onBeforeRender = (renderer) => {
    mat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  };
  return { points, uniforms: mat.uniforms as unknown as ParticleField["uniforms"] };
}

export interface BubbleSystem {
  object: THREE.Points;
  uniforms: { uOrigin: { value: THREE.Vector3 }; uMotion: { value: number }; uOpacity: { value: number } };
}

/**
 * Bubbles rising inside a column. With `follow` the column re-centres on the camera
 * (ambient bubbles); otherwise it stays anchored (vents, wreck leaks).
 */
export function createBubbles(count: number, opts: { radius: number; height: number; seed: number; size: number }): BubbleSystem {
  const rand = mulberry32(opts.seed);
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * opts.radius;
    positions[i * 3] = Math.cos(a) * r;
    positions[i * 3 + 1] = rand() * opts.height;
    positions[i * 3 + 2] = Math.sin(a) * r;
    seeds[i] = rand();
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1));
  const uniforms = {
    uOrigin: { value: new THREE.Vector3() },
    uMotion: { value: 1 },
    uOpacity: { value: 1 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      ...uniforms,
      uTime: sharedUniforms.uTime,
      uHeight: { value: opts.height },
      uSize: { value: opts.size },
      uPixelRatio: { value: 1 },
      uSurfaceY: sharedUniforms.uSurfaceY,
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform vec3 uOrigin; uniform float uTime; uniform float uHeight; uniform float uMotion;
      uniform float uSize; uniform float uPixelRatio; uniform float uSurfaceY;
      attribute float aSeed;
      varying float vAlpha;
      void main() {
        float t = uTime * uMotion;
        float rise = t * (1.4 + aSeed * 2.2);
        float y = mod(position.y + rise, uHeight);
        vec3 p = vec3(position.x + sin(t * 2.0 + aSeed * 40.0 + y) * 0.18, y, position.z + cos(t * 1.7 + aSeed * 25.0 + y) * 0.18);
        vec3 world = uOrigin + p;
        vec4 mv = modelViewMatrix * vec4(world, 1.0);
        float d = -mv.z;
        float lifeFade = smoothstep(0.0, 0.08, y / uHeight) * (1.0 - smoothstep(0.85, 1.0, y / uHeight));
        vAlpha = lifeFade * smoothstep(0.8, 2.5, d) * (1.0 - smoothstep(30.0, 60.0, d)) * step(world.y, uSurfaceY);
        gl_PointSize = uSize * (0.5 + aSeed) * uPixelRatio * (40.0 / max(d, 0.5));
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;
        float rim = smoothstep(0.28, 0.48, r) * (1.0 - smoothstep(0.48, 0.5, r));
        float spec = smoothstep(0.14, 0.0, length(c - vec2(-0.15, -0.15)));
        float a = (rim * 0.75 + spec * 0.9 + 0.06) * vAlpha * uOpacity;
        gl_FragColor = vec4(vec3(0.85, 0.98, 1.0), a);
      }
    `,
  });
  const object = new THREE.Points(geo, mat);
  object.frustumCulled = false;
  object.onBeforeRender = (renderer) => {
    mat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  };
  return { object, uniforms: mat.uniforms as unknown as BubbleSystem["uniforms"] };
}
