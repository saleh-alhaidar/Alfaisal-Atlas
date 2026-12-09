var locate = {
  on: false,
  watchId: null,
  fix: null,
  building: null,
  floor: 0,
  follow: true,
  near: null,
  lastSpot: null,
  centred: false,
  denied: false,
  note: ''
};

var fitCache = { key: '', fit: null };

function buildingById(id) {
  return campus.buildings.filter(function (item) {
    return item.id === id;
  })[0];
}

function localMeters(lat, lng, lat0, lng0) {
  return [
    (lng - lng0) * Math.cos(lat0 * Math.PI / 180) * 111320,
    (lat - lat0) * 110540
  ];
}

function solve3(m, v) {
  var a = m.map(function (row, i) {
    return row.concat([v[i]]);
  });
  for (var i = 0; i < 3; i++) {
    var pivot = i;
    for (var r = i + 1; r < 3; r++) {
      if (Math.abs(a[r][i]) > Math.abs(a[pivot][i])) {
        pivot = r;
      }
    }
    var swap = a[i];
    a[i] = a[pivot];
    a[pivot] = swap;
    if (Math.abs(a[i][i]) < 1e-6) {
      return null;
    }
    for (var row = 0; row < 3; row++) {
      if (row !== i) {
        var factor = a[row][i] / a[i][i];
        for (var col = i; col < 4; col++) {
          a[row][col] -= factor * a[i][col];
        }
      }
    }
  }
  return [a[0][3] / a[0][0], a[1][3] / a[1][1], a[2][3] / a[2][2]];
}

function fitAnchors(anchors) {
  if (!anchors || anchors.length < 3) {
    return null;
  }
  var lat0 = anchors[0].lat;
  var lng0 = anchors[0].lng;
  var m = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  var vx = [0, 0, 0];
  var vy = [0, 0, 0];

  anchors.forEach(function (anchor) {
    var p = localMeters(anchor.lat, anchor.lng, lat0, lng0);
    var row = [p[0], p[1], 1];
    for (var i = 0; i < 3; i++) {
      for (var j = 0; j < 3; j++) {
        m[i][j] += row[i] * row[j];
      }
      vx[i] += row[i] * anchor.x;
      vy[i] += row[i] * anchor.y;
    }
  });

  var cx = solve3(m, vx);
  var cy = solve3(m, vy);
  if (!cx || !cy) {
    return null;
  }
  return { lat0: lat0, lng0: lng0, cx: cx, cy: cy };
}

function toPlan(fit, lat, lng) {
  var p = localMeters(lat, lng, fit.lat0, fit.lng0);
  return [
    fit.cx[0] * p[0] + fit.cx[1] * p[1] + fit.cx[2],
    fit.cy[0] * p[0] + fit.cy[1] * p[1] + fit.cy[2]
  ];
}

function fitError(anchors, fit, metersPerUnit) {
  var total = 0;
  anchors.forEach(function (anchor) {
    var spot = toPlan(fit, anchor.lat, anchor.lng);
    total += Math.hypot(spot[0] - anchor.x, spot[1] - anchor.y) * metersPerUnit;
  });
  return total / anchors.length;
}

function fitFor(buildingId) {
  var building = buildingById(buildingId);
  if (!building || !building.geo || !building.geo.anchors) {
    return null;
  }
  var key = buildingId + JSON.stringify(building.geo.anchors);
  if (fitCache.key !== key) {
    fitCache = { key: key, fit: fitAnchors(building.geo.anchors) };
  }
  return fitCache.fit;
}

function nearestRoomTo(x, y) {
  var best = null;
  var bestDistance = Infinity;
  var building = buildingById(locate.building);
  campus.rooms.forEach(function (room) {
    if (room.building !== locate.building || room.floor !== locate.floor) {
      return;
    }
    var distance = Math.hypot(room.door[0] - x, room.door[1] - y) * building.meters_per_unit;
    if (distance < bestDistance) {
      best = room;
      bestDistance = distance;
    }
  });
  return best ? { room: best, meters: bestDistance } : null;
}

function followFix() {
  var fix = locate.fix;
  if (!locate.follow || !fix || !fix.inside || fix.accuracy > 40) {
    return;
  }
  var found = nearestRoomTo(fix.x, fix.y);
  if (!found || found.meters > 30) {
    return;
  }
  var code = found.room.code;
  locate.near = code;

  if (code === state.dest) {
    state.message = 'You have arrived at ' + topLabel(found.room) + '.';
    drawRoute();
    return;
  }

  var building = buildingById(locate.building);
  var moved = !locate.lastSpot || Math.hypot(fix.x - locate.lastSpot[0], fix.y - locate.lastSpot[1]) * building.meters_per_unit > 4;
  if (code === state.start || !moved) {
    return;
  }

  locate.lastSpot = [fix.x, fix.y];
  var started = state.tripStart;
  state.start = code;
  computeRoute(false);
  if (state.route && started) {
    state.tripStart = started;
  }
  refresh();
}

function onFix(position) {
  var fit = fitFor(locate.building);
  var building = buildingById(locate.building);
  if (!fit || !building) {
    return;
  }
  var spot = toPlan(fit, position.coords.latitude, position.coords.longitude);
  var margin = 40;
  locate.fix = {
    x: spot[0],
    y: spot[1],
    accuracy: position.coords.accuracy,
    lat: position.coords.latitude,
    lng: position.coords.longitude,
    inside: spot[0] > -margin && spot[0] < building.width + margin && spot[1] > -margin && spot[1] < building.height + margin
  };
  locate.note = '';
  followFix();
  drawLocate();
  if (locate.fix.inside && !locate.centred) {
    locate.centred = true;
    state.building = locate.building;
    state.floor = locate.floor;
    changeView().then(function () {
      zoomToPoint(locate.fix.x, locate.fix.y);
    });
  } else {
    drawOverlay();
  }
}

function onFixError(error) {
  if (error.code === 1) {
    locate.note = 'Location permission was denied. Allow it in your browser settings, then press Try again.';
    locate.denied = true;
    stopLocate(true);
  } else if (error.code === 2) {
    locate.note = 'Your position is not available right now. Trying again…';
  } else {
    locate.note = 'Finding your position is taking a while. Trying again…';
  }
  drawLocate();
}

function startLocate() {
  if (!navigator.geolocation) {
    locate.note = 'This browser cannot read your location.';
    drawLocate();
    return;
  }
  if (!fitFor(state.building)) {
    locate.note = 'Live location is not set up for this building yet. An admin needs to calibrate it first (Admin, Location).';
    drawLocate();
    return;
  }
  locate.on = true;
  locate.denied = false;
  locate.centred = false;
  locate.note = '';
  locate.building = state.building;
  locate.floor = state.floor;
  locate.fix = null;
  locate.near = null;
  locate.lastSpot = null;
  locate.watchId = navigator.geolocation.watchPosition(onFix, onFixError, {
    enableHighAccuracy: true,
    maximumAge: 2000,
    timeout: 20000
  });
  drawLocate();
}

function stopLocate(keepNote) {
  if (locate.watchId !== null) {
    navigator.geolocation.clearWatch(locate.watchId);
  }
  locate.watchId = null;
  locate.on = false;
  locate.fix = null;
  locate.near = null;
  if (!keepNote) {
    locate.note = '';
  }
  drawLocate();
  drawOverlay();
}

function locateText() {
  var fix = locate.fix;
  if (locate.note) {
    return locate.note;
  }
  if (!fix) {
    return 'Finding your position…';
  }
  var accuracy = '±' + Math.round(fix.accuracy) + ' m';
  if (!fix.inside) {
    return 'You seem to be outside the building (' + accuracy + ').';
  }
  var text = locate.near ? 'Near ' + locate.near + ' · ' + accuracy : 'Position found · ' + accuracy;
  if (fix.accuracy > 40) {
    text += ' · weak signal, the route will not move yet';
  }
  return text;
}

function drawLocate() {
  var box = byId('locate-status');
  if (!locate.on && !locate.note) {
    box.hidden = true;
    return;
  }

  var html = '<p class="locate-text">' + esc(locateText()) + '</p>';
  if (locate.on) {
    html += '<div class="locate-row"><span class="label">I am on</span><div class="segment">';
    floorsOf(locate.building).forEach(function (floor) {
      html += '<button data-action="locate-floor" data-value="' + floor + '" aria-pressed="' + (floor === locate.floor) + '">' + floorName(floor) + '</button>';
    });
    html += '</div>';
    html += '<button class="button small" data-action="locate-follow" aria-pressed="' + locate.follow + '">Follow me: ' + (locate.follow ? 'on' : 'off') + '</button>';
    html += '<button class="button small" data-action="locate-centre">Show me</button></div>';
  }
  if (!locate.on) {
    html += '<div class="locate-row"><button class="button small" data-action="locate">Try again</button></div>';
  }
  box.innerHTML = html;
  box.hidden = false;
}

function locationHtml(u) {
  var fix = locate.fix;
  if (!locate.on || !fix || !fix.inside || state.building !== locate.building || state.floor !== locate.floor) {
    return '';
  }
  var building = buildingById(locate.building);
  var ring = Math.min(fix.accuracy / building.meters_per_unit, 120);
  return '<g class="you">' +
    '<circle class="you-ring" cx="' + fix.x + '" cy="' + fix.y + '" r="' + ring + '"/>' +
    '<circle class="you-dot" cx="' + fix.x + '" cy="' + fix.y + '" r="' + 7 * u + '"/></g>';
}

function locateAction(action, value) {
  if (action === 'locate') {
    if (!locate.on) {
      startLocate();
    }
  } else if (action === 'locate-floor') {
    locate.floor = Number(value);
    locate.near = null;
    locate.lastSpot = null;
    followFix();
    drawLocate();
    drawOverlay();
  } else if (action === 'locate-follow') {
    locate.follow = !locate.follow;
    locate.lastSpot = null;
    followFix();
    drawLocate();
  } else if (action === 'locate-centre') {
    if (locate.fix && locate.fix.inside) {
      state.building = locate.building;
      state.floor = locate.floor;
      changeView().then(function () {
        zoomToPoint(locate.fix.x, locate.fix.y);
      });
    }
  }
}

function parseCoords(text) {
  var parts = String(text || '').split(/[\s,;]+/).filter(Boolean).map(Number);
  if (parts.length !== 2 || !isFinite(parts[0]) || !isFinite(parts[1])) {
    return null;
  }
  if (Math.abs(parts[0]) > 90 || Math.abs(parts[1]) > 180) {
    return null;
  }
  return parts;
}

function loadAnchors() {
  var building = buildingById(state.building);
  admin.anchors = building && building.geo && building.geo.anchors ? building.geo.anchors.map(function (anchor) {
    return { x: anchor.x, y: anchor.y, lat: anchor.lat, lng: anchor.lng };
  }) : [];
  admin.geoText = '';
}

function geoPanel() {
  var building = buildingById(state.building);
  var html = '<p class="hint">Calibration ties the plan to real coordinates so the blue dot lands in the right place. Add at least 3 spots that are not in a straight line. For each one, enter its coordinates (right-click the spot in Google Maps and copy the numbers, or press Use my position while standing there). Then press Place on map and tap the same spot on the plan.</p>';
  html += '<div class="form"><label>Coordinates (latitude, longitude)<input id="geo-text" data-admin="geoText" value="' + esc(admin.geoText || '') + '" placeholder="24.123456, 46.123456" autocomplete="off"></label></div>';
  html += '<div class="admin-actions">';
  html += '<button class="button small" data-action="admin-geo-here">Use my position</button>';
  html += toolButton('admin-tool', 'anchor', 'Place on map', admin.tool === 'anchor');
  html += '</div>';

  html += '<ul class="geo-list">';
  admin.anchors.forEach(function (anchor, i) {
    html += '<li><span>' + (i + 1) + ' · plan ' + Math.round(anchor.x) + ', ' + Math.round(anchor.y) + ' → ' + anchor.lat.toFixed(6) + ', ' + anchor.lng.toFixed(6) + '</span><button class="button small" data-action="admin-geo-del" data-value="' + i + '">Remove</button></li>';
  });
  html += '</ul>';

  if (admin.anchors.length >= 3) {
    var fit = fitAnchors(admin.anchors);
    if (!fit) {
      html += '<p class="hint">These spots are in a straight line. Add one that is off to the side.</p>';
    } else {
      html += '<p class="hint">Average error at these spots: ' + fitError(admin.anchors, fit, building.meters_per_unit).toFixed(1) + ' m. A good calibration is under 5 m.</p>';
    }
  } else {
    html += '<p class="hint">' + admin.anchors.length + ' of 3 spots added.</p>';
  }

  html += '<div class="admin-actions"><button class="button small primary" data-action="admin-geo-save"' + (admin.anchors.length >= 3 ? '' : ' disabled') + '>Save calibration</button>';
  html += '<button class="button small" data-action="admin-geo-clear">Clear spots</button></div>';
  return html;
}

function geoOverlay(u) {
  var html = '';
  admin.anchors.forEach(function (anchor, i) {
    html += '<g class="anchor"><circle cx="' + anchor.x + '" cy="' + anchor.y + '" r="' + 10 * u + '"/><text x="' + anchor.x + '" y="' + anchor.y + '" style="font-size:' + 11 * u + 'px">' + (i + 1) + '</text></g>';
  });
  return html;
}

function geoClick(event) {
  var spot = svgPoint(event);
  var pair = parseCoords(admin.geoText);
  admin.tool = 'select';
  if (!pair) {
    admin.status = 'Enter the coordinates first, like 24.123456, 46.123456.';
  } else {
    admin.anchors.push({ x: Math.round(spot.x * 10) / 10, y: Math.round(spot.y * 10) / 10, lat: pair[0], lng: pair[1] });
    admin.geoText = '';
    admin.status = 'Spot added. Save when you have at least 3.';
  }
  drawAdminPanel();
  drawOverlay();
}

function geoAction(action, value) {
  if (action === 'admin-geo-here') {
    if (!navigator.geolocation) {
      admin.status = 'This browser cannot read your location.';
      drawAdminPanel();
      return;
    }
    if (locate.on && locate.fix) {
      admin.geoText = locate.fix.lat.toFixed(6) + ', ' + locate.fix.lng.toFixed(6);
      admin.status = 'Position filled in (±' + Math.round(locate.fix.accuracy) + ' m). Now press Place on map and tap where you stand.';
      drawAdminPanel();
      return;
    }
    admin.status = 'Reading your position…';
    drawAdminPanel();
    navigator.geolocation.getCurrentPosition(function (position) {
      admin.geoText = position.coords.latitude.toFixed(6) + ', ' + position.coords.longitude.toFixed(6);
      admin.status = 'Position filled in (±' + Math.round(position.coords.accuracy) + ' m). Now press Place on map and tap where you stand.';
      drawAdminPanel();
    }, function (error) {
      admin.status = 'Could not read your position: ' + error.message;
      drawAdminPanel();
    }, { enableHighAccuracy: true, timeout: 20000 });
  } else if (action === 'admin-geo-del') {
    admin.anchors.splice(Number(value), 1);
    drawAdminPanel();
    drawOverlay();
  } else if (action === 'admin-geo-clear') {
    admin.anchors = [];
    drawAdminPanel();
    drawOverlay();
  } else if (action === 'admin-geo-save') {
    var anchors = admin.anchors.slice();
    adminRun(function () {
      return saveGeo(state.building, { anchors: anchors });
    }, 'Calibration saved.');
  }
}
