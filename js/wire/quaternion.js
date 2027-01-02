// js/wire/quaternion.js
// Quaternions as values of E2 and of wires.

import { luaRound } from "../libs/lua/math.js";

/** The text that E2 makes of a quaternion. @param {{ r: number, i: number, j: number, k: number }} q */
export function formatQuat(q) {
  const v1 = q.r, v2 = q.i, v3 = q.j, v4 = q.k;
  let r = "";
  let i = "";
  let j = "";
  let k = "";
  let dbginfo = "";

  if (Math.abs(v1) > 0.0005) {
    r = String(luaRound(v1 * 1000) / 1000);
  }
  dbginfo = r;
  if (Math.abs(v2) > 0.0005) {
    i = String(luaRound(v2 * 1000) / 1000);
    if (!i.startsWith("-") && dbginfo !== "") i = `+${i}`;
    i = `${i}i`;
  }
  dbginfo += i;
  if (Math.abs(v3) > 0.0005) {
    j = String(luaRound(v3 * 1000) / 1000);
    if (!j.startsWith("-") && dbginfo !== "") j = `+${j}`;
    j = `${j}j`;
  }
  dbginfo += j;
  if (Math.abs(v4) > 0.0005) {
    k = String(luaRound(v4 * 1000) / 1000);
    if (!k.startsWith("-") && dbginfo !== "") k = `+${k}`;
    k = `${k}k`;
  }
  dbginfo += k;
  if (dbginfo === "") dbginfo = "0";
  return dbginfo;
}

export class E2Quat {
  constructor(r = 0, i = 0, j = 0, k = 0) {
    this.r = Number(r);
    this.i = Number(i);
    this.j = Number(j);
    this.k = Number(k);
  }

  clone() {
    return new E2Quat(this.r, this.i, this.j, this.k);
  }

  toString() {
    return formatQuat(this);
  }
}
