extends RefCounted
## The whole game with no graphics, clock or input. Change it only through submit(),
## move time only through advance(), and read events only through drain_events().

const Defs := preload("res://sim/defs.gd")
const Entity := preload("res://sim/entity.gd")
const MapGen := preload("res://sim/map_gen.gd")
const Ai := preload("res://sim/ai.gd")

const DT := 1.0 / Defs.TICKS_PER_SECOND
const N := Defs.MAP_SIZE
const SIDES: Array[Vector2i] = [Vector2i.LEFT, Vector2i.RIGHT, Vector2i.UP, Vector2i.DOWN]

var tick := 0
var winner := -1
var stock: Array[Dictionary] = []
var units: Array[Entity] = []
var buildings: Array[Entity] = []
var nodes: Array[Entity] = []

var _by_id: Dictionary = {}
var _next_id := 1
var _commands: Array[Dictionary] = []
var _events: Array[Dictionary] = []
var _ais: Array[Ai] = []
var _grid := AStarGrid2D.new()
var _regions := PackedInt32Array()
var _regions_dirty := true
var _last_alarm: Array[int] = [-1000, -1000]


## ai_players lists the players the computer controls.
func _init(map_seed: int, ai_players: Array[int] = [1]) -> void:
	_grid.region = Rect2i(0, 0, N, N)
	_grid.diagonal_mode = AStarGrid2D.DIAGONAL_MODE_ONLY_IF_NO_OBSTACLES
	_grid.default_compute_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	_grid.default_estimate_heuristic = AStarGrid2D.HEURISTIC_OCTILE
	_grid.update()
	for i in 2:
		stock.append(Defs.START.duplicate())
	MapGen.generate(self, map_seed)
	for p in ai_players:
		_ais.append(Ai.new(p))


# --- Public interface ---------------------------------------------------------

func submit(command: Dictionary) -> void:
	_commands.append(command)


func advance(ticks: int) -> void:
	for i in ticks:
		if winner >= 0:
			return
		_step_tick()


func drain_events() -> Array[Dictionary]:
	var out := _events
	_events = []
	return out


func entity(id: int) -> Entity:
	return _by_id.get(id)


func pop_used(player: int) -> int:
	var n := 0
	for u in units:
		if u.owner == player:
			n += u.def.pop
	return n


func pop_cap(player: int) -> int:
	var n := 0
	for b in buildings:
		if b.owner == player and b.built:
			n += b.def.get("pop", 0)
	return mini(n, Defs.POP_LIMIT)


func can_afford(player: int, cost: Dictionary) -> bool:
	for r: String in cost:
		if stock[player][r] < cost[r]:
			return false
	return true


func can_place(type: String, cell: Vector2i) -> bool:
	var size: int = Defs.BUILDINGS[type].size
	if not Rect2i(1, 1, N - 2, N - 2).encloses(Rect2i(cell, Vector2i(size, size))):
		return false
	for y in size:
		for x in size:
			if _grid.is_point_solid(cell + Vector2i(x, y)):
				return false
	var rect := Rect2i(cell, Vector2i(size, size))
	for b in buildings:
		if rect.intersects(Rect2i(b.cell, Vector2i(b.size, b.size))):
			return false
	return true


func is_free(cell: Vector2i) -> bool:
	return _grid.is_in_boundsv(cell) and not _grid.is_point_solid(cell)


func town_center(player: int) -> Entity:
	for b in buildings:
		if b.owner == player and b.type == "town_center":
			return b
	return null


func is_reachable(from: Vector2, e: Entity) -> bool:
	return _approach_cell(from, e, null) != Vector2i(-1, -1)


func distance_to(from: Vector2, e: Entity) -> float:
	if e.kind == Entity.Kind.UNIT:
		return maxf(0.0, from.distance_to(e.pos) - 0.3)
	var low := Vector2(e.cell)
	return from.distance_to(from.clamp(low, low + Vector2(e.size, e.size)))


# --- Setup, used by the map generator and by tests ------------------------------

func add_unit(type: String, player: int, at: Vector2) -> Entity:
	var e := _add(Entity.Kind.UNIT, type, player)
	e.pos = at
	e.prev_pos = at
	e.home = at
	e.max_hp = e.def.hp
	e.hp = e.max_hp
	units.append(e)
	return e


func add_building(type: String, player: int, cell: Vector2i, built := true) -> Entity:
	var e := _add(Entity.Kind.BUILDING, type, player)
	e.max_hp = e.def.hp
	e.hp = e.max_hp if built else e.max_hp * 0.1
	e.built = built
	_place(e, cell)
	buildings.append(e)
	return e


func add_node(type: String, cell: Vector2i) -> Entity:
	var e := _add(Entity.Kind.NODE, type, -1)
	e.amount = e.def.amount
	_place(e, cell)
	nodes.append(e)
	return e


func _add(kind: Entity.Kind, type: String, player: int) -> Entity:
	var e := Entity.new()
	e.id = _next_id
	_next_id += 1
	e.kind = kind
	e.type = type
	e.owner = player
	e.def = Defs.of(type)
	_by_id[e.id] = e
	return e


func _place(e: Entity, cell: Vector2i) -> void:
	e.cell = cell
	e.size = e.def.size
	e.pos = Vector2(cell) + Vector2.ONE * e.size * 0.5
	e.prev_pos = e.pos
	_set_solid(e, true)


func _set_solid(e: Entity, solid: bool) -> void:
	if e.def.get("walkable", false):
		return
	_grid.fill_solid_region(Rect2i(e.cell, Vector2i(e.size, e.size)), solid)
	_regions_dirty = true


# --- Tick ---------------------------------------------------------------------

func _step_tick() -> void:
	tick += 1
	for i in _ais.size():
		if (tick + i * 7) % Defs.TICKS_PER_SECOND == 0:
			_ais[i].think(self)
	var pending := _commands
	_commands = []
	for c in pending:
		_apply(c)
	for u in units:
		u.prev_pos = u.pos
	for u in units:
		if u.alive:
			_tick_unit(u)
	_separate()
	for b in buildings:
		if b.alive and b.built:
			_tick_building(b)
	units = units.filter(func(e: Entity) -> bool: return e.alive)
	buildings = buildings.filter(func(e: Entity) -> bool: return e.alive)
	nodes = nodes.filter(func(e: Entity) -> bool: return e.alive)


func _emit(type: String, data: Dictionary = {}) -> void:
	data.type = type
	_events.append(data)


# --- Commands -------------------------------------------------------------------

func _apply(c: Dictionary) -> void:
	var player: int = c.player
	var error := ""
	match c.type:
		"move", "attack_move":
			_order_ground(_owned(c.units, player), c.pos, c.type)
		"act":
			var t := entity(c.target)
			if t != null:
				for u in _owned(c.units, player):
					_order_target(u, t)
		"stop":
			for u in _owned(c.units, player):
				_idle(u)
		"build":
			error = _apply_build(c, player)
		"train":
			error = _apply_train(c, player)
		"cancel_train":
			var b := entity(c.building)
			if b != null and b.owner == player and not b.queue.is_empty():
				_pay(player, Defs.UNITS[b.queue.pop_back()].cost, -1)
				if b.queue.is_empty():
					b.progress = 0.0
		"rally":
			var b := entity(c.building)
			if b != null and b.owner == player and b.def.has("trains"):
				b.rally = c.pos
				b.rally_target = c.get("target", 0)
		_:
			error = "Unknown command"
	if error != "":
		_emit("rejected", {"player": player, "reason": error})


func _apply_build(c: Dictionary, player: int) -> String:
	var type: String = c.building
	if not type in Defs.BUILDABLE:
		return "That can't be built"
	var builders := _owned(c.units, player).filter(func(u: Entity) -> bool: return u.type == "villager")
	if builders.is_empty():
		return "Only Villagers can build"
	if not can_afford(player, Defs.BUILDINGS[type].cost):
		return _shortage(player, Defs.BUILDINGS[type].cost)
	if not can_place(type, c.cell):
		return "Can't build there"
	_pay(player, Defs.BUILDINGS[type].cost)
	var b := add_building(type, player, c.cell, false)
	_emit("placed", {"player": player, "id": b.id})
	for u: Entity in builders:
		_order_target(u, b)
	return ""


func _apply_train(c: Dictionary, player: int) -> String:
	var b := entity(c.building)
	if b == null or b.owner != player or not b.built or not c.unit in b.def.get("trains", []):
		return "Can't train that here"
	if b.queue.size() >= Defs.QUEUE_LIMIT:
		return "Training queue is full"
	var cost: Dictionary = Defs.UNITS[c.unit].cost
	if not can_afford(player, cost):
		return _shortage(player, cost)
	_pay(player, cost)
	b.queue.append(c.unit)
	return ""


func _shortage(player: int, cost: Dictionary) -> String:
	for r: String in cost:
		if stock[player][r] < cost[r]:
			return "Not enough %s" % r
	return ""


func _pay(player: int, cost: Dictionary, sign := 1) -> void:
	for r: String in cost:
		stock[player][r] -= cost[r] * sign


func _owned(ids: Array, player: int) -> Array[Entity]:
	var out: Array[Entity] = []
	for id: int in ids:
		var e := entity(id)
		if e != null and e.kind == Entity.Kind.UNIT and e.owner == player:
			out.append(e)
	return out


func _reset(u: Entity) -> void:
	u.path.clear()
	u.target = 0
	u.foe = 0
	u.returning = false
	u.working = false
	u.repath = 0
	u.slot = Vector2i(-1, -1)


func _idle(u: Entity) -> void:
	_reset(u)
	u.order = "idle"
	u.home = u.pos


func _order_ground(group: Array[Entity], at: Vector2, order: String) -> void:
	if group.is_empty():
		return
	var spots := _spread(at, group.size(), _region(group[0].pos))
	for u in group:
		_reset(u)
		u.order = order
		var best := 0
		for i in spots.size():
			if u.pos.distance_squared_to(spots[i]) < u.pos.distance_squared_to(spots[best]):
				best = i
		u.dest = u.pos if spots.is_empty() else spots[best]
		if spots.size() > 1:
			spots.remove_at(best)
		_go(u, u.dest)


func _order_target(u: Entity, t: Entity) -> void:
	var villager := u.type == "villager"
	if t.owner >= 0 and t.owner != u.owner:
		_reset(u)
		u.order = "attack"
		u.target = t.id
	elif villager and t.kind == Entity.Kind.NODE:
		_gather(u, t)
	elif villager and t.kind == Entity.Kind.BUILDING and (not t.built or t.hp < t.max_hp):
		_reset(u)
		u.order = "build"
		u.target = t.id
	elif villager and t.type == "farm":
		_gather(u, t)
	elif villager and t.def.get("dropoff", false) and u.carry > 0.0:
		_reset(u)
		u.order = "return"
		u.target = t.id
	else:
		_order_ground([u] as Array[Entity], t.pos, "move")


func _gather(u: Entity, t: Entity) -> void:
	_reset(u)
	u.order = "gather"
	u.target = t.id
	u.gather_type = t.type
	u.gather_pos = t.pos
	if u.carry_type != t.def.gives:
		u.carry = 0.0
		u.carry_type = t.def.gives


# --- Units ----------------------------------------------------------------------

func _tick_unit(u: Entity) -> void:
	u.working = false
	match u.order:
		"idle":
			if u.is_military():
				if not _fight(u, u.foe):
					u.foe = _acquire(u, false)
					if u.foe == 0 and u.pos.distance_to(u.home) > 1.5:
						_walk_to(u, u.home)
				elif u.pos.distance_to(u.home) > 14.0:
					u.foe = 0
		"move":
			if _walk_to(u, u.dest):
				_idle(u)
		"attack_move":
			if not _fight(u, u.foe):
				var had_foe := u.foe != 0
				u.foe = _acquire(u, true)
				if had_foe:
					u.path.clear()
				if u.foe == 0 and _walk_to(u, u.dest):
					_idle(u)
		"attack":
			if not _fight(u, u.target):
				_idle(u)
		"gather":
			_tick_gather(u)
		"return":
			var t := entity(u.target)
			if t == null:
				_idle(u)
			elif _approach(u, t, 0.9):
				_deposit(u)
				_idle(u)
		"build":
			_tick_build(u)


## Follows the current path to a point. Returns true once there, or as near as it can get.
func _walk_to(u: Entity, at: Vector2) -> bool:
	if u.pos.distance_to(at) < 0.35:
		u.path.clear()
		return true
	if u.path.is_empty():
		if tick < u.repath:
			return false
		_go(u, at)
		u.repath = tick + Defs.TICKS_PER_SECOND
		if u.path.is_empty():
			return true
	_follow(u)
	return false


func _tick_gather(u: Entity) -> void:
	if u.returning:
		var drop := _nearest_dropoff(u)
		if drop == null:
			_idle(u)
		elif _approach(u, drop, 0.9):
			_deposit(u)
			u.returning = false
			u.path.clear()
		return
	var t := entity(u.target)
	if t == null or (t.type == "farm" and _farm_taken(t, u)) or not is_reachable(u.pos, t):
		t = _find_resource(u)
		if t == null:
			if u.carry > 0.0:
				u.target = 0
				u.returning = true
				u.path.clear()
			else:
				_idle(u)
			return
		u.target = t.id
		u.gather_pos = t.pos
		u.path.clear()
		u.repath = 0
	if not _approach(u, t, 0.0 if t.type == "farm" else 0.9):
		return
	u.working = true
	var got: float = Defs.GATHER_RATE[t.type] * DT
	if t.kind == Entity.Kind.NODE:
		got = minf(got, t.amount)
		t.amount -= got
		if t.amount <= 0.0:
			_remove(t)
	u.carry += got
	if u.carry >= Defs.CARRY_LIMIT:
		u.returning = true
		u.path.clear()
		u.repath = 0


func _deposit(u: Entity) -> void:
	stock[u.owner][u.carry_type] += u.carry
	u.carry = 0.0


func _nearest_dropoff(u: Entity) -> Entity:
	var best: Entity = null
	for b in buildings:
		if b.alive and b.owner == u.owner and b.built and b.def.get("dropoff", false):
			if best == null or distance_to(u.pos, b) < distance_to(u.pos, best):
				best = b
	return best


func _farm_taken(farm: Entity, by: Entity) -> bool:
	for u in units:
		if u != by and u.alive and u.order == "gather" and u.target == farm.id:
			return true
	return false


func _find_resource(u: Entity) -> Entity:
	var best: Entity = null
	var best_d := 14.0
	if u.gather_type == "farm":
		for b in buildings:
			var d := b.pos.distance_to(u.gather_pos)
			if b.type == "farm" and b.alive and b.owner == u.owner and b.built and d < best_d and not _farm_taken(b, u):
				best = b
				best_d = d
		return best
	for n in nodes:
		var d := n.pos.distance_to(u.gather_pos)
		if n.type == u.gather_type and n.alive and d < best_d and is_reachable(u.pos, n):
			best = n
			best_d = d
	return best


func _tick_build(u: Entity) -> void:
	var b := entity(u.target)
	if b == null:
		_idle(u)
		return
	if b.built and b.hp >= b.max_hp:
		_after_build(u, b)
		return
	if not _approach(u, b, 0.9):
		return
	u.working = true
	var share: float = DT / b.def.time
	b.hp = minf(b.max_hp, b.hp + b.max_hp * share * (0.9 if not b.built else 0.4))
	if not b.built:
		b.progress += share
		if b.progress >= 1.0:
			b.built = true
			b.progress = 0.0
			_emit("built", {"player": b.owner, "id": b.id})
			_after_build(u, b)


func _after_build(u: Entity, b: Entity) -> void:
	for other in buildings:
		if other.alive and other.owner == u.owner and not other.built and other.pos.distance_to(u.pos) < 10.0:
			_order_target(u, other)
			return
	if b.type == "farm" and not _farm_taken(b, u):
		_gather(u, b)
		return
	if b.type == "storehouse":
		var near: Entity = null
		for n in nodes:
			if n.alive and n.pos.distance_to(b.pos) < 10.0 and (near == null or n.pos.distance_to(b.pos) < near.pos.distance_to(b.pos)):
				near = n
		if near != null:
			_gather(u, near)
			return
	_idle(u)


# --- Combat ---------------------------------------------------------------------

func _fight(u: Entity, id: int) -> bool:
	var t := entity(id)
	if t == null or t.owner == u.owner or not is_reachable(u.pos, t):
		return false
	if _approach(u, t, u.def.range) and tick >= u.next_attack:
		u.next_attack = tick + roundi(u.def.cooldown * Defs.TICKS_PER_SECOND)
		_hit(u, t)
	return true


func _acquire(u: Entity, include_buildings: bool) -> int:
	if (tick + u.id) % 8 != 0:
		return 0
	var best := _nearest_enemy_unit(u.pos, u.owner, u.def.sight)
	if best != null:
		return best.id
	if include_buildings:
		var best_d: float = u.def.sight
		for b in buildings:
			if b.alive and b.owner != u.owner and distance_to(u.pos, b) < best_d:
				best_d = distance_to(u.pos, b)
				best = b
	return 0 if best == null else best.id


func _nearest_enemy_unit(at: Vector2, player: int, reach: float) -> Entity:
	var best: Entity = null
	var best_d := reach * reach
	for o in units:
		if o.owner != player and o.alive:
			var d := at.distance_squared_to(o.pos)
			if d < best_d:
				best_d = d
				best = o
	return best


func _hit(from: Entity, t: Entity) -> void:
	var bonus: Dictionary = from.def.get("bonus", {})
	var key := "building" if t.kind == Entity.Kind.BUILDING else t.type
	t.hp -= from.def.attack * bonus.get(key, 1.0)
	_emit("attack", {"from": from.id, "to": t.id, "from_pos": from.pos, "to_pos": t.pos, "ranged": from.def.range > 2.0})
	if tick - _last_alarm[t.owner] > 15 * Defs.TICKS_PER_SECOND:
		_emit("under_attack", {"player": t.owner, "pos": t.pos})
	_last_alarm[t.owner] = tick
	if t.hp <= 0.0:
		_emit("death", {"id": t.id, "pos": t.pos, "owner": t.owner, "building": t.kind == Entity.Kind.BUILDING})
		_remove(t)
		if t.type == "town_center" and winner < 0:
			winner = 1 - t.owner
			_emit("game_over", {"winner": winner})
	elif t.is_military() and t.order == "idle" and t.foe == 0:
		t.foe = from.id


func _remove(e: Entity) -> void:
	e.alive = false
	_by_id.erase(e.id)
	if e.kind != Entity.Kind.UNIT:
		_set_solid(e, false)


# --- Buildings ------------------------------------------------------------------

func _tick_building(b: Entity) -> void:
	if b.def.has("attack") and tick >= b.next_attack:
		var t := _nearest_enemy_unit(b.pos, b.owner, b.def.range)
		if t != null:
			b.next_attack = tick + roundi(b.def.cooldown * Defs.TICKS_PER_SECOND)
			_hit(b, t)
	if b.queue.is_empty():
		return
	var type := b.queue[0]
	b.progress = minf(1.0, b.progress + DT / Defs.UNITS[type].time)
	if b.progress < 1.0:
		return
	if pop_used(b.owner) + int(Defs.UNITS[type].pop) > pop_cap(b.owner):
		if tick % (10 * Defs.TICKS_PER_SECOND) == 0:
			_emit("housing", {"player": b.owner})
		return
	var toward := b.rally if b.rally != Vector2.INF else b.pos + Vector2(0, b.size)
	var cell := _approach_cell(toward, b, null, false)
	if cell == Vector2i(-1, -1):
		return
	b.queue.pop_front()
	b.progress = 0.0
	var u := add_unit(type, b.owner, Vector2(cell) + Vector2(0.5, 0.5))
	_emit("trained", {"player": b.owner, "id": u.id})
	var t := entity(b.rally_target)
	if t != null:
		_order_target(u, t)
	elif b.rally != Vector2.INF:
		_order_ground([u] as Array[Entity], b.rally, "move")


# --- Movement -------------------------------------------------------------------

func _cell(at: Vector2) -> Vector2i:
	return Vector2i(at.floor()).clamp(Vector2i.ZERO, Vector2i(N - 1, N - 1))


func _go(u: Entity, at: Vector2) -> void:
	var cells := _grid.get_id_path(_cell(u.pos), _cell(at), true)
	u.path.clear()
	u.path_i = 0
	for i in range(1, cells.size()):
		u.path.append(Vector2(cells[i]) + Vector2(0.5, 0.5))
	if cells.is_empty() or cells[-1] == _cell(at):
		if is_free(_cell(at)):
			if u.path.is_empty():
				u.path.append(at)
			else:
				u.path[-1] = at


## Moves into reach of an entity. Returns true when already there.
func _approach(u: Entity, t: Entity, reach: float) -> bool:
	if reach == 0.0:
		return _walk_to(u, t.pos)
	if distance_to(u.pos, t) <= reach:
		u.path.clear()
		return true
	if tick >= u.repath and (u.path.is_empty() or t.kind == Entity.Kind.UNIT):
		if t.kind == Entity.Kind.UNIT:
			_go(u, t.pos)
		else:
			u.slot = _approach_cell(u.pos, t, u)
			if u.slot.x >= 0:
				_go(u, Vector2(u.slot) + Vector2(0.5, 0.5))
		u.repath = tick + Defs.TICKS_PER_SECOND / 2
	_follow(u)
	return false


func _follow(u: Entity) -> void:
	var left: float = u.def.speed * DT
	while left > 0.0 and u.path_i < u.path.size():
		var next := u.path[u.path_i]
		var d := u.pos.distance_to(next)
		if d < 0.4 and u.path_i < u.path.size() - 1:
			# Close enough to turn, so a crowd doesn't fight over one exact point.
			u.path_i += 1
		elif d <= left:
			u.pos = next
			left -= d
			u.path_i += 1
		else:
			u.pos += (next - u.pos) / d * left
			left = 0.0
	if u.path_i >= u.path.size():
		u.path.clear()
		u.path_i = 0


## The best free cell next to a target. `mover` avoids cells others already head for.
func _approach_cell(from: Vector2, t: Entity, mover: Entity, same_region := true) -> Vector2i:
	if t.kind == Entity.Kind.UNIT or t.def.get("walkable", false):
		return _cell(t.pos)
	var region := _region(from) if same_region else 0
	var taken := {}
	if mover != null:
		for o in units:
			if o != mover and o.owner == mover.owner and (o.target == t.id or o.returning):
				taken[o.slot] = taken.get(o.slot, 0) + 1
	var best := Vector2i(-1, -1)
	var best_score := INF
	for i in range(-1, t.size + 1):
		for c: Vector2i in [Vector2i(i, -1), Vector2i(i, t.size), Vector2i(-1, i), Vector2i(t.size, i)]:
			var cell := t.cell + c
			if not is_free(cell) or (region != 0 and _regions[cell.y * N + cell.x] != region):
				continue
			var score: float = from.distance_to(Vector2(cell) + Vector2(0.5, 0.5)) + 2.5 * taken.get(cell, 0)
			if score < best_score:
				best_score = score
				best = cell
	return best


func _spread(at: Vector2, count: int, region: int) -> PackedVector2Array:
	var out := PackedVector2Array()
	var center := _cell(at)
	for ring in N:
		for y in range(-ring, ring + 1):
			for x in range(-ring, ring + 1):
				if maxi(absi(x), absi(y)) != ring:
					continue
				var c := center + Vector2i(x, y)
				if is_free(c) and (region == 0 or _regions[c.y * N + c.x] == region):
					out.append(Vector2(c) + Vector2(0.5, 0.5))
					if out.size() == count:
						return out
	return out


## Labels connected walkable areas, so nobody walks towards something they can't reach.
## Returns 0 when standing on a blocked cell, which means "any region".
func _region(at: Vector2) -> int:
	if _regions_dirty:
		_regions_dirty = false
		_regions.resize(N * N)
		_regions.fill(0)
		var label := 0
		for start in N * N:
			if _regions[start] != 0 or _grid.is_point_solid(Vector2i(start % N, start / N)):
				continue
			label += 1
			_regions[start] = label
			var open: Array[Vector2i] = [Vector2i(start % N, start / N)]
			while not open.is_empty():
				var c: Vector2i = open.pop_back()
				for s in SIDES:
					var n := c + s
					if is_free(n) and _regions[n.y * N + n.x] == 0:
						_regions[n.y * N + n.x] = label
						open.append(n)
	var cell := _cell(at)
	return _regions[cell.y * N + cell.x]


## Pushes overlapping Units apart, and moves Units out of newly blocked cells.
func _separate() -> void:
	var buckets := {}
	for u in units:
		if not u.alive:
			continue
		if not is_free(_cell(u.pos)):
			var out := _spread(u.pos, 1, 0)
			if not out.is_empty():
				u.pos = u.pos.move_toward(out[0], 0.2)
			continue
		if u.working or (u.type == "villager" and u.order != "idle"):
			continue
		var key := _cell(u.pos)
		if not buckets.has(key):
			buckets[key] = [] as Array[Entity]
		buckets[key].append(u)
	for key: Vector2i in buckets:
		for dy in range(-1, 2):
			for dx in range(-1, 2):
				var other: Variant = buckets.get(key + Vector2i(dx, dy))
				if other == null:
					continue
				for a: Entity in buckets[key]:
					for b: Entity in other:
						if a.id >= b.id:
							continue
						var gap := b.pos - a.pos
						var d := gap.length()
						if d >= 0.7:
							continue
						var dir := gap / d if d > 0.01 else Vector2.from_angle(a.id * 2.4)
						_nudge(a, -dir * (0.7 - d) * 0.25)
						_nudge(b, dir * (0.7 - d) * 0.25)


func _nudge(u: Entity, by: Vector2) -> void:
	if not u.path.is_empty():
		by *= 0.3
	if is_free(_cell(u.pos + by)):
		u.pos += by
