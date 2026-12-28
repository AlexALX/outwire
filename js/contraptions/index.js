// js/contraptions/index.js
// Contraptions are nodes that have no entity of their own, like in the game, where a
// CD drive is only a set of props, a CD Lock and CD Rays held together by physics and
// constraints. The parts are ordinary entities of the world; the node stands for the
// physics between them, and it is the place where the whole thing is built.
// The message of the day has no entity either, and no parts: it is only for the page.
import { CdDriveNode } from "./cd_drive.js";
import { MotdNode } from "./motd.js";

export const CONTRAPTION_CLASSES = new Map([[CdDriveNode.className, CdDriveNode], [MotdNode.className, MotdNode]]);
