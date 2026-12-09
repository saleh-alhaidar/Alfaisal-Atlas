var admin = {
  tab: 'rooms',
  tool: 'select',
  draft: null,
  linkFrom: null,
  kind: 'hall',
  linkKey: '',
  status: '',
  trips: [],
  versions: [],
  anchors: [],
  geoText: '',
  channel: null
};

var ADMIN_TABS = [
  ['rooms', 'Rooms'],
  ['paths', 'Paths'],
  ['maps', 'Plans'],
  ['geo', 'Location'],
  ['trips', 'Live trips'],
  ['data', 'Data']
];

var PATH_TOOLS = [
  ['select', 'Look'],
  ['node-add', 'Add point'],
  ['link', 'Link points'],
  ['node-del', 'Delete point'],
  ['edge-del', 'Delete link']
];

var PATH_HINTS = {
  'select': 'Points and links are drawn on the plan. Pick a tool to change them.',
  'node-add': 'Tap the plan to add a point of the chosen type.',
  'link': 'Tap two points to join them with a walkable link.',
  'node-del': 'Tap a point to delete it and its links.',
  'edge-del': 'Tap a link to delete it.'
};

function nodesInView() {
  return campus.nodes.filter(function (node) {
    return node.building === state.building && node.floor === state.floor;
  });
}

function roomsInView() {
  return campus.rooms.filter(function (room) {
    return room.building === state.building && room.floor === state.floor;
  }).sort(function (a, b) {
    return a.code < b.code ? -1 : 1;
  });
}

function nearestNode(x, y) {
  var best = null;
  var bestDistance = Infinity;
  nodesInView().forEach(function (node) {
    var distance = Math.hypot(node.x - x, node.y - y);
    if (distance < bestDistance) {
      best = node;
      bestDistance = distance;
    }
  });
  return best ? best.id : null;
}

function newDraft() {
  return { isNew: true, code: '', name: '', svg_id: '', is_entrance: false, door: [Math.round(base.x + base.w / 2), Math.round(base.y + base.h / 2)], node: null };
}

function draftFromRoom(room) {
  return { isNew: false, code: room.code, name: room.name, svg_id: room.svg_id || '', is_entrance: room.is_entrance, door: room.door.slice(), node: room.node };
}

function adminPickRoom(code) {
  if (admin.tab !== 'rooms') {
    return;
  }
  admin.draft = draftFromRoom(roomIndex[code]);
  admin.tool = 'select';
  drawAdminPanel();
}

function toolButton(action, value, text, active) {
  return '<button class="button small" data-action="' + action + '" data-value="' + value + '" aria-pressed="' + active + '">' + text + '</button>';
}

function roomsPanel() {
  var html = '<div class="admin-list">';
  roomsInView().forEach(function (room) {
    var missing = unmapped.indexOf(room) !== -1;
    var picked = admin.draft && !admin.draft.isNew && admin.draft.code === room.code;
    html += '<button class="chip" data-action="admin-room" data-value="' + esc(room.code) + '" aria-pressed="' + picked + '">' +
      esc(room.code) + (missing ? ' <b title="No matching shape on the plan">!</b>' : '') + '</button>';
  });
  html += '</div>';

  if (unmapped.length) {
    html += '<p class="hint">Rooms marked ! have no shape on this plan yet. Select one and use Pick shape.</p>';
  }

  html += '<div class="admin-actions"><button class="button small" data-action="admin-new">New room</button></div>';

  var d = admin.draft;
  if (!d) {
    return html + '<p class="hint">Select a room from the list or the plan, or add a new one.</p>';
  }

  html += '<div class="form">' +
    '<label>Code<input data-field="code" value="' + esc(d.code) + '"' + (d.isNew ? '' : ' disabled') + '></label>' +
    '<label>Name<input data-field="name" value="' + esc(d.name) + '"></label>' +
    '<label>SVG element id<input data-field="svg_id" value="' + esc(d.svg_id) + '"></label>' +
    '<label class="check"><input type="checkbox" data-field="is_entrance"' + (d.is_entrance ? ' checked' : '') + '> Wing entrance</label>' +
    '<p class="muted">Door at ' + d.door[0] + ', ' + d.door[1] + ' · ' + (d.node ? 'linked to a path point' : 'not linked to a path point') + '</p>' +
    '</div>';

  html += '<div class="admin-actions">' +
    toolButton('admin-tool', 'door', 'Place door', admin.tool === 'door') +
    toolButton('admin-tool', 'shape', 'Pick shape', admin.tool === 'shape') +
    '<button class="button small primary" data-action="admin-save-room">Save room</button>' +
    (d.isNew ? '' : '<button class="button small" data-action="admin-del-room">Delete room</button>') +
    '</div>';

  if (admin.tool === 'door') {
    html += '<p class="hint">Tap the plan where the door is. It links to the nearest path point.</p>';
  } else if (admin.tool === 'shape') {
    html += '<p class="hint">Tap the room shape on the plan to copy its element id.</p>';
  }

  return html;
}

function pathsPanel() {
  var html = '<div class="admin-actions">';
  PATH_TOOLS.forEach(function (tool) {
    html += toolButton('admin-tool', tool[0], tool[1], admin.tool === tool[0]);
  });
  html += '</div>';

  html += '<div class="form row">' +
    '<label>Point type<select data-admin="kind">' +
    ['hall', 'stairs', 'lift', 'entrance'].map(function (kind) {
      return '<option value="' + kind + '"' + (admin.kind === kind ? ' selected' : '') + '>' + kind + '</option>';
    }).join('') +
    '</select></label>' +
    '<label>Link key<input data-admin="linkKey" value="' + esc(admin.linkKey) + '" placeholder="e.g. B-stairs"></label>' +
    '</div>';

  html += '<p class="hint">' + PATH_HINTS[admin.tool] + ' Stairs and lift points with the same link key join across floors. Entrance points with the same key join across wings.</p>';

  var nodes = nodesInView().length;
  var ids = {};
  nodesInView().forEach(function (node) {
    ids[node.id] = true;
  });
  var edges = campus.edges.filter(function (edge) {
    return ids[edge.a] && ids[edge.b];
  }).length;

  return html + '<p class="muted">This floor: ' + nodes + ' points, ' + edges + ' links.</p>';
}

function mapsPanel() {
  var html = '<p class="muted">Upload an SVG plan for ' + esc(buildingLabel(state.building)) + ' · ' + floorName(state.floor) +
    '. Give each room shape an id, then match it on the Rooms tab. Use presentation attributes, not style blocks.</p>';

  html += '<div class="form"><input type="file" id="map-file" accept=".svg,image/svg+xml"></div>';
  html += '<div class="admin-actions"><button class="button small primary" data-action="admin-upload">Upload plan</button></div>';

  if (admin.versions.length) {
    html += '<ul class="versions">';
    admin.versions.forEach(function (version) {
      html += '<li><span>Version ' + version.version + (version.is_active ? ' · live' : '') + '</span>' +
        (version.is_active ? '' : '<button class="button small" data-action="admin-activate" data-value="' + version.id + '">Make live</button>') + '</li>';
    });
    html += '</ul>';
  }

  return html;
}

function tripsPanel() {
  var html = '<p class="muted">New trips appear here as students finish routes. No account details are stored with them.</p>';

  if (!admin.trips.length) {
    return html + '<p class="hint">No trips recorded yet.</p>';
  }

  html += '<ul class="versions">';
  admin.trips.forEach(function (trip) {
    html += '<li><span><b>' + esc(trip.from_code) + '</b> → <b>' + esc(trip.to_code) + '</b>' + (trip.step_free ? ' · step-free' : '') + '</span>' +
      '<span class="muted">' + trip.seconds + ' s · ' + new Date(trip.created_at).toLocaleTimeString() + '</span></li>';
  });
  return html + '</ul>';
}

function dataPanel() {
  var html = '<p class="muted">' + campus.buildings.length + (campus.buildings.length === 1 ? ' building · ' : ' buildings · ') + campus.rooms.length + ' rooms · ' + campus.nodes.length + ' path points · ' + campus.edges.length + ' links</p>';
  html += '<div class="admin-actions"><button class="button small primary" data-action="admin-seed">' + (DEMO ? 'Reset demo data' : 'Load sample campus') + '</button></div>';
  html += '<p class="hint">' + (DEMO ? 'Demo data lives in this browser only.' : 'Sample loading only works while the database has no buildings.') + '</p>';
  return html;
}

function buildingLabel(id) {
  var building = campus.buildings.filter(function (item) {
    return item.id === id;
  })[0];
  return building ? building.name : '';
}

function drawAdminPanel() {
  if (!session || session.role !== 'admin') {
    return;
  }

  var html = '<div class="admin-head"><h2>Admin</h2><div class="segment">';
  ADMIN_TABS.forEach(function (tab) {
    html += '<button data-action="admin-tab" data-value="' + tab[0] + '" aria-pressed="' + (admin.tab === tab[0]) + '">' + tab[1] + '</button>';
  });
  html += '</div></div>';

  if (!campus.buildings.length && admin.tab !== 'data') {
    html += '<p class="hint">There is no campus data yet. Open the Data tab to load the sample campus.</p>';
  } else if (admin.tab === 'rooms') {
    html += roomsPanel();
  } else if (admin.tab === 'paths') {
    html += pathsPanel();
  } else if (admin.tab === 'maps') {
    html += mapsPanel();
  } else if (admin.tab === 'geo') {
    html += geoPanel();
  } else if (admin.tab === 'trips') {
    html += tripsPanel();
  } else {
    html += dataPanel();
  }

  html += '<p class="admin-status" role="status">' + esc(admin.status) + '</p>';
  byId('admin').innerHTML = html;
}

async function adminRun(job, done, after) {
  admin.status = 'Working…';
  drawAdminPanel();
  try {
    await job();
    await reloadCampus();
    if (after) {
      after();
    }
    admin.status = done || 'Saved.';
  } catch (error) {
    admin.status = 'Error: ' + error.message;
  }
  drawAdminPanel();
}

function saveDraft() {
  var d = admin.draft;
  var code = d.code.trim();
  if (!code || !d.name.trim()) {
    admin.status = 'A room needs a code and a name.';
    drawAdminPanel();
    return;
  }
  if (d.isNew && roomIndex[code]) {
    admin.status = 'That code is already used.';
    drawAdminPanel();
    return;
  }

  var room = {
    code: code,
    building: state.building,
    floor: state.floor,
    name: d.name.trim(),
    svg_id: d.svg_id.trim(),
    door: d.door,
    node: d.node || nearestNode(d.door[0], d.door[1]),
    is_entrance: d.is_entrance
  };

  adminRun(function () {
    return saveRoom(room);
  }, 'Room saved.', function () {
    admin.draft = draftFromRoom(roomIndex[code] || room);
  });
}

async function loadTrips() {
  try {
    admin.trips = await listTrips();
  } catch (error) {
    admin.status = 'Error: ' + error.message;
  }
  drawAdminPanel();
}

async function loadVersions() {
  try {
    admin.versions = await listVersions(state.building, state.floor);
  } catch (error) {
    admin.versions = [];
  }
  drawAdminPanel();
}

function onTripArrived(trip) {
  admin.trips.unshift(trip);
  admin.trips = admin.trips.slice(0, 30);
  if (admin.tab === 'trips') {
    drawAdminPanel();
  }
}

async function uploadSelectedMap() {
  var input = byId('map-file');
  var file = input && input.files[0];
  if (!file) {
    admin.status = 'Choose an SVG file first.';
    drawAdminPanel();
    return;
  }

  var text = await file.text();
  try {
    cleanSvg(text);
  } catch (error) {
    admin.status = error.message;
    drawAdminPanel();
    return;
  }

  await adminRun(function () {
    return uploadMap(state.building, state.floor, text);
  }, 'Plan uploaded and live.');
  loadVersions();
}

function adminOverlay(u) {
  var html = '';
  var ids = {};
  var nodes = nodesInView();

  nodes.forEach(function (node) {
    ids[node.id] = node;
  });

  campus.edges.forEach(function (edge) {
    var a = ids[edge.a];
    var b = ids[edge.b];
    if (a && b) {
      html += '<line class="edge-hit" data-edge="' + edge.id + '" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" style="stroke-width:' + 14 * u + 'px"/>';
      html += '<line class="edge-line" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '" style="stroke-width:' + 3 * u + 'px"/>';
    }
  });

  nodes.forEach(function (node) {
    html += '<circle class="node ' + node.kind + (admin.linkFrom === node.id ? ' picked' : '') + '" data-node="' + node.id +
      '" cx="' + node.x + '" cy="' + node.y + '" r="' + 8 * u + '"><title>' + esc(node.kind + (node.link_key ? ' · ' + node.link_key : '')) + '</title></circle>';
  });

  return html;
}

function adminClick(event) {
  if (admin.tab === 'paths') {
    var nodeElement = event.target.closest('[data-node]');
    var edgeElement = event.target.closest('[data-edge]');

    if (admin.tool === 'node-add' && !nodeElement) {
      var point = svgPoint(event);
      var node = { id: newId(), building: state.building, floor: state.floor, x: point.x, y: point.y, kind: admin.kind, link_key: admin.linkKey.trim() || null };
      adminRun(function () {
        return saveNode(node);
      }, 'Point added.');
      return true;
    }

    if (admin.tool === 'link' && nodeElement) {
      var id = nodeElement.getAttribute('data-node');
      if (!admin.linkFrom || admin.linkFrom === id) {
        admin.linkFrom = admin.linkFrom === id ? null : id;
        drawOverlay();
        return true;
      }
      var from = admin.linkFrom;
      admin.linkFrom = null;
      var exists = campus.edges.some(function (edge) {
        return (edge.a === from && edge.b === id) || (edge.a === id && edge.b === from);
      });
      if (exists) {
        admin.status = 'Those points are already linked.';
        drawAdminPanel();
        drawOverlay();
        return true;
      }
      adminRun(function () {
        return saveEdge(from, id);
      }, 'Link added.');
      return true;
    }

    if (admin.tool === 'node-del' && nodeElement) {
      var nodeId = nodeElement.getAttribute('data-node');
      adminRun(function () {
        return removeNode(nodeId);
      }, 'Point deleted.');
      return true;
    }

    if (admin.tool === 'edge-del' && edgeElement) {
      var edgeId = edgeElement.getAttribute('data-edge');
      adminRun(function () {
        return removeEdge(edgeId);
      }, 'Link deleted.');
      return true;
    }

    return admin.tool !== 'select';
  }

  if (admin.tab === 'geo' && admin.tool === 'anchor') {
    geoClick(event);
    return true;
  }

  if (admin.tab === 'rooms' && admin.draft && admin.tool === 'door') {
    var spot = svgPoint(event);
    admin.draft.door = [spot.x, spot.y];
    admin.draft.node = nearestNode(spot.x, spot.y);
    admin.tool = 'select';
    admin.status = 'Door placed. Save the room to keep it.';
    drawAdminPanel();
    return true;
  }

  if (admin.tab === 'rooms' && admin.draft && admin.tool === 'shape') {
    var shape = event.target.closest('[id]');
    if (shape && planLayer.contains(shape) && shape !== planLayer) {
      admin.draft.svg_id = shape.getAttribute('id');
      admin.tool = 'select';
      admin.status = 'Shape picked. Save the room to keep it.';
      drawAdminPanel();
    }
    return true;
  }

  return false;
}

function adminAction(action, value) {
  if (action === 'admin-tab') {
    admin.tab = value;
    admin.tool = 'select';
    admin.linkFrom = null;
    admin.status = '';
    drawAdminPanel();
    drawOverlay();
    if (value === 'geo') {
      loadAnchors();
      drawAdminPanel();
      drawOverlay();
    }
    if (value === 'trips') {
      loadTrips();
    } else if (value === 'maps') {
      loadVersions();
    }
  } else if (action.indexOf('admin-geo') === 0) {
    geoAction(action, value);
  } else if (action === 'admin-room') {
    selectRoom(value);
  } else if (action === 'admin-new') {
    admin.draft = newDraft();
    admin.tool = 'select';
    drawAdminPanel();
  } else if (action === 'admin-tool') {
    admin.tool = admin.tool === value ? 'select' : value;
    admin.linkFrom = null;
    drawAdminPanel();
    drawOverlay();
  } else if (action === 'admin-save-room') {
    saveDraft();
  } else if (action === 'admin-del-room') {
    var code = admin.draft.code;
    admin.draft = null;
    adminRun(function () {
      return removeRoom(code);
    }, 'Room deleted.');
  } else if (action === 'admin-upload') {
    uploadSelectedMap();
  } else if (action === 'admin-activate') {
    adminRun(function () {
      return activateVersion(value, state.building, state.floor);
    }, 'Version is live.').then(loadVersions);
  } else if (action === 'admin-seed') {
    adminRun(seedCampus, DEMO ? 'Demo data reset.' : 'Sample campus loaded.');
  }
}

document.addEventListener('input', function (event) {
  var field = event.target.getAttribute('data-field');
  var setting = event.target.getAttribute('data-admin');

  if (field && admin.draft) {
    admin.draft[field] = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
  }
  if (setting) {
    admin[setting] = event.target.value;
  }
});
