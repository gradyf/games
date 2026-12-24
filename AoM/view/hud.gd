extends Control
## Resources, selection, actions, minimap, messages and the pause menu.

signal action_chosen(index: int)
signal minimap_used(at: Vector2, command: bool)
signal resume_pressed
signal restart_pressed

const Defs := preload("res://sim/defs.gd")
const Entity := preload("res://sim/entity.gd")
const Models := preload("res://view/models.gd")

const MAP_PX := 190.0
const BAR := Color(0.07, 0.1, 0.13, 0.88)
const RES_COLORS := {"food": Color("e0695a"), "wood": Color("a5764a"), "gold": Color("e2b93b")}
const HELP_PAD := """[b]Steam Deck / gamepad[/b]
Left stick — move the map     Right stick — zoom
A — select     Double-tap A — all of that kind     Hold A — paint-select
X — move, gather, build or attack     B — cancel or deselect
D-pad left/right — pick an action     Y — use it
LB — next idle Villager     RB — whole army     L2 — Town Center
Hold R2 — add to selection, or keep placing buildings"""
const HELP_MOUSE := """[b]Mac / keyboard and mouse[/b]
Click or drag — select     Double-click — all of that kind
Right-click, Control-click or two-finger click — move, gather, build, attack
W A S D, arrows or two-finger scroll — move the map     Pinch, wheel, + or - — zoom
1 to 6 — actions     . — next idle Villager     G — whole army     H — Town Center
Shift — add to selection, or keep placing buildings     Esc — cancel or menu"""

var sim: RefCounted
var camera: Camera3D
var selection: Array[int] = []
var actions: Array[Dictionary] = []
var focused_action := 0
var pad := false
var hover: Entity
var drag := Rect2()
var paint_radius_px := 0.0
var cursor := Vector2.ZERO
var prompt := ""

var _message := ""
var _message_left := 0.0
var _alarm_at := Vector2.INF
var _alarm_left := 0.0
var _map_texture: ImageTexture
var _map_left := 0.0
var _buttons: Array[Button] = []
var _menu := PanelContainer.new()
var _title := Label.new()
var _resume := Button.new()
var _restart := Button.new()
var _font: Font


func _init() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	_font = ThemeDB.fallback_font
	for i in 6:
		var b := Button.new()
		b.focus_mode = Control.FOCUS_NONE
		b.custom_minimum_size = Vector2(118, 84)
		b.add_theme_font_size_override("font_size", 17)
		b.pressed.connect(func() -> void: action_chosen.emit(i))
		add_child(b)
		_buttons.append(b)
	_build_menu()


func _build_menu() -> void:
	var style := StyleBoxFlat.new()
	style.bg_color = Color(0.07, 0.1, 0.13, 0.96)
	style.border_color = Color("e2b93b")
	style.set_border_width_all(2)
	style.set_corner_radius_all(10)
	style.set_content_margin_all(28)
	_menu.add_theme_stylebox_override("panel", style)
	var box := VBoxContainer.new()
	box.add_theme_constant_override("separation", 14)
	_title.add_theme_font_size_override("font_size", 38)
	_title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(_title)
	var goal := Label.new()
	goal.text = "Gather, build an army and destroy the red Town Center. Protect your own."
	goal.add_theme_font_size_override("font_size", 20)
	goal.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	box.add_child(goal)
	for text: String in [HELP_PAD, HELP_MOUSE]:
		var help := RichTextLabel.new()
		help.bbcode_enabled = true
		help.fit_content = true
		help.custom_minimum_size = Vector2(820, 0)
		help.mouse_filter = Control.MOUSE_FILTER_IGNORE
		for f: String in ["normal_font_size", "bold_font_size"]:
			help.add_theme_font_size_override(f, 18)
		help.text = text
		box.add_child(help)
	var quit := Button.new()
	quit.text = "Quit"
	_restart.text = "New map"
	for b: Button in [_resume, _restart, quit]:
		b.add_theme_font_size_override("font_size", 22)
		b.custom_minimum_size.y = 44
		box.add_child(b)
	_resume.pressed.connect(func() -> void: resume_pressed.emit())
	_restart.pressed.connect(func() -> void: restart_pressed.emit())
	quit.pressed.connect(func() -> void: get_tree().quit())
	_menu.add_child(box)
	_menu.set_anchors_and_offsets_preset(Control.PRESET_CENTER)
	_menu.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_menu.grow_vertical = Control.GROW_DIRECTION_BOTH
	add_child(_menu)


func open_menu(title: String, resume_text: String) -> void:
	_title.text = title
	_resume.text = resume_text
	_resume.visible = resume_text != ""
	_menu.show()
	(_resume if _resume.visible else _restart).grab_focus()


func close_menu() -> void:
	_menu.hide()
	get_viewport().gui_release_focus()


func say(text: String) -> void:
	_message = text
	_message_left = 3.0


func alarm(at: Vector2) -> void:
	say("You are under attack!")
	_alarm_at = at
	_alarm_left = 6.0


func map_rect() -> Rect2:
	return Rect2(12, size.y - MAP_PX - 12, MAP_PX, MAP_PX)


## True where the HUD covers the battlefield.
func covers(at: Vector2) -> bool:
	return _menu.visible or at.y < 46 or map_rect().grow(8).has_point(at) or (at.y > size.y - 112 and at.x > MAP_PX + 24)


func use_minimap(at: Vector2, command: bool) -> void:
	var r := map_rect()
	minimap_used.emit(((at - r.position) / r.size).clamp(Vector2.ZERO, Vector2.ONE) * Defs.MAP_SIZE, command)


func update(delta: float) -> void:
	_message_left -= delta
	_alarm_left -= delta
	_map_left -= delta
	if _map_left <= 0.0:
		_map_left = 0.25
		_paint_map()
	for i in _buttons.size():
		var b := _buttons[i]
		b.visible = i < actions.size() and not _menu.visible
		if not b.visible:
			continue
		var a := actions[i]
		b.text = "%s\n%s" % [a.name, _cost_text(a.get("cost", {}))] if a.has("cost") else a.name
		if not pad:
			b.text = "%d  %s" % [i + 1, b.text]
		b.position = Vector2(size.x - 12 - (actions.size() - i) * 124, size.y - 98)
		var poor: bool = a.has("cost") and not sim.can_afford(0, a.cost)
		b.modulate = Color(1, 1, 1, 0.5) if poor else Color.WHITE
	queue_redraw()


static func _cost_text(cost: Dictionary) -> String:
	var parts: Array[String] = []
	for r: String in cost:
		parts.append("%d %s" % [cost[r], r])
	return "\n".join(parts)


func _paint_map() -> void:
	var n := Defs.MAP_SIZE
	var img := Image.create(n, n, false, Image.FORMAT_RGB8)
	img.fill(Color("5f7540"))
	var tints := {"tree": Color("2c4d2a"), "berries": Color("c7304f"), "gold_mine": Color("f0cc4c")}
	for e: Entity in sim.nodes:
		img.fill_rect(Rect2i(e.cell, Vector2i(e.size, e.size)), tints[e.type])
	for e: Entity in sim.buildings:
		img.fill_rect(Rect2i(e.cell, Vector2i(e.size, e.size)), Models.TEAM[e.owner])
	for e: Entity in sim.units:
		img.fill_rect(Rect2i(Vector2i(e.pos), Vector2i(2, 2)), Models.TEAM[e.owner].lightened(0.3))
	if _map_texture == null:
		_map_texture = ImageTexture.create_from_image(img)
	else:
		_map_texture.update(img)


func _text(at: Vector2, text: String, px := 20, color := Color.WHITE) -> float:
	draw_string(_font, at, text, HORIZONTAL_ALIGNMENT_LEFT, -1, px, color)
	return _font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x


func _centered(y: float, text: String, px: int, color: Color) -> void:
	var w := _font.get_string_size(text, HORIZONTAL_ALIGNMENT_LEFT, -1, px).x
	draw_rect(Rect2(size.x * 0.5 - w * 0.5 - 14, y - px, w + 28, px * 1.5), BAR)
	_text(Vector2(size.x * 0.5 - w * 0.5, y), text, px, color)


func _draw() -> void:
	if sim == null or _menu.visible:
		return
	_draw_bars()
	_draw_top()
	_draw_bottom()
	if _message_left > 0.0:
		_centered(92, _message, 24, Color("ffe08a"))
	if drag.size.length() > 4.0:
		draw_rect(drag.abs(), Color(1, 1, 0.8, 0.12))
		draw_rect(drag.abs(), Color(1, 1, 0.8, 0.9), false, 2.0)
	if paint_radius_px > 0.0:
		draw_arc(cursor, paint_radius_px, 0, TAU, 48, Color(1, 1, 0.8, 0.9), 3.0)
	elif pad:
		for dir: Vector2 in [Vector2.LEFT, Vector2.RIGHT, Vector2.UP, Vector2.DOWN]:
			draw_line(cursor + dir * 8, cursor + dir * 20, Color(0, 0, 0, 0.6), 6.0)
			draw_line(cursor + dir * 9, cursor + dir * 19, Color.WHITE, 3.0)


func _draw_top() -> void:
	draw_rect(Rect2(0, 0, size.x, 44), BAR)
	var x := 16.0
	for r in Defs.RESOURCES:
		draw_circle(Vector2(x + 9, 22), 9, RES_COLORS[r])
		x += 26
		x += _text(Vector2(x, 29), "%s %d" % [r.capitalize(), sim.stock[0][r]]) + 28
	var used: int = sim.pop_used(0)
	var cap: int = sim.pop_cap(0)
	x += _text(Vector2(x, 29), "Population %d/%d" % [used, cap], 20, Color("ff9a80") if used >= cap else Color.WHITE) + 28
	var idle := 0
	for u: Entity in sim.units:
		idle += int(u.owner == 0 and u.type == "villager" and u.order == "idle")
	if idle > 0:
		_text(Vector2(x, 29), "%d idle (%s)" % [idle, "LB" if pad else "."], 20, Color("ffe08a"))
	var s: int = sim.tick / Defs.TICKS_PER_SECOND
	_text(Vector2(size.x - 160, 29), "%d:%02d   %s" % [s / 60, s % 60, "Menu" if pad else "Esc"])


func _draw_bottom() -> void:
	var r := map_rect()
	draw_rect(r.grow(6), BAR)
	draw_texture_rect(_map_texture, r, false)
	var scale_px := MAP_PX / Defs.MAP_SIZE
	var corners := PackedVector2Array()
	for c: Vector2 in [Vector2.ZERO, Vector2(size.x, 0), size, Vector2(0, size.y)]:
		var hit: Variant = Plane.PLANE_XZ.intersects_ray(camera.project_ray_origin(c), camera.project_ray_normal(c))
		if hit != null:
			corners.append((r.position + Vector2(hit.x, hit.z) * scale_px).clamp(r.position, r.end))
	if corners.size() == 4:
		corners.append(corners[0])
		draw_polyline(corners, Color.WHITE, 2.0)
	if _alarm_left > 0.0 and fmod(_alarm_left, 0.6) > 0.3:
		draw_arc(r.position + _alarm_at * scale_px, 10, 0, TAU, 20, Color("ff5040"), 3.0)

	var left := MAP_PX + 30.0
	draw_rect(Rect2(left - 6, size.y - 112, size.x - left, 106), BAR)
	var lines := _describe()
	_text(Vector2(left + 8, size.y - 80), lines[0], 22)
	_text(Vector2(left + 8, size.y - 52), lines[1], 18, Color("cfd8de"))
	if prompt != "":
		_text(Vector2(left + 8, size.y - 22), prompt, 18, Color("ffe08a"))
	if pad and focused_action < actions.size():
		var b := _buttons[focused_action]
		draw_rect(Rect2(b.position, b.size).grow(4), Color("ffe08a"), false, 4.0)
		draw_circle(b.position + Vector2(b.size.x - 2, 2), 14, Color("ffe08a"))
		_text(b.position + Vector2(b.size.x - 8, 9), "Y", 18, Color.BLACK)


func _describe() -> Array[String]:
	if selection.is_empty():
		if hover != null and hover.alive:
			return [_name_of(hover), _detail(hover)]
		return ["Nothing selected", ""]
	var first: Entity = sim.entity(selection[0])
	if first == null:
		return ["", ""]
	if selection.size() == 1:
		return [_name_of(first), _detail(first)]
	var counts := {}
	for id in selection:
		var e: Entity = sim.entity(id)
		if e != null:
			counts[e.def.name] = counts.get(e.def.name, 0) + 1
	var parts: Array[String] = []
	for k: String in counts:
		parts.append("%d %s" % [counts[k], k])
	return ["%d selected" % selection.size(), ", ".join(parts)]


func _name_of(e: Entity) -> String:
	return ("Enemy " if e.owner == 1 else "") + e.def.name


func _detail(e: Entity) -> String:
	if e.kind == Entity.Kind.NODE:
		return "%d %s left" % [ceilf(e.amount), e.def.gives]
	var out := "Health %d/%d" % [ceilf(e.hp), e.max_hp]
	if not e.built:
		out += "   Building %d%%" % (e.progress * 100)
	elif not e.queue.is_empty() and e.owner == 0:
		out += "   Training %s %d%%  (%d queued)" % [Defs.UNITS[e.queue[0]].name, e.progress * 100, e.queue.size()]
	elif e.carry >= 1.0:
		out += "   Carrying %d %s" % [e.carry, e.carry_type]
	return out


func _draw_bars() -> void:
	for list: Array in [sim.units, sim.buildings]:
		for e: Entity in list:
			if e.hp >= e.max_hp and not e.id in selection:
				continue
			var top := Vector3(e.pos.x, 1.6 if e.kind == Entity.Kind.UNIT else 1.0 + e.size * 0.8, e.pos.y)
			if camera.is_position_behind(top):
				continue
			var at := camera.unproject_position(top)
			if not Rect2(Vector2.ZERO, size).has_point(at):
				continue
			var w := 30.0 if e.kind == Entity.Kind.UNIT else 80.0
			draw_rect(Rect2(at.x - w / 2 - 1, at.y - 1, w + 2, 7), Color(0, 0, 0, 0.7))
			draw_rect(Rect2(at.x - w / 2, at.y, w * clampf(e.hp / e.max_hp, 0, 1), 5), Color("6fdc6a") if e.owner == 0 else Color("ff6a5a"))
