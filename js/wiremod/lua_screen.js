// js/wiremod/lua_screen.js
// Screens while the original code of Wiremod runs the chips: the class of a screen has its values on the server and draws them on the client, as in the
// game. The entity of the circuit shows the picture on its card and knows where the cursor is, see js/entities/screen_entity.js.

import { LuaResults } from "../glua/lua_state.js";
import { LuaPart } from "./lua_part.js";

const SIZE = 512; // of a screen in the world

const SCREENS = String.raw`
local get_cursor = ...

-- The view of the player is not there, but the pointer of the page is. So the original code gets somebody who looks at this place from right in front of it
local cursor = EGP.EGPCursor
function EGP:EGPCursor(screen, ply)
	if not self:ValidEGP(screen) or not IsValid(ply) or not ply:IsPlayer() then return cursor(self, screen, ply) end
	local monitor = WireGPU_Monitors[screen:GetModel()]
	local pos, angles = screen:LocalToWorld(monitor.offset), screen:LocalToWorldAngles(monitor.rot)
	local eyes, direction = pos, angles:Up()
	local x, y = get_cursor(screen:EntIndex())
	if x then
		local height = monitor.RS * 1024
		eyes = LocalToWorld(Vector((x / 512 - 0.5) * height / monitor.RatioX, (0.5 - y / 512) * height, 50), angle_zero, pos, angles)
		direction = -direction
	end
	local function yes() return true end
	return cursor(self, screen, {
		IsValid = yes, IsPlayer = yes, GetShootPos = function() return eyes end, GetAimVector = function() return direction end
	})
end

local screens = {}
function screens.set_translucent(screen, is_translucent)
	screen:SetTranslucent(is_translucent)
	if screen.GPU then screen.GPU.translucent = is_translucent end
end
if SERVER then
	function screens.get_size(screen) return screen.ScreenWidth, screen.ScreenHeight end
	function screens.is_on_hud(screen, ply) return screen.Users ~= nil and screen.Users[ply] == true end
	return screens
end

local hud_revision, hud_screens = 0, setmetatable({}, { __mode = "k" })
local function change_hud() hud_revision = hud_revision + 1 end
local connect = net.Receivers["egp_hud_use"]
net.Receive("EGP_HUD_Use", function(...)
	change_hud()
	connect(...)
end)
-- Changes when the HUD of the player has to be drawn again
function screens.get_hud_revision()
	for screen in pairs(hud_screens) do
		for _, object in ipairs(screen:IsValid() and screen.RenderTable or {}) do
			if object.NeedsConstantUpdate then change_hud() return hud_revision end
		end
	end
	return hud_revision
end

-- Some work has a limit of time for each frame, as a part of what the frame takes. The Lua of the game does several times as much in it: with less a queue of pixels
-- never gets empty, which does not happen in the game
local SLOWNESS = 6
local function with_time_for_slow_lua(fn)
	return function(...)
		local real = RealFrameTime
		RealFrameTime = function() return real() * SLOWNESS end
		ProtectedCall(fn, ...)
		RealFrameTime = real
	end
end
-- class -> what its picture needs: get_size(screen) gives the width and the height of what it draws, and pixels for each unit
local KINDS = {
	gmod_wire_egp = { get_size = function() return 512, 512, 1 end, is_changed = function(screen) return screen.NeedsUpdate == true end },
	gmod_wire_textscreen = { get_size = function() return 1024, 1024, 1 end },
	gmod_wire_consolescreen = {
		get_size = function() return 1024, 1024, 1 end,
		is_changed = function(screen) return screen.NeedRefresh or screen.FrameNeedsFlash end -- what blinks counts the time while it is drawn
	},
	gmod_wire_digitalscreen = {
		get_size = function(screen) return math.Clamp(screen.ScreenWidth, 1, 512), math.Clamp(screen.ScreenHeight, 1, 512), 1 end,
		start = function(screen) screen.Think, screen.Draw = with_time_for_slow_lua(screen.Think), with_time_for_slow_lua(screen.Draw) end
	},
	-- This one draws itself in every frame
	gmod_wire_screen = {
		get_size = function() return 188, 188, 5 end,
		start = function(screen)
			local draw = screen.Draw
			function screen:Draw(...)
				self.drawn_values = self:describe_values()
				if self:GetDisplayA() ~= "" then draw(self, ...) end -- or the server has not told it yet
			end
			function screen:describe_values()
				local values = {}
				for i, name in ipairs({ "SingleValue", "SingleBigFont", "LeftAlign", "Floor", "FormatNumber", "FormatTime", "TextA", "TextB", "DisplayA", "DisplayB" }) do
					values[i] = tostring(self["Get" .. name](self))
				end
				return table.concat(values, "\0")
			end
		end,
		is_changed = function(screen) return screen.drawn_values ~= screen:describe_values() end
	}
}

-- It is drawn on a plane at the middle of the world, see host.draw_plane()
function screens.lay_down(screen)
	local kind = KINDS[screen:GetClass()]
	if kind and kind.start then kind.start(screen) end
	if screen.IsEGP then
		hud_screens[screen] = true
		local update = screen.EGP_Update
		function screen:EGP_Update(...)
			change_hud()
			return update(self, ...)
		end
	end
	if not screen.GPU then return end
	function screen.GPU:GetInfo() return { RS = 0.5, RatioX = 1 }, Vector(), Angle() end
	-- The colors of the render target are already as strong as their opacity says
	local draw = screen.GPU.Render
	function screen.GPU:Render(...)
		render.OverrideBlend(true, BLEND_ONE, BLEND_ONE_MINUS_SRC_ALPHA, BLENDFUNC_ADD)
		draw(self, ...)
		render.OverrideBlend(false)
	end
end
function screens.is_changed(screen)
	local is_changed = KINDS[screen:GetClass()].is_changed
	if is_changed then return is_changed(screen) end
	return screen.NeedRefresh == true
end
function screens.get_picture_size(screen) return KINDS[screen:GetClass()].get_size(screen) end

-- A screen that nobody sees is not drawn, but others can have it as their material
local set_material, updated = EGP.SetMaterial, {}
function EGP:SetMaterial(material, ...)
	if isentity(material) and material:IsValid() and material.GPU and material.NeedsUpdate and not updated[material] then
		updated[material] = true
		ProtectedCall(material._EGP_Update, material)
		updated[material] = nil
	end
	return set_material(self, material, ...)
end
return screens
`;

/**
 * Prepares one side of the game for screens.
 * @param {import("../glua/game/realm.js").Realm} realm after startWiremod()
 * @param {(index: number) => number[]|null} getCursor where the cursor is on a screen, 0 to 512
 * @returns {Record<string, import("../glua/lua_state.js").LuaRef>} functions for LuaScreen
 */
export function startScreens(realm, getCursor) {
  const [functions] = realm.run(SCREENS, "=screens", (index) => new LuaResults(...(getCursor(index) ?? [])));
  return Object.fromEntries(functions.entries());
}

export class LuaScreen extends LuaPart {
  constructor(...args) {
    super(...args);
    this.callSide(1, "lay_down");
  }

  /** Pixels of a Digital Screen, as the server has them. @returns {number[]} width and height */
  get size() {
    return this.callSide(0, "get_size");
  }

  setTranslucent(isTranslucent) {
    for (const side of [0, 1]) this.callSide(side, "set_translucent", isTranslucent);
  }

  /** Whether it has to be drawn again. */
  get isChanged() {
    return this.callSide(1, "is_changed")[0] ?? false;
  }

  /** @param {HTMLCanvasElement} canvas gets the picture and its size */
  draw(canvas) {
    this.#draw(canvas, "draw_plane", this.entity.entIndex, SIZE, ...this.callSide(1, "get_picture_size"));
  }

  /** Whether the player has it on the HUD. */
  get isOnHud() {
    const realm = this.getRealm(0);
    return this.call("is_on_hud", realm.getEntity(realm.world.localPlayer)) ?? false;
  }

  /** Another number: the HUD of the player has to be drawn again. */
  get hudRevision() {
    return this.callSide(1, "get_hud_revision")[0];
  }

  /** All that the player has on the HUD. The canvas gets the size of the screen of the game. */
  drawHud(canvas) {
    this.#draw(canvas, "draw_hud");
  }

  #draw(canvas, name, ...args) {
    const realm = this.getRealm(1);
    realm.canvas = canvas;
    realm.callHost(name, ...args);
    realm.canvas = null;
  }
}
