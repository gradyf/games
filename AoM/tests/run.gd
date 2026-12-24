extends SceneTree
## Headless rules tests: godot --headless --path AoM --script res://tests/run.gd
## Add "-- <text>" to run only the tests whose name contains it. tests/all.sh runs them in parallel.

const Sim := preload("res://sim/sim.gd")
const Entity := preload("res://sim/entity.gd")
const Defs := preload("res://sim/defs.gd")
const NO_AI: Array[int] = []

var _failures := 0
var _checks := 0


func _init() -> void:
	var filter := "".join(OS.get_cmdline_user_args())
	for m in get_script().get_script_method_list():
		if m.name.begins_with("test_") and (filter == "" or filter in m.name):
			var before := _checks
			var started := Time.get_ticks_msec()
			call(m.name)
			check(_checks > before, "%s ran to its first check" % m.name)
			print("%s (%d ms)" % [m.name, Time.get_ticks_msec() - started])
	print("%d checks, %d failures" % [_checks, _failures])
	quit(1 if _failures > 0 or _checks == 0 else 0)


func check(ok: bool, what: String) -> void:
	_checks += 1
	if not ok:
		_failures += 1
		printerr("FAIL: ", what)


func ids(sim: Sim, type: String, player := 0) -> Array[int]:
	var out: Array[int] = []
	for u in sim.units:
		if u.type == type and u.owner == player:
			out.append(u.id)
	return out


func node_near(sim: Sim, type: String, at: Vector2) -> Entity:
	var best: Entity = null
	for n in sim.nodes:
		if n.type == type and (best == null or n.pos.distance_to(at) < best.pos.distance_to(at)):
			best = n
	return best


func seconds(sim: Sim, s: float) -> void:
	sim.advance(roundi(s * Defs.TICKS_PER_SECOND))


func events(sim: Sim, type: String) -> Array:
	return sim.drain_events().filter(func(e: Dictionary) -> bool: return e.type == type)


func test_maps_are_fair_and_connected() -> void:
	for s in 25:
		var sim := Sim.new(s, NO_AI)
		var a := sim.town_center(0)
		check(sim.is_reachable(sim.units[0].pos, sim.town_center(1)), "seed %d connects the bases" % s)
		for type: String in Defs.NODES:
			var near := node_near(sim, type, a.pos)
			check(near != null and near.pos.distance_to(a.pos) < 18.0, "seed %d has %s near home" % [s, type])
			check(sim.is_reachable(sim.units[0].pos, near) or type == "tree", "seed %d %s reachable" % [s, type])


func test_gathering_every_resource() -> void:
	for type: String in Defs.NODES:
		var sim := Sim.new(1, NO_AI)
		var res: String = Defs.NODES[type].gives
		var before: float = sim.stock[0][res]
		var n := node_near(sim, type, sim.town_center(0).pos)
		sim.submit({"type": "act", "player": 0, "units": ids(sim, "villager"), "target": n.id})
		seconds(sim, 60)
		check(sim.stock[0][res] >= before + 50.0, "%s gives %s (%.0f)" % [type, res, sim.stock[0][res] - before])


func test_build_and_train_an_army() -> void:
	var sim := Sim.new(1, NO_AI)
	sim.stock[0] = {"food": 1000.0, "wood": 1000.0, "gold": 1000.0}
	var cell := Vector2i(20, 20)
	sim.submit({"type": "build", "player": 0, "units": ids(sim, "villager"), "building": "barracks", "cell": cell})
	seconds(sim, 1)
	check(sim.stock[0].wood == 850.0, "Barracks cost is paid")
	check(not sim.can_place("house", cell), "ground is taken")
	seconds(sim, 20)
	var b := sim.buildings[-1]
	check(b.type == "barracks" and b.built and b.hp > b.max_hp * 0.95, "Barracks finished at full health")
	for u: String in ["spearman", "archer", "cavalry"]:
		sim.submit({"type": "train", "player": 0, "building": b.id, "unit": u})
	seconds(sim, 50)
	check(sim.pop_used(0) == 9, "army trained, population %d" % sim.pop_used(0))


func test_farm_feeds_forever_with_one_farmer() -> void:
	var sim := Sim.new(1, NO_AI)
	var team := ids(sim, "villager").slice(0, 2)
	sim.submit({"type": "build", "player": 0, "units": team, "building": "farm", "cell": Vector2i(19, 14)})
	seconds(sim, 60)
	var working := 0
	for id: int in team:
		working += int(sim.entity(id).order == "gather")
	check(working == 1, "one farmer per Farm, got %d" % working)
	check(sim.stock[0].food > 260.0, "Farm gives food")


func test_rejections_explain_themselves() -> void:
	var sim := Sim.new(1, NO_AI)
	var tc := sim.town_center(0)
	sim.stock[0] = {"food": 0.0, "wood": 1000.0, "gold": 0.0}
	sim.submit({"type": "train", "player": 0, "building": tc.id, "unit": "villager"})
	sim.submit({"type": "build", "player": 0, "units": ids(sim, "villager"), "building": "house", "cell": tc.cell})
	sim.submit({"type": "train", "player": 0, "building": sim.town_center(1).id, "unit": "villager"})
	sim.submit({"type": "move", "player": 0, "units": ids(sim, "villager", 1), "pos": Vector2(40, 40)})
	sim.advance(2)
	var reasons := events(sim, "rejected").map(func(e: Dictionary) -> String: return e.reason)
	check(reasons == ["Not enough food", "Can't build there", "Can't train that here"], str(reasons))
	check(sim.entity(ids(sim, "villager", 1)[0]).order == "idle", "can't command enemy Units")
	check(sim.stock[0].wood == 1000.0, "rejected commands cost nothing")


func test_population_blocks_and_cancel_refunds() -> void:
	var sim := Sim.new(1, NO_AI)
	for i in 10:
		sim.add_unit("villager", 0, Vector2(20, 20 + i * 0.5))
	sim.stock[0].food = 100.0
	var tc := sim.town_center(0)
	sim.submit({"type": "train", "player": 0, "building": tc.id, "unit": "villager"})
	seconds(sim, 20)
	check(sim.pop_used(0) == 15, "population cap holds")
	sim.submit({"type": "cancel_train", "player": 0, "building": tc.id})
	sim.advance(1)
	check(sim.stock[0].food == 100.0 and tc.queue.is_empty(), "cancelling refunds")


func test_counters() -> void:
	for pair: Array in [["spearman", "cavalry"], ["cavalry", "archer"], ["archer", "spearman"]]:
		var sim := Sim.new(1, NO_AI)
		for i in 8:
			sim.add_unit(pair[0], 0, Vector2(36 + i % 2, 36 + i))
			sim.add_unit(pair[1], 1, Vector2(46 + i % 2, 36 + i))
		sim.submit({"type": "attack_move", "player": 0, "units": ids(sim, pair[0]), "pos": Vector2(46, 40)})
		sim.submit({"type": "attack_move", "player": 1, "units": ids(sim, pair[1], 1), "pos": Vector2(36, 40)})
		seconds(sim, 60)
		check(ids(sim, pair[0]).size() > 0 and ids(sim, pair[1], 1).is_empty(),
			"%s beats %s: %d v %d" % [pair[0], pair[1], ids(sim, pair[0]).size(), ids(sim, pair[1], 1).size()])


func test_destroying_the_town_center_wins() -> void:
	var sim := Sim.new(1, NO_AI)
	for i in 16:
		sim.add_unit("spearman", 0, Vector2(50 + i % 4, 50 + i / 4))
	sim.submit({"type": "act", "player": 0, "units": ids(sim, "spearman"), "target": sim.town_center(1).id})
	seconds(sim, 90)
	check(sim.winner == 0, "player 0 wins")
	check(events(sim, "game_over").size() == 1, "one game_over event")


func test_large_groups_arrive() -> void:
	var sim := Sim.new(3, NO_AI)
	for i in 40:
		sim.add_unit("spearman", 0, Vector2(18 + i % 8, 18 + i / 8))
	sim.submit({"type": "move", "player": 0, "units": ids(sim, "spearman"), "pos": Vector2(40, 40)})
	seconds(sim, 40)
	var late := sim.units.filter(func(u: Entity) -> bool: return u.is_military() and (u.order != "idle" or u.pos.distance_to(Vector2(40, 40)) > 8.0))
	check(late.is_empty(), "%d of 40 stragglers" % late.size())


## Runs independent games at the same time, one thread each.
func parallel(count: int, game: Callable) -> Array:
	var threads: Array[Thread] = []
	for i in count:
		threads.append(Thread.new())
		threads[-1].start(game.bind(i))
	return threads.map(func(t: Thread) -> Variant: return t.wait_to_finish())


func test_computer_beats_an_absent_player() -> void:
	var results := parallel(4, func(s: int) -> Array:
		var sim := Sim.new(s)
		seconds(sim, 300)
		var early := sim.winner
		seconds(sim, 900)
		return [early, sim.winner, sim.tick / Defs.TICKS_PER_SECOND])
	for s in results.size():
		check(results[s][0] < 0, "seed %d: the computer hasn't won in the first five minutes" % s)
		check(results[s][1] == 1, "seed %d: computer wins within 20 minutes" % s)
		print("  seed %d ended at %d s" % [s, results[s][2]])


func test_same_seed_same_game() -> void:
	var prints := parallel(2, func(_i: int) -> int:
		var sim := Sim.new(7, [0, 1])
		seconds(sim, 600)
		var state := [sim.tick, sim.winner, sim.stock]
		for u in sim.units:
			state.append([u.id, u.type, u.pos, u.hp, u.order])
		return hash(state))
	check(prints[0] == prints[1], "replays match")
