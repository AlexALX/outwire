// js/entities/index.js
import { extendPlug, extendSocket } from "../libs/alx_pc/connectors.js";
import { extendButton } from "./button_look.js";
import { WireExpression2Entity } from "./gmod_wire_expression2.js";
import { WireTextScreenEntity } from "./gmod_wire_textscreen.js";
import { WireButtonEntity } from "./gmod_wire_button.js";
import { WireValueEntity } from "./gmod_wire_value.js";
import { WireNumScreenEntity } from "./gmod_wire_screen.js";
import { WireDigitalScreenEntity } from "./gmod_wire_digitalscreen.js";
import { WireConsoleScreenEntity } from "./gmod_wire_consolescreen.js";
import { WireEgpEntity } from "./gmod_wire_egp.js";
import { WireEgpHudEntity } from "./gmod_wire_egp_hud.js";
import { PropPhysicsEntity } from "./prop_physics.js";
import { WirePlugEntity } from "./gmod_wire_plug.js";
import { WireSocketEntity } from "./gmod_wire_socket.js";
import { WireDhddEntity } from "./gmod_wire_dhdd.js";
import { WireKeyboardEntity } from "./gmod_wire_keyboard.js";
import { WireCdDiskEntity } from "./gmod_wire_cd_disk.js";
import { WireCdLockEntity } from "./gmod_wire_cd_lock.js";
import { WireCdRayEntity } from "./gmod_wire_cd_ray.js";
import { WireHydraulicEntity } from "./gmod_wire_hydraulic.js";
import { WireDataTransfererEntity } from "./gmod_wire_data_transferer.js";
import { WireDataSatelliteDishEntity } from "./gmod_wire_data_satellitedish.js";
import { WireIndicatorEntity } from "./gmod_wire_indicator.js";
import { WireTwoWayRadioEntity } from "./gmod_wire_twoway_radio.js";
import { WireGateEntity } from "./gmod_wire_gate.js";
import { StarfallProcessorEntity } from "./starfall_processor.js";
import { StarfallHudEntity, StarfallScreenEntity } from "./starfall_component.js";
import { ForeignEntity } from "./foreign_entity.js";

export const ENTITY_CLASSES = new Map([
  [WireExpression2Entity.className, WireExpression2Entity],
  [StarfallProcessorEntity.className, StarfallProcessorEntity],
  [WireTextScreenEntity.className, WireTextScreenEntity],
  [WireButtonEntity.className, extendButton(WireButtonEntity)],
  [WireValueEntity.className, WireValueEntity],
  [WireNumScreenEntity.className, WireNumScreenEntity],
  [WireDigitalScreenEntity.className, WireDigitalScreenEntity],
  [WireConsoleScreenEntity.className, WireConsoleScreenEntity],
  [WireEgpEntity.className, WireEgpEntity],
  [WireEgpHudEntity.className, WireEgpHudEntity],
  [StarfallScreenEntity.className, StarfallScreenEntity],
  [StarfallHudEntity.className, StarfallHudEntity],
  [PropPhysicsEntity.className, PropPhysicsEntity],
  [WirePlugEntity.className, extendPlug(WirePlugEntity)],
  [WireSocketEntity.className, extendSocket(WireSocketEntity)],
  [WireDhddEntity.className, WireDhddEntity],
  [WireKeyboardEntity.className, WireKeyboardEntity],
  [WireCdDiskEntity.className, WireCdDiskEntity],
  [WireCdLockEntity.className, WireCdLockEntity],
  [WireCdRayEntity.className, WireCdRayEntity],
  [WireHydraulicEntity.className, WireHydraulicEntity],
  [WireDataTransfererEntity.className, WireDataTransfererEntity],
  [WireDataSatelliteDishEntity.className, WireDataSatelliteDishEntity],
  [WireIndicatorEntity.className, WireIndicatorEntity],
  [WireTwoWayRadioEntity.className, WireTwoWayRadioEntity],
  [WireGateEntity.className, WireGateEntity],
  [ForeignEntity.className, ForeignEntity]
]);