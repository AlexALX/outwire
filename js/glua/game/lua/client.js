// js/glua/game/lua/client.js
// Lua for what only a client has beside drawing: keys and the cursor, chat, notes on the screen, panels, and the pictures of screens and HUDs.
// What JavaScript does for it is in client_api.js.

export const CLIENT = String.raw`
local host = ...
local pairs, ipairs, tonumber, tostring, unpack = pairs, ipairs, tonumber, tostring, unpack

--- A frame of the page

local frame_time
function host.start_frame(seconds)
	frame_time = seconds
	hook.Run("PreRender")
end
function FrameTime() return frame_time or host.frame_time() end
RealFrameTime, engine.AbsoluteFrameTime = FrameTime, FrameTime

--- Keys

input = {
	IsKeyDown = host.is_key_down, IsMouseDown = host.is_key_down, IsButtonDown = host.is_key_down, GetKeyName = host.key_name,
	LookupBinding = host.find_bound_key, LookupKeyBinding = host.find_bind,
	GetCursorPos = host.cursor_place, SetCursorPos = function() end, SelectWeapon = function() end, GetAnalogValue = function() return 0 end
}
function input.IsShiftDown() return input.IsKeyDown(KEY_LSHIFT) or input.IsKeyDown(KEY_RSHIFT) end
function input.IsControlDown() return input.IsKeyDown(KEY_LCONTROL) or input.IsKeyDown(KEY_RCONTROL) end

-- As CUserCmd, with what somebody asks for
local Command = host.new_kind("CUserCmd", TYPE_USERCMD)
function Command:GetMouseWheel() return self.wheel end
function host.turn_wheel(delta) hook.Run("StartCommand", LocalPlayer(), setmetatable({ wheel = delta }, Command)) end
--- Hook "PlayerBindPress": returns whether the key does nothing else
function host.press_bind(bind, is_down, code) return hook.Run("PlayerBindPress", LocalPlayer(), bind, is_down, code) == true end

gui = { IsGameUIVisible = function() return false end, IsConsoleVisible = function() return false end }
local is_cursor_visible = false
function gui.EnableScreenClicker(is_on) is_cursor_visible = is_on end
function gui.ScreenToVector(x, y) return util.AimVector(EyeAngles(), 90, x, y, host.screen_size()) end
gui.MouseX, gui.MouseY = function() return (input.GetCursorPos()) end, function() return (select(2, input.GetCursorPos())) end

--- Chat and notes

chat = {}
function chat.AddText(...)
	local parts, color = {}, nil
	for _, part in ipairs { ... } do
		if istable(part) and part.r then color = { part.r, part.g, part.b }
		elseif isentity(part) and part:IsPlayer() then
			local team_color = team.GetColor(part:Team())
			parts[#parts + 1] = { part:Nick(), { team_color.r, team_color.g, team_color.b } }
		else parts[#parts + 1] = { tostring(part), color } end
	end
	host.add_chat(parts)
end
function chat.PlaySound() end
function chat.GetChatBoxPos() return 0, 0 end
function chat.GetChatBoxSize() return 400, 200 end
-- The chat of the page is never closed by a script
chat.Open, chat.Close = function() end, function() end

notification = { Kill = host.remove_note }
function notification.AddLegacy(text, _, seconds) host.show_note(nil, tostring(text), seconds) end
function notification.AddProgress(id, text, part) host.show_note(tostring(id), part and ("%s %d%%"):format(text, part * 100) or tostring(text)) end
function GAMEMODE:AddNotify(text, kind, seconds) notification.AddLegacy(text, kind, seconds) end

--- Panels. There is only the one that loads pictures: a page with one picture in it, SF.HttpTextureLoader of sflib.lua writes it

vgui = {}
local Panel = host.new_kind("Panel", TYPE_PANEL)
function Panel:IsValid() return not self.is_removed end
function Panel:Remove() self.is_removed = true end
function Panel:__tostring() return "Panel [" .. (self.class or "World") .. "]" end
for name in ("SetSize SetPos SetMouseInputEnabled SetKeyboardInputEnabled Hide Show SetVisible SetPaintedManually"):gmatch("%S+") do
	Panel[name] = function() end
end

local world_panel = setmetatable({}, Panel)
function vgui.GetWorldPanel() return world_panel end
function vgui.CursorVisible() return is_cursor_visible end
function vgui.GetKeyboardFocus() end
vgui.GetHoveredPanel = vgui.GetKeyboardFocus

local PAGE_SIZE = 1024
local last_page = 0
local Page = {}
for name, method in pairs(Panel) do Page[name] = method end
Page.__index = Page
function vgui.Create(class)
	if class ~= "DHTML" and class ~= "HTML" then return nil end
	last_page = last_page + 1
	local name = "outwire/page" .. last_page
	local panel = setmetatable({ class = class, functions = {}, x = 0, y = 0, width = 0, height = 0, is_smooth = true }, Page)
	panel.target = GetRenderTarget(name, PAGE_SIZE, PAGE_SIZE)
	panel.material = CreateMaterial(name, "UnlitGeneric", { ["$vertexcolor"] = 1, ["$ignorez"] = 1 })
	panel.material:SetTexture("$basetexture", panel.target)
	panel.picture = host.create_texture(name)
	return panel
end
function Page:AddFunction(library, name, fn) self.functions[library .. "." .. name] = fn end
function Page:SetHTML() timer.Simple(0, function() if self.OnFinishLoadingDocument then self:OnFinishLoadingDocument("about:blank") end end) end
Page.OpenURL = Page.SetHTML
function Page:GetHTMLMaterial() return self.material end
function Page:UpdateHTMLTexture()
	host.place_picture(self.target.id, self.picture, self.x, self.y, self.width, self.height, self.is_smooth)
end
local function tell(self, name, ...)
	local fn = self.functions["sf." .. name]
	if fn then fn(...) end
end
function Page:RunJavascript(code)
	local address = code:match('img%.src="(.*)";')
	if address then
		address = address:gsub("\\(.)", "%1")
		self.x, self.y, self.width, self.height, self.is_smooth = 0, 0, 0, 0, true
		host.load_address(self.picture, address, function(width, height)
			if not width then return tell(self, "imageErrored") end
			self.width, self.height = width, height
			tell(self, "imageLoaded", width, height)
		end)
		return
	end
	local function read(pattern) return tonumber((code:match(pattern))) end
	self.x, self.y = read("left='([^']*)px'") or self.x, read("top='([^']*)px'") or self.y
	self.width, self.height = read("img%.width=([^;]*);") or self.width, read("img%.height=([^;]*);") or self.height
	self.is_smooth = not code:find("'pixelated'", 1, true)
	if code:find("renderImage()", 1, true) then timer.Simple(0, function() tell(self, "imageLoaded", self.width, self.height) end) end
end

--- What the game adds to the view of the player, which is not drawn

halo = { Add = function() end, RenderedEntity = function() return NULL end }
hook.Add("PostDrawEffects", "RenderHalos", function() end)
function AddWorldTip() end
function Wire_Render() end
function Wire_UpdateRenderBounds() end
function SetClipboardText() end
function util.GetPixelVisibleHandle() return {} end
function util.PixelVisible() return 0 end
function util.ScreenShake() end
function util.GetSunInfo() end
function util.GetModelMeshes() end
function DEFINE_BASECLASS(name) BaseClass = baseclass.Get(name) end
host.stubs["toolscreen.lua"] = function() end
host.stubs["starfall/toolscreen.lua"] = host.stubs["toolscreen.lua"]
local E, P = FindMetaTable("Entity"), FindMetaTable("Player")

--- Pictures of screens and HUDs. Each has a texture, the original code of the screen draws on it

local pictures = {} -- key -> { id, width, height }
local function get_picture(key, width, height, scale)
	local picture = pictures[key]
	if not picture or picture.width ~= width or picture.height ~= height then
		if picture then host.remove_picture(picture.id) end
		picture = { id = host.create_picture(width, height, scale), width = width, height = height }
		pictures[key] = picture
	end
	return picture
end
local entity_removed = host.entity_removed
function host.entity_removed(index)
	if pictures[index] then host.remove_picture(pictures[index].id) end
	pictures[index] = nil
	return entity_removed(index)
end

--- What ENT:DrawTranslucent() does, without the world around it
function host.draw_screen(index)
	local ent = Entity(index)
	local fields = host.get_fields(ent)
	if not fields or not fields.ScreenQuad then return end
	fields.Transform.matrix = ent:GetWorldTransformMatrix() * fields.ScreenMatrix
	local width, height = ent:GetResolution()
	if not (width > 0 and width < 4096) then width = height end -- a model without a size
	local picture, color = get_picture(index, math.Round(width), height), fields.ScreenQuad[5]
	host.begin_picture(picture)
	host.clear(color.r, color.g, color.b, color.a, true, true)
	render.PushFilterMag(TEXFILTER.ANISOTROPIC)
	render.PushFilterMin(TEXFILTER.ANISOTROPIC)
	ProtectedCall(fields.RenderScreen, ent)
	host.end_picture()
end
--- What ENT:Draw() of an entity draws on a plane that lies at the middle of the world, size: how much of it is to be seen.
--- Its picture has width x height units, each of them has scale pixels
function host.draw_plane(index, size, width, height, scale)
	local ent = Entity(index)
	local fields = host.get_fields(ent)
	if not fields or not fields.Draw then return end
	host.begin_picture(get_picture(index, width, height, scale))
	host.clear(0, 0, 0, 0, true, true)
	host.start_plane({ left = -size / 2, top = size / 2, right = size / 2, bottom = -size / 2 })
	ProtectedCall(fields.Draw, ent, 0)
	host.end_camera()
	host.end_picture()
end
--- What all chips draw on the HUD of the player
function host.draw_hud()
	local width, height = host.screen_size()
	local picture = get_picture("hud", width, height)
	host.begin_picture(picture)
	host.clear(0, 0, 0, 0, true, true)
	for _, event in ipairs { "PreDrawHUD", "HUDPaint", "PostDrawHUD" } do hook.Run(event) end
	host.end_picture()
end
function host.has_hud(index) return SF.IsHUDActive(Entity(index)) == true end

--- The pointer of the page is on a screen: the player looks at that place from right in front of it

local eyes -- { pos, direction }
function host.point_at(index, x, y)
	local fields = index and host.get_fields(Entity(index))
	eyes = nil
	if not fields or not fields.Transform then return end
	local matrix = fields.Transform.matrix
	local normal = -matrix:GetUp():GetNormalized()
	eyes = { matrix * Vector(x, y, 0) + normal * 50, -normal }
end
local function look_from(kind, name, get)
	local original = kind[name]
	kind[name] = function(self)
		if eyes and self == LocalPlayer() then return get() end
		return original(self)
	end
end
look_from(E, "EyePos", function() return Vector(eyes[1]) end)
look_from(E, "EyeAngles", function() return eyes[2]:Angle() end)
look_from(P, "GetAimVector", function() return Vector(eyes[2]) end)
`;
