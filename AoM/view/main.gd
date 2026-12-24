extends Node3D
## Runs the clock, and turns gamepad, mouse, trackpad and keyboard input into commands.

const Defs := preload("res://sim/defs.gd")
const Entity := preload("res://sim/entity.gd")
const Sim := preload("res://sim/sim.gd")
const WorldView := preload("res://view/world_view.gd")
const Hud := preload("res://view/hud.gd")

const ME := 0
const STICK_DEAD := 0.18
const HOLD := 0.22
const DOUBLE := 0.32

var sim: Sim
var view := WorldView.new()
var hud := Hud.new()
var camera := Camera3D.new()

var focus := Vector2.ZERO ## the map point the camera looks at
var zoom := 24.0
var selection: Array[int] = []
var paused := true

var _time := 0.0
var _pad := false
var _mouse := Vector2.ZERO
var _placing := ""
var _aiming_attack := false
var _drag_from := Vector2.INF
var _map_drag := false
var _held_a := -1.0
var _painting := false
var _last_click := -1.0
var _last_click_id := 0
var _idle_index := 0
var _action_key := ""


func _ready() -> void:
	# Godot's default "accept" has no gamepad button.
	var accept := InputEventJoypadButton.new()
	accept.device = -1
	accept.button_index = JOY_BUTTON_A
	InputMap.action_add_event("ui_accept", accept)
	add_child(view)
	camera.fov = 40.0
	add_child(camera)
	var layer := CanvasLayer.new()
	layer.add_child(hud)
	add_child(layer)
	hud.camera = camera
	hud.action_chosen.connect(_use_action)
	hud.minimap_used.connect(_on_minimap)
	hud.resume_pressed.connect(_resume)
	hud.restart_pressed.connect(func() -> void:
		new_game(randi())
		_resume())
	_pad = not Input.get_connected_joypads().is_empty()
	new_game(randi())
	hud.open_menu("AoM", "Start")


func new_game(map_seed: int) -> void:
	sim = Sim.new(map_seed)
	view.show_game(sim)
	hud.sim = sim
	_time = 0.0
	selection = []
	_cancel_modes()
	focus = sim.town_center(ME).pos + Vector2(0, 2)
	_move_camera()


func _resume() -> void:
	paused = false
	_held_a = -1.0
	hud.close_menu()


func _pause() -> void:
	paused = true
	_cancel_modes()
	hud.open_menu("Paused", "Resume")


func _notification(what: int) -> void:
	# The Deck's Steam button and Command-Tab on a Mac both take focus away.
	if what == NOTIFICATION_APPLICATION_FOCUS_OUT and not paused and is_node_ready():
		_pause()


func _process(delta: float) -> void:
	if not paused:
		_steer(delta)
		# Slow down rather than spiral if a frame takes very long.
		_time += minf(delta, 0.1) * Defs.TICKS_PER_SECOND
		while _time >= 1.0:
			_time -= 1.0
			sim.advance(1)
		for e in sim.drain_events():
			_on_event(e)
	selection = selection.filter(func(id: int) -> bool: return sim.entity(id) != null)
	_move_camera()
	_refresh_actions()

	var at := _cursor()
	var over_hud := not _pad and hud.covers(at)
	var hover: Entity = null if paused or over_hud or _placing != "" else _pick(at)
	view.update(_time, 0.0 if paused else delta, selection, hover)
	if _placing != "" and not over_hud:
		var cell := _place_cell()
		view.show_ghost(_placing, cell, sim.can_place(_placing, cell))
	else:
		view.show_ghost("", Vector2i.ZERO, false)
	hud.selection = selection
	hud.hover = hover
	hud.pad = _pad
	hud.cursor = at
	hud.drag = Rect2() if _drag_from == Vector2.INF else Rect2(_drag_from, _mouse - _drag_from)
	hud.paint_radius_px = _paint_px() if _painting else 0.0
	hud.prompt = _prompt(hover)
	hud.update(delta)


func _on_event(e: Dictionary) -> void:
	view.on_event(e)
	match e.type:
		"rejected":
			if e.player == ME:
				hud.say(e.reason)
		"housing":
			if e.player == ME:
				hud.say("Build a House to train more")
		"under_attack":
			if e.player == ME:
				hud.alarm(e.pos)
		"built":
			if e.player == ME:
				hud.say("%s finished" % sim.entity(e.id).def.name if sim.entity(e.id) != null else "Building finished")
		"game_over":
			paused = true
			_cancel_modes()
			hud.open_menu("Victory!" if e.winner == ME else "Defeat", "")


# --- Camera and cursor ----------------------------------------------------------

func _steer(delta: float) -> void:
	var move := Vector2(Input.get_joy_axis(0, JOY_AXIS_LEFT_X), Input.get_joy_axis(0, JOY_AXIS_LEFT_Y))
	move = Vector2.ZERO if move.length() < STICK_DEAD else move * move.length()
	for pair: Array in [[KEY_A, KEY_LEFT, Vector2.LEFT], [KEY_D, KEY_RIGHT, Vector2.RIGHT], [KEY_W, KEY_UP, Vector2.UP], [KEY_S, KEY_DOWN, Vector2.DOWN]]:
		if Input.is_physical_key_pressed(pair[0]) or Input.is_physical_key_pressed(pair[1]):
			move += pair[2]
	_pan(move.limit_length(1.0) * zoom * 0.9 * delta)
	var z := Input.get_joy_axis(0, JOY_AXIS_RIGHT_Y)
	if absf(z) > STICK_DEAD:
		_zoom_by(1.0 + z * delta * 1.5)
	if _held_a >= 0.0:
		_held_a += delta
		if _held_a > HOLD:
			_painting = true
			_paint()


func _pan(by: Vector2) -> void:
	focus = (focus + by).clamp(Vector2.ZERO, Vector2.ONE * Defs.MAP_SIZE)


func _zoom_by(factor: float) -> void:
	zoom = clampf(zoom * factor, 12.0, 44.0)


func _move_camera() -> void:
	var pitch := deg_to_rad(54.0)
	camera.position = Vector3(focus.x, sin(pitch) * zoom, focus.y + cos(pitch) * zoom)
	camera.rotation = Vector3(-pitch, 0, 0)


func _cursor() -> Vector2:
	return hud.size * 0.5 if _pad else _mouse


func _ground(at: Vector2) -> Vector2:
	var hit: Variant = Plane.PLANE_XZ.intersects_ray(camera.project_ray_origin(at), camera.project_ray_normal(at))
	if hit == null:
		return focus
	return Vector2(hit.x, hit.z).clamp(Vector2.ZERO, Vector2.ONE * (Defs.MAP_SIZE - 0.01))


func _screen(e: Entity) -> Vector2:
	return camera.unproject_position(Vector3(e.pos.x, 0.5, e.pos.y))


## What the cursor points at. Units win over buildings, and the gamepad gets more leeway.
func _pick(at: Vector2) -> Entity:
	var best: Entity = null
	var best_d := (44.0 if _pad else 26.0) * clampf(24.0 / zoom, 0.7, 1.5)
	for u in sim.units:
		var d := _screen(u).distance_to(at)
		if d < best_d:
			best_d = d
			best = u
	if best != null:
		return best
	var ground := _ground(at)
	var reach := 0.7 if _pad else 0.35
	for list: Array in [sim.nodes, sim.buildings]:
		for e: Entity in list:
			var d := sim.distance_to(ground, e)
			if d < reach:
				reach = d
				best = e
	return best


# --- Selecting ------------------------------------------------------------------

func _adding() -> bool:
	return Input.is_key_pressed(KEY_SHIFT) or Input.get_joy_axis(0, JOY_AXIS_TRIGGER_RIGHT) > 0.4


func _tap(at: Vector2) -> void:
	if _placing != "":
		_place()
		return
	if _aiming_attack:
		_attack_move(at)
		return
	var e := _pick(at)
	var now := Time.get_ticks_msec() / 1000.0
	var twice := e != null and e.id == _last_click_id and now - _last_click < DOUBLE
	_last_click = now
	_last_click_id = 0 if e == null else e.id
	if e == null or e.owner != ME:
		if not _adding():
			_select([])
	elif twice and e.kind == Entity.Kind.UNIT:
		_select(_mine_on_screen(Rect2(Vector2.ZERO, hud.size), e.type))
	elif _adding() and e.kind == Entity.Kind.UNIT:
		var next := selection.duplicate()
		if e.id in next:
			next.erase(e.id)
		else:
			next.append(e.id)
		_select(next)
	else:
		_select([e.id] as Array[int])


func _select(ids: Array[int]) -> void:
	# Buildings and Units can't share a selection.
	var has_unit := ids.any(func(id: int) -> bool: return sim.entity(id) != null and sim.entity(id).kind == Entity.Kind.UNIT)
	if has_unit:
		ids = ids.filter(func(id: int) -> bool: return sim.entity(id) != null and sim.entity(id).kind == Entity.Kind.UNIT)
	selection = ids


func _mine_on_screen(area: Rect2, type := "") -> Array[int]:
	var out: Array[int] = []
	for u in sim.units:
		if u.owner == ME and (type == "" or u.type == type) and area.has_point(_screen(u)):
			out.append(u.id)
	return out


func _select_box(area: Rect2) -> void:
	var found := _mine_on_screen(area)
	# A box around a mixed group means the army; Villagers join only when alone.
	var army := found.filter(func(id: int) -> bool: return sim.entity(id).is_military())
	if not army.is_empty():
		found = army
	if _adding():
		for id in selection:
			if not id in found:
				found.append(id)
	_select(found)


func _paint_radius() -> float:
	return clampf(1.0 + (_held_a - HOLD) * 7.0, 1.0, 9.0)


func _paint_px() -> float:
	var center := _ground(_cursor())
	return camera.unproject_position(Vector3(center.x + _paint_radius(), 0, center.y)).distance_to(_cursor())


func _paint() -> void:
	var center := _ground(_cursor())
	var next := selection.duplicate()
	for u in sim.units:
		if u.owner == ME and u.pos.distance_to(center) < _paint_radius() and not u.id in next:
			next.append(u.id)
	_select(next)


func _select_army() -> void:
	var ids: Array[int] = []
	for u in sim.units:
		if u.owner == ME and u.is_military():
			ids.append(u.id)
	if ids.is_empty():
		hud.say("No army yet. Train one at a Barracks")
	else:
		_select(ids)


func _next_idle() -> void:
	var idle: Array[int] = []
	for u in sim.units:
		if u.owner == ME and u.type == "villager" and u.order == "idle":
			idle.append(u.id)
	if idle.is_empty():
		hud.say("No idle Villagers")
		return
	_idle_index = (_idle_index + 1) % idle.size()
	_select([idle[_idle_index]] as Array[int])
	focus = sim.entity(idle[_idle_index]).pos


func _go_home() -> void:
	var tc := sim.town_center(ME)
	if tc != null:
		focus = tc.pos
		_select([tc.id] as Array[int])


# --- Commanding -----------------------------------------------------------------

func _selected_units() -> Array[int]:
	return selection.filter(func(id: int) -> bool: return sim.entity(id) != null and sim.entity(id).kind == Entity.Kind.UNIT)


func _command(at: Vector2) -> void:
	if _placing != "" or _aiming_attack:
		_cancel_modes()
		return
	_command_at(_ground(at), _pick(at))


func _command_at(ground: Vector2, target: Entity) -> void:
	var units := _selected_units()
	if not units.is_empty():
		if target != null and not target.id in units:
			sim.submit({"type": "act", "player": ME, "units": units, "target": target.id})
		else:
			sim.submit({"type": "move", "player": ME, "units": units, "pos": ground})
	elif selection.size() == 1 and sim.entity(selection[0]).def.has("trains"):
		var id := target.id if target != null and target.id != selection[0] else 0
		sim.submit({"type": "rally", "player": ME, "building": selection[0], "pos": ground, "target": id})
		hud.say("New units will gather here")


func _attack_move(at: Vector2) -> void:
	sim.submit({"type": "attack_move", "player": ME, "units": _selected_units(), "pos": _ground(at)})
	_aiming_attack = false


func _place_cell() -> Vector2i:
	var size: int = Defs.BUILDINGS[_placing].size
	return Vector2i((_ground(_cursor()) - Vector2.ONE * size * 0.5).round())


func _place() -> void:
	var cell := _place_cell()
	sim.submit({"type": "build", "player": ME, "units": _selected_units(), "building": _placing, "cell": cell})
	if sim.can_place(_placing, cell) and not _adding():
		_placing = ""


func _cancel_modes() -> void:
	_placing = ""
	_aiming_attack = false
	_drag_from = Vector2.INF
	_map_drag = false
	_held_a = -1.0
	_painting = false


func _back() -> void:
	if _placing != "" or _aiming_attack:
		_cancel_modes()
	else:
		_select([])


func _refresh_actions() -> void:
	var out: Array[Dictionary] = []
	var types := {}
	for id in selection:
		types[sim.entity(id).type] = true
	if types.has("villager"):
		for b in Defs.BUILDABLE:
			out.append({"do": "build", "type": b, "name": Defs.BUILDINGS[b].name, "cost": Defs.BUILDINGS[b].cost})
	elif not _selected_units().is_empty():
		out.append({"do": "attack_move", "name": "Attack-move"})
	elif selection.size() == 1 and sim.entity(selection[0]).built:
		for u: String in sim.entity(selection[0]).def.get("trains", []):
			out.append({"do": "train", "type": u, "name": Defs.UNITS[u].name, "cost": Defs.UNITS[u].cost})
		if not sim.entity(selection[0]).queue.is_empty():
			out.append({"do": "cancel", "name": "Cancel last"})
	if not _selected_units().is_empty():
		out.append({"do": "stop", "name": "Stop"})
	var key := ",".join(types.keys())
	if key != _action_key:
		_action_key = key
		hud.focused_action = 0
	hud.focused_action = clampi(hud.focused_action, 0, maxi(0, out.size() - 1))
	hud.actions = out


func _use_action(i: int) -> void:
	if paused or i >= hud.actions.size():
		return
	var a := hud.actions[i]
	_cancel_modes()
	match a.do:
		"build":
			if sim.can_afford(ME, a.cost):
				_placing = a.type
			else:
				hud.say("Not enough wood")
		"train":
			sim.submit({"type": "train", "player": ME, "building": selection[0], "unit": a.type})
		"cancel":
			sim.submit({"type": "cancel_train", "player": ME, "building": selection[0]})
		"attack_move":
			_aiming_attack = true
		"stop":
			sim.submit({"type": "stop", "player": ME, "units": _selected_units()})


func _on_minimap(at: Vector2, command: bool) -> void:
	if command:
		_command_at(at, null)
	else:
		focus = at


func _prompt(hover: Entity) -> String:
	var yes := "A" if _pad else "Click"
	var act := "X" if _pad else "Right-click"
	if _placing != "":
		return "%s: place %s     %s: cancel" % [yes, Defs.BUILDINGS[_placing].name, "B" if _pad else "Esc"]
	if _aiming_attack:
		return "%s: attack everything on the way there" % yes
	if _selected_units().is_empty():
		if selection.size() == 1 and sim.entity(selection[0]).def.has("trains"):
			return "%s: set where new units gather" % act
		return "%s: select" % yes if hover != null and hover.owner == ME else ""
	var workers := selection.any(func(id: int) -> bool: return sim.entity(id).type == "villager")
	if hover == null or hover.id in selection:
		return "%s: move" % act
	if hover.owner == 1 - ME:
		return "%s: attack" % act
	if workers and hover.kind == Entity.Kind.NODE:
		return "%s: gather %s" % [act, hover.def.gives]
	if workers and hover.kind == Entity.Kind.BUILDING:
		if not hover.built:
			return "%s: help build" % act
		if hover.hp < hover.max_hp:
			return "%s: repair" % act
		if hover.type == "farm":
			return "%s: work the Farm" % act
	return "%s: move" % act


# --- Input ----------------------------------------------------------------------

func _input(event: InputEvent) -> void:
	if event is InputEventJoypadButton or (event is InputEventJoypadMotion and absf(event.axis_value) > 0.4):
		_pad = true
		Input.mouse_mode = Input.MOUSE_MODE_HIDDEN
	elif event is InputEventMouseButton or (event is InputEventMouseMotion and event.relative.length() > 1.0):
		_pad = false
		_mouse = event.position
		Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
	elif event is InputEventMouseMotion and not _pad:
		_mouse = event.position


func _unhandled_input(event: InputEvent) -> void:
	if event.is_echo():
		return
	if (event is InputEventJoypadButton and event.pressed and event.button_index == JOY_BUTTON_START) \
			or (event is InputEventKey and event.pressed and event.physical_keycode == KEY_ESCAPE):
		if paused:
			if sim.winner < 0:
				_resume()
		elif event is InputEventKey and (_placing != "" or _aiming_attack):
			_cancel_modes()
		else:
			_pause()
		return
	if paused:
		return
	if event is InputEventJoypadButton:
		_pad_button(event)
	elif event is InputEventJoypadMotion:
		_pad_trigger(event)
	elif event is InputEventMouseButton:
		_mouse_button(event)
	elif event is InputEventMouseMotion and _map_drag:
		hud.use_minimap(_mouse, false)
	elif event is InputEventPanGesture:
		_pan(event.delta * zoom * 0.03)
	elif event is InputEventMagnifyGesture:
		_zoom_by(1.0 / event.factor)
	elif event is InputEventKey and event.pressed:
		_key(event)


func _pad_button(event: InputEventJoypadButton) -> void:
	if event.button_index == JOY_BUTTON_A:
		if event.pressed:
			if _placing == "" and not _aiming_attack:
				_held_a = 0.0
			else:
				_tap(_cursor())
		elif _held_a >= 0.0:
			if not _painting:
				_tap(_cursor())
			_held_a = -1.0
			_painting = false
		return
	if not event.pressed:
		return
	match event.button_index:
		JOY_BUTTON_X:
			_command(_cursor())
		JOY_BUTTON_B:
			_back()
		JOY_BUTTON_Y:
			_use_action(hud.focused_action)
		JOY_BUTTON_DPAD_LEFT:
			hud.focused_action = posmod(hud.focused_action - 1, maxi(1, hud.actions.size()))
		JOY_BUTTON_DPAD_RIGHT:
			hud.focused_action = posmod(hud.focused_action + 1, maxi(1, hud.actions.size()))
		JOY_BUTTON_LEFT_SHOULDER:
			_next_idle()
		JOY_BUTTON_RIGHT_SHOULDER:
			_select_army()


var _l2_down := false

func _pad_trigger(event: InputEventJoypadMotion) -> void:
	if event.axis == JOY_AXIS_TRIGGER_LEFT:
		var down := event.axis_value > 0.5
		if down and not _l2_down:
			_go_home()
		_l2_down = down


func _mouse_button(event: InputEventMouseButton) -> void:
	var on_map := hud.map_rect().has_point(event.position)
	match event.button_index:
		MOUSE_BUTTON_LEFT:
			if event.pressed:
				if on_map:
					_map_drag = true
					hud.use_minimap(event.position, false)
				elif not hud.covers(event.position):
					if _placing != "" or _aiming_attack:
						_tap(event.position)
					else:
						_drag_from = event.position
			else:
				_map_drag = false
				if _drag_from != Vector2.INF:
					var area := Rect2(_drag_from, event.position - _drag_from).abs()
					_drag_from = Vector2.INF
					if area.size.length() > 10.0:
						_select_box(area)
					else:
						_tap(event.position)
		MOUSE_BUTTON_RIGHT:
			if event.pressed:
				if on_map:
					hud.use_minimap(event.position, true)
				elif not hud.covers(event.position):
					_command(event.position)
		MOUSE_BUTTON_WHEEL_UP:
			_zoom_by(0.92)
		MOUSE_BUTTON_WHEEL_DOWN:
			_zoom_by(1.08)


func _key(event: InputEventKey) -> void:
	match event.physical_keycode:
		KEY_1, KEY_2, KEY_3, KEY_4, KEY_5, KEY_6:
			_use_action(event.physical_keycode - KEY_1)
		KEY_PERIOD:
			_next_idle()
		KEY_G:
			_select_army()
		KEY_H:
			_go_home()
		KEY_EQUAL:
			_zoom_by(0.88)
		KEY_MINUS:
			_zoom_by(1.14)
