extends RefCounted
## The computer opponent. It plays by the player's rules: same commands, same costs.

const Defs := preload("res://sim/defs.gd")
const Entity := preload("res://sim/entity.gd")

const VILLAGERS := 24
const FIRST_ATTACK_SECONDS := 300
const ATTACK_GAP_SECONDS := 100
const PLAN := {"food": 0.45, "wood": 0.35, "gold": 0.2}

var player: int
var _wave := 7
var _next_attack := FIRST_ATTACK_SECONDS * Defs.TICKS_PER_SECOND
var _attackers := {}


func _init(p: int) -> void:
	player = p


func think(sim: RefCounted) -> void:
	var tc: Entity = sim.town_center(player)
	if tc == null:
		return
	var villagers: Array[Entity] = []
	var army: Array[Entity] = []
	for u: Entity in sim.units:
		if u.owner == player:
			(army if u.is_military() else villagers).append(u)
	var mine := {}
	var unfinished: Array[Entity] = []
	for b: Entity in sim.buildings:
		if b.owner == player:
			if not mine.has(b.type):
				mine[b.type] = [] as Array[Entity]
			mine[b.type].append(b)
			if not b.built:
				unfinished.append(b)

	_work(sim, tc, villagers, unfinished)
	if unfinished.is_empty() and not villagers.is_empty():
		_construct(sim, tc, villagers, mine)
	_train(sim, tc, villagers.size(), mine)
	_command_army(sim, tc, army)


func _work(sim: RefCounted, tc: Entity, villagers: Array[Entity], unfinished: Array[Entity]) -> void:
	var doing := {"food": 0, "wood": 0, "gold": 0}
	for v in villagers:
		if v.order == "gather":
			doing[v.carry_type] += 1
	for b in unfinished:
		if not villagers.any(func(v: Entity) -> bool: return v.order == "build" and v.target == b.id):
			var builder := _closest(villagers, b.pos)
			if builder != null:
				sim.submit({"type": "act", "player": player, "units": [builder.id], "target": b.id})
				return
	var moved := false
	for v in villagers:
		if v.order != "idle":
			continue
		var res := _most_needed(doing)
		var t := _resource_near(sim, tc, v, res)
		if t == null:
			t = _resource_near(sim, tc, v, "wood")
		if t != null:
			doing[t.def.gives] += 1
			sim.submit({"type": "act", "player": player, "units": [v.id], "target": t.id})
			moved = true
	# Move one Villager at a time towards the plan.
	if not moved and villagers.size() > 6 and sim.tick % (5 * Defs.TICKS_PER_SECOND) < Defs.TICKS_PER_SECOND:
		var need := _most_needed(doing)
		for r: String in doing:
			if doing[r] > villagers.size() * PLAN[r] + 1.5 and r != need:
				for v in villagers:
					if v.order == "gather" and v.carry_type == r and v.carry < 1.0:
						var t := _resource_near(sim, tc, v, need)
						if t != null:
							sim.submit({"type": "act", "player": player, "units": [v.id], "target": t.id})
						return


func _most_needed(doing: Dictionary) -> String:
	var total: int = doing.food + doing.wood + doing.gold + 1
	var best := "food"
	for r: String in PLAN:
		if PLAN[r] - float(doing[r]) / total > PLAN[best] - float(doing[best]) / total:
			best = r
	return best


func _resource_near(sim: RefCounted, tc: Entity, v: Entity, res: String) -> Entity:
	var best: Entity = null
	var best_d := 45.0
	if res == "food":
		var busy := {}
		for u: Entity in sim.units:
			if u.order == "gather":
				busy[u.target] = true
		for b: Entity in sim.buildings:
			if b.owner == player and b.type == "farm" and b.built and not busy.has(b.id):
				return b
		best_d = 16.0
	for n: Entity in sim.nodes:
		if n.def.gives == res:
			var d := n.pos.distance_to(tc.pos)
			if d < best_d and sim.is_reachable(v.pos, n):
				best = n
				best_d = d
	return best


func _construct(sim: RefCounted, tc: Entity, villagers: Array[Entity], mine: Dictionary) -> void:
	var count := func(type: String) -> int: return mine.get(type, []).size()
	var want := ""
	var near := tc.pos
	var room: int = sim.pop_cap(player) - sim.pop_used(player)
	if room < 5 and sim.pop_cap(player) < Defs.POP_LIMIT:
		want = "house"
	elif count.call("barracks") == 0 and villagers.size() >= 9:
		want = "barracks"
	elif villagers.size() >= 10 and count.call("farm") < villagers.size() * PLAN.food - 2:
		want = "farm"
	elif count.call("barracks") == 1 and villagers.size() >= 18:
		want = "barracks"
	if want == "":
		# Shorten long walks with a Storehouse beside the work.
		for v in villagers:
			if v.order == "gather" and v.working and v.gather_type != "farm":
				var closest := INF
				for b: Entity in mine.get("town_center", []) + mine.get("storehouse", []):
					closest = minf(closest, v.pos.distance_to(b.pos))
				if closest > 9.0:
					want = "storehouse"
					near = v.pos
					break
	if want == "" or not sim.can_afford(player, Defs.BUILDINGS[want].cost):
		return
	var cell := _site(sim, want, near)
	if cell.x < 0:
		return
	var builder := _closest(villagers, Vector2(cell))
	sim.submit({"type": "build", "player": player, "units": [builder.id], "building": want, "cell": cell})


func _site(sim: RefCounted, type: String, near: Vector2) -> Vector2i:
	var size: int = Defs.BUILDINGS[type].size
	var first := 2 if type == "storehouse" else 5
	for ring in range(first, 20):
		for i in ring * 8:
			var at := near + Vector2.from_angle(TAU * i / (ring * 8)) * ring - Vector2.ONE * size * 0.5
			var cell := Vector2i(at.round())
			if not sim.can_place(type, cell):
				continue
			# Leave a walkable lane on every side.
			var clear := true
			for y in range(-1, size + 1):
				for x in range(-1, size + 1):
					clear = clear and sim.is_free(cell + Vector2i(x, y))
			if clear:
				return cell
	return Vector2i(-1, -1)


func _train(sim: RefCounted, tc: Entity, villagers: int, mine: Dictionary) -> void:
	if villagers + tc.queue.size() < VILLAGERS and tc.queue.size() < 2:
		sim.submit({"type": "train", "player": player, "building": tc.id, "unit": "villager"})
	if villagers < 9:
		return
	for b: Entity in mine.get("barracks", []):
		if b.built and b.queue.size() < 2:
			var pick := _counter(sim)
			if sim.can_afford(player, Defs.UNITS[pick].cost):
				sim.submit({"type": "train", "player": player, "building": b.id, "unit": pick})
			elif sim.can_afford(player, Defs.UNITS.spearman.cost):
				sim.submit({"type": "train", "player": player, "building": b.id, "unit": "spearman"})


func _counter(sim: RefCounted) -> String:
	var seen := {"spearman": 1, "archer": 1, "cavalry": 1}
	for u: Entity in sim.units:
		if u.owner != player and u.is_military():
			seen[u.type] += 2
	var answer := {"spearman": "archer", "archer": "cavalry", "cavalry": "spearman"}
	var most := "spearman"
	for t: String in seen:
		if seen[t] > seen[most]:
			most = t
	# Mix in the other types, so the army is never a single unit.
	var mix: Array[String] = [answer[most], answer[most], "spearman", "archer", "cavalry"]
	return mix[(sim.tick / Defs.TICKS_PER_SECOND) % mix.size()]


func _command_army(sim: RefCounted, tc: Entity, army: Array[Entity]) -> void:
	var threat: Entity = null
	for u: Entity in sim.units:
		if u.owner != player and u.pos.distance_to(tc.pos) < 16.0:
			threat = u
			break
	var home: Array[int] = []
	var away: Array[int] = []
	for u in army:
		if _attackers.has(u.id):
			if u.order == "idle" and u.foe == 0:
				away.append(u.id)
		elif u.foe == 0 and u.order != "attack_move":
			home.append(u.id)
	if threat != null and not home.is_empty():
		sim.submit({"type": "attack_move", "player": player, "units": home, "pos": threat.pos})
		return
	var goal: Entity = sim.town_center(1 - player)
	if goal == null:
		return
	if home.size() >= _wave and sim.tick >= _next_attack:
		# Send one wave and keep the rest at home, so pressure builds instead of arriving at once.
		var wave := home.slice(0, _wave)
		for id in wave:
			_attackers[id] = true
		away.append_array(wave)
		_next_attack = sim.tick + ATTACK_GAP_SECONDS * Defs.TICKS_PER_SECOND
		_wave = mini(_wave + 4, 30)
	if not away.is_empty():
		sim.submit({"type": "attack_move", "player": player, "units": away, "pos": goal.pos})


func _closest(from: Array[Entity], at: Vector2) -> Entity:
	var best: Entity = null
	for e in from:
		if best == null or e.pos.distance_to(at) < best.pos.distance_to(at):
			best = e
	return best
