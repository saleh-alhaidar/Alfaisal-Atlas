var STAIR_METERS_PER_FLOOR = 6;

function buildGraph(campus, mode) {
  var nodes = {};
  var adj = {};
  var scales = {};
  var groups = {};

  campus.buildings.forEach(function (building) {
    scales[building.id] = Number(building.meters_per_unit);
  });

  campus.nodes.forEach(function (node) {
    if (mode === 'default' && node.kind === 'lift') {
      return;
    }
    if (mode === 'stepfree' && node.kind === 'stairs') {
      return;
    }
    nodes[node.id] = node;
    adj[node.id] = [];
  });

  campus.edges.forEach(function (edge) {
    var a = nodes[edge.a];
    var b = nodes[edge.b];
    if (!a || !b) {
      return;
    }
    var cost = Math.hypot(a.x - b.x, a.y - b.y) * (scales[a.building] || METERS_PER_UNIT);
    adj[a.id].push({ to: b.id, cost: cost });
    adj[b.id].push({ to: a.id, cost: cost });
  });

  Object.keys(nodes).forEach(function (id) {
    var node = nodes[id];
    if (node.link_key) {
      var key = node.kind + '|' + node.link_key;
      groups[key] = groups[key] || [];
      groups[key].push(node);
    }
  });

  Object.keys(groups).forEach(function (key) {
    var list = groups[key];
    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        var a = list[i];
        var b = list[j];
        if (a.building === b.building && a.floor === b.floor) {
          continue;
        }
        var cost = a.kind === 'entrance' ? COURTYARD_METERS : STAIR_METERS_PER_FLOOR * Math.max(1, Math.abs(a.floor - b.floor));
        adj[a.id].push({ to: b.id, cost: cost });
        adj[b.id].push({ to: a.id, cost: cost });
      }
    }
  });

  return { nodes: nodes, adj: adj, scales: scales };
}

function shortestPath(graph, from, to) {
  if (!graph.nodes[from] || !graph.nodes[to]) {
    return null;
  }

  var dist = {};
  var prev = {};
  var done = {};
  var ids = Object.keys(graph.nodes);
  dist[from] = 0;

  while (true) {
    var current = null;
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (!done[id] && dist[id] !== undefined && (current === null || dist[id] < dist[current])) {
        current = id;
      }
    }

    if (current === null) {
      return null;
    }
    if (current === to) {
      break;
    }

    done[current] = true;
    graph.adj[current].forEach(function (edge) {
      var next = dist[current] + edge.cost;
      if (dist[edge.to] === undefined || next < dist[edge.to]) {
        dist[edge.to] = next;
        prev[edge.to] = current;
      }
    });
  }

  var path = [to];
  while (path[0] !== from) {
    path.unshift(prev[path[0]]);
  }
  return path;
}

function pathLength(points) {
  var total = 0;
  for (var i = 1; i < points.length; i++) {
    total += Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]);
  }
  return total;
}

function addPoint(points, point) {
  var last = points[points.length - 1];
  if (!last || last[0] !== point[0] || last[1] !== point[1]) {
    points.push(point);
  }
}

function linkCost(graph, fromId, toId) {
  var link = graph.adj[fromId].filter(function (edge) {
    return edge.to === toId;
  })[0];
  return link ? link.cost : 0;
}

function buildingName(campus, id) {
  var building = campus.buildings.filter(function (item) {
    return item.id === id;
  })[0];
  return building ? building.name : id;
}

function wayName(kind) {
  return kind === 'lift' ? 'lift' : 'stairs';
}

function stepText(campus, segment, next, isFirst, isLast, dest) {
  var parts = [];
  var first = segment.nodes[0];
  var last = segment.nodes[segment.nodes.length - 1];

  if (!isFirst) {
    if (first.kind === 'entrance') {
      parts.push('Cross the courtyard to ' + buildingName(campus, first.building) + ' (about ' + COURTYARD_METERS + ' m) and go in at the entrance.');
    } else {
      parts.push('Leave the ' + wayName(first.kind) + '.');
    }
  }

  if (isLast) {
    if (dest.is_entrance) {
      if (isFirst) {
        parts.push('Walk to the ' + buildingName(campus, dest.building) + ' entrance.');
      }
    } else {
      parts.push((isFirst ? 'Walk along the corridor to ' : 'Walk to ') + dest.code + '.');
    }
  } else if (last.kind === 'entrance') {
    parts.push('Walk to the ' + buildingName(campus, last.building) + ' entrance.');
  } else {
    var direction = next.floor > last.floor ? 'up' : 'down';
    parts.push('Walk to the ' + wayName(last.kind) + ' and go ' + direction + ' to ' + floorName(next.floor).toLowerCase() + '.');
  }

  return parts.join(' ');
}

function makeRoute(campus, graph, path, start, dest) {
  var segments = [];
  var current = null;
  var previousId = null;

  path.forEach(function (id) {
    var node = graph.nodes[id];
    if (!current || current.building !== node.building || current.floor !== node.floor) {
      current = { building: node.building, floor: node.floor, nodes: [], link: previousId ? linkCost(graph, previousId, id) : 0 };
      segments.push(current);
    }
    current.nodes.push(node);
    previousId = id;
  });

  var steps = [];
  var total = 0;

  segments.forEach(function (segment, index) {
    var points = [];
    if (index === 0) {
      addPoint(points, start.door);
    }
    segment.nodes.forEach(function (node) {
      addPoint(points, [node.x, node.y]);
    });
    if (index === segments.length - 1) {
      addPoint(points, dest.door);
    }

    var next = segments[index + 1];
    var meters = Math.round(pathLength(points) * (graph.scales[segment.building] || METERS_PER_UNIT) + segment.link);
    total += meters;

    steps.push({
      building: segment.building,
      floor: segment.floor,
      path: points,
      text: stepText(campus, segment, next && next.nodes[0], index === 0, index === segments.length - 1, dest),
      meters: meters
    });
  });

  return { steps: steps, total: total };
}

function findRoute(campus, startCode, destCode, stepFree) {
  var start = campus.rooms.filter(function (room) {
    return room.code === startCode;
  })[0];
  var dest = campus.rooms.filter(function (room) {
    return room.code === destCode;
  })[0];

  if (!start || !dest) {
    return { error: 'That room could not be found.' };
  }
  if (!start.node || !dest.node) {
    return { error: (start.node ? dest.code : start.code) + ' is not connected to the path network yet.' };
  }

  var modes = stepFree ? ['stepfree'] : ['default', 'any'];

  for (var i = 0; i < modes.length; i++) {
    var graph = buildGraph(campus, modes[i]);
    var path = shortestPath(graph, start.node, dest.node);
    if (path) {
      return makeRoute(campus, graph, path, start, dest);
    }
  }

  return { error: stepFree ? 'No step-free route exists between those rooms.' : 'No route exists between those rooms.' };
}
