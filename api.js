var CONFIGURED = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
var CLOUD = CONFIGURED && Boolean(window.supabase);
var DEMO = !CONFIGURED;
var sb = CLOUD ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY) : null;

var mapText = {};
var demoStore = null;

function check(result) {
  if (result.error) {
    throw new Error(result.error.message);
  }
  return result.data;
}

function readText(key) {
  try {
    return localStorage.getItem(key);
  } catch (error) {
    return null;
  }
}

function writeText(key, value) {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (error) {
    return false;
  }
}

function removeText(key) {
  try {
    localStorage.removeItem(key);
  } catch (error) {
    return;
  }
}

function readJson(key) {
  try {
    return JSON.parse(readText(key));
  } catch (error) {
    return null;
  }
}

function writeJson(key, value) {
  return writeText(key, JSON.stringify(value));
}

function newId() {
  if (window.crypto && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (letter) {
    var number = Math.floor(Math.random() * 16);
    return (letter === 'x' ? number : (number & 3) | 8).toString(16);
  });
}

async function fetchRole(user) {
  try {
    var row = check(await sb.from('profiles').select('role').eq('id', user.id).single());
    writeText('atlas-role-' + user.id, row.role);
    return row.role;
  } catch (error) {
    return readText('atlas-role-' + user.id) || 'student';
  }
}

async function getSession() {
  if (DEMO) {
    return readJson('atlas-demo-user');
  }
  var result = await sb.auth.getSession();
  var user = result.data && result.data.session && result.data.session.user;
  if (!user) {
    return null;
  }
  return { email: user.email, role: await fetchRole(user) };
}

async function signIn(email, password) {
  if (DEMO) {
    if (email.toLowerCase() !== DEMO_ADMIN_EMAIL || password !== DEMO_ADMIN_PASSWORD) {
      throw new Error('Wrong email or password.');
    }
    return demoLogin('admin', email);
  }
  check(await sb.auth.signInWithPassword({ email: email, password: password }));
  return getSession();
}

async function signUp(email, password) {
  var data = check(await sb.auth.signUp({ email: email, password: password }));
  if (!data.session) {
    return null;
  }
  return getSession();
}

function demoLogin(role, email) {
  var user = { email: email || role + '@demo.local', role: role };
  writeJson('atlas-demo-user', user);
  return user;
}

async function signOut() {
  if (DEMO) {
    removeText('atlas-demo-user');
    return;
  }
  await sb.auth.signOut();
}

function getDemoStore() {
  if (!demoStore) {
    var fresh = demoCampus();
    var saved = readJson('atlas-demo-campus');
    demoStore = saved && saved.version === fresh.version ? saved : fresh;
  }
  return demoStore;
}

function saveDemoStore() {
  writeJson('atlas-demo-campus', demoStore);
}

function shapeCampus(rows) {
  var campus = { buildings: rows.buildings, rooms: [], nodes: [], edges: rows.edges, maps: {} };

  campus.buildings.forEach(function (building) {
    building.meters_per_unit = Number(building.meters_per_unit);
  });

  rows.rooms.forEach(function (row) {
    campus.rooms.push({
      code: row.code,
      building: row.building_id,
      floor: row.floor,
      name: row.name,
      svg_id: row.svg_element_id,
      door: [Number(row.door_x), Number(row.door_y)],
      node: row.node_id,
      is_entrance: row.is_entrance
    });
  });

  rows.nodes.forEach(function (row) {
    campus.nodes.push({
      id: row.id,
      building: row.building_id,
      floor: row.floor,
      x: Number(row.x),
      y: Number(row.y),
      kind: row.kind,
      link_key: row.link_key
    });
  });

  rows.maps.forEach(function (row) {
    campus.maps[row.building_id + '-' + row.floor] = { id: row.id, path: row.storage_path, version: row.version };
  });

  return campus;
}

async function fetchCampus() {
  if (DEMO) {
    var copy = JSON.parse(JSON.stringify(getDemoStore()));
    copy.source = 'demo';
    return copy;
  }

  try {
    var results = await Promise.all([
      sb.from('buildings').select('*').order('id'),
      sb.from('rooms').select('*').order('code'),
      sb.from('nav_nodes').select('*'),
      sb.from('nav_edges').select('*'),
      sb.from('map_versions').select('*').eq('is_active', true)
    ]);
    var campus = shapeCampus({
      buildings: check(results[0]),
      rooms: check(results[1]),
      nodes: check(results[2]),
      edges: check(results[3]),
      maps: check(results[4])
    });
    writeJson('atlas-campus', campus);
    campus.source = 'live';
    return campus;
  } catch (error) {
    var saved = readJson('atlas-campus');
    if (!saved) {
      throw error;
    }
    saved.source = 'saved';
    return saved;
  }
}

async function loadMap(campus, building, floor) {
  var entry = campus.maps[building + '-' + floor];
  if (!entry) {
    return null;
  }
  if (entry.text) {
    return entry.text;
  }
  if (mapText[entry.path]) {
    return mapText[entry.path];
  }

  var saved = readText('atlas-map:' + entry.path);
  if (saved) {
    mapText[entry.path] = saved;
    return saved;
  }

  var blob = check(await sb.storage.from('maps').download(entry.path));
  var text = await blob.text();
  mapText[entry.path] = text;
  writeText('atlas-map:' + entry.path, text);
  return text;
}

async function prefetchMaps(campus) {
  for (var key in campus.maps) {
    var parts = key.split('-');
    try {
      await loadMap(campus, parts[0], Number(parts[1]));
    } catch (error) {
      return;
    }
  }
}

async function saveGeo(buildingId, geo) {
  if (DEMO) {
    var store = getDemoStore();
    store.buildings.forEach(function (building) {
      if (building.id === buildingId) {
        building.geo = geo;
      }
    });
    saveDemoStore();
    return;
  }
  var rows = check(await sb.from('buildings').update({ geo: geo }).eq('id', buildingId).select());
  if (!rows.length) {
    throw new Error('Not saved. Check that your account is an admin and that 05_location.sql has been run.');
  }
}

async function saveRoom(room) {
  if (DEMO) {
    var store = getDemoStore();
    var at = store.rooms.findIndex(function (item) {
      return item.code === room.code;
    });
    if (at === -1) {
      store.rooms.push(room);
    } else {
      store.rooms[at] = room;
    }
    saveDemoStore();
    return;
  }
  check(await sb.from('rooms').upsert({
    code: room.code,
    building_id: room.building,
    floor: room.floor,
    name: room.name,
    svg_element_id: room.svg_id || null,
    door_x: room.door[0],
    door_y: room.door[1],
    node_id: room.node || null,
    is_entrance: room.is_entrance
  }));
}

async function removeRoom(code) {
  if (DEMO) {
    var store = getDemoStore();
    store.rooms = store.rooms.filter(function (room) {
      return room.code !== code;
    });
    saveDemoStore();
    return;
  }
  check(await sb.from('rooms').delete().eq('code', code));
}

async function saveNode(node) {
  if (DEMO) {
    var store = getDemoStore();
    var at = store.nodes.findIndex(function (item) {
      return item.id === node.id;
    });
    if (at === -1) {
      store.nodes.push(node);
    } else {
      store.nodes[at] = node;
    }
    saveDemoStore();
    return;
  }
  check(await sb.from('nav_nodes').upsert({
    id: node.id,
    building_id: node.building,
    floor: node.floor,
    x: node.x,
    y: node.y,
    kind: node.kind,
    link_key: node.link_key || null
  }));
}

async function removeNode(id) {
  if (DEMO) {
    var store = getDemoStore();
    store.nodes = store.nodes.filter(function (node) {
      return node.id !== id;
    });
    store.edges = store.edges.filter(function (edge) {
      return edge.a !== id && edge.b !== id;
    });
    store.rooms.forEach(function (room) {
      if (room.node === id) {
        room.node = null;
      }
    });
    saveDemoStore();
    return;
  }
  check(await sb.from('nav_nodes').delete().eq('id', id));
}

async function saveEdge(a, b) {
  if (DEMO) {
    var store = getDemoStore();
    store.edges.push({ id: newId(), a: a, b: b });
    saveDemoStore();
    return;
  }
  check(await sb.from('nav_edges').insert({ a: a, b: b }));
}

async function removeEdge(id) {
  if (DEMO) {
    var store = getDemoStore();
    store.edges = store.edges.filter(function (edge) {
      return edge.id !== id;
    });
    saveDemoStore();
    return;
  }
  check(await sb.from('nav_edges').delete().eq('id', id));
}

async function uploadMap(building, floor, text) {
  if (DEMO) {
    var store = getDemoStore();
    store.maps[building + '-' + floor] = { text: text };
    saveDemoStore();
    return;
  }

  var rows = check(await sb.from('map_versions').select('version').eq('building_id', building).eq('floor', floor).order('version', { ascending: false }).limit(1));
  var version = rows.length ? rows[0].version + 1 : 1;
  var path = building + '/' + floor + '/v' + version + '.svg';

  check(await sb.storage.from('maps').upload(path, new Blob([text], { type: 'image/svg+xml' }), { contentType: 'image/svg+xml', upsert: true }));
  check(await sb.from('map_versions').update({ is_active: false }).eq('building_id', building).eq('floor', floor));
  check(await sb.from('map_versions').insert({ building_id: building, floor: floor, version: version, storage_path: path, is_active: true }));
}

async function listVersions(building, floor) {
  if (DEMO) {
    return [];
  }
  return check(await sb.from('map_versions').select('*').eq('building_id', building).eq('floor', floor).order('version', { ascending: false }));
}

async function activateVersion(id, building, floor) {
  check(await sb.from('map_versions').update({ is_active: false }).eq('building_id', building).eq('floor', floor));
  check(await sb.from('map_versions').update({ is_active: true }).eq('id', id));
}

async function seedCampus() {
  var sample = demoCampus();

  if (DEMO) {
    demoStore = sample;
    saveDemoStore();
    return;
  }

  var existing = check(await sb.from('buildings').select('id').limit(1));
  if (existing.length) {
    throw new Error('The database already has buildings. Seeding only works on an empty campus.');
  }

  var ids = {};
  sample.nodes.forEach(function (node) {
    ids[node.id] = newId();
  });

  check(await sb.from('buildings').insert(sample.buildings));
  check(await sb.from('nav_nodes').insert(sample.nodes.map(function (node) {
    return { id: ids[node.id], building_id: node.building, floor: node.floor, x: node.x, y: node.y, kind: node.kind, link_key: node.link_key };
  })));
  check(await sb.from('nav_edges').insert(sample.edges.map(function (edge) {
    return { a: ids[edge.a], b: ids[edge.b] };
  })));
  check(await sb.from('rooms').insert(sample.rooms.map(function (room) {
    return {
      code: room.code,
      building_id: room.building,
      floor: room.floor,
      name: room.name,
      svg_element_id: room.svg_id,
      door_x: room.door[0],
      door_y: room.door[1],
      node_id: ids[room.node],
      is_entrance: room.is_entrance
    };
  })));

  for (var key in sample.maps) {
    var parts = key.split('-');
    await uploadMap(parts[0], Number(parts[1]), sample.maps[key].text);
  }
}

function pendingTrips() {
  return readJson('atlas-pending-trips') || [];
}

async function sendTrip(trip) {
  try {
    check(await sb.from('traversal_data').insert(trip));
  } catch (error) {
    check(await sb.from('traversal_data').insert({
      from_code: trip.from_code,
      to_code: trip.to_code,
      seconds: trip.seconds,
      step_free: trip.step_free
    }));
  }
}

async function logTrip(from, to, seconds, stepFree, extra) {
  var trip = { from_code: from, to_code: to, seconds: seconds, step_free: stepFree };
  Object.keys(extra || {}).forEach(function (key) {
    trip[key] = extra[key];
  });

  if (DEMO) {
    var list = readJson('atlas-demo-trips') || [];
    trip.created_at = new Date().toISOString();
    list.unshift(trip);
    writeJson('atlas-demo-trips', list.slice(0, 500));
    window.dispatchEvent(new CustomEvent('atlas-trip', { detail: trip }));
    return true;
  }

  try {
    await sendTrip(trip);
    return true;
  } catch (error) {
    var waiting = pendingTrips();
    waiting.push(trip);
    writeJson('atlas-pending-trips', waiting);
    return false;
  }
}

async function flushTrips() {
  if (DEMO) {
    return;
  }
  var waiting = pendingTrips();
  var left = [];
  for (var i = 0; i < waiting.length; i++) {
    try {
      await sendTrip(waiting[i]);
    } catch (error) {
      left.push(waiting[i]);
    }
  }
  writeJson('atlas-pending-trips', left);
}

async function listTrips() {
  if (DEMO) {
    return readJson('atlas-demo-trips') || [];
  }
  return check(await sb.from('traversal_data').select('*').order('created_at', { ascending: false }).limit(1000));
}

function subscribeChanges(onTrip, onMaps) {
  if (DEMO) {
    if (onTrip) {
      window.addEventListener('atlas-trip', function (event) {
        onTrip(event.detail);
      });
    }
    return null;
  }

  var channel = sb.channel('atlas-changes');

  if (onTrip) {
    channel.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'traversal_data' }, function (payload) {
      onTrip(payload.new);
    });
  }

  channel.on('postgres_changes', { event: '*', schema: 'public', table: 'map_versions' }, function () {
    onMaps();
  });

  channel.subscribe();
  return channel;
}

function unsubscribe(channel) {
  if (channel && sb) {
    sb.removeChannel(channel);
  }
}
