import { deflateSync } from 'node:zlib';
function crc32(b: Buffer) {
  let c = 0xffffffff;
  for (const n of b) {
    c ^= n;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return (c ^ 0xffffffff) >>> 0;
}
export function metadataPNG() {
  function chunk(type: string, data: Buffer) {
    const t = Buffer.from(type),
      b = Buffer.alloc(data.length + 12);
    b.writeUInt32BE(data.length);
    t.copy(b, 4);
    data.copy(b, 8);
    b.writeUInt32BE(crc32(Buffer.concat([t, data])), data.length + 8);
    return b;
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(2, 0);
  header.writeUInt32BE(1, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('tEXt', Buffer.from('Artist\0Private Author')),
    chunk('IDAT', deflateSync(Buffer.from([0, 255, 0, 0, 255, 0, 0, 255, 0]))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
