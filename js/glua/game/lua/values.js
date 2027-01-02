// js/glua/game/lua/values.js
// Lua for the kinds of values that the game has beside those of Lua: vectors, angles, colors and matrices, and what type() says about them.
//
// In the game they are userdata, here they are tables with a metatable. Which metatables these are is only known to this code, so that a script
// cannot make an "entity" by itself. `host` is the table that the files of this folder share, scripts never get it.

export const VALUES = String.raw`
local host = ...
local raw_type, getmeta, setmeta, rawget, rawset = type, debug.getmetatable, setmetatable, rawget, rawset
local tonumber, floor, sqrt, abs, max, min = tonumber, math.floor, math.sqrt, math.abs, math.max, math.min
local sin, cos, rad, deg, atan2, random = math.sin, math.cos, math.rad, math.deg, math.atan2, math.random
local format = string.format

local TYPE_IDS = {
	["nil"] = TYPE_NIL, boolean = TYPE_BOOL, number = TYPE_NUMBER, string = TYPE_STRING, table = TYPE_TABLE,
	["function"] = TYPE_FUNCTION, userdata = TYPE_USERDATA, thread = TYPE_THREAD
}

local metas = {} -- name -> metatable
local names, ids = {}, {} -- metatable -> what type() and TypeID() give

function FindMetaTable(name) return metas[name] end
function RegisterMetaTable(name, meta) metas[name] = meta end

--- A new kind of values. Without an id it is a table for type(), as Color is.
function host.new_kind(name, id)
	local meta = { MetaName = name, MetaID = id }
	meta.__index = meta
	metas[name] = meta
	if id then names[meta], ids[meta] = name, id end
	return meta
end

--- A value keeps its kind when a script gives it a metatable of its own, as Starfall does it with holograms of the client
local raw_set = debug.setmetatable
function debug.setmetatable(value, meta)
	local old = raw_type(value) == "table" and getmeta(value)
	if old and ids[old] and meta and not ids[meta] then names[meta], ids[meta] = names[old], ids[old] end
	return raw_set(value, meta)
end

function type(...)
	if select("#", ...) == 0 then error("bad argument #1 to 'type' (value expected)", 2) end
	local value = ...
	local kind = raw_type(value)
	return kind == "table" and names[getmeta(value)] or kind
end

function TypeID(value)
	local kind = raw_type(value)
	return kind == "table" and ids[getmeta(value)] or TYPE_IDS[kind]
end

local TypeID = TypeID
function isnumber(value) return raw_type(value) == "number" end
function isstring(value) return raw_type(value) == "string" end
function isbool(value) return raw_type(value) == "boolean" end
function isfunction(value) return raw_type(value) == "function" end
function istable(value) return TypeID(value) == TYPE_TABLE end
function isentity(value) return TypeID(value) == TYPE_ENTITY end
function isvector(value) return TypeID(value) == TYPE_VECTOR end
function isangle(value) return TypeID(value) == TYPE_ANGLE end
function ismatrix(value) return TypeID(value) == TYPE_MATRIX end
function ispanel(value) return TypeID(value) == TYPE_PANEL end
IsEntity = isentity

--- Vectors and angles: three numbers, which have names too
local function triple_kind(name, id, axes, text)
	local meta = host.new_kind(name, id)

	local function create(a, b, c)
		if raw_type(a) == "table" then return setmeta({ a[1] or 0, a[2] or 0, a[3] or 0 }, meta) end
		if raw_type(a) == "string" and b == nil then a, b, c = a:match("(%S+)%s+(%S+)%s+(%S+)") end
		return setmeta({ tonumber(a) or 0, tonumber(b) or 0, tonumber(c) or 0 }, meta)
	end

	function meta.__index(self, key)
		local axis = axes[key]
		if axis then return rawget(self, axis) end
		return meta[key]
	end
	function meta.__newindex(self, key, value)
		local axis = axes[key]
		if not axis then error("A " .. name .. " has no field '" .. tostring(key) .. "'", 2) end
		rawset(self, axis, tonumber(value) or 0)
	end
	function meta.__tostring(self) return format(text, self[1], self[2], self[3]) end
	function meta.__eq(a, b) return a[1] == b[1] and a[2] == b[2] and a[3] == b[3] end
	function meta.__unm(a) return create(-a[1], -a[2], -a[3]) end
	function meta.__add(a, b) return create(a[1] + b[1], a[2] + b[2], a[3] + b[3]) end
	function meta.__sub(a, b) return create(a[1] - b[1], a[2] - b[2], a[3] - b[3]) end
	function meta.__mul(a, b)
		if raw_type(a) == "number" then a, b = b, a end
		if raw_type(b) == "number" then return create(a[1] * b, a[2] * b, a[3] * b) end
		return create(a[1] * b[1], a[2] * b[2], a[3] * b[3])
	end
	function meta.__div(a, b)
		if raw_type(b) == "number" then return create(a[1] / b, a[2] / b, a[3] / b) end
		return create(a[1] / b[1], a[2] / b[2], a[3] / b[3])
	end

	function meta:Unpack() return self[1], self[2], self[3] end
	function meta:SetUnpacked(a, b, c) self[1], self[2], self[3] = a, b, c end
	function meta:Set(other) self[1], self[2], self[3] = other[1], other[2], other[3] end
	function meta:Add(other) self[1], self[2], self[3] = self[1] + other[1], self[2] + other[2], self[3] + other[3] end
	function meta:Sub(other) self[1], self[2], self[3] = self[1] - other[1], self[2] - other[2], self[3] - other[3] end
	function meta:Mul(by) self:Set(self * by) end
	function meta:Div(by) self:Set(self / by) end
	function meta:Zero() self[1], self[2], self[3] = 0, 0, 0 end
	function meta:ToTable() return { self[1], self[2], self[3] } end
	function meta:IsZero() return self[1] == 0 and self[2] == 0 and self[3] == 0 end
	function meta:IsEqualTol(other, tolerance)
		return abs(self[1] - other[1]) <= tolerance and abs(self[2] - other[2]) <= tolerance and abs(self[3] - other[3]) <= tolerance
	end
	function meta:Random(from, to)
		from, to = from or -1, to or 1
		for i = 1, 3 do self[i] = from + random() * (to - from) end
	end
	return meta, create
end

local V, Ang
V, Vector = triple_kind("Vector", TYPE_VECTOR, { x = 1, y = 2, z = 3 }, "%f %f %f")
Ang, Angle = triple_kind("Angle", TYPE_ANGLE, { p = 1, y = 2, r = 3, pitch = 1, yaw = 2, roll = 3, x = 1, z = 3 }, "%.3f %.3f %.3f")
local Vector, Angle = Vector, Angle

--- The axes of an angle as in js/libs/transform.js: forward, left and up
local function get_axes(angle)
	local p, y, r = rad(angle[1]), rad(angle[2]), rad(angle[3])
	local sp, cp, sy, cy, sr, cr = sin(p), cos(p), sin(y), cos(y), sin(r), cos(r)
	return cp * cy, cp * sy, -sp,
		sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, sr * cp,
		cr * sp * cy + sr * sy, cr * sp * sy - sr * cy, cr * cp
end

--- The other way round
local function get_angles(fx, fy, fz, lx, ly, lz, ux, uy, uz)
	local flat = sqrt(fx * fx + fy * fy)
	local pitch = deg(atan2(-fz, flat))
	if flat > 0.001 then return pitch, deg(atan2(fy, fx)), deg(atan2(lz, uz)) end
	return pitch, deg(atan2(-lx, ly)), 0
end

local function rotate(x, y, z, ...)
	local fx, fy, fz, lx, ly, lz, ux, uy, uz = ...
	return fx * x + lx * y + ux * z, fy * x + ly * y + uy * z, fz * x + lz * y + uz * z
end

local function unrotate(x, y, z, ...)
	local fx, fy, fz, lx, ly, lz, ux, uy, uz = ...
	return fx * x + fy * y + fz * z, lx * x + ly * y + lz * z, ux * x + uy * y + uz * z
end

local function rotate_axes(turn, angle, outer)
	local fx, fy, fz, lx, ly, lz, ux, uy, uz = get_axes(angle)
	fx, fy, fz = turn(fx, fy, fz, get_axes(outer))
	lx, ly, lz = turn(lx, ly, lz, get_axes(outer))
	return Angle(get_angles(fx, fy, fz, lx, ly, lz, turn(ux, uy, uz, get_axes(outer))))
end

function LocalToWorld(pos, ang, origin, angles)
	local world = Vector(rotate(pos[1], pos[2], pos[3], get_axes(angles)))
	world:Add(origin)
	return world, rotate_axes(rotate, ang, angles)
end

function WorldToLocal(pos, ang, origin, angles)
	local x, y, z = pos[1] - origin[1], pos[2] - origin[2], pos[3] - origin[3]
	return Vector(unrotate(x, y, z, get_axes(angles))), rotate_axes(unrotate, ang, angles)
end

function V:LengthSqr() return self[1] * self[1] + self[2] * self[2] + self[3] * self[3] end
function V:Length() return sqrt(self:LengthSqr()) end
function V:Length2DSqr() return self[1] * self[1] + self[2] * self[2] end
function V:Length2D() return sqrt(self:Length2DSqr()) end
function V:Dot(other) return self[1] * other[1] + self[2] * other[2] + self[3] * other[3] end
V.DotProduct = V.Dot
function V:Cross(o)
	return Vector(self[2] * o[3] - self[3] * o[2], self[3] * o[1] - self[1] * o[3], self[1] * o[2] - self[2] * o[1])
end
function V:DistToSqr(other) return (self - other):LengthSqr() end
function V:Distance(other) return (self - other):Length() end
function V:Distance2DSqr(other) return (self - other):Length2DSqr() end
function V:Distance2D(other) return (self - other):Length2D() end
function V:GetNormalized()
	local length = self:Length()
	if length == 0 then return Vector() end
	return self / length
end
V.GetNormal = V.GetNormalized
function V:Normalize()
	local length = self:Length()
	self:Set(self:GetNormalized())
	return length
end
function V:Negate() self:Set(-self) end
function V:GetNegated() return -self end
function V:Rotate(angle) self:SetUnpacked(rotate(self[1], self[2], self[3], get_axes(angle))) end
function V:Angle()
	local x, y, z = self[1], self[2], self[3]
	if x == 0 and y == 0 then return Angle(z > 0 and 270 or 90, 0, 0) end
	return Angle(deg(atan2(-z, sqrt(x * x + y * y))) % 360, deg(atan2(y, x)) % 360, 0)
end
function V:AngleEx(up)
	local f = self:GetNormalized()
	local l = up:Cross(f)
	if l:LengthSqr() < 1e-12 then return self:Angle() end
	l:Normalize()
	local u = f:Cross(l)
	return Angle(get_angles(f[1], f[2], f[3], l[1], l[2], l[3], u[1], u[2], u[3]))
end
function V:WithinAABox(a, b)
	for i = 1, 3 do
		if self[i] < min(a[i], b[i]) or self[i] > max(a[i], b[i]) then return false end
	end
	return true
end
function V:ToColor() return Color(self[1] * 255, self[2] * 255, self[3] * 255) end

function OrderVectors(a, b)
	for i = 1, 3 do a[i], b[i] = min(a[i], b[i]), max(a[i], b[i]) end
end

function Ang:Forward() local x, y, z = get_axes(self) return Vector(x, y, z) end
function Ang:Right() local _, _, _, x, y, z = get_axes(self) return Vector(-x, -y, -z) end
function Ang:Up() return Vector(select(7, get_axes(self))) end
function Ang:Normalize() for i = 1, 3 do self[i] = math.NormalizeAngle(self[i]) end end
function Ang:SnapTo(axis, step) self[axis] = math.Round(self[axis] / step) * step return self end

--- A vector after a turn around a normal
local function turn_around(x, y, z, axis, angle)
	local ax, ay, az, s, c = axis[1], axis[2], axis[3], sin(angle), cos(angle)
	local along = (ax * x + ay * y + az * z) * (1 - c)
	return x * c + (ay * z - az * y) * s + ax * along, y * c + (az * x - ax * z) * s + ay * along, z * c + (ax * y - ay * x) * s + az * along
end
function Ang:RotateAroundAxis(axis, degrees)
	local normal, angle = axis:GetNormalized(), rad(degrees)
	local fx, fy, fz, lx, ly, lz, ux, uy, uz = get_axes(self)
	fx, fy, fz = turn_around(fx, fy, fz, normal, angle)
	lx, ly, lz = turn_around(lx, ly, lz, normal, angle)
	self:SetUnpacked(get_angles(fx, fy, fz, lx, ly, lz, turn_around(ux, uy, uz, normal, angle)))
end

function Lerp(t, from, to)
	if t > 1 then return to end
	if t < 0 then return from end
	return from + (to - from) * t
end
function LerpVector(t, from, to) return from + (to - from) * t end
function LerpAngle(t, from, to)
	local result = Angle()
	for i = 1, 3 do result[i] = math.NormalizeAngle(from[i] + math.NormalizeAngle(to[i] - from[i]) * t) end
	return result
end
function VectorRand(from, to) local v = Vector() v:Random(from, to) return v end
function AngleRand(from, to) return Angle(math.Rand(from or -90, to or 90), math.Rand(from or -180, to or 180), math.Rand(from or -180, to or 180)) end

--- Colors

local C = host.new_kind("Color")
local function part(value) return min(tonumber(value) or 0, 255) end
function Color(r, g, b, a)
	return setmeta({ r = part(r), g = part(g), b = part(b), a = part(a or 255) }, C)
end
function IsColor(value) return raw_type(value) == "table" and getmeta(value) == C end
function ColorAlpha(color, alpha) return Color(color.r, color.g, color.b, alpha) end
function C:__tostring() return format("%d %d %d %d", self.r, self.g, self.b, self.a) end
function C.__eq(a, b) return a.r == b.r and a.g == b.g and a.b == b.b and a.a == b.a end
function C:Unpack() return self.r, self.g, self.b, self.a end
function C:SetUnpacked(r, g, b, a) self.r, self.g, self.b, self.a = r or 255, g or 255, b or 255, a or 255 end
function C:ToTable() return { self.r, self.g, self.b, self.a } end
function C:ToVector() return Vector(self.r / 255, self.g / 255, self.b / 255) end
function C:Lerp(to, t)
	return Color(Lerp(t, self.r, to.r), Lerp(t, self.g, to.g), Lerp(t, self.b, to.b), Lerp(t, self.a, to.a))
end

--- Hue in degrees, the largest and the smallest part from 0 to 1
local function get_hue(color)
	local r, g, b = color.r / 255, color.g / 255, color.b / 255
	local high, low = max(r, g, b), min(r, g, b)
	local range, hue = high - low, 0
	if range > 0 then
		if high == r then hue = (g - b) / range % 6
		elseif high == g then hue = (b - r) / range + 2
		else hue = (r - g) / range + 4 end
	end
	return hue * 60, high, low
end
local function from_hue(hue, chroma, low)
	hue = hue % 360 / 60
	local second = chroma * (1 - abs(hue % 2 - 1))
	local r, g, b = 0, 0, 0
	if hue < 1 then r, g = chroma, second elseif hue < 2 then r, g = second, chroma
	elseif hue < 3 then g, b = chroma, second elseif hue < 4 then g, b = second, chroma
	elseif hue < 5 then r, b = second, chroma else r, b = chroma, second end
	return Color(floor((r + low) * 255), floor((g + low) * 255), floor((b + low) * 255))
end
function ColorToHSV(color)
	local hue, high, low = get_hue(color)
	return hue, high > 0 and (high - low) / high or 0, high
end
function ColorToHSL(color)
	local hue, high, low = get_hue(color)
	local light = (high + low) / 2
	return hue, high > low and (high - low) / (1 - abs(2 * light - 1)) or 0, light
end
function HSVToColor(hue, saturation, value)
	local chroma = value * saturation
	return from_hue(hue, chroma, value - chroma)
end
function HSLToColor(hue, saturation, light)
	local chroma = (1 - abs(2 * light - 1)) * saturation
	return from_hue(hue, chroma, light - chroma / 2)
end
function C:ToHSV() return ColorToHSV(self) end
function C:ToHSL() return ColorToHSL(self) end

--- Matrices of 4 x 4, row after row: m[1] to m[16]

local M = host.new_kind("VMatrix", TYPE_MATRIX)
local IDENTITY = { 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1 }

function Matrix(data)
	local m = {}
	for i = 1, 16 do
		if data == nil then m[i] = IDENTITY[i]
		elseif getmeta(data) == M then m[i] = data[i]
		else m[i] = data[floor((i - 1) / 4) + 1][(i - 1) % 4 + 1] end
	end
	return setmeta(m, M)
end
local function check_field(row, column)
	if not (row >= 1 and row <= 4 and column >= 1 and column <= 4) then error("Row or column of a matrix out of bounds", 3) end
	return (floor(row) - 1) * 4 + floor(column)
end
function M:GetField(row, column) return self[check_field(row, column)] end
function M:SetField(row, column, value) self[check_field(row, column)] = value end
function M:Unpack() return unpack(self, 1, 16) end
function M:SetUnpacked(...) for i = 1, 16 do self[i] = tonumber((select(i, ...))) or 0 end end
function M:Set(other) for i = 1, 16 do self[i] = other[i] end end
function M:Identity() for i = 1, 16 do self[i] = IDENTITY[i] end end
function M:Zero() for i = 1, 16 do self[i] = 0 end end
function M:ToTable()
	local rows = {}
	for row = 1, 4 do rows[row] = { unpack(self, row * 4 - 3, row * 4) } end
	return rows
end
function M.__eq(a, b)
	for i = 1, 16 do if a[i] ~= b[i] then return false end end
	return true
end
function M:IsIdentity() return self == Matrix() end
function M:IsZero()
	for i = 1, 16 do if self[i] ~= 0 then return false end end
	return true
end
function M:__tostring()
	return format(("[%f,\t%f,\t%f,\t%f]\n"):rep(4):sub(1, -2), self:Unpack())
end

local function each(a, b, join)
	local m = {}
	for i = 1, 16 do m[i] = join(a[i], b[i]) end
	return setmeta(m, M)
end
function M.__add(a, b) return each(a, b, function(x, y) return x + y end) end
function M.__sub(a, b) return each(a, b, function(x, y) return x - y end) end
function M.__unm(a) return each(a, a, function(x) return -x end) end
function M.__mul(a, b)
	if getmeta(b) == V then
		local x, y, z = b[1], b[2], b[3]
		return Vector(a[1] * x + a[2] * y + a[3] * z + a[4], a[5] * x + a[6] * y + a[7] * z + a[8], a[9] * x + a[10] * y + a[11] * z + a[12])
	end
	local m = {}
	for row = 0, 12, 4 do
		for column = 1, 4 do
			m[row + column] = a[row + 1] * b[column] + a[row + 2] * b[column + 4] + a[row + 3] * b[column + 8] + a[row + 4] * b[column + 12]
		end
	end
	return setmeta(m, M)
end

local function get_column(m, n) return Vector(m[n], m[n + 4], m[n + 8]) end
local function set_column(m, n, v) m[n], m[n + 4], m[n + 8] = v[1], v[2], v[3] end
function M:GetForward() return get_column(self, 1) end
function M:GetRight() return -get_column(self, 2) end
function M:GetUp() return get_column(self, 3) end
function M:GetTranslation() return get_column(self, 4) end
function M:SetForward(v) set_column(self, 1, v) end
function M:SetRight(v) set_column(self, 2, -v) end
function M:SetUp(v) set_column(self, 3, v) end
function M:SetTranslation(v) set_column(self, 4, v) end
function M:GetScale() return Vector(get_column(self, 1):Length(), get_column(self, 2):Length(), get_column(self, 3):Length()) end
function M:SetScale(scale)
	for n = 1, 3 do set_column(self, n, get_column(self, n):GetNormalized() * scale[n]) end
end
function M:GetAngles()
	local f, l, u = get_column(self, 1), get_column(self, 2), get_column(self, 3)
	return Angle(get_angles(f[1], f[2], f[3], l[1], l[2], l[3], u[1], u[2], u[3]))
end
function M:SetAngles(angle)
	self[1], self[5], self[9], self[2], self[6], self[10], self[3], self[7], self[11] = get_axes(angle)
end
function M:Translate(v)
	local move = Matrix()
	move:SetTranslation(v)
	self:Set(self * move)
end
function M:Rotate(angle)
	local turn = Matrix()
	turn:SetAngles(angle)
	self:Set(self * turn)
end
function M:Scale(v) for n = 1, 3 do set_column(self, n, get_column(self, n) * v[n]) end end
function M:ScaleTranslation(by) set_column(self, 4, get_column(self, 4) * by) end
function M:IsRotationMatrix()
	local f, l, u = get_column(self, 1), get_column(self, 2), get_column(self, 3)
	return abs(f:Dot(l)) < 0.01 and abs(f:Dot(u)) < 0.01 and abs(l:Dot(u)) < 0.01
		and abs(f:Length() - 1) < 0.01 and abs(l:Length() - 1) < 0.01 and abs(u:Length() - 1) < 0.01
end
--- Gauss-Jordan, false if it has no inverse
function M:Invert()
	local a, b = Matrix(self), Matrix()
	for column = 1, 4 do
		local best = column
		for row = column + 1, 4 do
			if abs(a[row * 4 - 4 + column]) > abs(a[best * 4 - 4 + column]) then best = row end
		end
		local pivot = a[best * 4 - 4 + column]
		if abs(pivot) < 1e-20 then return false end
		for i = 1, 4 do
			local from, to = best * 4 - 4 + i, column * 4 - 4 + i
			a[from], a[to] = a[to], a[from]
			b[from], b[to] = b[to], b[from]
			a[to], b[to] = a[to] / pivot, b[to] / pivot
		end
		for row = 1, 4 do
			local by = a[row * 4 - 4 + column]
			if row ~= column and by ~= 0 then
				for i = 1, 4 do
					a[row * 4 - 4 + i] = a[row * 4 - 4 + i] - a[column * 4 - 4 + i] * by
					b[row * 4 - 4 + i] = b[row * 4 - 4 + i] - b[column * 4 - 4 + i] * by
				end
			end
		end
	end
	self:Set(b)
	return true
end
function M:GetInverse()
	local m = Matrix(self)
	return m:Invert() and m or nil
end
function M:GetInverseTR()
	local m = Matrix()
	for n = 1, 3 do m[n * 4 - 3], m[n * 4 - 2], m[n * 4 - 1] = self[n], self[n + 4], self[n + 8] end
	m:SetTranslation(-(m * get_column(self, 4)))
	return m
end
function M:InvertTR() self:Set(self:GetInverseTR()) end
M.GetTransposed = function(self)
	local m = Matrix()
	for i = 1, 16 do m[i] = self[(i - 1) % 4 * 4 + floor((i - 1) / 4) + 1] end
	return m
end
`;
