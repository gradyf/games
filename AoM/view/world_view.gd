extends Node3D
## Draws the simulation. It reads sim state every frame and never changes it.

const Defs := preload("res://sim/defs.gd")
const Entity := preload("res://sim/entity.gd")
const Models := preload("res://view/models.gd")
const N := Defs.MAP_SIZE

var _sim: RefCounted
var _nodes: Dictionary = {} ## entity id -> MeshInstance3D
var _trees := MultiMeshInstance3D.new()
var _tree_count := -1
var _rings: Array[MeshInstance3D] = []
var _ring_mesh := TorusMesh.new()
var _ring_materials: Array[StandardMaterial3D] = []
var _arrow := BoxMesh.new()
var _arrows: Array[Dictionary] = []
var _lunge: Dictionary = {}
var _ghost := MeshInstance3D.new()
var _ghost_ok := StandardMaterial3D.new()
var _ghost_bad := StandardMaterial3D.new()


func _init() -> void:
	var env := Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = Color("1d2b26")
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = Color("b9cbe6")
	env.ambient_light_energy = 0.45
	var world := WorldEnvironment.new()
	world.environment = env
	add_child(world)
	var sun := DirectionalLight3D.new()
	sun.rotation_degrees = Vector3(-52, -35, 0)
	sun.light_color = Color("fff0d2")
	sun.light_energy = 0.85
	sun.shadow_enabled = true
	sun.directional_shadow_mode = DirectionalLight3D.SHADOW_ORTHOGONAL
	sun.directional_shadow_max_distance = 70.0
	add_child(sun)

	_ring_mesh.inner_radius = 0.44
	_ring_mesh.outer_radius = 0.5
	_ring_mesh.rings = 24
	_ring_mesh.ring_segments = 4
	for c: Color in [Color("f7f3c8"), Color("ff7a66"), Color("ffd24a")]:
		var m := StandardMaterial3D.new()
		m.shading_mode = BaseMaterial3D.SHADING_MODE_UNSHADED
		m.albedo_color = c
		_ring_materials.append(m)
	_arrow.size = Vector3(0.05, 0.05, 0.5)
	for pair: Array in [[_ghost_ok, Color(0.4, 1, 0.5, 0.55)], [_ghost_bad, Color(1, 0.3, 0.25, 0.55)]]:
		pair[0].albedo_color = pair[1]
		pair[0].transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	_ghost.visible = false
	add_child(_ghost)
	add_child(_trees)
	_build_ground()


func _build_ground() -> void:
	var noise := FastNoiseLite.new()
	noise.frequency = 0.09
	var img := Image.create(N * 4, N * 4, false, Image.FORMAT_RGB8)
	for y in N * 4:
		for x in N * 4:
			var v := noise.get_noise_2d(x * 0.25, y * 0.25) * 0.5 + 0.5
			var speck := noise.get_noise_2d(x * 9.0, y * 9.0) * 0.05
			img.set_pixel(x, y, Color("6f8a48").lerp(Color("a39a5c"), smoothstep(0.45, 0.8, v)).lightened(maxf(speck, 0.0)).darkened(maxf(-speck, 0.0)))
	img.generate_mipmaps()
	var mat := StandardMaterial3D.new()
	mat.albedo_texture = ImageTexture.create_from_image(img)
	mat.roughness = 1.0
	var plane := PlaneMesh.new()
	plane.size = Vector2(N, N)
	plane.material = mat
	var ground := MeshInstance3D.new()
	ground.mesh = plane
	ground.position = Vector3(N * 0.5, 0, N * 0.5)
	add_child(ground)


func show_game(sim: RefCounted) -> void:
	_sim = sim
	for m: MeshInstance3D in _nodes.values():
		m.queue_free()
	_nodes.clear()
	for a in _arrows:
		a.mesh.queue_free()
	_arrows.clear()
	_lunge.clear()
	_tree_count = -1


func on_event(e: Dictionary) -> void:
	if e.type != "attack":
		return
	_lunge[e.from] = 0.25
	if e.ranged:
		var m := MeshInstance3D.new()
		m.mesh = _arrow
		add_child(m)
		_arrows.append({"mesh": m, "from": e.from_pos, "to": e.to_pos, "t": 0.0})


func update(alpha: float, delta: float, selection: Array[int], hover: Entity) -> void:
	var seen := {}
	for u: Entity in _sim.units:
		seen[u.id] = true
		var m := _mesh_for(u)
		var at := u.prev_pos.lerp(u.pos, alpha)
		var step := u.pos - u.prev_pos
		var bob := 0.0
		if step.length_squared() > 0.0004:
			_face(m, step, delta)
			bob = absf(sin(Time.get_ticks_msec() * 0.012 + u.id)) * 0.09
		elif u.working or u.foe != 0 or u.order == "attack":
			var t: Entity = _sim.entity(u.target if u.target != 0 else u.foe)
			if t != null:
				_face(m, t.pos - u.pos, delta)
		var lean := 0.0
		if u.working:
			lean = maxf(0.0, sin(Time.get_ticks_msec() * 0.009 + u.id)) * 0.35
		if _lunge.has(u.id):
			lean = _lunge[u.id] * 1.8
		m.rotation.x = lean
		m.position = Vector3(at.x, bob, at.y)
	for b: Entity in _sim.buildings:
		seen[b.id] = true
		var m := _mesh_for(b)
		m.scale.y = 1.0 if b.built else 0.15 + 0.85 * b.progress
	var trees := 0
	for n: Entity in _sim.nodes:
		if n.type == "tree":
			trees += 1
		else:
			seen[n.id] = true
			_mesh_for(n)
	if trees != _tree_count:
		_tree_count = trees
		_plant_trees()
	for id: int in _nodes.keys():
		if not seen.has(id):
			_nodes[id].queue_free()
			_nodes.erase(id)
	for id: int in _lunge.keys():
		_lunge[id] -= delta
		if _lunge[id] <= 0.0:
			_lunge.erase(id)
	_fly_arrows(delta)
	_draw_rings(selection, hover)


func show_ghost(type: String, cell: Vector2i, ok: bool) -> void:
	_ghost.visible = type != ""
	if type == "":
		return
	var size: int = Defs.BUILDINGS[type].size
	_ghost.mesh = Models.of(type, 0)
	_ghost.material_override = _ghost_ok if ok else _ghost_bad
	_ghost.position = Vector3(cell.x + size * 0.5, 0.05, cell.y + size * 0.5)


func _mesh_for(e: Entity) -> MeshInstance3D:
	if not _nodes.has(e.id):
		var m := MeshInstance3D.new()
		m.mesh = Models.of(e.type, e.owner)
		m.position = Vector3(e.pos.x, 0, e.pos.y)
		if e.kind == Entity.Kind.NODE:
			m.rotation.y = e.id * 1.7
		add_child(m)
		_nodes[e.id] = m
	return _nodes[e.id]


func _face(m: MeshInstance3D, dir: Vector2, delta: float) -> void:
	m.rotation.y = lerp_angle(m.rotation.y, atan2(dir.x, dir.y), minf(1.0, delta * 12.0))


func _plant_trees() -> void:
	var mm := MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	mm.mesh = Models.of("tree")
	mm.instance_count = _tree_count
	var i := 0
	for n: Entity in _sim.nodes:
		if n.type == "tree":
			var wobble := fposmod(n.id * 0.618, 1.0)
			var turn := Basis(Vector3.UP, wobble * TAU).scaled(Vector3.ONE * (0.85 + wobble * 0.4))
			mm.set_instance_transform(i, Transform3D(turn, Vector3(n.pos.x, 0, n.pos.y)))
			i += 1
	_trees.multimesh = mm


func _fly_arrows(delta: float) -> void:
	for a in _arrows:
		a.t += delta / 0.3
		var m: MeshInstance3D = a.mesh
		var flat: Vector2 = a.from.lerp(a.to, minf(a.t, 1.0))
		m.position = Vector3(flat.x, 0.8 + sin(minf(a.t, 1.0) * PI) * 1.2, flat.y)
		m.rotation.y = atan2(a.to.x - a.from.x, a.to.y - a.from.y)
		if a.t >= 1.0:
			m.queue_free()
	_arrows = _arrows.filter(func(a: Dictionary) -> bool: return a.t < 1.0)


func _draw_rings(selection: Array[int], hover: Entity) -> void:
	var used := 0
	for id in selection:
		var e: Entity = _sim.entity(id)
		if e != null:
			_ring(used, e, 0)
			used += 1
	if hover != null and not hover.id in selection and hover.alive:
		_ring(used, hover, 2 if hover.owner < 0 else (0 if hover.owner == 0 else 1))
		used += 1
	for i in range(used, _rings.size()):
		_rings[i].visible = false


func _ring(i: int, e: Entity, look: int) -> void:
	if i >= _rings.size():
		var m := MeshInstance3D.new()
		m.mesh = _ring_mesh
		m.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		add_child(m)
		_rings.append(m)
	var r := _rings[i]
	r.visible = true
	r.material_override = _ring_materials[look]
	var wide := 1.0 if e.kind == Entity.Kind.UNIT else e.size * 1.35
	r.scale = Vector3(wide, 1.0, wide)
	var at: Vector3 = _nodes[e.id].position if _nodes.has(e.id) else Vector3(e.pos.x, 0, e.pos.y)
	r.position = Vector3(at.x, 0.06, at.z)
