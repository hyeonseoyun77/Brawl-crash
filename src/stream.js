class ByteReader {
  constructor(buf) { this.buf = buf; this.o = 0; }
  readInt() {
    const b = this.buf, o = this.o; this.o += 4;
    return (b[o] << 24) | (b[o+1] << 16) | (b[o+2] << 8) | b[o+3];
  }
  readUInt() {
    const b = this.buf, o = this.o; this.o += 4;
    return ((b[o] << 24) | (b[o+1] << 16) | (b[o+2] << 8) | b[o+3]) >>> 0;
  }
  readShort() {
    const b = this.buf, o = this.o; this.o += 2;
    return (b[o] << 8) | b[o+1];
  }
  readLongRaw() {
    const out = this.buf.slice(this.o, this.o + 8);
    this.o += 8;
    return out;
  }
  readVInt() {
    let result = 0, shift = 0;
    do {
      let byte = this.buf[this.o++];
      if (shift === 0) {
        const a1 = (byte & 0x40) >> 6;
        const a2 = (byte & 0x80) >> 7;
        const s = (byte << 1) & ~0x181;
        byte = s | (a2 << 7) | a1;
      }
      result |= (byte & 0x7f) << shift;
      shift += 7;
      if (!(byte & 0x80)) break;
    } while (true);
    return (result >> 1) ^ (-(result & 1));
  }
  readString() {
    const len = this.readInt();
    if (len > 0 && len < 90000) {
      const s = this.buf.slice(this.o, this.o + len).toString('utf8');
      this.o += len;
      return s;
    }
    return '';
  }
}

class ByteWriter {
  constructor() { this.parts = []; }
  writeInt(v) {
    const b = Buffer.alloc(4); b.writeInt32BE(v | 0, 0);
    this.parts.push(b); return this;
  }
  writeUInt(v) {
    const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0, 0);
    this.parts.push(b); return this;
  }
  writeShort(v) {
    const b = Buffer.alloc(2); b.writeUInt16BE(v & 0xffff, 0);
    this.parts.push(b); return this;
  }
  writeLongRaw(buf8) {
    if (buf8.length !== 8) throw new Error('long needs 8 bytes');
    this.parts.push(buf8); return this;
  }
  writeVInt(value) {
    let zz = value < 0 ? ((-value) << 1) - 1 : value << 1;
    const bytes = [];
    while (true) {
      let b = zz & 0x7f;
      zz >>>= 7;
      if (zz !== 0) b |= 0x80;
      bytes.push(b);
      if (zz === 0) break;
    }
    const nb = bytes[0];
    bytes[0] = (nb & 0x80) | ((nb & 0x01) << 6) | ((nb & 0x7E) >> 1);
    this.parts.push(Buffer.from(bytes)); return this;
  }
  writeString(s) {
    const b = Buffer.from(s, 'utf8');
    this.writeInt(b.length);
    this.parts.push(b); return this;
  }
  writeRaw(buf) { this.parts.push(buf); return this; }
  toBuffer() { return Buffer.concat(this.parts); }
}

module.exports = { ByteReader, ByteWriter };
