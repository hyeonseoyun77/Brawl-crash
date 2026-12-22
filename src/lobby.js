const net = require('net');
const { ByteReader, ByteWriter } = require('./stream');

const ID = {
  CLIENT_HELLO: 10100, SERVER_HELLO: 20100,
  LOGIN: 10101, LOGIN_OK: 20104,
  MATCHMAKE_REQUEST: 14101, START_LOADING: 24105,
  CLIENT_INFO: 10108, UDP_INFO: 24112,
};

class LobbyClient {
  constructor(host, port) {
    this.host = host; this.port = port;
    this.buffer = Buffer.alloc(0);
    this.queue = []; this.waiters = [];
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.socket = net.createConnection({ host: this.host, port: this.port }, resolve);
      this.socket.on('error', reject);
      this.socket.on('data', (d) => this.onData(d));
    });
  }

  onData(data) {
    this.buffer = Buffer.concat([this.buffer, data]);
    while (this.buffer.length >= 7) {
      const id  = this.buffer.readUInt16BE(0);
      const len = this.buffer.readUIntBE(2, 3);
      const ver = this.buffer.readUInt16BE(5);
      if (this.buffer.length < 7 + len) return;
      const payload = this.buffer.slice(7, 7 + len);
      this.buffer = this.buffer.slice(7 + len);
      this.onMessage({ id, version: ver, payload });
    }
  }

  onMessage(msg) {
    console.log(`[lobby] recv id=${msg.id} v=${msg.version} len=${msg.payload.length}`);
    if (this.waiters.length) {
      const w = this.waiters.shift();
      clearTimeout(w.timer);
      w.resolve(msg);
    } else this.queue.push(msg);
  }

  next(timeoutMs = 10000) {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
      this.waiters.push({ resolve, reject, timer });
    });
  }

  send(id, payload, version = 1) {
    const h = Buffer.alloc(7);
    h.writeUInt16BE(id, 0);
    h.writeUIntBE(payload.length, 2, 3);
    h.writeUInt16BE(version, 5);
    this.socket.write(Buffer.concat([h, payload]));
  }

  async handshake() {
    const w = new ByteWriter();
    w.writeInt(2); w.writeInt(342); w.writeInt(57);
    w.writeInt(0); w.writeInt(325);
    w.writeString('c4f71a19bc31cef7b3e90b450e969356946aded7');
    w.writeInt(2); w.writeInt(35);
    this.send(ID.CLIENT_HELLO, w.toBuffer(), 0);

    const reply = await this.next();
    if (reply.id !== ID.SERVER_HELLO)
      throw new Error(`expected ServerHello, got ${reply.id}`);
    const r = new ByteReader(reply.payload);
    const len = r.readInt();
    return reply.payload.slice(4, 4 + len);
  }

  async login(tokenBuf) {
    const w = new ByteWriter();
    w.writeUInt(0); w.writeUInt(0);
    w.writeString(tokenBuf.toString('hex'));
    w.writeInt(57); w.writeInt(0); w.writeInt(325);
    w.writeString('');
    w.writeString('Android');
    w.writeVInt(0);
    w.writeString('en');
    w.writeString('13');
    w.writeVInt(1);
    w.writeString('');
    w.writeString('');
    w.writeVInt(0);
    w.writeString('');
    w.writeInt(0);
    w.writeVInt(0);
    w.writeString('57.325.0');
    w.writeString('');
    w.writeString('');
    w.writeVInt(0);
    w.writeString('');
    w.writeString('');
    w.writeString('');
    this.send(ID.LOGIN, w.toBuffer(), 1);

    const reply = await this.next();
    if (reply.id !== ID.LOGIN_OK)
      throw new Error(`expected LoginOk, got ${reply.id}`);
  }

  async enterBattle() {
    this.send(ID.MATCHMAKE_REQUEST, Buffer.alloc(0), 1);
    for (let i = 0; i < 20; i++) {
      const msg = await this.next(15000);
      if (msg.id === ID.UDP_INFO) return this.parseUdpInfo(msg.payload);
      if (msg.id === ID.START_LOADING) {
        this.send(ID.CLIENT_INFO, Buffer.alloc(0), 1);
        console.log('[lobby] sent ClientInfoMessage');
      }
    }
    throw new Error('UdpConnectionInfoMessage never arrived');
  }

  parseUdpInfo(payload) {
    const r = new ByteReader(payload);
    const port = r.readVInt();
    const address = r.readString();
    r.readInt();
    const sessionId = r.readLongRaw();
    r.readShort();
    r.readInt();
    return { port, address, sessionId };
  }
}

module.exports = { LobbyClient };
