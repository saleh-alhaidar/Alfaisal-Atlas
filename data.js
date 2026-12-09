var MAP_WIDTH = 661;
var MAP_HEIGHT = 684;
var METERS_PER_UNIT = 0.15;
var COURTYARD_METERS = 60;

function floorLabel(floor) {
  return floor === 0 ? 'G' : String(floor);
}

function floorName(floor) {
  return floor === 0 ? 'Ground floor' : 'Floor ' + floor;
}

function topLabel(room) {
  return room.is_entrance ? 'ENTRANCE' : room.code;
}

function bottomLabel(room) {
  return room.is_entrance ? 'Wing ' + room.building : room.name;
}

function demoCampus() {
  var business = businessWing();

  return {
    version: 'business-9',
    buildings: [business.building],
    rooms: business.rooms,
    nodes: business.nodes,
    edges: business.edges,
    maps: { 'BG-0': { text: business.maps['BG-0'] }, 'BG-1': { text: business.maps['BG-1'] } }
  };
}
