extends RefCounted
## Builds a map that is the same for both players when turned half a circle.

const Defs := preload("res://sim/defs.gd")
const N := Defs.MAP_SIZE
const BASE := Vector2i(13, 13)


static func generate(sim: RefCounted, map_seed: int) -> void:
	var rng := RandomNumberGenerator.new()
	rng.seed = map_seed
	var used := {}
	# Keep the bases and the straight road between them open, so the map always connects.
	_reserve(used, BASE - Vector2i(5, 5), 14)
	for i in range(BASE.x, N / 2 + 2):
		_reserve(used, Vector2i(i, i), 4)

	for player in 2:
		var tc := _turn(BASE, 4, player)
		sim.add_building("town_center", player, tc)
		for i in Defs.START_VILLAGERS:
			var at := Vector2(BASE) + Vector2(-0.5 + i * 1.1, 5.5)
			sim.add_unit("villager", player, at if player == 0 else Vector2(N, N) - at)

	for i in 6:
		_node(sim, used, "berries", BASE + Vector2i(-5 + i % 2, 0 + i / 2), true)
	_node(sim, used, "gold_mine", BASE + Vector2i(1, -6), true)
	_node(sim, used, "gold_mine", BASE + Vector2i(24, 0))
	_node(sim, used, "gold_mine", Vector2i(16, 50))
	_forest(sim, used, rng, BASE + Vector2i(-3, 13), 36)
	_forest(sim, used, rng, BASE + Vector2i(14, -4), 36)
	for i in 9:
		_forest(sim, used, rng, Vector2i(rng.randi_range(4, N - 5), rng.randi_range(4, N - 5)), rng.randi_range(14, 34))
	for i in 3:
		var at := Vector2i(rng.randi_range(24, N - 8), rng.randi_range(4, 30))
		for j in 4:
			_node(sim, used, "berries", at + Vector2i(j % 2, j / 2))


static func _turn(cell: Vector2i, size: int, player: int) -> Vector2i:
	return cell if player == 0 else Vector2i(N - size, N - size) - cell


static func _reserve(used: Dictionary, from: Vector2i, size: int) -> void:
	for y in size:
		for x in size:
			used[from + Vector2i(x, y)] = true


static func _forest(sim: RefCounted, used: Dictionary, rng: RandomNumberGenerator, center: Vector2i, count: int) -> void:
	var at := center
	for i in count * 2:
		_node(sim, used, "tree", at)
		at += [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN][rng.randi_range(0, 3)]
		if (at - center).length() > 5.0:
			at = center


static func _node(sim: RefCounted, used: Dictionary, type: String, cell: Vector2i, force := false) -> void:
	var size: int = Defs.NODES[type].size
	var spots: Array[Vector2i] = [cell, _turn(cell, size, 1)]
	var room := Vector2i(size, size)
	if Rect2i(spots[0], room).intersects(Rect2i(spots[1], room)):
		return
	for s in spots:
		if not Rect2i(1, 1, N - 2, N - 2).encloses(Rect2i(s, room)):
			return
		for y in size:
			for x in size:
				var c := s + Vector2i(x, y)
				var mirrored := Vector2i(N - 1, N - 1) - c
				if not sim.is_free(c) or (not force and (used.has(c) or used.has(mirrored))):
					return
	for s in spots:
		sim.add_node(type, s)
