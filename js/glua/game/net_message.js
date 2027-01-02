// js/glua/game/net_message.js
// Messages between the server and the client side of Lua: a row of bits, the lowest one of each value first, as in the game.

import { decodeByteText, encodeByteText } from "../../libs/lua/byte_text.js";

const number = new DataView(new ArrayBuffer(8));
const toBytes = (data) => (typeof data === "string" ? encodeByteText(data) : data);

export class NetWriter {
  #bytes = new Uint8Array(64);
  bits = 0; // how many are written

  constructor(name) {
    this.name = name;
  }

  get bytes() {
    return this.#bytes.slice(0, Math.ceil(this.bits / 8));
  }

  /** @param {number} bits up to 32 */
  writeUInt(value, bits) {
    if (!(bits >= 1 && bits <= 32)) throw new RangeError("The number of bits has to be from 1 to 32.");
    this.#reserve(bits);
    let rest = bits < 32 ? (Math.trunc(Number(value) || 0) >>> 0) & (2 ** bits - 1) : Math.trunc(Number(value) || 0) >>> 0;
    for (let left = bits; left > 0; ) {
      const at = this.bits & 7, count = Math.min(8 - at, left);
      this.#bytes[this.bits >> 3] |= (rest & ((1 << count) - 1)) << at;
      rest >>>= count;
      this.bits += count;
      left -= count;
    }
  }

  writeFloat(value) {
    number.setFloat32(0, value, true);
    this.writeUInt(number.getUint32(0, true), 32);
  }

  writeDouble(value) {
    number.setFloat64(0, value, true);
    this.#writeBoth();
  }

  /** @param {string} value up to 64 bits as a decimal number */
  writeUInt64(value) {
    number.setBigUint64(0, BigInt.asUintN(64, BigInt(/^\d+$/.test(value) ? value : 0)), true);
    this.#writeBoth();
  }

  /** @param {string|Uint8Array} data */
  writeData(data, size = Infinity) {
    const bytes = toBytes(data);
    const count = Math.min(size, bytes.length);
    this.#reserve(count * 8);
    if (this.bits & 7) {
      for (let i = 0; i < count; i += 1) this.writeUInt(bytes[i], 8);
    } else {
      this.#bytes.set(bytes.subarray(0, count), this.bits >> 3);
      this.bits += count * 8;
    }
  }

  /** It ends with a zero, so there can be none in it. */
  writeString(text) {
    const bytes = toBytes(text), end = bytes.indexOf(0);
    this.writeData(end < 0 ? bytes : bytes.subarray(0, end));
    this.writeUInt(0, 8);
  }

  #writeBoth() {
    const high = number.getUint32(4, true);
    this.writeUInt(number.getUint32(0, true), 32);
    this.writeUInt(high, 32);
  }

  #reserve(bits) {
    const size = Math.ceil((this.bits + bits) / 8);
    if (size <= this.#bytes.length) return;
    const bytes = new Uint8Array(Math.max(size, this.#bytes.length * 2));
    bytes.set(this.#bytes);
    this.#bytes = bytes;
  }
}

/** What is behind the end of a message reads as zeros. */
export class NetReader {
  at = 0;

  /** @param {Uint8Array} bytes */
  constructor(bytes, bits = bytes.length * 8) {
    this.source = bytes;
    this.bits = bits;
  }

  get bitsLeft() {
    return Math.max(0, this.bits - this.at);
  }

  readUInt(bits) {
    if (!(bits >= 1 && bits <= 32)) throw new RangeError("The number of bits has to be from 1 to 32.");
    let value = 0;
    for (let done = 0; done < bits; ) {
      const at = this.at & 7, count = Math.min(8 - at, bits - done);
      value += (((this.source[this.at >> 3] ?? 0) >> at) & ((1 << count) - 1)) * 2 ** done;
      this.at += count;
      done += count;
    }
    return value;
  }

  readInt(bits) {
    const value = this.readUInt(bits);
    return value >= 2 ** (bits - 1) ? value - 2 ** bits : value;
  }

  readFloat() {
    number.setUint32(0, this.readUInt(32), true);
    return number.getFloat32(0, true);
  }

  readDouble() {
    this.#readBoth();
    return number.getFloat64(0, true);
  }

  /** @returns {string} */
  readUInt64() {
    this.#readBoth();
    return String(number.getBigUint64(0, true));
  }

  readData(size) {
    const bytes = new Uint8Array(Math.max(0, Math.min(size, Math.ceil(this.bitsLeft / 8))));
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = this.readUInt(8);
    return bytes;
  }

  readString() {
    const bytes = [];
    while (this.bitsLeft >= 8) {
      const byte = this.readUInt(8);
      if (byte === 0) break;
      bytes.push(byte);
    }
    return decodeByteText(Uint8Array.from(bytes));
  }

  #readBoth() {
    number.setUint32(0, this.readUInt(32), true);
    number.setUint32(4, this.readUInt(32), true);
  }
}
