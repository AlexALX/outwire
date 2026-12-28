// js/world/world.js
// The world: what the game gives to its addons. All that runs in it shares one of these objects.

import { Chat } from "./chat.js";
import { Clock } from "./clock.js";
import { ConstraintGraph } from "./constraints.js";
import { ConVarStore, defineGameConVars } from "./convars.js";
import { EntityWorld } from "./entities.js";
import { PlayerWorld } from "./players.js";
import { createServerInfo } from "./server_info.js";

export class World {
  /**
   * @param {object} [options] first values of the convars of the game, see defineGameConVars(). serverInfo also has
   *   those of createServerInfo()
   */
  constructor(options = {}) {
    this.convars = new ConVarStore();
    defineGameConVars(this.convars, options);
    this.clock = new Clock(this.convars);
    this.entities = new EntityWorld(this.clock);
    this.players = new PlayerWorld(this.entities, this.clock);
    this.localPlayer = null; // the player of this page
    this.constraints = new ConstraintGraph();
    this.entities.onRemove.add((ent) => this.constraints.removeAll(ent));
    this.chat = new Chat();
    this.serverInfo = createServerInfo(options.serverInfo);
  }
}
