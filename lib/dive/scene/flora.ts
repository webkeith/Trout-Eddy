import * as THREE from "three";
import { addHeightShade, merge, segment, type Rand } from "./builders";

/** Single bulrush stem, local height 0→1 (scaled per instance to break the surface). */
export function reedStem(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(0.018, 0.05, 1, 6, 6, true);
  g.translate(0, 0.5, 0);
  return addHeightShade(g, 0, 1, 0.55, 1.05);
}

/** Flat blade-like leaves that grow beside the reeds. */
export function reedLeaf(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.05, 1, 1, 6);
  g.translate(0, 0.5, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setX(i, pos.getX(i) * (1 - y * 0.85));
    pos.setZ(i, y * y * 0.25);
  }
  g.computeVertexNormals();
  return addHeightShade(g, 0, 1, 0.5, 1.05);
}

/** Lily pad with its characteristic notch, lying flat at the origin. */
export function lilyPad(): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(0.5, 20, 0.3, Math.PI * 2 - 0.45);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const r = Math.hypot(pos.getX(i), pos.getZ(i));
    const v = 0.75 + r * 0.4;
    colors.set([v, v, v], i * 3);
  }
  g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  return g;
}

/** A clump of ribbon-like tape grass. Local height ≈ 1. */
export function tapeGrassTuft(rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const blades = 9;
  for (let i = 0; i < blades; i++) {
    const h = 0.55 + rand() * 0.45;
    const g = new THREE.PlaneGeometry(0.045, h, 1, 8);
    g.translate(0, h / 2, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const lean = (rand() - 0.5) * 0.5;
    const twist = rand() * 3;
    for (let k = 0; k < pos.count; k++) {
      const y = pos.getY(k);
      const t = y / h;
      pos.setZ(k, Math.sin(t * 2.5 + twist) * 0.06 + lean * t * t);
      pos.setX(k, pos.getX(k) + Math.sin(t * 3 + twist) * 0.03);
    }
    g.rotateY(rand() * Math.PI);
    g.translate((rand() - 0.5) * 0.25, 0, (rand() - 0.5) * 0.25);
    g.computeVertexNormals();
    parts.push(g);
  }
  return addHeightShade(merge(parts), 0, 1, 0.45, 1.1);
}

/** Water milfoil: a soft stem ringed with feathery whorls. Local height ≈ 1. */
export function milfoil(rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stems = 3;
  for (let s = 0; s < stems; s++) {
    const ox = (rand() - 0.5) * 0.3;
    const oz = (rand() - 0.5) * 0.3;
    const h = 0.7 + rand() * 0.3;
    const lean = new THREE.Vector3((rand() - 0.5) * 0.25, 1, (rand() - 0.5) * 0.25).normalize();
    const top = new THREE.Vector3(ox, 0, oz).addScaledVector(lean, h);
    parts.push(segment(new THREE.Vector3(ox, 0, oz), top, 0.012, 0.008, 3));
    const whorls = 10;
    for (let w = 1; w <= whorls; w++) {
      const t = w / (whorls + 1);
      const c = new THREE.Vector3(ox, 0, oz).addScaledVector(lean, h * t);
      const len = 0.06 + (1 - Math.abs(t - 0.6)) * 0.06;
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * Math.PI * 2 + w * 0.7;
        const leaf = new THREE.PlaneGeometry(len, 0.03, 2, 1);
        leaf.translate(len / 2, 0, 0);
        leaf.rotateZ(0.35);
        leaf.rotateY(a);
        leaf.translate(c.x, c.y, c.z);
        parts.push(leaf);
      }
    }
  }
  return addHeightShade(merge(parts), 0, 1, 0.5, 1.1);
}

/** Broad-leaved pondweed: upright stem with alternating oval leaves. Local height ≈ 1. */
export function pondweed(rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const h = 0.85 + rand() * 0.15;
  parts.push(segment(new THREE.Vector3(0, 0, 0), new THREE.Vector3((rand() - 0.5) * 0.1, h, 0), 0.012, 0.008, 3));
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.045, 0.08, 0, 0.18);
  shape.quadraticCurveTo(-0.045, 0.08, 0, 0);
  const leaves = 9;
  for (let i = 0; i < leaves; i++) {
    const t = 0.12 + (i / leaves) * 0.85;
    const leaf = new THREE.ShapeGeometry(shape, 3);
    leaf.rotateZ(-0.9 + (i % 2) * 1.8);
    leaf.rotateY(i * 2.4);
    leaf.translate(0, h * t, 0);
    parts.push(leaf);
  }
  return addHeightShade(merge(parts), 0, 1, 0.5, 1.1);
}

/** Chara / stonewort: a low bushy clump on the deep lakebed. Local height ≈ 0.5. */
export function charaClump(rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 14; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.25;
    const base = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
    const tip = base.clone().add(new THREE.Vector3((rand() - 0.5) * 0.35, 0.25 + rand() * 0.3, (rand() - 0.5) * 0.35));
    parts.push(segment(base, tip, 0.012, 0.006, 3));
    for (let k = 1; k <= 3; k++) {
      const c = base.clone().lerp(tip, k / 4);
      for (let j = 0; j < 3; j++) {
        const b = (j / 3) * Math.PI * 2 + k;
        parts.push(segment(c, c.clone().add(new THREE.Vector3(Math.cos(b) * 0.06, 0.03, Math.sin(b) * 0.06)), 0.006, 0.003, 3));
      }
    }
  }
  return addHeightShade(merge(parts), 0, 0.55, 0.5, 1.05);
}

/** Waterlogged fallen tree: bent trunk, broken branches and a root plate. */
export function sunkenTree(rand: Rand): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const pts: THREE.Vector3[] = [];
  const len = 8 + rand() * 4;
  for (let i = 0; i <= 4; i++) {
    const t = i / 4;
    pts.push(new THREE.Vector3((rand() - 0.5) * 0.4 * t, Math.sin(t * Math.PI) * 0.35, -len / 2 + t * len));
  }
  for (let i = 0; i < pts.length - 1; i++) {
    const t = i / (pts.length - 1);
    const r0 = 0.34 * (1 - t * 0.55);
    const r1 = 0.34 * (1 - ((i + 1) / (pts.length - 1)) * 0.55);
    parts.push(segment(pts[i], pts[i + 1], r0, r1, 8));
  }
  // Branches, mostly snapped short.
  const branches = 5 + Math.floor(rand() * 3);
  for (let b = 0; b < branches; b++) {
    const t = 0.35 + rand() * 0.6;
    const idx = Math.min(pts.length - 2, Math.floor(t * (pts.length - 1)));
    const from = pts[idx].clone().lerp(pts[idx + 1], rand());
    const dir = new THREE.Vector3((rand() - 0.5) * 2, 0.4 + rand() * 0.9, (rand() - 0.2) * 1.2).normalize();
    const bl = 0.8 + rand() * 2.2;
    const to = from.clone().addScaledVector(dir, bl);
    parts.push(segment(from, to, 0.12, 0.05, 5));
    if (rand() > 0.4) {
      const d2 = dir.clone().add(new THREE.Vector3((rand() - 0.5) * 1.2, 0.3, (rand() - 0.5) * 1.2)).normalize();
      parts.push(segment(to, to.clone().addScaledVector(d2, bl * 0.5), 0.05, 0.02, 4));
    }
  }
  // Root plate at the base.
  const root = new THREE.CylinderGeometry(0.9, 0.7, 0.35, 9, 1);
  root.rotateX(Math.PI / 2);
  root.translate(0, 0.1, -len / 2 - 0.1);
  parts.push(root);
  for (let r = 0; r < 7; r++) {
    const a = (r / 7) * Math.PI * 2;
    const from = new THREE.Vector3(Math.cos(a) * 0.6, Math.sin(a) * 0.6 + 0.1, -len / 2 - 0.15);
    parts.push(segment(from, from.clone().add(new THREE.Vector3(Math.cos(a) * 0.7, Math.sin(a) * 0.5, -0.4)), 0.07, 0.02, 4));
  }
  return addHeightShade(merge(parts), -0.4, 2, 0.55, 1.05);
}

/** Smooth, water-worn stone. */
export function cobble(rand: Rand): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const k = rand() * 10;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const n = 1 + Math.sin(v.x * 1.7 + k) * 0.08 + Math.sin(v.z * 2.1 + v.y + k) * 0.07;
    v.multiplyScalar(n);
    v.y *= v.y < 0 ? 0.35 : 0.62;
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return addHeightShade(g, -0.3, 0.6, 0.6, 1.08);
}
