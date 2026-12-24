extends RefCounted
## One Unit, Building or Resource Node. Plain data; sim.gd owns all behaviour.

enum Kind { UNIT, BUILDING, NODE }

var id := 0
var kind := Kind.UNIT
var type := ""
var owner := -1
var pos := Vector2.ZERO
var prev_pos := Vector2.ZERO
var hp := 1.0
var max_hp := 1.0
var alive := true
var def: Dictionary = {}

# Buildings and Resource Nodes
var cell := Vector2i.ZERO
var size := 0
var built := true
var progress := 0.0
var amount := 0.0
var queue: Array[String] = []
var rally := Vector2.INF
var rally_target := 0

# Units
var order := "idle" ## idle, move, attack_move, attack, gather, return, build
var target := 0
var foe := 0
var dest := Vector2.ZERO
var home := Vector2.ZERO
var path := PackedVector2Array()
var path_i := 0
var slot := Vector2i(-1, -1)
var repath := 0
var next_attack := 0
var carry := 0.0
var carry_type := ""
var gather_type := ""
var gather_pos := Vector2.ZERO
var returning := false
var working := false


func is_military() -> bool:
	return kind == Kind.UNIT and type != "villager"
