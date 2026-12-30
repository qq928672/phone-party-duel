// 模型打包:JSON 目錄 + 整數化的頂點陣列。public/stage/body.js 的 decode() 會讀。
import fs from 'node:fs';
/** 每個模型 { name, pos:[[x,y,z]], nor:[[x,y,z]], idx:[], skin?:[[權重,骨頭]*4], part?:[] } */
export function pack(file, parts, unit = 16000) {
  const chunks = [], list = [];
  let offset = 0;
  const push = (arr) => { const b = Buffer.from(arr.buffer), pad = (4 - (b.length % 4)) % 4, o = offset; chunks.push(b, Buffer.alloc(pad)); offset += b.length + pad; return o; };
  for (const m of parts) {
    const n = m.pos.length, pos = new Int16Array(n * 3), nor = new Int8Array(n * 4);
    m.pos.forEach((p, i) => p.forEach((x, k) => { pos[i * 3 + k] = Math.round(x * unit); nor[i * 4 + k] = Math.round(m.nor[i][k] * 127); }));
    if (m.part) m.part.forEach((p, i) => { nor[i * 4 + 3] = p; });
    const e = { name: m.name, n, unit, pos: push(pos), nor: push(nor), idx: push(new Uint16Array(m.idx)), count: m.idx.length };
    if (m.part) e.part = 1;
    if (m.skin?.some((w) => w[0][1] || w[1][0])) {
      const si = new Uint8Array(n * 4), sw = new Uint8Array(n * 4);
      m.skin.forEach((w, i) => {
        let left = 255;
        for (let k = 3; k > 0; k--) { const q = Math.round(w[k][0] * 255); si[i * 4 + k] = w[k][1]; sw[i * 4 + k] = q; left -= q; }
        si[i * 4] = w[0][1]; sw[i * 4] = left;
      });
      Object.assign(e, { si: push(si), sw: push(sw) });
    }
    list.push(e);
  }
  const head = Buffer.from(JSON.stringify(list)), pad = (4 - (head.length % 4)) % 4, size = Buffer.alloc(4);
  size.writeUInt32LE(head.length + pad);
  fs.writeFileSync(file, Buffer.concat([size, head, Buffer.alloc(pad, 32), ...chunks]));
  console.log('寫入', (fs.statSync(file).size / 1024).toFixed(0), 'KB');
}
