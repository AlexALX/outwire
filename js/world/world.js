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
   *   those of createServerInfo(),
   *   getScreenSize gives the width and the height of the screen of the player
   */
  constructor(options = {}) {
    this.convars = new ConVarStore();
    defineGameConVars(this.convars, options);
    this.clock = new Clock(this.convars);
    this.entities = new EntityWorld(this.clock);
    this.players = new PlayerWorld(this.entities, this.clock);
    this.localPlayer = null; // the player of this page
    this.getScreenSize = options.getScreenSize ?? (() => [1280, 720]);
    this.constraints = new ConstraintGraph();
    this.entities.onRemove.add((ent) => {
      const driver = ent.isVehicle && this.players.getDriver(ent);
      if (driver) this.players.leaveVehicle(driver);
    });
    this.entities.onRemove.add((ent) => this.constraints.forget(ent, this.entities));
    this.chat = new Chat();
    this.serverInfo = createServerInfo(options.serverInfo);
  }
}
