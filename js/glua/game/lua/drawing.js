// js/glua/game/lua/drawing.js
// Lua for what the client draws: surface, draw, render, cam, mesh, markup, materials and textures. What JavaScript does for it is in render_api.js.
// The view of the player is not drawn, so what is only for it (the world, fog, halos, clipping planes) does nothing.

export const DRAWING = String.raw`
local host = ...
local pairs, ipairs, tonumber, tostring, unpack, istable, isstring = pairs, ipairs, tonumber, tostring, unpack, istable, isstring
local floor, max, min, abs = math.floor, math.max, math.min, math.abs
local function silent(library, names) for name in names:gmatch("%S+") do library[name] = function() end end end

ScrW, ScrH = function() return (host.view_size()) end, function() return (select(2, host.view_size())) end

--- Textures: { id, name, width, height }

local ITexture = host.new_kind("ITexture", TYPE_TEXTURE)
local textures = {} -- name in lower case -> texture
local function new_texture(id, name, width, height)
	return setmetatable({ id = id, name = name, width = width, height = height }, ITexture)
end
function ITexture:GetName() return self.name end
function ITexture:Width() return self.width end
function ITexture:Height() return self.height end
ITexture.GetMappingWidth, ITexture.GetMappingHeight = ITexture.Width, ITexture.Height
function ITexture:IsError() return false end
function ITexture:IsErrorTexture() return false end
function ITexture:GetColor() return Color(255, 255, 255) end
function ITexture:Download() end
function ITexture:__tostring() return "ITexture [" .. self.name .. "]" end

function GetRenderTarget(name, width, height)
	local key = name:lower()
	if not textures[key] then textures[key] = new_texture(host.create_target(name, width, height), key, width, height) end
	return textures[key]
end
function GetRenderTargetEx(name, width, height) return GetRenderTarget(name, width, height) end

--- Materials: what they have is in values, by names in lower case

local IMaterial = host.new_kind("IMaterial", TYPE_MATERIAL)
local materials = {}
local function new_material(id, name, shader) return setmetatable({ id = id, name = name, shader = shader, values = {} }, IMaterial) end

function CreateMaterial(name, shader, values)
	local key = name:lower()
	if materials[key] then return materials[key] end
	local material = new_material(host.create_material(key, shader), "!" .. key, shader)
	materials[key] = material
	for name, value in pairs(values or {}) do
		if isstring(value) and tonumber(value) then value = tonumber(value) end
		if isstring(value) and name:lower():find("texture$") then material:SetTexture(name, value)
		elseif isstring(value) then material:SetString(name, value)
		elseif isnumber(value) then material:SetFloat(name, value) end
	end
	return material
end

--- A picture out of a file, which is there a moment later
local function load_picture(material, path)
	local data = file.Read("materials/" .. path, "GAME") or file.Read(path, "GAME")
	local texture = new_texture(host.create_texture(path), path, 1, 1)
	material:SetTexture("$basetexture", texture)
	if not data then material.is_error = true return end
	host.load_picture(texture.id, data, function(width, height)
		if width then texture.width, texture.height = width, height end
	end)
end
function Material(path, options)
	local key = path:lower():gsub("\\", "/")
	if key:sub(1, 1) == "!" then return materials[key:sub(2)] or Material("error") end
	if materials[key] then return materials[key], 0 end
	local id, texture, shader = host.game_material(key)
	local material = new_material(id, key, shader)
	materials[key] = material
	if texture then material.values["$basetexture"] = new_texture(texture, key, 64, 64) end
	if key:find("%.png$") or key:find("%.jpe?g$") then
		load_picture(material, key)
		if options and options:find("noclamp") then material:SetFloat("$noclamp", 1) end
	end
	return material, 0
end

function IMaterial:GetName() return self.name end
function IMaterial:GetShader() return self.shader end
function IMaterial:IsError() return self.is_error or false end
function IMaterial:__tostring() return "Material [" .. self.name .. "]" end
function IMaterial:Recompute() end
local function get_size(name)
	return function(self)
		local texture = self.values["$basetexture"]
		return getmetatable(texture) == ITexture and texture[name] or 32
	end
end
IMaterial.Width, IMaterial.Height = get_size("width"), get_size("height")
function IMaterial:GetColor() return Color(255, 255, 255) end
function IMaterial:GetKeyValues() return table.Copy(self.values) end

local function set_value(self, key, value, is_texture)
	key = key:lower()
	self.values[key] = value
	if is_texture then host.set_material(self.id, key, value.id, true)
	elseif istable(value) then
		local list = {}
		for i = 1, getmetatable(value) == FindMetaTable("VMatrix") and 16 or 3 do list[i] = value[i] end
		host.set_material(self.id, key, list)
	else host.set_material(self.id, key, value) end
end
function IMaterial:SetFloat(key, value) set_value(self, key, tonumber(value) or 0) end
function IMaterial:SetInt(key, value) set_value(self, key, math.Truncate(tonumber(value) or 0)) end
function IMaterial:SetString(key, value) set_value(self, key, tostring(value)) end
function IMaterial:SetVector(key, value) set_value(self, key, Vector(value)) end
IMaterial.SetVector4D = function(self, key, x, y, z) set_value(self, key, Vector(x, y, z)) end
function IMaterial:SetMatrix(key, value) set_value(self, key, Matrix(value)) end
function IMaterial:SetUndefined(key) set_value(self, key, nil) end
function IMaterial:SetTexture(key, texture)
	if texture == nil then return set_value(self, key, nil) end
	if isstring(texture) then
		local name = texture:lower()
		if not textures[name] then
			local _, id = host.game_material(name)
			textures[name] = new_texture(id or host.white_texture(), name, 64, 64)
		end
		texture = textures[name]
	end
	set_value(self, key, texture, true)
end
local function get_value(self, key) return self.values[key:lower()] end
function IMaterial:GetFloat(key) return tonumber(get_value(self, key)) end
function IMaterial:GetInt(key) local value = tonumber(get_value(self, key)) return value and math.Truncate(value) end
function IMaterial:GetString(key)
	local value = get_value(self, key)
	if value == nil then return nil end
	return getmetatable(value) == ITexture and value.name or istable(value) and ("[%f %f %f]"):format(value[1], value[2], value[3]) or tostring(value)
end
function IMaterial:GetTexture(key) local value = get_value(self, key) return getmetatable(value) == ITexture and value or nil end
function IMaterial:GetVector(key) local value = get_value(self, key) return isvector(value) and Vector(value) or nil end
IMaterial.GetVectorLinear = IMaterial.GetVector
function IMaterial:GetMatrix(key) local value = get_value(self, key) return ismatrix(value) and Matrix(value) or nil end

--- surface

surface = {
	SetTextColor = function(r, g, b, a) if istable(r) then r, g, b, a = r.r, r.g, r.b, r.a end host.text_color(r, g, b, a or 255) end,
	SetTextPos = host.text_place, DrawText = function(text) host.draw_text(tostring(text)) end,
	DrawRect = host.draw_rect, DrawLine = host.draw_line,
	DrawTexturedRect = function(x, y, w, h) host.draw_picture(x, y, w, h) end,
	DrawTexturedRectUV = host.draw_picture, DrawTexturedRectRotated = host.draw_turned,
	ScreenWidth = function() return (host.screen_size()) end, ScreenHeight = function() return (select(2, host.screen_size())) end,
	SetAlphaMultiplier = function() end, GetHUDTexture = function() end
}
local draw_color = Color(255, 255, 255)
function surface.SetDrawColor(r, g, b, a)
	if istable(r) then r, g, b, a = r.r, r.g, r.b, r.a end
	a = a or 255
	draw_color.r, draw_color.g, draw_color.b, draw_color.a = r, g, b, a
	host.draw_color(r, g, b, a)
end
function surface.GetDrawColor() return Color(draw_color:Unpack()) end
function surface.SetMaterial(material) host.use_surface_material(material.id) end
local texture_ids, texture_names = {}, {}
function surface.GetTextureID(name)
	if not texture_ids[name] then
		texture_names[#texture_names + 1] = name
		texture_ids[name] = #texture_names
	end
	return texture_ids[name]
end
function surface.SetTexture(id)
	if texture_names[id] then surface.SetMaterial(Material(texture_names[id])) else host.use_surface_material(nil) end
end
function surface.DrawOutlinedRect(x, y, w, h, thickness)
	thickness = thickness or 1
	host.draw_rect(x, y, w, thickness)
	host.draw_rect(x, y + h - thickness, w, thickness)
	host.draw_rect(x, y + thickness, thickness, h - thickness * 2)
	host.draw_rect(x + w - thickness, y + thickness, thickness, h - thickness * 2)
end
function surface.DrawCircle(x, y, radius, r, g, b, a)
	if istable(r) then r, g, b, a = r.r, r.g, r.b, r.a end
	host.draw_ring(x, y, radius, r or 255, g or 255, b or 255, a or 255)
end
function surface.DrawPoly(vertices)
	local list = {}
	for i, vertex in ipairs(vertices) do
		list[i * 4 - 3], list[i * 4 - 2], list[i * 4 - 1], list[i * 4] = vertex.x or 0, vertex.y or 0, vertex.u or 0, vertex.v or 0
	end
	host.draw_poly(list)
end
function surface.PlaySound(path) host.emit_sound(host.local_player():EntIndex(), path, 75, 100, 1) end

local is_clipping_off = false
function surface.DisableClipping(is_off)
	local old = is_clipping_off
	is_clipping_off = is_off
	return old
end
DisableClipping = surface.DisableClipping

function surface.CreateFont(name, data) host.create_font(name, data) end
local used_font
function surface.SetFont(name)
	if name ~= used_font then host.use_font(name) end
	used_font = name
end
function surface.GetTextSize(text) return host.text_size(tostring(text)) end

--- draw

draw = { NoTexture = function() surface.SetTexture(0) end }
function draw.GetFontHeight(font)
	surface.SetFont(font)
	return (select(2, surface.GetTextSize("W")))
end
local function align(x, y, w, h, xalign, yalign)
	if xalign == TEXT_ALIGN_CENTER then x = x - w / 2 elseif xalign == TEXT_ALIGN_RIGHT then x = x - w end
	if yalign == TEXT_ALIGN_CENTER then y = y - h / 2 elseif yalign == TEXT_ALIGN_BOTTOM then y = y - h end
	return x, y
end
function draw.SimpleText(text, font, x, y, color, xalign, yalign)
	text, color = tostring(text), color or color_white
	surface.SetFont(font or "DermaDefault")
	local w, h = surface.GetTextSize(text)
	x, y = align(x or 0, y or 0, w, h, xalign or TEXT_ALIGN_LEFT, yalign or TEXT_ALIGN_TOP)
	surface.SetTextPos(math.ceil(x), math.ceil(y))
	surface.SetTextColor(color.r, color.g, color.b, color.a)
	surface.DrawText(text)
	return w, h
end
function draw.SimpleTextOutlined(text, font, x, y, color, xalign, yalign, width, outline)
	local step = max(1, width * 2 / 3)
	for dx = -width, width, step do
		for dy = -width, width, step do draw.SimpleText(text, font, x + dx, y + dy, outline, xalign, yalign) end
	end
	return draw.SimpleText(text, font, x, y, color, xalign, yalign)
end
--- Several lines, each with its own place. A tab goes to the next 50 pixels
function draw.DrawText(text, font, x, y, color, xalign)
	color = color or color_white
	surface.SetFont(font or "DermaDefault")
	surface.SetTextColor(color.r, color.g, color.b, color.a)
	local _, height = surface.GetTextSize("\n")
	height = height / 2
	for line in (tostring(text) .. "\n"):gmatch("([^\n]*)\n") do
		local at = x
		if xalign == TEXT_ALIGN_CENTER or xalign == TEXT_ALIGN_RIGHT then at = align(x, y, surface.GetTextSize(line), 0, xalign) end
		for part, tabs in (line .. "\t"):gmatch("([^\t]*)(\t+)") do
			if part ~= "" then
				surface.SetTextPos(math.ceil(at), math.ceil(y))
				surface.DrawText(part)
				at = at + surface.GetTextSize(part)
			end
			at = math.ceil((at + 50 * #tabs) / 50) * 50
		end
		y = y + height
	end
end
function draw.Text(data)
	return draw.SimpleText(data.text, data.font, data.pos[1], data.pos[2], data.color, data.xalign, data.yalign)
end
function draw.RoundedBoxEx(size, x, y, w, h, color, left_top, right_top, left_bottom, right_bottom)
	color = color or color_white
	surface.SetDrawColor(color.r, color.g, color.b, color.a)
	draw.NoTexture()
	size = min(floor(size), floor(w / 2), floor(h / 2))
	if size <= 0 then return surface.DrawRect(x, y, w, h) end
	local points, steps = {}, max(3, min(16, size))
	local function corner(is_round, cx, cy, from)
		if not is_round then
			local dx, dy = from >= 90 and from < 270 and -size or size, from < 180 and size or -size
			points[#points + 1] = { x = cx + dx, y = cy + dy }
			return
		end
		for i = 0, steps do
			local angle = math.rad(from + 90 * i / steps)
			points[#points + 1] = { x = cx + math.cos(angle) * size, y = cy + math.sin(angle) * size }
		end
	end
	corner(right_bottom, x + w - size, y + h - size, 0)
	corner(left_bottom, x + size, y + h - size, 90)
	corner(left_top, x + size, y + size, 180)
	corner(right_top, x + w - size, y + size, 270)
	surface.DrawPoly(points)
end
function draw.RoundedBox(size, x, y, w, h, color) draw.RoundedBoxEx(size, x, y, w, h, color, true, true, true, true) end

--- cam

cam = {}
function cam.Start(view)
	if view.x or view.y or view.w or view.h then
		local width, height = host.view_size()
		host.next_camera_view(view.x or 0, view.y or 0, view.w or width, view.h or height)
	end
	if view.type == "2D" then return host.start_plane(view.ortho) end
	local width, height = host.view_size()
	local part = view.offcenter and {
		left = view.offcenter.left / width, right = view.offcenter.right / width, top = view.offcenter.top / height, bottom = view.offcenter.bottom / height
	}
	host.start_camera(view.origin or EyePos(), view.angles or EyeAngles(), {
		fov = view.fov, aspect = view.aspect, near = view.znear, far = view.zfar, part = part, ortho = view.ortho
	})
end
function cam.Start2D() host.start_plane() end
function cam.Start3D(origin, angles, fov, x, y, w, h, near, far)
	cam.Start { type = "3D", origin = origin, angles = angles, fov = fov, x = x, y = y, w = w, h = h, znear = near, zfar = far }
end
cam.End, cam.End2D, cam.End3D = host.end_camera, host.end_camera, host.end_camera
function cam.Start3D2D(pos, angles, scale)
	local matrix = Matrix()
	matrix:SetAngles(angles)
	matrix:SetTranslation(pos)
	matrix:Scale(Vector(scale, -scale, 1))
	cam.PushModelMatrix(matrix)
end
function cam.PushModelMatrix(matrix, is_inside) host.push_model(is_inside or false, matrix:Unpack()) end
cam.PopModelMatrix, cam.End3D2D = host.pop_model, host.pop_model
function cam.GetModelMatrix()
	local matrix = Matrix()
	matrix:SetUnpacked(host.get_model())
	return matrix
end
silent(cam, "IgnoreZ StartOrthoView EndOrthoView")
FindMetaTable("Vector").ToScreen = function(self)
	local x, y, is_visible = host.to_screen(self[1], self[2], self[3])
	return { x = x, y = y, visible = is_visible }
end
function EyePos() return host.local_player():EyePos() end
function EyeAngles() return host.local_player():EyeAngles() end
function EyeVector() return EyeAngles():Forward() end
MainEyePos, MainEyeAngles = EyePos, EyeAngles

--- render

render = {
	SetViewPort = host.set_view, Clear = host.clear, ClearStencil = host.clear_stencil, ClearDepth = host.clear_depth,
	ClearBuffersObeyStencil = host.clear_obeying, ClearStencilBufferRectangle = host.clear_stencil_rect,
	SetScissorRect = host.set_scissor, OverrideBlend = host.override_blend, OverrideDepthEnable = host.override_depth,
	CapturePixels = host.capture_pixels, ReadPixel = host.read_pixel, StartBeam = host.start_beam, EndBeam = host.end_beam
}
local DX = { SupportsPixelShaders_1_4 = true, SupportsPixelShaders_2_0 = true, SupportsVertexShaders_2_0 = true, SupportsHDR = false }
for name, value in pairs(DX) do render[name] = function() return value end end
function render.GetDXLevel() return 95 end
function render.SetStencilEnable(is_on) host.set_stencil("isOn", is_on and true or false) end
local STENCIL = {
	CompareFunction = "compare", FailOperation = "fail", PassOperation = "pass", ZFailOperation = "zFail", ReferenceValue = "reference",
	TestMask = "testMask", WriteMask = "writeMask"
}
for name, field in pairs(STENCIL) do render["SetStencil" .. name] = function(value) host.set_stencil(field, value) end end
function render.OverrideAlphaWriteEnable() end
render.OverrideColorWriteEnable = render.OverrideAlphaWriteEnable
function render.CullMode(mode) host.cull_clockwise(mode == MATERIAL_CULLMODE_CW) end

local targets = {} -- of PushRenderTarget()
local target -- nil: the screen of the game or that of a chip
function render.GetRenderTarget() return target end
function render.PushRenderTarget(texture, x, y, w, h)
	targets[#targets + 1] = { target }
	target = texture
	if h then host.push_target(texture and texture.id, x, y, w, h) else host.push_target(texture and texture.id) end
end
function render.PopRenderTarget()
	local old = table.remove(targets)
	if not old then return end
	target = old[1]
	host.pop_target()
end
local picture -- number of the one on a card that is drawn now
function render.SetRenderTarget(texture)
	target = texture
	host.set_target(texture and texture.id or picture)
end
--- A picture on a card begins: scripts see no target, as if it were the view of the player
function host.begin_picture(texture)
	targets, target, picture = {}, nil, texture.id
	host.push_target(texture.id)
	host.start_plane()
end
function host.end_picture()
	local id = picture
	picture = nil
	host.show_picture(id)
end
function render.ClearRenderTarget(texture, color)
	render.PushRenderTarget(texture)
	render.Clear(color.r, color.g, color.b, color.a, true, true)
	render.PopRenderTarget()
end
function render.CopyTexture(from, to)
	render.PushRenderTarget(to)
	render.DrawTextureToScreen(from)
	render.PopRenderTarget()
end
function render.BlurRenderTarget(texture, x, y, passes) host.blur(texture.id, x, y, passes) end
function render.Capture(data)
	return host.capture(data.x or 0, data.y or 0, data.w, data.h, data.format == "png" and "png" or "jpeg", (data.quality or 90) / 100)
end

local copier = CreateMaterial("outwire/copy", "UnlitGeneric", { ["$ignorez"] = 1 })
function render.DrawTextureToScreen(texture) render.DrawTextureToScreenRect(texture, 0, 0, ScrW(), ScrH()) end
function render.DrawTextureToScreenRect(texture, x, y, w, h)
	copier:SetTexture("$basetexture", texture)
	render.SetMaterial(copier)
	cam.Start2D()
	render.DrawQuad(Vector(x, y), Vector(x + w, y), Vector(x + w, y + h), Vector(x, y + h), color_white)
	cam.End2D()
end
function render.DrawScreenQuad()
	cam.Start2D()
	render.DrawQuad(Vector(0, 0), Vector(ScrW(), 0), Vector(ScrW(), ScrH()), Vector(0, ScrH()), color_white)
	cam.End2D()
end
render.SetColorMaterial = function() host.use_material(nil) end
local ignoring = CreateMaterial("outwire/color_ignorez", "UnlitGeneric", { ["$vertexcolor"] = 1, ["$vertexalpha"] = 1, ["$ignorez"] = 1 })
function render.SetMaterial(material) host.use_material(material and material.id) end
function render.SetColorMaterialIgnoreZ() render.SetMaterial(ignoring) end

local tint, blend = { 1, 1, 1 }, 1
local function set_tint() host.set_tint(tint[1], tint[2], tint[3], blend) end
function render.SetColorModulation(r, g, b) tint = { r, g, b } set_tint() end
function render.GetColorModulation() return unpack(tint) end
function render.SetBlend(value) blend = value set_tint() end
function render.GetBlend() return blend end

--- The light of meshes: one color for each of the six directions
local light, is_light_on = {}, true
function render.SetModelLighting(side, r, g, b)
	light[side + 1] = { r, g, b }
	host.set_light(is_light_on, light)
end
function render.ResetModelLighting(r, g, b)
	for side = 1, 6 do light[side] = { r, g, b } end
	host.set_light(is_light_on, light)
end
function render.SuppressEngineLighting(is_suppressed) host.set_light(is_light_on, light) end
function render.SetLightingMode(mode)
	is_light_on = mode ~= 1
	host.set_light(is_light_on, light)
end
render.ResetModelLighting(1, 1, 1)

for _, kind in ipairs { "Mag", "Min" } do
	render["PushFilter" .. kind] = function(filter) host.push_filter(kind:lower(), filter) end
	render["PopFilter" .. kind] = function() host.pop_filter(kind:lower()) end
end
local is_clipping = false
function render.EnableClipping(is_on)
	local old = is_clipping
	is_clipping = is_on
	return old
end
silent(render, "PushCustomClipPlane PopCustomClipPlane SetWriteDepthToDestAlpha DepthRange SetToneMappingScaleLinear FogMode FogStart FogEnd FogColor "
	.. "FogMaxDensity SetFogZ SetLocalModelLights SetLightmapTexture SetAmbientLight UpdateScreenEffectTexture UpdateRefractTexture "
	.. "UpdateFullScreenDepthTexture RenderView RenderHUD RenderScene SetShadowColor SetShadowDirection SetShadowDistance SetShadowsDisabled "
	.. "RedownloadAllLightmaps Spin PushFlashlightMode PopFlashlightMode SetGoalToneMappingScale TurnOnToneMapping MaterialOverride "
	.. "MaterialOverrideByIndex BrushMaterialOverride ModelMaterialOverride WorldMaterialOverride")
function render.GetToneMappingScaleLinear() return Vector(1, 1, 1) end
function render.GetFogColor() return 0, 0, 0 end
function render.GetFogMaxDensity() return 0 end
function render.GetHDREnabled() return false end
function render.GetFogMode() return MATERIAL_FOG_NONE end
function render.GetFogDistances() return 0, 0, 0 end
function render.GetLightColor() return Vector(1, 1, 1) end
render.ComputeLighting, render.ComputeDynamicLighting, render.GetAmbientLightColor = render.GetLightColor, render.GetLightColor, render.GetLightColor
render.GetSurfaceColor = render.GetLightColor
function render.GetScreenEffectTexture(index) return GetRenderTarget("_rt_FullFrameFB" .. (index or 0), 512, 512) end
render.GetRefractTexture, render.GetSuperFPTex, render.GetSuperFPTex2 = render.GetScreenEffectTexture, render.GetScreenEffectTexture, render.GetScreenEffectTexture
function render.GetBloomTex0() return render.GetScreenEffectTexture(0) end
render.GetBloomTex1, render.GetMorphTex0, render.GetMorphTex1 = render.GetBloomTex0, render.GetBloomTex0, render.GetBloomTex0
function render.GetPowerOfTwoTexture() return render.GetScreenEffectTexture(0) end
function render.GetViewSetup()
	local width, height = host.screen_size()
	return {
		origin = EyePos(), angles = EyeAngles(), fov = 90, fov_unscaled = 90, fovviewmodel = 90, x = 0, y = 0, width = width, height = height, aspect = width / height,
		znear = 3, zfar = 32768, znearviewmodel = 3, zfarviewmodel = 32768, subrect = false, bloomtone = false, ortho = nil
	}
end

function render.DrawQuad(a, b, c, d, color)
	color = color or color_white
	host.draw_quad(a[1], a[2], a[3], b[1], b[2], b[3], c[1], c[2], c[3], d[1], d[2], d[3], color.r, color.g, color.b, color.a)
end
function render.DrawQuadEasy(pos, normal, w, h, color, rotation)
	color = color or color_white
	host.draw_facing_quad(pos, normal, w, h, color.r, color.g, color.b, color.a, rotation or 0)
end
function render.DrawBox(pos, angles, mins, maxs, color)
	color = color or color_white
	host.draw_box(pos, angles, mins, maxs, color.r, color.g, color.b, color.a)
end
function render.DrawWireframeBox(pos, angles, mins, maxs, color, writes)
	color = color or color_white
	host.draw_box_lines(pos, angles, mins, maxs, color.r, color.g, color.b, color.a, writes or false)
end
function render.DrawLine(from, to, color, writes)
	color = color or color_white
	host.draw_line_3d(from, to, color.r, color.g, color.b, color.a, writes or false)
end
function render.DrawSphere(pos, radius, longitudes, latitudes, color)
	color = color or color_white
	host.draw_sphere(pos, radius, longitudes, latitudes, color.r, color.g, color.b, color.a)
end
function render.DrawWireframeSphere(pos, radius, longitudes, latitudes, color, writes)
	color = color or color_white
	host.draw_sphere_lines(pos, radius, longitudes, latitudes, color.r, color.g, color.b, color.a, writes or false)
end
function render.DrawSprite(pos, w, h, color)
	color = color or color_white
	host.draw_sprite(pos, w, h, color.r, color.g, color.b, color.a)
end
function render.AddBeam(pos, width, at, color)
	color = color or color_white
	host.add_beam(pos, width, at, color.r, color.g, color.b, color.a)
end
function render.DrawBeam(from, to, width, start, finish, color)
	render.StartBeam(2)
	render.AddBeam(from, width, start or 0, color)
	render.AddBeam(to, width, finish or 1, color)
	render.EndBeam()
end

--- mesh and IMesh

mesh = { UserData = function() end, BoneData = function() end, Specular = function() end, TangentS = function() end, TangentT = function() end }
local IMesh = host.new_kind("IMesh", TYPE_IMESH)
local target_mesh -- nil: it is drawn at once
local px, py, pz, pu, pv, pr, pg, pb, pa, nx, ny, nz = 0, 0, 0, 0, 0, 255, 255, 255, 255, 0, 0, 0
function mesh.Begin(into, kind)
	if isnumber(into) then into, kind = nil, into end
	target_mesh = into
	pu, pv, pr, pg, pb, pa, nx, ny, nz = 0, 0, 255, 255, 255, 255, 0, 0, 0
	host.begin_mesh(kind)
end
function mesh.Position(x, y, z) if y then px, py, pz = x, y, z else px, py, pz = x[1], x[2], x[3] end end
function mesh.Normal(x, y, z) if y then nx, ny, nz = x, y, z else nx, ny, nz = x[1], x[2], x[3] end end
function mesh.Color(r, g, b, a) pr, pg, pb, pa = r, g, b, a or 255 end
function mesh.TexCoord(stage, u, v) if stage == 0 then pu, pv = u, v or 0 end end
function mesh.AdvanceVertex() host.add_vertex(px, py, pz, pu, pv, pr, pg, pb, pa, nx, ny, nz) end
function mesh.VertexCount() return 0 end
function mesh.Quad(a, b, c, d, color)
	color = color or color_white
	pr, pg, pb, pa = color.r, color.g, color.b, color.a
	local normal = (c - a):Cross(b - a):GetNormalized()
	mesh.Normal(normal)
	for i, corner in ipairs { a, b, c, d } do
		mesh.Position(corner)
		mesh.TexCoord(0, (i == 2 or i == 3) and 1 or 0, i > 2 and 1 or 0)
		mesh.AdvanceVertex()
	end
end
function mesh.QuadEasy(pos, normal, w, h, color)
	local angles = normal:Angle()
	local right, up = angles:Right() * (w / 2), angles:Up() * (h / 2)
	mesh.Quad(pos + up + right, pos + up - right, pos - up - right, pos - up + right, color)
end
function mesh.End()
	if target_mesh then
		if target_mesh.id then host.remove_mesh(target_mesh.id) end
		target_mesh.id = host.keep_mesh()
	else host.end_mesh() end
	target_mesh = nil
end

function Mesh() return setmetatable({}, IMesh) end
function IMesh:IsValid() return not self.is_destroyed end
function IMesh:Draw() if self.id then host.draw_mesh(self.id) end end
-- There are no bones in our meshes, they stay as they were made
function IMesh:DrawSkinned() self:Draw() end
function IMesh:Destroy()
	if self.id then host.remove_mesh(self.id) end
	self.id, self.is_destroyed = nil, true
end
function IMesh:BuildFromTriangles(vertices)
	mesh.Begin(self, MATERIAL_TRIANGLES, #vertices / 3)
	for _, vertex in ipairs(vertices) do
		local color, normal = vertex.color or color_white, vertex.normal
		mesh.Position(vertex.pos)
		if normal then mesh.Normal(normal) end
		mesh.Color(color.r, color.g, color.b, color.a)
		mesh.TexCoord(0, vertex.u or 0, vertex.v or 0)
		mesh.AdvanceVertex()
	end
	mesh.End()
end

--- markup: <color=255,0,0,255>, <font=Name>, and lines that are not wider than they may be

markup = {}
local NAMED_COLORS = {
	black = Color(0, 0, 0), white = Color(255, 255, 255), red = Color(255, 0, 0), green = Color(0, 255, 0), blue = Color(0, 0, 255),
	yellow = Color(255, 255, 0), purple = Color(255, 0, 255), cyan = Color(0, 255, 255), grey = Color(128, 128, 128), gray = Color(128, 128, 128),
	ltgrey = Color(192, 192, 192), ltgray = Color(192, 192, 192), dkgrey = Color(64, 64, 64), dkgray = Color(64, 64, 64), orange = Color(255, 127, 0)
}
local function parse_color(text)
	if NAMED_COLORS[text:lower()] then return NAMED_COLORS[text:lower()] end
	local r, g, b, a = text:match("(%d+)%s*,%s*(%d+)%s*,%s*(%d+)%s*,?%s*(%d*)")
	return r and Color(tonumber(r), tonumber(g), tonumber(b), tonumber(a) or 255) or color_white
end
function markup.Escape(text) return (tostring(text):gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;")) end
function markup.Color(color) return color.r .. "," .. color.g .. "," .. color.b .. "," .. color.a end
local Parsed = {}
Parsed.__index = Parsed
function markup.Parse(text, width_limit)
	local colors, fonts = { color_white }, { "DermaDefault" }
	local lines, line = {}, nil
	local function new_line()
		line = { width = 0, height = 0 }
		lines[#lines + 1] = line
	end
	new_line()
	local function add(part)
		if part == "" then return end
		local font = fonts[#fonts]
		surface.SetFont(font)
		local w, h = surface.GetTextSize(part)
		line[#line + 1] = { text = part, font = font, color = colors[#colors], x = line.width, height = h }
		line.width, line.height = line.width + w, max(line.height, h)
	end
	local function add_words(part)
		for word in part:gmatch("%s*%S*") do
			surface.SetFont(fonts[#fonts])
			if width_limit and line.width > 0 and line.width + surface.GetTextSize(word) > width_limit then
				new_line()
				word = word:gsub("^%s+", "")
			end
			-- A word that is longer than a line goes on in the next one
			while width_limit and word ~= "" and line.width + surface.GetTextSize(word) > width_limit do
				local count = utf8.len(word) or #word
				while count > 1 and line.width + surface.GetTextSize(utf8.sub(word, 1, count)) > width_limit do count = count - 1 end
				add(utf8.sub(word, 1, count))
				word = utf8.sub(word, count + 1)
				if word ~= "" then new_line() end
			end
			add(word)
		end
	end
	for before, tag in (tostring(text) .. "<>"):gmatch("([^<]*)<([^>]*)>") do
		before = before:gsub("&lt;", "<"):gsub("&gt;", ">"):gsub("&amp;", "&"):gsub("\r", "")
		local is_first = true
		for part in (before .. "\n"):gmatch("([^\n]*)\n") do
			if not is_first then
				surface.SetFont(fonts[#fonts])
				if line.height == 0 then line.height = select(2, surface.GetTextSize(" ")) end
				new_line()
			end
			is_first = false
			add_words(part)
		end
		local name, value = tag:match("^(%a+)%s*=%s*(.-)%s*$")
		if name == "color" or name == "colour" then colors[#colors + 1] = parse_color(value)
		elseif name == "font" or name == "face" then fonts[#fonts + 1] = value
		elseif (tag == "/color" or tag == "/colour") and #colors > 1 then colors[#colors] = nil
		elseif (tag == "/font" or tag == "/face") and #fonts > 1 then fonts[#fonts] = nil end
	end
	local parsed = setmetatable({ lines = lines, width = 0, height = 0 }, Parsed)
	for _, item in ipairs(lines) do
		item.y = parsed.height
		parsed.width, parsed.height = max(parsed.width, item.width), parsed.height + item.height
	end
	return parsed
end
function Parsed:GetWidth() return self.width end
function Parsed:GetHeight() return self.height end
Parsed.GetMaxWidth = Parsed.GetWidth
function Parsed:Size() return self.width, self.height end
function Parsed:Draw(x, y, xalign, yalign, alpha, text_align)
	x, y = align(x, y, self.width, self.height, xalign, yalign)
	for _, line in ipairs(self.lines) do
		local left = x
		if text_align == TEXT_ALIGN_CENTER then left = x + (self.width - line.width) / 2 elseif text_align == TEXT_ALIGN_RIGHT then left = x + self.width - line.width end
		for _, part in ipairs(line) do
			surface.SetFont(part.font)
			surface.SetTextColor(part.color.r, part.color.g, part.color.b, alpha or part.color.a)
			surface.SetTextPos(left + part.x, y + line.y + line.height - part.height)
			surface.DrawText(part.text)
		end
	end
end
`;
