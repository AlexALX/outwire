// js/glua/game/lua/standard.js
// Lua for what the game adds to the libraries of Lua itself: string, table, math and utf8, and a few functions beside them.
// They do what the documentation of the game says, the code is our own.

export const STANDARD = String.raw`
local host = ...
local floor, ceil, abs, min, max, random = math.floor, math.ceil, math.abs, math.min, math.max, math.random
local pairs, ipairs, next, select, tostring, tonumber = pairs, ipairs, next, select, tostring, tonumber

--- string

function string.PatternSafe(s) return (s:gsub("([%(%)%.%%%+%-%*%?%[%]%^%$])", "%%%1"):gsub("%z", "%%z")) end

function string.ToTable(s)
	local letters = {}
	for i = 1, #s do letters[i] = s:sub(i, i) end
	return letters
end
function string.Explode(separator, s, is_pattern)
	if separator == "" then return string.ToTable(s) end
	local parts, at = {}, 1
	while true do
		local from, to = s:find(separator, at, not is_pattern)
		if not from or to < from then break end
		parts[#parts + 1] = s:sub(at, from - 1)
		at = to + 1
	end
	parts[#parts + 1] = s:sub(at)
	return parts
end
function string.Split(s, separator) return string.Explode(separator, s) end
function string.Implode(separator, parts) return table.concat(parts, separator) end
function string.Replace(s, find, replace)
	if find == "" then return s end
	return (s:gsub(find:PatternSafe(), (replace:gsub("%%", "%%%%"))))
end
function string.Left(s, count) return s:sub(1, count) end
function string.Right(s, count) return s:sub(-count) end
function string.GetChar(s, at) return s:sub(at, at) end
function string.SetChar(s, at, letter) return s:sub(1, at - 1) .. letter .. s:sub(at + 1) end
function string.StartsWith(s, start) return s:sub(1, #start) == start end
string.StartWith = string.StartsWith
function string.EndsWith(s, ending) return ending == "" or s:sub(-#ending) == ending end
function string.Trim(s, letter)
	letter = letter and letter:PatternSafe() or "%s"
	return s:match("^" .. letter .. "*(.-)" .. letter .. "*$") or s
end
function string.TrimLeft(s, letter) return s:match("^" .. (letter and letter:PatternSafe() or "%s") .. "*(.+)$") or "" end
function string.TrimRight(s, letter) return s:match("^(.-)" .. (letter and letter:PatternSafe() or "%s") .. "*$") or s end
function string.GetExtensionFromFilename(path) return path:match("%.([^%./\\]+)$") end
function string.StripExtension(path) return path:match("^(.+)%.[^%./\\]*$") or path end
function string.GetPathFromFilename(path) return path:match("^(.*[/\\])[^/\\]*$") or "" end
function string.GetFileFromFilename(path) return path:match("([^/\\]*)$") end
function string.Comma(number, separator)
	local sign, digits, rest = tostring(number):match("^(-?)(%d+)(.*)$")
	if not digits then return tostring(number) end
	separator = separator or ","
	return sign .. digits:reverse():gsub("(%d%d%d)", "%1" .. separator:reverse():gsub("%%", "%%%%")):reverse():gsub("^" .. separator:PatternSafe(), "") .. rest
end
function string.NiceSize(bytes)
	bytes = tonumber(bytes)
	if bytes <= 0 then return "0" end
	if bytes < 1000 then return bytes .. " Bytes" end
	if bytes < 1e6 then return math.Round(bytes / 1e3, 2) .. " KB" end
	if bytes < 1e9 then return math.Round(bytes / 1e6, 2) .. " MB" end
	return math.Round(bytes / 1e9, 2) .. " GB"
end
local TIMES = { { 60, 1, "second" }, { 3600, 60, "minute" }, { 86400, 3600, "hour" }, { 604800, 86400, "day" }, { 31536000, 604800, "week" } }
function string.NiceTime(seconds)
	if seconds == nil then return "a few seconds" end
	local _, size, unit = 0, 31536000, "year"
	for _, time in ipairs(TIMES) do
		if seconds < time[1] then size, unit = time[2], time[3] break end
	end
	local count = floor(seconds / size)
	return count .. " " .. unit .. (count == 1 and "" or "s")
end
function string.FormattedTime(seconds, text)
	seconds = seconds or 0
	local time = { h = floor(seconds / 3600), m = floor(seconds / 60) % 60, s = floor(seconds % 60), ms = (seconds - floor(seconds)) * 100 }
	if text then return text:format(time.h * 60 + time.m, time.s, time.ms) end
	return time
end
function string.ToMinutesSeconds(seconds) return string.FormattedTime(seconds, "%02i:%02i") end
function string.ToMinutesSecondsMilliseconds(seconds) return string.FormattedTime(seconds, "%02i:%02i:%02i") end
local JS_LETTERS = {
	["\\"] = "\\\\", ["\0"] = "\\x00", ["\b"] = "\\b", ["\t"] = "\\t", ["\n"] = "\\n", ["\v"] = "\\v", ["\f"] = "\\f", ["\r"] = "\\r",
	['"'] = '\\"', ["'"] = "\\'", ["\96"] = "\\\96", ["$"] = "\\$", ["{"] = "\\{", ["}"] = "\\}"
}
function string.JavascriptSafe(s)
	s = s:gsub(".", JS_LETTERS)
	return (s:gsub("\226\128\168", "\\\226\128\168"):gsub("\226\128\169", "\\\226\128\169"))
end
function string.FromColor(color) return ("%i %i %i %i"):format(color.r, color.g, color.b, color.a) end
function string.ToColor(s)
	local r, g, b, a = s:match("(%d+) (%d+) (%d+) (%d+)")
	return Color(r, g, b, a)
end
Format = string.format

-- ("text").name and ("text")[1]
local string_meta = debug.getmetatable("")
string_meta.__index = function(s, key)
	local value = string[key]
	if value ~= nil then return value end
	local at = tonumber(key)
	if at then return s:sub(at, at) end
end

--- table

function table.IsEmpty(t) return next(t) == nil end
function table.Empty(t) for key in pairs(t) do t[key] = nil end end
function table.Count(t)
	local count = 0
	for _ in pairs(t) do count = count + 1 end
	return count
end
function table.GetKeys(t)
	local keys = {}
	for key in pairs(t) do keys[#keys + 1] = key end
	return keys
end
function table.HasValue(t, value)
	for _, v in pairs(t) do if v == value then return true end end
	return false
end
function table.KeyFromValue(t, value) for key, v in pairs(t) do if v == value then return key end end end
function table.KeysFromValue(t, value)
	local keys = {}
	for key, v in pairs(t) do if v == value then keys[#keys + 1] = key end end
	return keys
end
function table.Add(to, from)
	if not istable(from) then return to end
	if not istable(to) then to = {} end
	for _, value in pairs(from) do to[#to + 1] = value end
	return to
end
function table.ForceInsert(t, value)
	t = t or {}
	t[#t + 1] = value
	return t
end
function table.Merge(to, from, over)
	for key, value in pairs(from) do
		if not over and istable(value) and istable(to[key]) then table.Merge(to[key], value) else to[key] = value end
	end
	return to
end
function table.Inherit(t, base)
	for key, value in pairs(base) do
		if t[key] == nil then t[key] = value elseif key ~= "BaseClass" and istable(t[key]) and istable(value) then table.Inherit(t[key], value) end
	end
	t.BaseClass = base
	return t
end
function table.Copy(t, done)
	if t == nil then return nil end
	local copy = {}
	done = done or {}
	done[t] = copy
	for key, value in pairs(t) do
		if istable(value) then copy[key] = done[value] or table.Copy(value, done)
		elseif isvector(value) then copy[key] = Vector(value)
		elseif isangle(value) then copy[key] = Angle(value)
		else copy[key] = value end
	end
	return setmetatable(copy, debug.getmetatable(t))
end
function table.CopyFromTo(from, to)
	table.Empty(to)
	table.Merge(to, from)
end
function table.ClearKeys(t, save_keys)
	local list = {}
	for key, value in pairs(t) do
		if save_keys then value.__key = key end
		list[#list + 1] = value
	end
	return list
end
function table.IsSequential(t)
	local i = 1
	for _ in pairs(t) do
		if t[i] == nil then return false end
		i = i + 1
	end
	return true
end
function table.Random(t)
	local wanted, i = random(1, table.Count(t)), 1
	for key, value in pairs(t) do
		if i == wanted then return value, key end
		i = i + 1
	end
end
function table.Shuffle(t)
	for i = #t, 2, -1 do
		local other = random(i)
		t[i], t[other] = t[other], t[i]
	end
end
function table.Reverse(t)
	local reversed, count = {}, #t
	for i = 1, count do reversed[i] = t[count - i + 1] end
	return reversed
end
function table.RemoveByValue(t, value)
	for i, v in ipairs(t) do
		if v == value then
			table.remove(t, i)
			return i
		end
	end
	return false
end
function table.SortByKey(t, descending)
	local keys = table.GetKeys(t)
	table.sort(keys, function(a, b)
		if descending then return t[a] < t[b] end
		return t[a] > t[b]
	end)
	return keys
end
function table.SortByMember(t, member, ascending)
	table.sort(t, function(a, b)
		a, b = a[member], b[member]
		if a == nil or b == nil then return a ~= nil end
		if ascending then return a < b end
		return a > b
	end)
end
function table.SortDesc(t) return table.sort(t, function(a, b) return a > b end) end
function table.GetWinningKey(t)
	local winner, highest = nil, -math.huge
	for key, value in pairs(t) do if value > highest then winner, highest = key, value end end
	return winner
end
function table.LowerKeyNames(t)
	local lower = {}
	for key, value in pairs(t) do
		if istable(value) then value = table.LowerKeyNames(value) end
		lower[isstring(key) and key:lower() or key] = value
	end
	return lower
end
function table.CollapseKeyValue(t)
	local result = {}
	for _, item in pairs(t) do
		result[item.Key] = istable(item.Value) and table.CollapseKeyValue(item.Value) or item.Value
	end
	return result
end
function table.Flip(t)
	local flipped = {}
	for key, value in pairs(t) do flipped[value] = key end
	return flipped
end
function table.ForEach(t, fn) for key, value in pairs(t) do fn(key, value) end end

local function quote(value) return isstring(value) and ("%q"):format(value) or tostring(value) end
function table.ToString(t, name, nice)
	local line, tab = nice and "\n" or "", nice and "\t" or ""
	local function write(value, depth, parents)
		if not istable(value) or parents[value] then return quote(value) end
		parents[value] = true
		local parts, is_list = {}, table.IsSequential(value)
		for key, v in pairs(value) do
			local text = is_list and "" or "[" .. quote(key) .. "]" .. (nice and " = " or "=")
			parts[#parts + 1] = tab:rep(depth + 1) .. text .. write(v, depth + 1, parents)
		end
		parents[value] = nil
		return "{" .. line .. table.concat(parts, "," .. line) .. line .. tab:rep(depth) .. "}"
	end
	return (name and name .. (nice and " = " or "=") or "") .. write(t, 0, {})
end

--- Keys of the same kind by their size, others by their text
local function is_before(a, b)
	if type(a) == type(b) and (isnumber(a) or isstring(a)) then return a < b end
	return tostring(a) < tostring(b)
end
local function iterate(t, keys)
	local i = 0
	return function()
		i = i + 1
		if keys[i] ~= nil then return keys[i], t[keys[i]] end
	end
end
function SortedPairs(t, descending)
	local keys = table.GetKeys(t)
	table.sort(keys, function(a, b) if descending then a, b = b, a end return is_before(a, b) end)
	return iterate(t, keys)
end
function SortedPairsByValue(t, descending)
	local keys = table.GetKeys(t)
	table.sort(keys, function(a, b) if descending then a, b = b, a end return is_before(t[a], t[b]) end)
	return iterate(t, keys)
end
function SortedPairsByMemberValue(t, member, descending)
	local keys = table.GetKeys(t)
	table.sort(keys, function(a, b) if descending then a, b = b, a end return is_before(t[a][member], t[b][member]) end)
	return iterate(t, keys)
end
function RandomPairs(t)
	local keys = table.GetKeys(t)
	table.Shuffle(keys)
	return iterate(t, keys)
end

--- math

math.tau = 2 * math.pi
math.Min, math.Max = min, max
function math.Clamp(value, low, high) return min(max(value, low), high) end
function math.Round(value, digits)
	local by = 10 ^ (digits or 0)
	return floor(value * by + 0.5) / by
end
function math.Truncate(value, digits)
	local by = 10 ^ (digits or 0)
	return (value < 0 and ceil or floor)(value * by) / by
end
function math.Sign(value) return value > 0 and 1 or value < 0 and -1 or 0 end
function math.SnapTo(value, step) return floor(value / step + 0.5) * step end
function math.Rand(low, high) return low + (high - low) * random() end
function math.Remap(value, low, high, to_low, to_high) return to_low + (value - low) / (high - low) * (to_high - to_low) end
function math.TimeFraction(start, finish, now) return (now - start) / (finish - start) end
function math.DistanceSqr(x1, y1, x2, y2) return (x2 - x1) ^ 2 + (y2 - y1) ^ 2 end
function math.Distance(x1, y1, x2, y2) return math.DistanceSqr(x1, y1, x2, y2) ^ 0.5 end
math.Dist = math.Distance
function math.NormalizeAngle(angle) return (angle + 180) % 360 - 180 end
function math.AngleDifference(a, b)
	local difference = math.NormalizeAngle(a - b)
	return difference < 180 and difference or difference - 360
end
function math.Approach(value, target, step)
	step = abs(step)
	if value < target then return min(value + step, target) end
	if value > target then return max(value - step, target) end
	return target
end
function math.ApproachAngle(value, target, step) return math.Approach(value, value + math.AngleDifference(target, value), step) end
function math.BinToInt(bits) return tonumber(bits, 2) end
function math.IntToBin(value)
	local bits = ""
	value = floor(tonumber(value))
	repeat
		bits, value = value % 2 .. bits, floor(value / 2)
	until value <= 0
	return bits
end
function math.Factorial(value)
	if value < 0 then return nil end
	local result = 1
	for i = 2, value do result = result * i end
	return result
end
function math.cot(angle) return 1 / math.tan(angle) end
function math.EaseInOut(t, ease_in, ease_out)
	ease_in, ease_out = ease_in or 0, ease_out or 1
	local sum = ease_in + ease_out
	if t == 0 or t == 1 or sum == 0 then return t end
	if sum > 1 then ease_in, ease_out = ease_in / sum, ease_out / sum end
	local speed = 1 / (2 - ease_in - ease_out)
	if t < ease_in then return speed / ease_in * t * t end
	if t < 1 - ease_out then return speed * (2 * t - ease_in) end
	t = 1 - t
	return 1 - speed / ease_out * t * t
end

local function knot(i, step) return (i - 3) * step end
function math.calcBSplineN(i, k, t, step)
	if k == 1 then return knot(i, step) <= t and t < knot(i + 1, step) and 1 or 0 end
	local left, right = knot(i + k - 1, step) - knot(i, step), knot(i + k, step) - knot(i + 1, step)
	local sum = 0
	if left ~= 0 then sum = (t - knot(i, step)) * math.calcBSplineN(i, k - 1, t, step) / left end
	if right ~= 0 then sum = sum + (knot(i + k, step) - t) * math.calcBSplineN(i + 1, k - 1, t, step) / right end
	return sum
end
function math.BSplinePoint(t, points, t_max)
	local point, step = Vector(), t_max / (#points - 3)
	for i, other in pairs(points) do point:Add(other * math.calcBSplineN(i, 4, t + step, step)) end
	return point
end

--- math.ease: the usual curves of easings.net
local ease = {}
math.ease = ease
local pi = math.pi
local function bounce(t)
	if t < 1 / 2.75 then return 7.5625 * t * t end
	if t < 2 / 2.75 then t = t - 1.5 / 2.75 return 7.5625 * t * t + 0.75 end
	if t < 2.5 / 2.75 then t = t - 2.25 / 2.75 return 7.5625 * t * t + 0.9375 end
	t = t - 2.625 / 2.75
	return 7.5625 * t * t + 0.984375
end
local CURVES = {
	Sine = function(t) return 1 - math.cos(t * pi / 2) end,
	Quad = function(t) return t ^ 2 end,
	Cubic = function(t) return t ^ 3 end,
	Quart = function(t) return t ^ 4 end,
	Quint = function(t) return t ^ 5 end,
	Expo = function(t) return t == 0 and 0 or t == 1 and 1 or 2 ^ (10 * t - 10) end,
	Circ = function(t) return 1 - (1 - t * t) ^ 0.5 end,
	Back = function(t) return 2.70158 * t ^ 3 - 1.70158 * t ^ 2 end,
	Bounce = function(t) return 1 - bounce(1 - t) end,
	Elastic = function(t) return (t == 0 or t == 1) and t or -2 ^ (10 * t - 10) * math.sin((t * 10 - 10.75) * 2 * pi / 3) end
}
for name, curve in pairs(CURVES) do
	ease["In" .. name] = curve
	ease["Out" .. name] = function(t) return 1 - curve(1 - t) end
	ease["InOut" .. name] = function(t)
		if t < 0.5 then return curve(2 * t) / 2 end
		return 1 - curve(2 - 2 * t) / 2
	end
end
-- These two have other numbers in the middle than twice the half of them
function ease.InOutBack(t)
	local by = 1.70158 * 1.525
	if t < 0.5 then return (2 * t) ^ 2 * ((by + 1) * 2 * t - by) / 2 end
	return ((2 * t - 2) ^ 2 * ((by + 1) * (2 * t - 2) + by) + 2) / 2
end
function ease.InOutElastic(t)
	if t == 0 or t == 1 then return t end
	local wave = math.sin((20 * t - 11.125) * 2 * pi / 4.5)
	if t < 0.5 then return -(2 ^ (20 * t - 10) * wave) / 2 end
	return 2 ^ (10 - 20 * t) * wave / 2 + 1
end

--- utf8, as in Lua 5.3 and with force()

utf8 = { charpattern = "[%z\1-\127\194-\244][\128-\191]*" }

--- The letter that starts at this byte: its code and its size, nil if there is none
local function decode(s, at)
	local first = s:byte(at)
	if not first then return nil end
	if first < 0x80 then return first, 1 end
	local size = first >= 0xC2 and first < 0xE0 and 2 or first >= 0xE0 and first < 0xF0 and 3 or first >= 0xF0 and first < 0xF5 and 4
	if not size then return nil end
	local code = first % 2 ^ (7 - size)
	for i = at + 1, at + size - 1 do
		local byte = s:byte(i)
		if not byte or byte < 0x80 or byte > 0xBF then return nil end
		code = code * 64 + byte % 64
	end
	if size == 3 and (code < 0x800 or code >= 0xD800 and code < 0xE000) or size == 4 and (code < 0x10000 or code > 0x10FFFF) then return nil end
	return code, size
end
local function place(s, at) return at < 0 and max(#s + at + 1, 0) or at end

function utf8.char(...)
	local letters = {}
	for i = 1, select("#", ...) do
		local code = select(i, ...)
		if code < 0 or code > 0x10FFFF then error("bad argument #" .. i .. " to 'char' (out of range)", 2) end
		if code < 0x80 then letters[i] = string.char(code)
		elseif code < 0x800 then letters[i] = string.char(0xC0 + floor(code / 64), 0x80 + code % 64)
		elseif code < 0x10000 then letters[i] = string.char(0xE0 + floor(code / 4096), 0x80 + floor(code / 64) % 64, 0x80 + code % 64)
		else letters[i] = string.char(0xF0 + floor(code / 262144), 0x80 + floor(code / 4096) % 64, 0x80 + floor(code / 64) % 64, 0x80 + code % 64) end
	end
	return table.concat(letters)
end
function utf8.codepoint(s, from, to)
	from = place(s, from or 1)
	to = place(s, to or from)
	local codes = {}
	while from <= to do
		local code, size = decode(s, from)
		if not code then error("invalid UTF-8 code", 2) end
		codes[#codes + 1] = code
		from = from + size
	end
	return unpack(codes)
end
function utf8.codes(s)
	local at = 1
	return function()
		if at > #s then return end
		local code, size = decode(s, at)
		if not code then error("invalid UTF-8 code", 2) end
		at = at + size
		return at - size, code
	end
end
function utf8.len(s, from, to)
	from, to = place(s, from or 1), place(s, to or -1)
	local count = 0
	while from <= to do
		local code, size = decode(s, from)
		if not code then return false, from end
		count, from = count + 1, from + size
	end
	return count
end
function utf8.offset(s, n, from)
	local function is_inside(at) local byte = s:byte(at) return byte and byte >= 0x80 and byte <= 0xBF end
	local at = place(s, from or (n >= 0 and 1 or #s + 1))
	if n == 0 then
		while at > 1 and is_inside(at) do at = at - 1 end
		return at
	end
	if is_inside(at) then error("initial position is a continuation byte", 2) end
	while n < 0 and at > 1 do
		repeat at = at - 1 until at <= 1 or not is_inside(at)
		n = n + 1
	end
	if n > 0 then
		n = n - 1
		while n > 0 and at <= #s do
			repeat at = at + 1 until not is_inside(at)
			n = n - 1
		end
	end
	if n == 0 then return at end
end
function utf8.force(s)
	local letters, at = {}, 1
	while at <= #s do
		local code, size = decode(s, at)
		letters[#letters + 1] = code and s:sub(at, at + size - 1) or "\239\191\189"
		at = at + (size or 1)
	end
	return table.concat(letters)
end
function utf8.sub(s, from, to)
	local letters = {}
	for letter in utf8.force(s):gmatch(utf8.charpattern) do letters[#letters + 1] = letter end
	from, to = from or 1, to or -1
	if from < 0 then from = max(#letters + from + 1, 1) end
	if to < 0 then to = #letters + to + 1 end
	return table.concat(letters, "", max(from, 1), min(to, #letters))
end
function utf8.GetChar(s, at) return utf8.sub(s, at, at) end

--- Others

function tobool(value) return not (value == nil or value == false or value == 0 or value == "0" or value == "false") end
function IsValid(object)
	if not object then return false end
	local is_valid = object.IsValid
	return is_valid and is_valid(object) or false
end
function AccessorFunc(t, field, name)
	t["Get" .. name] = function(self) return self[field] end
	t["Set" .. name] = function(self, value) self[field] = value end
end
function PrintTable(t, indent, done)
	indent, done = indent or 0, done or {}
	done[t] = true
	for key, value in SortedPairs(t) do
		local start = ("\t"):rep(indent) .. tostring(key)
		if istable(value) and not done[value] then
			MsgN(start, ":")
			PrintTable(value, indent + 1, done)
		else
			MsgN(start, "\t=\t", tostring(value))
		end
	end
end
`;
