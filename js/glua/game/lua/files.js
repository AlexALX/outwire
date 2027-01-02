// js/glua/game/lua/files.js
// Lua for files: the library "file" and the objects that file.Open() returns. What JavaScript does for it is in file_api.js.

export const FILES = String.raw`
local host = ...
local floor = math.floor

file = {}
function file.Find(pattern, place, sorting) return host.find_files(pattern, place, sorting) end
function file.Read(path, place) return host.read_file(path, place == true and "GAME" or place or "DATA") end
function file.Exists(path, place) return host.file_exists(path, place or "DATA") end
function file.IsDir(path, place) return host.is_folder(path, place or "DATA") end
function file.Time(path, place) return host.file_time(path, place or "DATA") end
function file.Size(path, place)
	local text = file.Read(path, place)
	return text and #text or -1
end
function file.CreateDir(path) host.create_folder(path) end
function file.Delete(path) return host.delete_file(path) end

--- The game only writes files with these endings
local WRITABLE = {}
for ending in ("txt dat json xml csv dem vcd gma mdl phy vvd vtx ani vtf vmt png jpg jpeg mp3 wav ogg"):gmatch("%S+") do WRITABLE[ending] = true end
local function can_write(path) return WRITABLE[(path:lower():match("%.(%w+)$"))] or false end
function file.Write(path, text)
	if not can_write(path) then return false end
	host.write_file(path, text, false)
	return true
end
function file.Append(path, text)
	if not can_write(path) then return false end
	host.write_file(path, text, true)
	return true
end
function file.Rename(from, to)
	local text = file.Read(from)
	if not text or file.Exists(to) or not file.Write(to, text) then return false end
	return file.Delete(from)
end
--- Nothing takes long here, but scripts count on an answer that comes later
function file.AsyncRead(path, place, done)
	local text = file.Read(path, place)
	timer.Simple(0, function() done(path, place, text and FSASYNC_OK or FSASYNC_ERR_FILEOPEN, text) end)
	return FSASYNC_OK
end

--- { path, text, at, can_read, can_write, parts }: what is written at the end waits in parts, so that many small ones are fast

local File = host.new_kind("File", TYPE_FILE)
function file.Open(path, mode, place)
	local kind, is_both = mode:sub(1, 1), mode:find("+", 1, true) ~= nil
	local writes = kind ~= "r" or is_both
	if writes and ((place or "DATA") ~= "DATA" or not can_write(path)) then return nil end
	local text = kind ~= "w" and file.Read(path, place) or nil
	if not text then
		if kind == "r" then return nil end
		text = ""
		file.Write(path, text)
	end
	return setmetatable({
		path = path, text = text, parts = {}, size = #text, at = kind == "a" and #text or 0, can_read = kind == "r" or is_both, can_write = writes, appends = kind == "a"
	}, File)
end
local function join(self)
	if #self.parts > 0 then
		self.text = self.text .. table.concat(self.parts)
		self.parts = {}
	end
	return self.text
end
function File:Size() return self.size end
function File:Tell() return self.at end
function File:Seek(at) self.at = math.Clamp(at, 0, self.size) end
function File:Skip(count) self:Seek(self.at + count) return self.at end
function File:EndOfFile() return self.at >= self.size end
function File:Read(count)
	if not self.can_read then return nil end
	local text = join(self):sub(self.at + 1, count and self.at + count or -1)
	self:Skip(#text)
	return text ~= "" and text or nil
end
function File:ReadLine()
	if self:EndOfFile() then return nil end
	return self:Read((join(self):find("\n", self.at + 1, true) or self.size) - self.at)
end
function File:Write(text)
	if not self.can_write then return end
	text = tostring(text)
	if self.appends then self.at = self.size end
	if self.at == self.size then self.parts[#self.parts + 1] = text
	else
		local old = join(self)
		self.text = old:sub(1, self.at) .. text .. old:sub(self.at + #text + 1)
	end
	self.at = self.at + #text
	self.size = math.max(self.size, self.at)
	self.is_changed = true
end
function File:Flush()
	if self.is_changed then file.Write(self.path, join(self)) end
	self.is_changed = false
end
function File:Close() self:Flush() end
function File:__tostring() return "File [" .. self.path .. "]" end

--- Numbers, the lowest byte first

local function read_bytes(self, count)
	local text = self:Read(count)
	return text and #text == count and text or nil
end
local function to_number(text)
	local value = 0
	for i = #text, 1, -1 do value = value * 256 + text:byte(i) end
	return value
end
local function to_bytes(value, count)
	local bytes = {}
	for i = 1, count do
		bytes[i] = string.char(value % 256)
		value = floor(value / 256)
	end
	return table.concat(bytes)
end
local function integer(name, count, is_signed)
	File["Read" .. name] = function(self)
		local text = read_bytes(self, count)
		local value = text and to_number(text)
		return value and is_signed and value >= 2 ^ (count * 8 - 1) and value - 2 ^ (count * 8) or value
	end
	File["Write" .. name] = function(self, value) self:Write(to_bytes(floor(tonumber(value) or 0), count)) end
end
integer("Byte", 1) integer("Short", 2, true) integer("UShort", 2) integer("Long", 4, true) integer("ULong", 4)
function File:ReadBool() local value = self:ReadByte() return value and value ~= 0 or false end
function File:WriteBool(value) self:WriteByte(value and 1 or 0) end
for name, count in pairs { Float = 4, Double = 8 } do
	File["Read" .. name] = function(self)
		local text = read_bytes(self, count)
		return text and host.bytes_to_number(text)
	end
	File["Write" .. name] = function(self, value) self:Write(host.number_to_bytes(tonumber(value) or 0, count)) end
end
function File:ReadUInt64() local text = read_bytes(self, 8) return text and host.bytes_to_uint64(text) end
function File:WriteUInt64(value) self:Write(host.uint64_to_bytes(tostring(value))) end
`;
