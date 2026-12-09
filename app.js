var state = {
  building: null,
  floor: 0,
  selected: null,
  start: null,
  dest: null,
  stepFree: false,
  route: null,
  step: 0,
  tripStart: 0,
  message: ''
};

var campus = { buildings: [], rooms: [], nodes: [], edges: [], maps: {} };
var roomIndex = {};
var session = null;
var channel = null;

var resultsList = byId('results');
var searchInput = byId('search-input');

function indexRooms() {
  roomIndex = {};
  campus.rooms.forEach(function (room) {
    roomIndex[room.code] = room;
  });
}

function floorsOf(buildingId) {
  var found = {};
  campus.rooms.forEach(function (room) {
    if (room.building === buildingId) found[room.floor] = true;
  });
  campus.nodes.forEach(function (node) {
    if (node.building === buildingId) found[node.floor] = true;
  });
  Object.keys(campus.maps).forEach(function (key) {
    var parts = key.split('-');
    if (parts[0] === buildingId) found[parts[1]] = true;
  });
  var list = Object.keys(found).map(Number).sort(function (a, b) {
    return a - b;
  });
  return list.length ? list : [0];
}

function fixState() {
  var ids = campus.buildings.map(function (building) {
    return building.id;
  });

  if (ids.indexOf(state.building) === -1) {
    state.building = ids[0] || null;
    state.floor = 0;
  }
  if (state.building && floorsOf(state.building).indexOf(state.floor) === -1) {
    state.floor = floorsOf(state.building)[0];
  }
  ['selected', 'start', 'dest'].forEach(function (key) {
    if (state[key] && !roomIndex[state[key]]) state[key] = null;
  });
}

function hasLift() {
  return campus.nodes.some(function (node) {
    return node.kind === 'lift';
  });
}

function routeUses(building, floor) {
  if (!state.route) {
    return false;
  }
  return state.route.steps.some(function (step) {
    return step.building === building && (floor === null || step.floor === floor);
  });
}

function drawTabs() {
  var buildingHtml = '';
  campus.buildings.forEach(function (building) {
    buildingHtml += '<button data-action="building" data-value="' + esc(building.id) + '" aria-pressed="' + (state.building === building.id) + '">' +
      esc(building.id) + (routeUses(building.id, null) ? '<i class="dot"></i>' : '') + '</button>';
  });
  byId('wings').innerHTML = buildingHtml;

  var floorHtml = '';
  if (state.building) {
    floorsOf(state.building).forEach(function (floor) {
      floorHtml += '<button data-action="floor" data-value="' + floor + '" aria-pressed="' + (state.floor === floor) +
        '" aria-label="' + floorName(floor) + '">' + floorLabel(floor) +
        (routeUses(state.building, floor) ? '<i class="dot"></i>' : '') + '</button>';
    });
  }
  byId('floors').innerHTML = floorHtml;
  byId('wings').parentElement.hidden = campus.buildings.length < 2;
  byId('floors').parentElement.hidden = !state.building || floorsOf(state.building).length < 2;

  byId('view-name').textContent = state.building ? buildingName(campus, state.building) + ' · ' + floorName(state.floor) : 'No campus data';
}

function drawBar() {
  var room = roomIndex[state.selected];
  if (!room) {
    byId('bar').innerHTML = '<p class="muted">Tap a room on the plan to select it.</p>';
    return;
  }

  var isStart = state.start === room.code;
  var isDest = state.dest === room.code;

  byId('bar').innerHTML =
    '<div class="selected-info">' +
      '<span class="selected-code">' + esc(topLabel(room)) + '</span>' +
      '<span class="selected-name">' + esc(room.name) + '</span>' +
      '<span class="selected-place">' + esc(buildingName(campus, room.building)) + ' · ' + floorName(room.floor) + '</span>' +
    '</div>' +
    '<div class="actions">' +
      '<button class="button" data-action="set-start"' + (isStart ? ' disabled' : '') + '>' + (isStart ? 'You are here' : 'I am here') + '</button>' +
      '<button class="button primary" data-action="set-dest"' + (isDest ? ' disabled' : '') + '>' + (isDest ? 'Destination' : 'Navigate here') + '</button>' +
    '</div>';
}

function stopHtml(room, letter, className, emptyText) {
  if (!room) {
    return '<div class="stop empty"><span class="letter ' + className + '">' + letter + '</span><span class="stop-text"><small>' + emptyText + '</small></span></div>';
  }
  return '<button class="stop" data-action="show" data-value="' + esc(room.code) + '">' +
    '<span class="letter ' + className + '">' + letter + '</span>' +
    '<span class="stop-text"><b>' + esc(topLabel(room)) + '</b><small>' + esc(room.name) + ' · ' + esc(buildingName(campus, room.building)) + ', ' + floorName(room.floor).toLowerCase() + '</small></span>' +
    '</button>';
}

function drawRoute() {
  var start = roomIndex[state.start];
  var dest = roomIndex[state.dest];
  var html = '';

  html += '<div class="route-head"><h2>Route</h2>' +
    (hasLift() ? '<label class="check"><input type="checkbox" data-action="step-free"' + (state.stepFree ? ' checked' : '') + '> Step-free (lift)</label>' : '') + '</div>';
  html += '<div class="stops">' +
    stopHtml(start, 'A', 'a', 'Choose where you are: tap a room, then I am here') +
    stopHtml(dest, 'B', 'b', 'Choose a destination: tap a room, then Navigate here') +
    '</div>';
  html += '<div class="route-tools">' +
    '<button class="button small" data-action="swap"' + (start && dest ? '' : ' disabled') + '>Swap</button>' +
    '<button class="button small" data-action="clear"' + (start || dest ? '' : ' disabled') + '>Clear</button>' +
    '</div>';

  if (state.route) {
    var steps = state.route.steps;
    var minutes = Math.max(1, Math.round(state.route.total / 78));
    var lastStep = state.step === steps.length - 1;

    html += '<p class="total">≈ ' + state.route.total + ' m <span>· about ' + minutes + ' min on foot</span></p>';
    html += '<ol class="steps">';
    steps.forEach(function (step, index) {
      html += '<li><button class="step' + (index === state.step ? ' current' : '') + '" data-action="go-step" data-value="' + index + '">' +
        '<span class="step-number">' + (index + 1) + '</span>' +
        '<span class="step-text"><span>' + esc(step.text) + '</span>' +
        '<small>' + esc(buildingName(campus, step.building)) + ' · ' + floorName(step.floor) + ' · ≈ ' + step.meters + ' m</small></span>' +
        '</button></li>';
    });
    html += '</ol>';
    html += '<div class="step-nav">' +
      '<button class="button" data-action="prev"' + (state.step === 0 ? ' disabled' : '') + '>Previous</button>' +
      (lastStep
        ? '<button class="button primary" data-action="finish">I have arrived</button>'
        : '<button class="button primary" data-action="next">Next step</button>') +
      '</div>';
  } else if (!state.message) {
    html += '<p class="hint">Pick where you are and a destination to see the walk, step by step.</p>';
  }

  if (state.message) {
    html += '<p class="hint" role="status">' + esc(state.message) + '</p>';
  }

  byId('route').innerHTML = html;
}

function refresh() {
  drawTabs();
  decorateRooms();
  drawOverlay();
  drawBar();
  drawRoute();
}

async function changeView() {
  resetView();
  var result = await showFloor(state.building, state.floor);
  if (result === 'stale') {
    return;
  }
  refresh();
  drawAdminPanel();
}

function computeRoute(keepStep) {
  state.message = '';
  if (state.start && state.dest) {
    var result = findRoute(campus, state.start, state.dest, state.stepFree);
    if (result.error) {
      state.route = null;
      state.step = 0;
      state.message = result.error;
    } else {
      state.route = result;
      state.step = keepStep ? Math.min(state.step, result.steps.length - 1) : 0;
      if (!keepStep) {
        state.tripStart = Date.now();
      }
    }
  } else {
    state.route = null;
    state.step = 0;
  }
}

function goToCurrentStep() {
  var step = state.route.steps[state.step];
  state.building = step.building;
  state.floor = step.floor;
  changeView();
}

function rebuildRoute(keepStep) {
  computeRoute(keepStep);
  if (state.route) {
    goToCurrentStep();
  } else {
    refresh();
  }
}

function goToStep(index) {
  if (!state.route) {
    return;
  }
  state.step = Math.min(Math.max(index, 0), state.route.steps.length - 1);
  goToCurrentStep();
}

function selectRoom(code) {
  state.selected = code;
  refresh();
  if (session.role === 'admin') {
    adminPickRoom(code);
  }
}

function showRoom(code) {
  var room = roomIndex[code];
  state.selected = code;
  state.building = room.building;
  state.floor = room.floor;
  changeView().then(function () {
    zoomToPoint(roomCenter(room)[0], roomCenter(room)[1]);
    if (session.role === 'admin') {
      adminPickRoom(code);
    }
  });
}

function setStart(code) {
  state.start = code;
  if (state.dest === code) {
    state.dest = null;
  }
  rebuildRoute(false);
}

function setDest(code) {
  state.dest = code;
  if (state.start === code) {
    state.start = null;
  }
  rebuildRoute(false);
}

async function finishTrip() {
  var seconds = Math.round((Date.now() - state.tripStart) / 1000);
  var sent = await logTrip(state.start, state.dest, seconds, state.stepFree);
  state.message = sent ? 'Trip recorded. Thank you.' : 'Trip saved on this device and will be sent when you are online.';
  drawRoute();
}

function clean(text) {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function searchRooms(text) {
  var term = clean(text);
  if (!term) {
    return [];
  }

  var matches = campus.rooms.filter(function (room) {
    var haystack = clean(room.code + room.name + buildingName(campus, room.building) + floorName(room.floor));
    return haystack.indexOf(term) !== -1;
  });

  matches.sort(function (a, b) {
    var aStarts = clean(a.code).indexOf(term) === 0 ? 0 : 1;
    var bStarts = clean(b.code).indexOf(term) === 0 ? 0 : 1;
    return aStarts - bStarts;
  });

  return matches.slice(0, 7);
}

function showResults() {
  if (!searchInput.value.trim()) {
    resultsList.hidden = true;
    return;
  }

  var matches = searchRooms(searchInput.value);
  var html = '';

  if (matches.length === 0) {
    html = '<li class="empty">No room matches that search.</li>';
  }

  matches.forEach(function (room) {
    html += '<li><button data-action="pick" data-value="' + esc(room.code) + '">' +
      '<span class="code">' + esc(topLabel(room)) + '</span>' +
      '<span>' + esc(room.name) + '</span>' +
      '<small>' + esc(buildingName(campus, room.building)) + ' · ' + floorName(room.floor) + '</small>' +
      '</button></li>';
  });

  resultsList.innerHTML = html;
  resultsList.hidden = false;
}

async function loadCampus() {
  campus = await fetchCampus();
  indexRooms();
  fixState();

  var label = DEMO ? 'Demo data' : campus.source === 'saved' ? 'Saved copy' : 'Live';
  byId('badge').textContent = label;
  byId('badge').classList.toggle('warn', campus.source === 'saved');
}

async function reloadCampus() {
  await loadCampus();
  computeRoute(true);
  var result = await showFloor(state.building, state.floor);
  if (result !== 'stale') {
    refresh();
  }
  if (session && !locate.on && !locate.denied) {
    startLocate();
  }
}

function applyDemoDefaults() {
  if (DEMO && !state.start && roomIndex['BG.01'] && roomIndex['BG.35']) {
    state.selected = 'BG.01';
    state.start = 'BG.01';
    state.dest = 'BG.35';
  }
}

function showLogin(message) {
  byId('app').hidden = true;
  byId('login').hidden = false;
  byId('login-message').textContent = message || '';
  byId('login-demo').hidden = !DEMO;
  byId('signup-button').hidden = DEMO;
  byId('login-password').value = '';
  byId('login-mode').textContent = DEMO
    ? 'Demo mode: no Supabase project is configured, so everything stays in this browser. The admin sign-in is only checked in the page, so it is not real security. Demo admin: ' + DEMO_ADMIN_EMAIL + ' / ' + DEMO_ADMIN_PASSWORD
    : 'Students and admins sign in here.';
}

async function startApp() {
  byId('login').hidden = true;
  byId('app').hidden = false;
  byId('user-email').textContent = session.email + ' · ' + session.role;
  byId('admin').hidden = session.role !== 'admin';

  try {
    await loadCampus();
  } catch (error) {
    byId('route').innerHTML = '<p class="hint">Could not load the campus: ' + esc(error.message) + '</p>';
    return;
  }

  applyDemoDefaults();
  computeRoute(false);

  if (state.route) {
    goToCurrentStep();
  } else {
    await changeView();
  }

  if (session.role === 'admin') {
    admin.draft = null;
    drawAdminPanel();
    loadTrips();
    channel = subscribeChanges(onTripArrived, reloadCampus);
  } else {
    channel = subscribeChanges(null, reloadCampus);
  }

  flushTrips();
  prefetchMaps(campus);
  startLocate();
}

async function doLogin(create) {
  var email = byId('login-email').value.trim();
  var password = byId('login-password').value;

  if (!email || !password) {
    byId('login-message').textContent = 'Enter your email and password.';
    return;
  }

  byId('login-message').textContent = 'Working…';

  try {
    session = create ? await signUp(email, password) : await signIn(email, password);
    if (!session) {
      byId('login-message').textContent = 'Account created. Check your email to confirm it, then sign in.';
      return;
    }
    await startApp();
  } catch (error) {
    byId('login-message').textContent = error.message;
  }
}

async function doLogout() {
  stopLocate();
  unsubscribe(channel);
  channel = null;
  await signOut();
  session = null;
  state.start = null;
  state.dest = null;
  state.selected = null;
  state.route = null;
  state.message = '';
  showLogin('You have signed out.');
}

document.addEventListener('click', function (event) {
  if (!event.target.closest('.search')) {
    resultsList.hidden = true;
  }

  if (mapSvg.contains(event.target)) {
    if (dragMoved || !session) {
      return;
    }
    if (session.role === 'admin' && adminClick(event)) {
      return;
    }
    var roomNode = event.target.closest('.room');
    if (roomNode) {
      selectRoom(roomNode.getAttribute('data-id'));
    }
    return;
  }

  var button = event.target.closest('[data-action]');
  if (!button) {
    return;
  }

  var action = button.getAttribute('data-action');
  var value = button.getAttribute('data-value');

  if (action.indexOf('admin-') === 0) {
    adminAction(action, value);
  } else if (action.indexOf('locate') === 0) {
    locateAction(action, value);
  } else if (action === 'building') {
    state.building = value;
    state.floor = floorsOf(value)[0];
    changeView();
  } else if (action === 'floor') {
    state.floor = Number(value);
    changeView();
  } else if (action === 'set-start') {
    setStart(state.selected);
  } else if (action === 'set-dest') {
    setDest(state.selected);
  } else if (action === 'swap') {
    var oldStart = state.start;
    state.start = state.dest;
    state.dest = oldStart;
    rebuildRoute(false);
  } else if (action === 'clear') {
    state.start = null;
    state.dest = null;
    rebuildRoute(false);
  } else if (action === 'step-free') {
    state.stepFree = button.checked;
    rebuildRoute(true);
  } else if (action === 'show') {
    showRoom(value);
  } else if (action === 'go-step') {
    goToStep(Number(value));
  } else if (action === 'next') {
    goToStep(state.step + 1);
  } else if (action === 'prev') {
    goToStep(state.step - 1);
  } else if (action === 'finish') {
    finishTrip();
  } else if (action === 'pick') {
    resultsList.hidden = true;
    searchInput.value = '';
    showRoom(value);
    byId('map-card').scrollIntoView({ block: 'nearest' });
  } else if (action === 'login') {
    doLogin(false);
  } else if (action === 'signup') {
    doLogin(true);
  } else if (action === 'demo') {
    session = demoLogin(value);
    startApp();
  } else if (action === 'logout') {
    doLogout();
  }
});

byId('login-form').addEventListener('submit', function (event) {
  event.preventDefault();
  doLogin(false);
});

mapSvg.addEventListener('keydown', function (event) {
  var roomNode = event.target.closest('.room');
  if (roomNode && (event.key === 'Enter' || event.key === ' ')) {
    event.preventDefault();
    selectRoom(roomNode.getAttribute('data-id'));
  }
});

searchInput.addEventListener('input', showResults);
searchInput.addEventListener('focus', showResults);

searchInput.addEventListener('keydown', function (event) {
  if (event.key === 'Escape') {
    resultsList.hidden = true;
  }
  if (event.key === 'Enter') {
    var first = resultsList.querySelector('[data-action="pick"]');
    if (first) {
      first.click();
    }
  }
});

window.addEventListener('online', function () {
  if (session) {
    flushTrips();
    reloadCampus();
  }
});

async function boot() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(function () {
      return;
    });
  }

  applyView();

  if (CONFIGURED && !CLOUD) {
    showLogin('The Supabase library could not be loaded. Check your connection and reload.');
    return;
  }

  try {
    session = await getSession();
  } catch (error) {
    session = null;
  }

  if (session) {
    await startApp();
  } else {
    showLogin('');
  }
}

boot();
