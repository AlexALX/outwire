// js/libs/lzma.js
// LZMA with the header of .lzma files (properties, size of the dictionary, size of the data),
// as util.Compress and util.Decompress of GMod use it.

const HEADER_SIZE = 13;
const LITERAL_BITS = 3; // lc, lp, pb and the dictionary of util.Compress
const POSITION_BITS = 2;
const PROPERTIES = POSITION_BITS * 45 + LITERAL_BITS;
const DICTIONARY = 1 << 16;
const MIN_MATCH = 2;
const MAX_MATCH = 273;
const LARGE = 1e6; // more bytes than that are compressed in a faster way

// Places of the probabilities in one array. "+ state", "+ (state << 4) + position" etc. follow
const IS_MATCH = 0;
const IS_REP = 192;
const IS_REP0 = 204;
const IS_REP1 = 216;
const IS_REP2 = 228;
const IS_REP0_LONG = 240;
const SLOT = 432;
const DISTANCE = 688;
const ALIGN = 802;
const LENGTH = 818;
const REP_LENGTH = 1332;
const LITERAL = 1846;
const createProbabilities = (literalBits) =>
  new Uint16Array(LITERAL + (0x300 << literalBits)).fill(1024);

// Inside of a length: two choices, then 16 short trees, 16 middle ones and a long one
const SHORT = 2;
const MIDDLE = 130;
const LONG = 258;

const TOP = 2 ** 24; // the range is always at least this big

// The state after a literal, a match, a repeated match and a repeated byte
const afterLiteral = (state) => (state < 4 ? 0 : state < 10 ? state - 3 : state - 6);
const afterMatch = (state) => (state < 7 ? 7 : 10);
const afterRep = (state) => (state < 7 ? 8 : 11);
const afterShortRep = (state) => (state < 7 ? 9 : 11);
const slotTree = (length) => SLOT + (Math.min(length - MIN_MATCH, 3) << 6);

/**
 * @param {Uint8Array} source
 * @param {number} maxSize limit for the size of the result
 * @returns {Uint8Array}
 */
export function decompressLzma(source, maxSize) {
  const header = new DataView(source.buffer, source.byteOffset, source.byteLength);
  if (source.length < HEADER_SIZE + 5 || source[0] >= 225) throw new Error("This is not LZMA data.");
  const lc = source[0] % 9;
  const lp = Math.floor(source[0] / 9) % 5;
  const positionMask = (1 << Math.floor(source[0] / 45)) - 1;
  const literalMask = (1 << lp) - 1;
  const size = header.getUint32(5, true) + header.getUint32(9, true) * 2 ** 32;
  if (size > maxSize) throw new Error("The data is too big.");

  const result = new Uint8Array(size);
  const probs = createProbabilities(lc + lp);
  let at = HEADER_SIZE + 1; // the first byte of the stream is always 0
  let range = 0xffffffff;
  let code = header.getUint32(at);
  at += 4;

  const normalize = () => {
    if (range >= TOP) return;
    if (at >= source.length) throw new Error("The LZMA data is cut off.");
    range = (range << 8) >>> 0;
    code = ((code << 8) | source[at++]) >>> 0;
  };
  const readBit = (index) => {
    const prob = probs[index];
    const bound = (range >>> 11) * prob;
    const bit = code < bound ? 0 : 1;
    if (bit) {
      range -= bound;
      code -= bound;
      probs[index] = prob - (prob >> 5);
    } else {
      range = bound;
      probs[index] = prob + ((2048 - prob) >> 5);
    }
    normalize();
    return bit;
  };
  const readTree = (base, bits) => {
    let node = 1;
    for (let i = 0; i < bits; i += 1) node = (node << 1) | readBit(base + node);
    return node - (1 << bits);
  };
  const readReverseTree = (base, bits) => {
    let node = 1;
    let value = 0;
    for (let i = 0; i < bits; i += 1) {
      const bit = readBit(base + node);
      node = (node << 1) | bit;
      value |= bit << i;
    }
    return value;
  };
  const readDirect = (bits) => {
    let value = 0;
    for (let i = 0; i < bits; i += 1) {
      range >>>= 1;
      const bit = code >= range ? 1 : 0;
      if (bit) code -= range;
      value = value * 2 + bit;
      normalize();
    }
    return value;
  };
  const readLength = (base, position) => {
    if (!readBit(base)) return MIN_MATCH + readTree(base + SHORT + (position << 3), 3);
    if (!readBit(base + 1)) return MIN_MATCH + 8 + readTree(base + MIDDLE + (position << 3), 3);
    return MIN_MATCH + 16 + readTree(base + LONG, 8);
  };
  const readDistance = (length) => {
    const slot = readTree(slotTree(length), 6);
    if (slot < 4) return slot;
    const bits = (slot >> 1) - 1;
    const base = (2 | (slot & 1)) * 2 ** bits;
    if (slot < 14) return base + readReverseTree(DISTANCE + base - slot - 1, bits);
    return base + readDirect(bits - 4) * 16 + readReverseTree(ALIGN, 4);
  };

  let done = 0;
  let state = 0;
  let rep0 = 0; // the last four distances, without 1
  let rep1 = 0;
  let rep2 = 0;
  let rep3 = 0;
  while (done < size) {
    const position = done & positionMask;
    const place = (state << 4) + position;
    if (!readBit(IS_MATCH + place)) {
      const previous = done ? result[done - 1] : 0;
      const base = LITERAL + 0x300 * (((done & literalMask) << lc) + (previous >> (8 - lc)));
      let node = 1;
      if (state >= 7) {
        let expected = result[done - rep0 - 1];
        while (node < 0x100) {
          const guess = (expected >> 7) & 1;
          expected <<= 1;
          const bit = readBit(base + ((1 + guess) << 8) + node);
          node = (node << 1) | bit;
          if (bit !== guess) break;
        }
      }
      while (node < 0x100) node = (node << 1) | readBit(base + node);
      result[done++] = node;
      state = afterLiteral(state);
      continue;
    }

    let length;
    if (!readBit(IS_REP + state)) {
      rep3 = rep2;
      rep2 = rep1;
      rep1 = rep0;
      length = readLength(LENGTH, position);
      rep0 = readDistance(length);
      state = afterMatch(state);
    } else {
      if (!readBit(IS_REP0 + state)) {
        if (!readBit(IS_REP0_LONG + place)) length = 1;
      } else {
        let distance = rep1;
        if (readBit(IS_REP1 + state)) {
          distance = rep2;
          if (readBit(IS_REP2 + state)) {
            distance = rep3;
            rep3 = rep2;
          }
          rep2 = rep1;
        }
        rep1 = rep0;
        rep0 = distance;
      }
      state = length ? afterShortRep(state) : afterRep(state);
      length ??= readLength(REP_LENGTH, position);
    }
    if (rep0 >= done) throw new Error("The LZMA data is damaged.");
    const end = Math.min(done + length, size);
    while (done < end) {
      result[done] = result[done - rep0 - 1];
      done += 1;
    }
  }
  return result;
}

/** So much that a match has to be longer by more than one byte to be worth it. */
const isMuchFarther = (distance, other) => distance >>> 7 > other;

/** Finds earlier copies of the data: positions with the same three bytes are linked. */
class MatchFinder {
  constructor(source, depth, enough) {
    Object.assign(this, { source, depth, enough });
    this.heads = new Int32Array(1 << 16).fill(-1);
    this.links = new Int32Array(DICTIONARY);
    this.length = 0; // the last result of find()
    this.distance = 0;
  }

  hash(at) {
    const { source } = this;
    return Math.imul(source[at] | (source[at + 1] << 8) | (source[at + 2] << 16), 0x9e3779b1) >>> 16;
  }

  add(at) {
    if (at + 2 >= this.source.length) return;
    const hash = this.hash(at);
    this.links[at % DICTIONARY] = this.heads[hash];
    this.heads[hash] = at;
  }

  /** How many bytes at `from` and `at` are equal. */
  compare(from, at) {
    const { source } = this;
    const max = Math.min(MAX_MATCH, source.length - at);
    let length = 0;
    while (length < max && source[from + length] === source[at + length]) length += 1;
    return length;
  }

  /** The longest match that is worth it, or length 0. */
  find(at) {
    const { source } = this;
    this.length = 0;
    if (at + 2 >= source.length) return;
    let best = MIN_MATCH;
    let from = this.heads[this.hash(at)];
    for (let i = 0; i < this.depth && from >= 0 && at - from < DICTIONARY; i += 1) {
      if (source[from + best] === source[at + best]) {
        const length = this.compare(from, at), distance = at - from - 1;
        // One byte more is not worth a distance that is much bigger
        if (length > best && !(this.length && length === best + 1 && isMuchFarther(distance, this.distance))) {
          this.length = best = length;
          this.distance = distance;
          if (length >= this.enough) break;
        }
      }
      from = this.links[from % DICTIONARY];
    }
    // Three bytes from far away take more place than as literals
    if (this.length === 3 && this.distance > 4096) this.length = 0;
  }
}

/**
 * @param {Uint8Array} source
 * @returns {Uint8Array}
 */
export function compressLzma(source) {
  const size = source.length;
  let result = new Uint8Array((size >> 1) + 1024);
  let written = HEADER_SIZE;
  const header = new DataView(result.buffer);
  header.setUint8(0, PROPERTIES);
  header.setUint32(1, DICTIONARY, true);
  header.setUint32(5, size, true);

  const probs = createProbabilities(LITERAL_BITS);
  let low = 0; // up to 33 bits
  let range = 0xffffffff;
  let cache = 0; // the last byte, and 0xff bytes after it, wait for a carry
  let waiting = 1;

  const writeByte = (byte) => {
    if (written === result.length) {
      const bigger = new Uint8Array(result.length * 2);
      bigger.set(result);
      result = bigger;
    }
    result[written++] = byte;
  };
  const shiftLow = () => {
    if (low < 0xff000000 || low > 0xffffffff) {
      const carry = low > 0xffffffff ? 1 : 0;
      writeByte((cache + carry) & 0xff);
      while (--waiting) writeByte((0xff + carry) & 0xff);
      cache = Math.floor(low / TOP) & 0xff;
    }
    waiting += 1;
    low = (low % TOP) * 256;
  };
  const normalize = () => {
    if (range >= TOP) return;
    range = (range << 8) >>> 0;
    shiftLow();
  };
  const writeBit = (index, bit) => {
    const prob = probs[index];
    const bound = (range >>> 11) * prob;
    if (bit) {
      low += bound;
      range -= bound;
      probs[index] = prob - (prob >> 5);
    } else {
      range = bound;
      probs[index] = prob + ((2048 - prob) >> 5);
    }
    normalize();
  };
  const writeTree = (base, bits, value) => {
    let node = 1;
    for (let i = bits - 1; i >= 0; i -= 1) {
      const bit = (value >> i) & 1;
      writeBit(base + node, bit);
      node = (node << 1) | bit;
    }
  };
  const writeReverseTree = (base, bits, value) => {
    let node = 1;
    for (let i = 0; i < bits; i += 1) {
      const bit = (value >> i) & 1;
      writeBit(base + node, bit);
      node = (node << 1) | bit;
    }
  };
  const writeDirect = (bits, value) => {
    for (let i = bits - 1; i >= 0; i -= 1) {
      range >>>= 1;
      if ((value >> i) & 1) low += range;
      normalize();
    }
  };
  const writeLength = (base, position, length) => {
    const value = length - MIN_MATCH;
    writeBit(base, value < 8 ? 0 : 1);
    if (value < 8) {
      writeTree(base + SHORT + (position << 3), 3, value);
      return;
    }
    writeBit(base + 1, value < 16 ? 0 : 1);
    if (value < 16) writeTree(base + MIDDLE + (position << 3), 3, value - 8);
    else writeTree(base + LONG, 8, value - 16);
  };
  const writeDistance = (length, distance) => {
    let slot = distance;
    if (distance >= 4) {
      const top = 31 - Math.clz32(distance);
      slot = (top << 1) | ((distance >> (top - 1)) & 1);
    }
    writeTree(slotTree(length), 6, slot);
    if (slot < 4) return;
    const bits = (slot >> 1) - 1;
    const base = (2 | (slot & 1)) << bits;
    const rest = distance - base;
    if (slot < 14) {
      writeReverseTree(DISTANCE + base - slot - 1, bits, rest);
    } else {
      writeDirect(bits - 4, rest >> 4);
      writeReverseTree(ALIGN, 4, rest & 15);
    }
  };

  const reps = [0, 0, 0, 0]; // the last distances, without 1
  let state = 0;
  const writeLiteral = (at) => {
    const base = LITERAL + 0x300 * ((at ? source[at - 1] : 0) >> (8 - LITERAL_BITS));
    const byte = source[at];
    const expected = state >= 7 ? source[at - reps[0] - 1] : 0;
    let same = state >= 7;
    let node = 1;
    for (let i = 7; i >= 0; i -= 1) {
      const bit = (byte >> i) & 1;
      const guess = (expected >> i) & 1;
      writeBit(base + (same ? (1 + guess) << 8 : 0) + node, bit);
      if (bit !== guess) same = false;
      node = (node << 1) | bit;
    }
  };

  const finder = size > LARGE ? new MatchFinder(source, 24, 128) : new MatchFinder(source, 512, MAX_MATCH);
  /** The longest copy at one of the last distances. */
  const findRep = (at) => {
    let index = 0;
    let length = 0;
    reps.forEach((distance, i) => {
      if (distance >= at) return;
      const found = finder.compare(at - distance - 1, at);
      if (found > length) [index, length] = [i, found];
    });
    return { index, length };
  };

  let at = 0;
  let added = 0; // positions that the finder knows
  const addUpTo = (end) => {
    while (added < end) finder.add(added++);
  };
  while (at < size) {
    const position = at & ((1 << POSITION_BITS) - 1);
    const place = (state << 4) + position;
    const rep = findRep(at);
    addUpTo(at);
    finder.find(at);
    let { length, distance } = finder;

    if (rep.length >= MIN_MATCH && rep.length + (distance >= 32768 ? 3 : distance >= 512 ? 2 : 1) >= length) {
      writeBit(IS_MATCH + place, 1);
      writeBit(IS_REP + state, 1);
      writeBit(IS_REP0 + state, rep.index ? 1 : 0);
      if (!rep.index) {
        writeBit(IS_REP0_LONG + place, 1);
      } else {
        writeBit(IS_REP1 + state, rep.index > 1 ? 1 : 0);
        if (rep.index > 1) writeBit(IS_REP2 + state, rep.index - 2);
        reps.unshift(...reps.splice(rep.index, 1));
      }
      writeLength(REP_LENGTH, position, rep.length);
      state = afterRep(state);
      at += rep.length;
      continue;
    }

    if (length && length < finder.enough) {
      // A literal first, if the match after it is better
      addUpTo(at + 1);
      finder.find(at + 1);
      const { length: next, distance: nextDistance } = finder;
      const isBetter =
        next > length + 1 ||
        (next === length + 1 && !isMuchFarther(nextDistance, distance)) ||
        (next === length && nextDistance < distance) ||
        (next && next === length - 1 && isMuchFarther(distance, nextDistance));
      if (isBetter || findRep(at + 1).length >= length - 1) length = 0;
    }
    if (length) {
      writeBit(IS_MATCH + place, 1);
      writeBit(IS_REP + state, 0);
      writeLength(LENGTH, position, length);
      writeDistance(length, distance);
      reps.pop();
      reps.unshift(distance);
      state = afterMatch(state);
      at += length;
    } else if (at > reps[0] && source[at] === source[at - reps[0] - 1]) {
      writeBit(IS_MATCH + place, 1);
      writeBit(IS_REP + state, 1);
      writeBit(IS_REP0 + state, 0);
      writeBit(IS_REP0_LONG + place, 0);
      state = afterShortRep(state);
      at += 1;
    } else {
      writeBit(IS_MATCH + place, 0);
      writeLiteral(at);
      state = afterLiteral(state);
      at += 1;
    }
  }
  for (let i = 0; i < 5; i += 1) shiftLow();
  return result.slice(0, written);
}
