// 防穿模:把身體當成一組膠囊,手、手套、球拍若陷進去就沿最短方向推出來。
import * as THREE from 'three';

const d = new THREE.Vector3(), q = new THREE.Vector3(), e = new THREE.Vector3();

/** 線段 a-b 上離 p 最近的點。 */
export function nearest(p, a, b, out) {
  e.subVectors(b, a);
  const t = e.lengthSq() ? THREE.MathUtils.clamp(d.subVectors(p, a).dot(e) / e.lengthSq(), 0, 1) : 0;
  return out.copy(a).addScaledVector(e, t);
}

/** 球(p, r)陷入膠囊 c 的深度,沒碰到就是負數。 */
export function depth(p, r, c) { return r + c.r - p.distanceTo(nearest(p, c.a, c.b, q)); }

/** 把球推到所有膠囊外面。side:剛好在正中央時往哪一側推(z)。 */
export function pushOut(p, r, solids, side = 1, slack = 0) {
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const c of solids) {
      nearest(p, c.a, c.b, q);
      d.subVectors(p, q);
      const len = d.length(), gap = r + c.r - slack - len;
      if (gap <= 0.0005) continue;
      if (len < 0.02) d.set(0.2, 0, side);
      p.addScaledVector(d.normalize(), gap);
      moved = true;
    }
    if (!moved) return;
  }
}
