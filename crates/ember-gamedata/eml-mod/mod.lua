-- EmberTracker export. Read-only: needs only the `export` capability and never patches game files.
--
-- Exports what lives in content data that `kfc-parser unpack` doesn't extract: the English text
-- table (text ID -> text), the item and map marker icons and the map's height maps. Resources
-- themselves are unpacked with kfc-parser.
--
-- Output: <export dir>/translations-en.json
--         <export dir>/icons/<item objectId>.png   about 64 px
--         <export dir>/icons/<texture guid>.png    map marker icons, 32 to 128 px
--         <export dir>/map/height.bin              the map's height map, raw R16
--         <export dir>/map/detail/<x>-<y>.bc4      its detail height tiles, raw BC4

if not loader.features.export then
	print("[embertracker] export capability is off; run with `emm.exe run -g <game> --export`")
	return
end

local ESCAPES = { ['"'] = '\\"', ["\\"] = "\\\\", ["\n"] = "\\n", ["\r"] = "\\r", ["\t"] = "\\t" }

local function json_string(s)
	local escaped = s:gsub('[%c"\\]', function(c)
		return ESCAPES[c] or string.format("\\u%04x", c:byte())
	end)
	return '"' .. escaped .. '"'
end

local localization = game.assets.get_resources_by_type("keen::LocaTagCollectionResource")[1].data
local content_hash = localization.keenglishData.hash
for _, language in ipairs(localization.languages) do
	if language.language == "En_Us" then
		content_hash = language.data.hash
		break
	end
end
local guid = game.guid.from_content_hash(content_hash)
local data = game.assets.get_content(guid):read_data():read_resource("keen::LocaTagCollectionResourceData")

local parts = {}
for _, tag in ipairs(data.tags) do
	parts[#parts + 1] = string.format('"%d":%s', tag.id.value, json_string(tag.text))
end
io.export("translations-en.json", "{\n" .. table.concat(parts, ",\n") .. "\n}\n")

print(string.format("[embertracker] game %s: %d texts exported", tostring(game.version), #parts))

-- An item's icon is the UI texture that shares the item's objectId. The textures are BC7 with a
-- full mip chain; the decoder ignores its mip argument, so the wanted level is cut out by hand.
-- BC7 stores 4x4 blocks of 16 bytes, and the decoder aborts the process on sizes that aren't a
-- multiple of 4, so those few textures are skipped.
local ICON_SIZE = 64
local BLOCK_BYTES = 16
local function level_size(size, level)
	return math.max(1, size // 2 ^ level)
end
local function level_bytes(width, height)
	return math.max(1, math.ceil(width / 4)) * math.max(1, math.ceil(height / 4)) * BLOCK_BYTES
end

local icons, skipped, failures = 0, 0, 0
for _, item in ipairs(game.assets.get_resources_by_type("keen::ItemInfo")) do
	local object_id = item.data.objectId
	local ok, err = pcall(function()
		local texture = game.assets.get_resource(object_id, "keen::UiTextureResource")
		if not texture then return end
		local t = texture.data
		if t.format ~= "BC7_unorm_block" then skipped = skipped + 1 return end
		local level = 0
		while level + 1 < t.levelCount and level_size(t.size.x, level + 1) >= ICON_SIZE do
			level = level + 1
		end
		local width, height = level_size(t.size.x, level), level_size(t.size.y, level)
		if width % 4 ~= 0 or height % 4 ~= 0 then skipped = skipped + 1 return end
		local offset = 0
		for l = 0, level - 1 do
			offset = offset + level_bytes(level_size(t.size.x, l), level_size(t.size.y, l))
		end
		local pixels = game.assets.get_content(t.data.hash):read_data()
		local mip = buffer.create(level_bytes(width, height))
		mip:copy(pixels, offset, level_bytes(width, height))
		pixels:close()
		local icon = image.decode_texture(mip, t.format, width, height)
		mip:close()
		io.export("icons/" .. tostring(object_id) .. ".png", image.encode(icon, "png"))
		icons = icons + 1
	end)
	if not ok then
		failures = failures + 1
		if failures <= 5 then print("[embertracker] icon " .. tostring(object_id) .. ": " .. tostring(err)) end
	end
end
print(string.format("[embertracker] %d icons exported, %d skipped, %d failed", icons, skipped, failures))

-- The in-game map is drawn by a shader from parts of the UiMapResource texture. Its height map
-- (R16, one value per biome map cell, row 0 in the north) is uncompressed, so its bytes are
-- exported as they are. So are its DetailHeight(x,y) tiles: BC4 without mips, the fine relief
-- on top of the height map, with x from the west and y from the south.
local MAP_PARTS = {
	_map_shader_parameters_baseHeight = "map/height.bin",
}
local map_parts, detail_tiles = 0, 0
for _, texture in ipairs(game.assets.get_resources_by_type("keen::UiTextureResource")) do
	local file = MAP_PARTS[texture.data.debugName]
	local x, y = texture.data.debugName:match("^DetailHeight%((%d+),(%d+)%)$")
	if x and texture.data.format == "BC4_unorm_block" then
		file = "map/detail/" .. x .. "-" .. y .. ".bc4"
	end
	if file then
		local ok, err = pcall(function()
			local pixels = game.assets.get_content(texture.data.data.hash):read_data()
			io.export(file, pixels)
			pixels:close()
		end)
		if ok then map_parts = map_parts + 1 else print("[embertracker] map " .. file .. ": " .. tostring(err)) end
	end
end
print(string.format("[embertracker] %d map parts exported", map_parts))

-- Map marker icons: each marker type in the registry names a small uncompressed UI texture. They
-- go next to the item icons, named after the texture's GUID.
local marker_icons, marker_failures, done = 0, 0, {}
local registry = game.assets.get_resources_by_type("keen::MapMarkerRegistryResource")[1].data
for _, marker_type in ipairs(registry.mapMarkers.values) do
	local guid = marker_type.icon.image
	local key = tostring(guid)
	if guid and not done[key] then
		done[key] = true
		local ok, err = pcall(function()
			local texture = game.assets.get_resource(guid, "keen::UiTextureResource")
			if not texture then return end
			local t = texture.data
			local pixels = game.assets.get_content(t.data.hash):read_data()
			local icon = image.decode_texture(pixels, t.format, t.size.x, t.size.y)
			pixels:close()
			io.export("icons/" .. key .. ".png", image.encode(icon, "png"))
			marker_icons = marker_icons + 1
		end)
		if not ok then
			marker_failures = marker_failures + 1
			print("[embertracker] marker icon " .. key .. ": " .. tostring(err))
		end
	end
end
print(string.format("[embertracker] %d map marker icons exported, %d failed", marker_icons, marker_failures))
