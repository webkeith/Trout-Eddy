import * as THREE from "three";

/**
 * Split-level compositing for the opening shot.
 * The underwater and above-water passes are drawn into one off-screen buffer, split along a
 * straight line; this pass then bends that seam into a gently undulating waterline, adds
 * a little refraction wobble just under it, and draws the bright olive-teal meniscus band.
 */
export class Waterline {
  readonly target: THREE.WebGLRenderTarget;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private material: THREE.ShaderMaterial;

  constructor(samples: number) {
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples, depthBuffer: true });
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        tMap: { value: this.target.texture },
        uLine: { value: 0.5 },
        uTime: { value: 0 },
        uAspect: { value: 1.6 },
      },
      depthTest: false,
      depthWrite: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D tMap; uniform float uLine; uniform float uTime; uniform float uAspect;
        varying vec2 vUv;
        float wave(float x) {
          return (sin(x * 7.0 + uTime * 0.8) * 0.5 + sin(x * 19.0 - uTime * 1.2) * 0.3 + sin(x * 43.0 + uTime * 1.9) * 0.2) * 0.0045;
        }
        void main() {
          vec2 uv = vUv;
          float w = wave(uv.x * uAspect);
          float d = uv.y - (uLine + w);
          // Bend the straight seam so it follows the wave.
          vec2 suv = uv;
          suv.y -= w * smoothstep(0.1, 0.0, abs(uv.y - uLine));
          // Refraction wobble in the first stretch of water under the surface.
          float under = smoothstep(0.0, -0.015, d) * smoothstep(-0.3, -0.02, d);
          suv.x += sin(uv.y * 80.0 + uTime * 1.4) * 0.0014 * under;
          suv.y += sin(uv.x * uAspect * 36.0 + uTime * 1.1) * 0.0016 * under;
          vec3 col = texture2D(tMap, suv).rgb;

          // Meniscus: a translucent band hanging just below the line, showing a squeezed,
          // refracted view of the water beneath it.
          float th = 0.012;
          float band = smoothstep(th, th * 0.3, abs(d + th * 0.45));
          vec3 refr = texture2D(tMap, vec2(suv.x + w * 2.0, uLine - 0.02 + d * 2.2)).rgb;
          vec3 tint = mix(vec3(0.30, 0.46, 0.26), vec3(0.58, 0.80, 0.60), smoothstep(-th, th * 0.5, d));
          col = mix(col, mix(refr, tint, 0.55), band * 0.88);
          col += vec3(0.85, 1.0, 0.88) * smoothstep(0.0028, 0.0, abs(d - th * 0.25)) * 0.4;
          col *= 1.0 - 0.3 * smoothstep(0.0045, 0.0, abs(d + th * 1.35));

          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    quad.frustumCulled = false;
    this.scene.add(quad);
  }

  resize(width: number, height: number): void {
    if (this.target.width !== width || this.target.height !== height) this.target.setSize(width, height);
    this.material.uniforms.uAspect.value = width / height;
  }

  /** Draws the buffer to the screen. `line` is the waterline height in 0–1 from the bottom. */
  composite(renderer: THREE.WebGLRenderer, line: number, time: number): void {
    this.material.uniforms.uLine.value = line;
    this.material.uniforms.uTime.value = time;
    renderer.render(this.scene, this.camera);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
  }
}
