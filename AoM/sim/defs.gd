extends RefCounted
## All tuning data. Times are in seconds, distances in cells, rates per second.

const TICKS_PER_SECOND := 20
const MAP_SIZE := 80
const POP_LIMIT := 100
const QUEUE_LIMIT := 5
const CARRY_LIMIT := 10.0
const RESOURCES: Array[String] = ["food", "wood", "gold"]
const START := {"food": 250.0, "wood": 250.0, "gold": 100.0}
const START_VILLAGERS := 5

const UNITS := {
	"villager": {"name": "Villager", "cost": {"food": 50}, "time": 12.0, "pop": 1, "hp": 45.0,
		"speed": 2.6, "attack": 3.0, "cooldown": 1.5, "range": 0.9, "sight": 0.0, "bonus": {"building": 0.5}},
	"spearman": {"name": "Spearman", "cost": {"food": 50, "wood": 20}, "time": 12.0, "pop": 1, "hp": 90.0,
		"speed": 2.4, "attack": 8.0, "cooldown": 1.2, "range": 0.9, "sight": 8.0, "bonus": {"cavalry": 2.5}},
	"archer": {"name": "Archer", "cost": {"wood": 40, "gold": 30}, "time": 14.0, "pop": 1, "hp": 55.0,
		"speed": 2.5, "attack": 7.0, "cooldown": 1.4, "range": 6.5, "sight": 9.0, "bonus": {"spearman": 1.6, "building": 0.3}},
	"cavalry": {"name": "Cavalry", "cost": {"food": 70, "gold": 40}, "time": 18.0, "pop": 2, "hp": 130.0,
		"speed": 4.0, "attack": 10.0, "cooldown": 1.3, "range": 1.0, "sight": 9.0, "bonus": {"archer": 1.6, "building": 0.6}},
}

const BUILDINGS := {
	"town_center": {"name": "Town Center", "cost": {}, "time": 1.0, "size": 4, "hp": 2400.0, "pop": 15,
		"dropoff": true, "trains": ["villager"], "attack": 10.0, "cooldown": 1.5, "range": 8.0},
	"house": {"name": "House", "cost": {"wood": 50}, "time": 12.0, "size": 2, "hp": 500.0, "pop": 10},
	"storehouse": {"name": "Storehouse", "cost": {"wood": 75}, "time": 12.0, "size": 2, "hp": 500.0, "dropoff": true},
	"farm": {"name": "Farm", "cost": {"wood": 60}, "time": 10.0, "size": 3, "hp": 200.0, "walkable": true, "gives": "food"},
	"barracks": {"name": "Barracks", "cost": {"wood": 150}, "time": 25.0, "size": 3, "hp": 1200.0,
		"trains": ["spearman", "archer", "cavalry"]},
}
const BUILDABLE: Array[String] = ["house", "storehouse", "farm", "barracks"]

const NODES := {
	"tree": {"name": "Tree", "gives": "wood", "amount": 100.0, "size": 1},
	"berries": {"name": "Berry Bush", "gives": "food", "amount": 200.0, "size": 1},
	"gold_mine": {"name": "Gold Mine", "gives": "gold", "amount": 1200.0, "size": 2},
}
const GATHER_RATE := {"tree": 0.75, "berries": 0.85, "gold_mine": 0.7, "farm": 0.6}


static func of(type: String) -> Dictionary:
	if UNITS.has(type):
		return UNITS[type]
	return BUILDINGS[type] if BUILDINGS.has(type) else NODES[type]
