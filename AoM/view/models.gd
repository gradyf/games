extends RefCounted
## Placeholder art: each type is a few coloured shapes merged into one mesh, drawn in one call.

const TEAM: Array[Color] = [Color("3b7dd8"), Color("d1453b")]
const SKIN := Color("d9a37a")
const STONE := Color("d8cfb8")
const MARBLE := Color("efe8d6")
const WOOD := Color("7a5534")
const ROOF := Color("b5623c")
const IRON := Color("b9c0c8")
const GOLD := Color("e2b93b")

static var _cache := {}
static var _material: StandardMaterial3D


static func material() -> StandardMaterial3D:
	if _material == null:
		_material = StandardMaterial3D.new()
		_material.vertex_color_use_as_albedo = true
		_material.vertex_color_is_srgb = true
		_material.roughness = 0.9
	return _material


static func of(type: String, player := -1) -> Mesh:
	var key := "%s%d" % [type, player]
	if not _cache.has(key):
		_cache[key] = _merge(_parts(type, TEAM[player] if player >= 0 else Color.WHITE))
	return _cache[key]


static func _box(at: Vector3, size: Vector3, color: Color, turn := Vector3.ZERO) -> Array:
	var m := BoxMesh.new()
	m.size = size
	return [m, at, color, turn]


static func _tube(at: Vector3, bottom: float, top: float, height: float, color: Color, turn := Vector3.ZERO) -> Array:
	var m := CylinderMesh.new()
	m.bottom_radius = bottom
	m.top_radius = top
	m.height = height
	m.radial_segments = 8
	m.rings = 0
	return [m, at, color, turn]


static func _ball(at: Vector3, radius: float, color: Color) -> Array:
	var m := SphereMesh.new()
	m.radius = radius
	m.height = radius * 2.0
	m.radial_segments = 8
	m.rings = 4
	return [m, at, color, Vector3.ZERO]


static func _roof(at: Vector3, size: Vector3, color: Color) -> Array:
	var m := PrismMesh.new()
	m.size = size
	return [m, at, color, Vector3.ZERO]


## Models face +Z. Buildings and Resource Nodes are centred on their footprint.
static func _parts(type: String, team: Color) -> Array:
	match type:
		"villager":
			return [_tube(Vector3(0, 0.38, 0), 0.24, 0.15, 0.6, team), _ball(Vector3(0, 0.82, 0), 0.15, SKIN),
				_tube(Vector3(0.24, 0.5, 0.1), 0.03, 0.03, 0.7, WOOD, Vector3(0.4, 0, 0)), _box(Vector3(0.24, 0.82, 0.22), Vector3(0.08, 0.1, 0.24), IRON)]
		"spearman":
			return [_tube(Vector3(0, 0.42, 0), 0.24, 0.2, 0.7, team), _ball(Vector3(0, 0.92, 0), 0.16, SKIN),
				_tube(Vector3(0, 1.04, 0), 0.18, 0.05, 0.2, GOLD), _box(Vector3(0, 1.16, 0), Vector3(0.05, 0.14, 0.34), team),
				_tube(Vector3(0.28, 0.75, 0.1), 0.025, 0.025, 1.6, WOOD, Vector3(0.12, 0, 0)), _tube(Vector3(0.28, 1.6, 0.2), 0.06, 0.0, 0.2, IRON, Vector3(0.12, 0, 0)),
				_tube(Vector3(-0.22, 0.55, 0.16), 0.24, 0.24, 0.06, GOLD, Vector3(PI / 2, 0, 0))]
		"archer":
			return [_tube(Vector3(0, 0.4, 0), 0.22, 0.16, 0.65, team), _ball(Vector3(0, 0.86, 0), 0.15, SKIN),
				_tube(Vector3(0, 0.98, -0.03), 0.17, 0.02, 0.22, WOOD),
				_box(Vector3(0.24, 0.85, 0.12), Vector3(0.05, 0.45, 0.05), WOOD, Vector3(-0.4, 0, 0)), _box(Vector3(0.24, 0.47, 0.12), Vector3(0.05, 0.45, 0.05), WOOD, Vector3(0.4, 0, 0)),
				_tube(Vector3(-0.08, 0.6, -0.2), 0.07, 0.07, 0.45, ROOF, Vector3(0, 0, 0.3))]
		"cavalry":
			var horse := Color("8a5a3c")
			var out := [_box(Vector3(0, 0.62, 0), Vector3(0.32, 0.36, 0.95), horse), _box(Vector3(0, 0.92, 0.5), Vector3(0.18, 0.5, 0.22), horse, Vector3(0.4, 0, 0)),
				_box(Vector3(0, 1.12, 0.68), Vector3(0.16, 0.18, 0.36), horse), _box(Vector3(0, 0.82, 0), Vector3(0.38, 0.06, 0.45), team),
				_tube(Vector3(0, 1.08, -0.02), 0.2, 0.15, 0.55, team), _ball(Vector3(0, 1.48, -0.02), 0.15, SKIN), _tube(Vector3(0, 1.6, -0.02), 0.17, 0.04, 0.18, IRON),
				_tube(Vector3(0.26, 1.2, 0.25), 0.025, 0.025, 1.5, WOOD, Vector3(1.1, 0, 0))]
			for x: float in [-0.12, 0.12]:
				for z: float in [-0.36, 0.36]:
					out.append(_box(Vector3(x, 0.22, z), Vector3(0.09, 0.46, 0.09), horse.darkened(0.25)))
			return out
		"town_center":
			var out := [_box(Vector3(0, 0.15, 0), Vector3(3.9, 0.3, 3.9), STONE), _box(Vector3(0, 0.4, 0), Vector3(3.4, 0.2, 3.4), MARBLE),
				_box(Vector3(0, 1.3, 0), Vector3(2.0, 1.7, 2.0), STONE.darkened(0.15)), _box(Vector3(0, 2.25, 0), Vector3(3.4, 0.25, 3.4), MARBLE),
				_roof(Vector3(0, 2.8, 0), Vector3(3.6, 0.9, 3.6), ROOF), _box(Vector3(0, 1.1, 1.02), Vector3(0.7, 1.2, 0.05), WOOD.darkened(0.3)),
				_tube(Vector3(0, 3.7, 0), 0.04, 0.04, 1.2, WOOD), _box(Vector3(0.4, 4.0, 0), Vector3(0.8, 0.5, 0.05), team),
				_box(Vector3(-1.2, 1.7, 1.56), Vector3(0.5, 0.9, 0.04), team), _box(Vector3(1.2, 1.7, 1.56), Vector3(0.5, 0.9, 0.04), team)]
			for i in 4:
				for j in 4:
					if i in [0, 3] or j in [0, 3]:
						out.append(_tube(Vector3(-1.5 + i, 1.3, -1.5 + j), 0.15, 0.12, 1.7, MARBLE))
			return out
		"house":
			return [_box(Vector3(0, 0.5, 0), Vector3(1.6, 1.0, 1.4), STONE), _roof(Vector3(0, 1.3, 0), Vector3(1.9, 0.6, 1.7), ROOF),
				_box(Vector3(0, 0.35, 0.71), Vector3(0.4, 0.7, 0.04), WOOD), _box(Vector3(0, 0.88, 0.72), Vector3(1.6, 0.12, 0.04), team)]
		"storehouse":
			return [_box(Vector3(0, 0.06, 0), Vector3(1.9, 0.12, 1.9), WOOD), _box(Vector3(0, 1.2, 0), Vector3(1.9, 0.12, 1.9), team),
				_tube(Vector3(-0.8, 0.6, -0.8), 0.07, 0.07, 1.2, WOOD), _tube(Vector3(0.8, 0.6, -0.8), 0.07, 0.07, 1.2, WOOD),
				_tube(Vector3(-0.8, 0.6, 0.8), 0.07, 0.07, 1.2, WOOD), _tube(Vector3(0.8, 0.6, 0.8), 0.07, 0.07, 1.2, WOOD),
				_box(Vector3(-0.35, 0.36, 0), Vector3(0.5, 0.5, 0.6), WOOD.lightened(0.2)), _tube(Vector3(0.4, 0.42, 0.2), 0.25, 0.2, 0.6, ROOF)]
		"farm":
			var out := [_box(Vector3(0, 0.02, 0), Vector3(2.9, 0.04, 2.9), Color("6b4a2c"))]
			for i in 6:
				out.append(_box(Vector3(-1.2 + i * 0.48, 0.12, 0), Vector3(0.18, 0.22, 2.6), Color("c9b03f")))
			for x: float in [-1.42, 1.42]:
				out.append(_box(Vector3(x, 0.25, 1.42), Vector3(0.1, 0.5, 0.1), team))
				out.append(_box(Vector3(x, 0.25, -1.42), Vector3(0.1, 0.5, 0.1), team))
			return out
		"barracks":
			return [_box(Vector3(0, 0.1, 0), Vector3(2.9, 0.2, 2.9), STONE), _box(Vector3(0, 0.8, -0.6), Vector3(2.7, 1.3, 1.5), STONE.darkened(0.1)),
				_roof(Vector3(0, 1.75, -0.6), Vector3(3.0, 0.7, 1.8), ROOF), _box(Vector3(0, 0.6, 0.17), Vector3(0.7, 1.0, 0.04), WOOD.darkened(0.3)),
				_box(Vector3(-0.85, 1.0, 0.18), Vector3(0.45, 0.8, 0.05), team), _box(Vector3(0.85, 1.0, 0.18), Vector3(0.45, 0.8, 0.05), team),
				_box(Vector3(-1.35, 0.4, 0.8), Vector3(0.12, 0.5, 1.2), WOOD), _box(Vector3(1.35, 0.4, 0.8), Vector3(0.12, 0.5, 1.2), WOOD),
				_tube(Vector3(0.5, 0.6, 0.9), 0.05, 0.05, 0.9, WOOD), _tube(Vector3(0.5, 0.85, 0.95), 0.25, 0.25, 0.06, team, Vector3(PI / 2, 0, 0))]
		"tree":
			return [_tube(Vector3(0, 0.3, 0), 0.12, 0.09, 0.6, WOOD), _tube(Vector3(0, 1.0, 0), 0.55, 0.12, 1.0, Color("3f6e3a")),
				_tube(Vector3(0, 1.55, 0), 0.4, 0.0, 0.8, Color("4f8246"))]
		"berries":
			return [_ball(Vector3(0, 0.25, 0), 0.42, Color("44753a")), _ball(Vector3(0.2, 0.5, 0.2), 0.09, Color("c7304f")), _ball(Vector3(-0.2, 0.45, 0.25), 0.09, Color("c7304f")),
				_ball(Vector3(0.05, 0.62, -0.05), 0.09, Color("c7304f")), _ball(Vector3(-0.28, 0.45, -0.15), 0.09, Color("c7304f")), _ball(Vector3(0.3, 0.4, -0.15), 0.09, Color("c7304f"))]
		"gold_mine":
			var rock := Color("8b8680")
			return [_ball(Vector3(-0.3, 0.3, -0.2), 0.65, rock), _ball(Vector3(0.4, 0.2, 0.25), 0.55, rock.darkened(0.1)), _ball(Vector3(0.3, 0.45, -0.4), 0.45, rock.lightened(0.08)),
				_box(Vector3(-0.3, 0.85, 0.05), Vector3(0.35, 0.3, 0.35), GOLD, Vector3(0.4, 0.5, 0)), _box(Vector3(0.45, 0.7, 0.35), Vector3(0.3, 0.3, 0.3), GOLD, Vector3(0.2, 0.9, 0.5)),
				_box(Vector3(-0.5, 0.45, 0.5), Vector3(0.28, 0.28, 0.28), GOLD, Vector3(0.7, 0.2, 0.3))]
	return [_box(Vector3(0, 0.5, 0), Vector3.ONE, Color.MAGENTA)]


static func _merge(parts: Array) -> ArrayMesh:
	var verts := PackedVector3Array()
	var normals := PackedVector3Array()
	var colors := PackedColorArray()
	var indices := PackedInt32Array()
	for p: Array in parts:
		var arrays: Array = p[0].get_mesh_arrays()
		var turn := Basis.from_euler(p[3])
		var base := verts.size()
		for i in arrays[Mesh.ARRAY_VERTEX].size():
			verts.append(turn * arrays[Mesh.ARRAY_VERTEX][i] + p[1])
			normals.append(turn * arrays[Mesh.ARRAY_NORMAL][i])
			colors.append(p[2])
		for i: int in arrays[Mesh.ARRAY_INDEX]:
			indices.append(base + i)
	var out := []
	out.resize(Mesh.ARRAY_MAX)
	out[Mesh.ARRAY_VERTEX] = verts
	out[Mesh.ARRAY_NORMAL] = normals
	out[Mesh.ARRAY_COLOR] = colors
	out[Mesh.ARRAY_INDEX] = indices
	var mesh := ArrayMesh.new()
	mesh.add_surface_from_arrays(Mesh.PRIMITIVE_TRIANGLES, out)
	mesh.surface_set_material(0, material())
	return mesh
