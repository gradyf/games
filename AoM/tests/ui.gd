extends SceneTree
## Plays the real game window with a fake gamepad, then a fake mouse.
## xvfb-run godot --path AoM --script res://tests/ui.gd -- [screenshot folder]

var _failures := 0
var _main: Node
var _shots := ""


func _initialize() -> void:
	_shots = "".join(OS.get_cmdline_user_args())
	root.mode = Window.MODE_WINDOWED
	root.size = Vector2i(1280, 800)
	_play.call_deferred()


func check(ok: bool, what: String) -> void:
	print("ok: " if ok else "FAIL: ", what)
	_failures += int(not ok)


func frames(n: int) -> void:
	for i in n:
		await process_frame


func shot(name: String) -> void:
	await frames(3)
	if _shots != "":
		root.get_texture().get_image().save_png(_shots.path_join(name + ".png"))


func pad(button: JoyButton, hold := 2) -> void:
	for down: bool in [true, false]:
		var e := InputEventJoypadButton.new()
		e.button_index = button
		e.pressed = down
		e.pressure = 1.0 if down else 0.0
		Input.parse_input_event(e)
		await frames(hold)


func axis(which: JoyAxis, value: float) -> void:
	var e := InputEventJoypadMotion.new()
	e.axis = which
	e.axis_value = value
	Input.parse_input_event(e)
	await frames(2)


func mouse(at: Vector2, button := MOUSE_BUTTON_LEFT, to := Vector2.INF) -> void:
	var m := InputEventMouseMotion.new()
	m.position = at
	m.relative = Vector2(20, 0)
	Input.parse_input_event(m)
	await frames(2)
	for down: bool in [true, false]:
		var e := InputEventMouseButton.new()
		e.button_index = button
		e.pressed = down
		e.position = at if down or to == Vector2.INF else to
		Input.parse_input_event(e)
		await frames(2)


func point_at(at: Vector2) -> void:
	_main.focus = at
	await frames(2)


func skip(seconds: int) -> void:
	_main.sim.advance(seconds * 20)
	await frames(2)


func _play() -> void:
	_main = load("res://main.tscn").instantiate()
	root.add_child(_main)
	await frames(3)
	_main.new_game(5)
	var sim: RefCounted = _main.sim
	check(_main.paused, "starts on the menu")
	await shot("1-menu")
	await pad(JOY_BUTTON_A)
	check(not _main.paused, "A starts the game")
	check(_main.selection.is_empty(), "that press does not reach the map")

	var from: Vector2 = _main.focus
	await axis(JOY_AXIS_LEFT_X, 1.0)
	await frames(10)
	await axis(JOY_AXIS_LEFT_X, 0.0)
	check(_main.focus.x > from.x, "left stick moves the map")

	var villager: RefCounted = sim.units[0]
	await point_at(villager.pos)
	await pad(JOY_BUTTON_A)
	check(_main.selection.size() == 1, "A selects a Villager")
	await pad(JOY_BUTTON_B)
	check(_main.selection.is_empty(), "B deselects")
	await create_timer(0.4).timeout
	await pad(JOY_BUTTON_A, 1)
	await pad(JOY_BUTTON_A, 1)
	await frames(2)
	check(_main.selection.size() == 5, "double-tap selects all Villagers")
	await shot("2-villagers")

	var bush: RefCounted = sim.nodes.filter(func(n: RefCounted) -> bool: return n.type == "berries")[0]
	await point_at(bush.pos)
	await pad(JOY_BUTTON_X)
	await frames(8)
	check(villager.order == "gather", "X on berries gathers")

	await pad(JOY_BUTTON_Y)
	check(_main._placing == "house", "Y starts placing a House")
	await point_at(Vector2(22, 12))
	await shot("3-placing")
	await pad(JOY_BUTTON_A)
	await frames(8)
	check(sim.buildings[-1].type == "house", "A places the House")
	check(_main._placing == "", "placing ends")

	await axis(JOY_AXIS_TRIGGER_LEFT, 1.0)
	await axis(JOY_AXIS_TRIGGER_LEFT, 0.0)
	await pad(JOY_BUTTON_Y)
	await frames(8)
	check(sim.town_center(0).queue.size() == 1, "L2 then Y trains a Villager")
	await skip(30)
	check(sim.pop_cap(0) == 25, "the House was built")

	await pad(JOY_BUTTON_START)
	check(_main.paused, "Menu pauses")
	await pad(JOY_BUTTON_B)
	await pad(JOY_BUTTON_START)
	check(not _main.paused, "Menu resumes")

	for i in 12:
		sim.add_unit(["spearman", "archer", "cavalry"][i % 3], 0, Vector2(24 + i % 4, 22 + i / 4))
		sim.add_unit(["cavalry", "spearman", "archer"][i % 3], 1, Vector2(31 + i % 4, 24 + i / 4))
	await point_at(Vector2(25.5, 23))
	await pad(JOY_BUTTON_B)
	await pad(JOY_BUTTON_A, 40)
	check(_main.selection.size() >= 6, "holding A paints a selection (%d)" % _main.selection.size())
	await pad(JOY_BUTTON_RIGHT_SHOULDER)
	var army: Array = sim.units.filter(func(u: RefCounted) -> bool: return u.owner == 0 and u.is_military())
	check(army.size() > 0 and _main.selection.size() == army.size(), "RB selects the army (%d of %d)" % [_main.selection.size(), army.size()])
	await pad(JOY_BUTTON_Y)
	await point_at(Vector2(31, 25))
	await pad(JOY_BUTTON_A)
	await create_timer(2.0).timeout
	await shot("4-battle")
	await skip(40)

	# Mouse
	_main.new_game(6)
	sim = _main.sim
	await frames(2)
	var u: RefCounted = sim.units[0]
	await mouse(_main._screen(u))
	check(_main.selection == [u.id], "click selects")
	await mouse(Vector2(300, 100), MOUSE_BUTTON_LEFT, Vector2(1200, 680))
	check(_main.selection.size() == 5, "dragging a box selects 5 (%d)" % _main.selection.size())
	await mouse(Vector2(900, 560), MOUSE_BUTTON_RIGHT)
	await frames(8)
	check(u.order == "move", "right-click moves")
	var button: Button = _main.hud._buttons[1]
	await mouse(button.position + button.size / 2)
	check(_main._placing == "storehouse", "action buttons can be clicked")
	await mouse(Vector2(900, 560))
	await frames(8)
	check(sim.buildings[-1].type == "storehouse", "click places the Storehouse")
	await mouse(_main.hud.map_rect().get_center())
	check(_main.focus.distance_to(Vector2(40, 40)) < 2.0, "clicking the minimap jumps there")
	await shot("5-mouse")

	sim._hit(sim.units[0], sim.town_center(1))
	sim.town_center(1).hp = 0.1
	sim._hit(sim.units[0], sim.town_center(1))
	await frames(5)
	check(_main.paused and _main.hud._title.text == "Victory!", "destroying the enemy Town Center shows Victory")
	await shot("6-victory")
	print("%d UI failures" % _failures)
	quit(1 if _failures > 0 else 0)
