var mapSvg = document.getElementById('map');
var planLayer = document.getElementById('plan');
var overlayLayer = document.getElementById('overlay');

var base = { x: 0, y: 0, w: MAP_WIDTH, h: MAP_HEIGHT };
var view = { zoom: 1, x: 0, y: 0 };
var drag = null;
var dragMoved = false;
var mapToken = 0;
var unmapped = [];

function byId(id) {
  return document.getElementById(id);
}

function esc(text) {
  return String(text === null || text === undefined ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanSvg(text) {
  var doc = new DOMParser().parseFromString(text, 'image/svg+xml');
  var root = doc.documentElement;

  if (!root || root.nodeName.toLowerCase() !== 'svg' || doc.querySelector('parsererror')) {
    throw new Error('That file is not a valid SVG.');
  }

  root.querySelectorAll('script, foreignObject, style, iframe, object, embed, audio, video, animate, set').forEach(function (item) {
    item.remove();
  });

  var everything = Array.prototype.slice.call(root.querySelectorAll('*'));
  everything.push(root);
  everything.forEach(function (item) {
    Array.prototype.slice.call(item.attributes).forEach(function (attribute) {
      var name = attribute.name.toLowerCase();
      var isLink = name === 'href' || name === 'xlink:href';
      if (name.indexOf('on') === 0 || (isLink && attribute.value.charAt(0) !== '#')) {
        item.removeAttribute(attribute.name);
      }
    });
  });

  var box = { x: 0, y: 0, w: MAP_WIDTH, h: MAP_HEIGHT };
  var parts = (root.getAttribute('viewBox') || '').split(/[\s,]+/).map(Number);

  if (parts.length === 4 && parts[2] > 0 && parts[3] > 0 && parts.every(isFinite)) {
    box = { x: parts[0], y: parts[1], w: parts[2], h: parts[3] };
  } else if (parseFloat(root.getAttribute('width')) > 0 && parseFloat(root.getAttribute('height')) > 0) {
    box = { x: 0, y: 0, w: parseFloat(root.getAttribute('width')), h: parseFloat(root.getAttribute('height')) };
  }

  var serializer = new XMLSerializer();
  box.inner = Array.prototype.map.call(root.childNodes, function (child) {
    return serializer.serializeToString(child);
  }).join('');

  return box;
}

function applyView() {
  var width = base.w / view.zoom;
  var height = base.h / view.zoom;
  view.x = Math.min(Math.max(view.x, base.x), base.x + base.w - width);
  view.y = Math.min(Math.max(view.y, base.y), base.y + base.h - height);
  mapSvg.setAttribute('viewBox', view.x + ' ' + view.y + ' ' + width + ' ' + height);
  mapSvg.style.setProperty('--u', base.w / MAP_WIDTH);
  mapSvg.style.touchAction = view.zoom > 1 ? 'none' : 'pan-y';
  mapSvg.style.cursor = view.zoom > 1 ? 'grab' : 'default';
  byId('zoom-in').disabled = view.zoom >= 4;
  byId('zoom-out').disabled = view.zoom <= 1;
  byId('zoom-reset').disabled = view.zoom === 1;
}

function resetView() {
  view.zoom = 1;
  view.x = base.x;
  view.y = base.y;
  applyView();
}

function setBase(box) {
  var changed = box.x !== base.x || box.y !== base.y || box.w !== base.w || box.h !== base.h;
  base = { x: box.x, y: box.y, w: box.w, h: box.h };
  if (changed) {
    resetView();
  } else {
    applyView();
  }
}

function zoomBy(factor) {
  var centerX = view.x + base.w / view.zoom / 2;
  var centerY = view.y + base.h / view.zoom / 2;
  view.zoom = Math.min(4, Math.max(1, view.zoom * factor));
  view.x = centerX - base.w / view.zoom / 2;
  view.y = centerY - base.h / view.zoom / 2;
  applyView();
}

function zoomToPoint(x, y) {
  view.zoom = 2;
  view.x = x - base.w / view.zoom / 2;
  view.y = y - base.h / view.zoom / 2;
  applyView();
}

async function showFloor(buildingId, floor) {
  var token = ++mapToken;
  var building = campus.buildings.filter(function (item) {
    return item.id === buildingId;
  })[0];
  var text = null;
  var problem = '';

  if (!building) {
    planLayer.innerHTML = '';
    return 'empty';
  }

  try {
    text = await loadMap(campus, buildingId, floor);
  } catch (error) {
    problem = 'This plan could not be downloaded. Check your connection.';
  }

  if (token !== mapToken) {
    return 'stale';
  }

  if (!text) {
    planLayer.innerHTML = '';
    setBase({ x: 0, y: 0, w: building.width, h: building.height });
    byId('map-note').textContent = problem || 'No plan has been uploaded for this floor yet.';
    byId('map-note').hidden = false;
    return 'missing';
  }

  try {
    var clean = cleanSvg(text);
    planLayer.innerHTML = clean.inner;
    setBase(clean);
    byId('map-note').hidden = true;
    return 'ok';
  } catch (error) {
    planLayer.innerHTML = '';
    byId('map-note').textContent = 'The plan file for this floor is not a valid SVG.';
    byId('map-note').hidden = false;
    return 'invalid';
  }
}

function roomElement(room) {
  if (!room.svg_id) {
    return null;
  }
  return planLayer.querySelector('[id="' + room.svg_id.replace(/"/g, '') + '"]');
}

function decorateRooms() {
  unmapped = [];

  campus.rooms.forEach(function (room) {
    if (room.building !== state.building || room.floor !== state.floor) {
      return;
    }

    var element = roomElement(room);
    if (!element) {
      unmapped.push(room);
      return;
    }

    var isShape = element.tagName.toLowerCase() !== 'g' || !element.querySelector('.box');
    element.setAttribute('data-id', room.code);
    element.setAttribute('tabindex', '0');
    element.setAttribute('role', 'button');
    element.setAttribute('aria-label', topLabel(room) + ', ' + room.name);
    element.classList.add('room');
    element.classList.toggle('shape', isShape);
    element.classList.toggle('entrance', room.is_entrance);
    element.classList.toggle('selected', room.code === state.selected);
    element.classList.toggle('start', room.code === state.start);
    element.classList.toggle('dest', room.code === state.dest);
  });
}

function roomCenter(room) {
  var element = roomElement(room);
  if (element) {
    try {
      var box = element.getBBox();
      return [box.x + box.width / 2, box.y + box.height / 2];
    } catch (error) {
      return room.door;
    }
  }
  return room.door;
}

function pinPoint(room, u) {
  var element = roomElement(room);
  if (element) {
    try {
      var box = element.getBBox();
      return [box.x + box.width - 20 * u, box.y + 20 * u];
    } catch (error) {
      return room.door;
    }
  }
  return room.door;
}

function pinHtml(room, letter, className, u) {
  if (!room || room.building !== state.building || room.floor !== state.floor) {
    return '';
  }
  var point = pinPoint(room, u);
  return '<g class="pin ' + className + '"><circle cx="' + point[0] + '" cy="' + point[1] + '" r="' + 12 * u + '"/>' +
    '<text x="' + point[0] + '" y="' + point[1] + '" style="font-size:' + 12 * u + 'px">' + letter + '</text></g>';
}

function drawOverlay() {
  var u = base.w / MAP_WIDTH;
  var html = '';

  campus.rooms.forEach(function (room) {
    if (room.building !== state.building || room.floor !== state.floor) {
      return;
    }
    var element = roomElement(room);
    if (element && element.classList.contains('shape')) {
      var point = roomCenter(room);
      html += '<text class="shape-label" x="' + point[0] + '" y="' + point[1] + '" style="font-size:' + 12 * u + 'px">' + esc(topLabel(room)) + '</text>';
    }
  });

  if (state.route) {
    var step = state.route.steps[state.step];
    if (step.building === state.building && step.floor === state.floor && step.path.length > 1) {
      var points = step.path.map(function (point) {
        return point[0] + ',' + point[1];
      }).join(' ');
      var first = step.path[0];
      var last = step.path[step.path.length - 1];

      html += '<polyline class="route-halo" points="' + points + '"/>';
      html += '<polyline class="route-line" points="' + points + '"/>';
      html += '<circle class="route-end" cx="' + first[0] + '" cy="' + first[1] + '" r="' + 7 * u + '"/>';
      html += '<circle class="route-end" cx="' + last[0] + '" cy="' + last[1] + '" r="' + 7 * u + '"/>';
    }
  }

  html += pinHtml(roomIndex[state.start], 'A', 'a', u);
  html += pinHtml(roomIndex[state.dest], 'B', 'b', u);
  html += locationHtml(u);

  if (session && session.role === 'admin' && admin.tab === 'paths') {
    html += adminOverlay(u);
  }
  if (session && session.role === 'admin' && admin.tab === 'geo') {
    html += geoOverlay(u);
  }

  overlayLayer.innerHTML = html;
}

function svgPoint(event) {
  var point = mapSvg.createSVGPoint();
  point.x = event.clientX;
  point.y = event.clientY;
  var mapped = point.matrixTransform(mapSvg.getScreenCTM().inverse());
  return { x: Math.round(mapped.x), y: Math.round(mapped.y) };
}

mapSvg.addEventListener('pointerdown', function (event) {
  drag = { x: event.clientX, y: event.clientY, viewX: view.x, viewY: view.y };
  dragMoved = false;
});

window.addEventListener('pointermove', function (event) {
  if (!drag) {
    return;
  }

  var dx = event.clientX - drag.x;
  var dy = event.clientY - drag.y;

  if (Math.hypot(dx, dy) > 5) {
    dragMoved = true;
  }

  if (view.zoom > 1 && dragMoved) {
    var box = mapSvg.getBoundingClientRect();
    var scale = Math.min(box.width / (base.w / view.zoom), box.height / (base.h / view.zoom));
    view.x = drag.viewX - dx / scale;
    view.y = drag.viewY - dy / scale;
    applyView();
  }
});

function endDrag() {
  drag = null;
}

window.addEventListener('pointerup', endDrag);
window.addEventListener('pointercancel', endDrag);

mapSvg.addEventListener('wheel', function (event) {
  if (event.deltaY < 0 || view.zoom > 1) {
    event.preventDefault();
    zoomBy(event.deltaY < 0 ? 1.15 : 1 / 1.15);
  }
}, { passive: false });

byId('zoom-in').addEventListener('click', function () {
  zoomBy(1.4);
});

byId('zoom-out').addEventListener('click', function () {
  zoomBy(1 / 1.4);
});

byId('zoom-reset').addEventListener('click', resetView);
