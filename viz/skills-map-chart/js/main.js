async function initSkillsMap() {
  const response = await fetch('data/data.json');
  const rawData = await response.json();

  const width = 990;
  const height = 520;

  const svg = d3.select('#skills-svg')
    .attr('viewBox', [0, 0, width, height]);

  const gMain = svg.append('g');

  const zoom = d3.zoom()
    .scaleExtent([0.6, 2.8])
    .on('zoom', (event) => gMain.attr('transform', event.transform));

  svg.call(zoom);

  document.getElementById('zoom-in').onclick = () => svg.transition().duration(250).call(zoom.scaleBy, 1.25);
  document.getElementById('zoom-out').onclick = () => svg.transition().duration(250).call(zoom.scaleBy, 0.8);
  document.getElementById('zoom-fit').onclick = () => svg.transition().duration(350).call(zoom.transform, d3.zoomIdentity);

  const sidebar = document.getElementById('left-sidebar');
  document.getElementById('toggle-sidebar').addEventListener('click', () => {
    sidebar.classList.toggle('collapsed');
  });

  const categoryMap = new Map(rawData.categories.map(c => [c.id, c]));
  const categorySelect = document.getElementById('filter-category');
  const sectorChipsContainer = document.getElementById('sector-chips');

  rawData.categories.forEach(cat => {
    const opt = document.createElement('option');
    opt.value = cat.id;
    opt.textContent = cat.id;
    categorySelect.appendChild(opt);

    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'sector-chip';
    chip.dataset.category = cat.id;
    chip.innerHTML = `<span class="sector-dot" style="background:${cat.color}"></span><span>${cat.id}</span>`;
    chip.addEventListener('click', () => {
      categorySelect.value = categorySelect.value === cat.id ? 'all' : cat.id;
      syncSectorChips();
      applyFilters();
    });
    sectorChipsContainer.appendChild(chip);
  });

  function syncSectorChips() {
    const activeCat = categorySelect.value;
    sectorChipsContainer.querySelectorAll('.sector-chip').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.category === activeCat);
    });
  }

  let seed = 85;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const nodes = [];

  rawData.categories.forEach(c => {
    nodes.push({
      id: `cat-${c.id}`,
      label: c.id,
      name: c.id,
      count: c.count,
      category: c.id,
      color: c.color,
      isCategory: true,
      radius: 13.5,
      x: c.x,
      y: c.y,
      fx: c.x,
      fy: c.y
    });
  });

  const skillsByCat = new Map();
  rawData.skills.forEach(s => {
    const list = skillsByCat.get(s.category) || [];
    list.push(s);
    skillsByCat.set(s.category, list);
  });

  rawData.categories.forEach(cat => {
    const group = skillsByCat.get(cat.id) || [];
    group.forEach((s, i) => {
      const hasFixedOffset = typeof s.dx === 'number' && typeof s.dy === 'number';
      if (hasFixedOffset) {
        nodes.push({
          ...s,
          isCategory: false,
          isPinned: true,
          color: cat.color,
          x: cat.x + s.dx,
          y: cat.y + s.dy,
          fx: cat.x + s.dx,
          fy: cat.y + s.dy
        });
      } else {
        const angle = (i / group.length) * Math.PI * 2 + rand() * 0.6;
        const dist = 22 + rand() * 32;
        nodes.push({
          ...s,
          isCategory: false,
          isPinned: false,
          color: cat.color,
          x: cat.x + Math.cos(angle) * dist,
          y: cat.y + Math.sin(angle) * dist
        });
      }
    });
  });

  const skillSelect = document.getElementById('select-skill');
  nodes.filter(n => !n.isCategory).forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id;
    opt.textContent = `${s.name} (${s.category})`;
    skillSelect.appendChild(opt);
  });

  const links = [];
  const skillNodes = nodes.filter(n => !n.isCategory);

  skillNodes.forEach(s => {
    links.push({
      source: `cat-${s.category}`,
      target: s.id,
      cross: false,
      weight: 2
    });
  });

  rawData.categories.forEach(cat => {
    const group = skillNodes.filter(n => n.category === cat.id);
    for (let i = 0; i < group.length - 1; i++) {
      if (rand() > 0.35) {
        links.push({
          source: group[i].id,
          target: group[i + 1].id,
          cross: false,
          weight: 1 + Math.floor(rand() * 4)
        });
      }
    }
  });

  const featuredCrossLinks = [
    { source: 'inf-1', target: 'bck-1', cross: true, weight: 8 },
    { source: 'inf-1', target: 'dat-1', cross: true, weight: 6 },
    { source: 'inf-1', target: 'dcs-1', cross: true, weight: 5 },
    { source: 'bck-1', target: 'qa-6', cross: true, weight: 7 }
  ];
  links.push(...featuredCrossLinks);

  while (links.length < 145) {
    const a = skillNodes[Math.floor(rand() * skillNodes.length)];
    const b = skillNodes[Math.floor(rand() * skillNodes.length)];
    if (a.id !== b.id && a.id !== 'inf-1' && b.id !== 'inf-1') {
      links.push({
        source: a.id,
        target: b.id,
        cross: a.category !== b.category,
        weight: 1 + Math.floor(rand() * 7)
      });
    }
  }

  const weightScale = d3.scaleLinear()
    .domain(d3.extent(links, d => d.weight))
    .range([0.7, 3.8]);

  const simulation = d3.forceSimulation(nodes)
    .force('link', d3.forceLink(links)
      .id(d => d.id)
      .distance(d => d.cross ? 180 : 32)
      .strength(d => d.cross ? 0.01 : 0.45)
    )
    .force('charge', d3.forceManyBody().strength(d => d.isCategory ? -115 : -20))
    .force('collide', d3.forceCollide().radius(d => d.radius + 4))
    .force('cluster', alpha => {
      nodes.forEach(d => {
        if (d.isCategory || d.isPinned) return;
        const parent = categoryMap.get(d.category);
        d.vx += (parent.x - d.x) * 0.12 * alpha;
        d.vy += (parent.y - d.y) * 0.12 * alpha;
      });
    });

  simulation.stop();
  for (let i = 0; i < 120; i++) simulation.tick();

  const linkLayer = gMain.append('g').attr('class', 'links-layer');
  const guideLayer = gMain.append('g').attr('class', 'guides-layer');
  const nodeLayer = gMain.append('g').attr('class', 'nodes-layer');
  const labelLayer = gMain.append('g').attr('class', 'labels-layer');

  const linkElements = linkLayer.selectAll('path')
    .data(links)
    .join('path')
    .attr('class', 'link-line')
    .style('stroke-width', d => `${weightScale(d.weight)}px`);

  const guideLine = guideLayer.append('line')
    .attr('class', 'guide-connector')
    .style('display', 'none');

  const focusRing = nodeLayer.append('circle')
    .attr('class', 'focus-ring')
    .attr('r', 17.5)
    .style('display', 'none');

  const crossHighlightRings = nodeLayer.selectAll('circle.cross-node-ring')
    .data(nodes.filter(n => !n.isCategory))
    .join('circle')
    .attr('class', 'focus-ring cross-node-ring')
    .attr('r', d => d.radius + 4.5)
    .style('display', 'none');

  let draggingNode = null;
  let pinnedSelectionNode = null;

  const nodeElements = nodeLayer.selectAll('circle.node-circle')
    .data(nodes)
    .join('circle')
    .attr('class', 'node-circle')
    .attr('r', d => d.radius)
    .attr('fill', d => d.color)
    .call(d3.drag()
      .on('start', (event, d) => {
        if (!event.active) simulation.alphaTarget(0.2).restart();
        draggingNode = d;
        d.fx = d.x;
        d.fy = d.y;
        highlightNode(d);
      })
      .on('drag', (event, d) => {
        d.fx = event.x;
        d.fy = event.y;
        d.x = event.x;
        d.y = event.y;
        if (focusRing.style('display') !== 'none') {
          focusRing.attr('cx', d.x).attr('cy', d.y);
          guideLine.attr('x1', d.x).attr('y1', d.y - 18).attr('x2', d.x);
        }
      })
      .on('end', (event, d) => {
        if (!event.active) simulation.alphaTarget(0);
        if (!d.isCategory && !d.isPinned) {
          d.fx = null;
          d.fy = null;
        }
        draggingNode = null;
        if (categorySelect.value === 'all') {
          highlightNode(pinnedSelectionNode);
        }
      })
    );

  const catLabels = labelLayer.selectAll('g.cat-group')
    .data(nodes.filter(n => n.isCategory))
    .join('g')
    .attr('class', 'cat-group');

  catLabels.append('text')
    .attr('class', 'category-label')
    .attr('dx', 19)
    .attr('dy', 5)
    .text(d => d.label)
    .append('tspan')
    .attr('class', 'category-count')
    .attr('dx', 5)
    .text(d => d.count);

  const skillLabels = labelLayer.selectAll('text.skill-sublabel')
    .data(nodes.filter(n => n.showLabel))
    .join('text')
    .attr('class', 'skill-sublabel')
    .text(d => d.name);

  const dynamicConnectedLabels = labelLayer.append('g').attr('class', 'connected-labels');

  const tooltip = document.getElementById('node-tooltip');
  const ttTitle = document.getElementById('tt-title');
  const ttMeta = document.getElementById('tt-meta');
  const ttTags = document.getElementById('tt-tags');

  function showIdlePrompt() {
    linkElements.classed('highlighted', false).classed('dimmed', false);
    focusRing.style('display', 'none');
    guideLine.style('display', 'none');
    ttTitle.textContent = 'Hover through a Skill or Category to inspect';
    ttMeta.textContent = '85 Skills · 145 links across 10 sectors';
    ttTags.textContent = 'Move pointer over any node to trace links';
    tooltip.classList.remove('hidden');
  }

  function highlightNode(targetNode) {
    if (!targetNode) {
      showIdlePrompt();
      return;
    }

    if (targetNode.isCategory) {
      const relatedSectors = new Set();
      let crossCount = 0;

      links.forEach(l => {
        if (l.cross) {
          if (l.source.category === targetNode.id && l.target.category !== targetNode.id) {
            relatedSectors.add(l.target.category);
            crossCount++;
          } else if (l.target.category === targetNode.id && l.source.category !== targetNode.id) {
            relatedSectors.add(l.source.category);
            crossCount++;
          }
        }
      });

      linkElements.classed('highlighted', false).classed('dimmed', false);
      focusRing
        .style('display', 'block')
        .attr('r', targetNode.radius + 5)
        .attr('cx', targetNode.x)
        .attr('cy', targetNode.y)
        .attr('stroke', targetNode.color);
      guideLine.style('display', 'none');
      ttTitle.textContent = `${targetNode.label} (${targetNode.count} Skills)`;
      ttMeta.textContent = `Sector · ${crossCount} cross-sector links`;
      ttTags.textContent = relatedSectors.size > 0
        ? Array.from(relatedSectors).join(' / ')
        : 'Isolated cluster';
      tooltip.classList.remove('hidden');
      return;
    }

    const connectedCategories = new Set();
    let crossCount = 0;

    links.forEach(l => {
      if (l.source.id === targetNode.id || l.target.id === targetNode.id) {
        const other = l.source.id === targetNode.id ? l.target : l.source;
        if (!other.isCategory && other.category !== targetNode.category) {
          connectedCategories.add(other.category);
          crossCount++;
        }
      }
    });

    linkElements
      .classed('highlighted', l => l.cross && (l.source.id === targetNode.id || l.target.id === targetNode.id))
      .classed('dimmed', l => !(l.cross && (l.source.id === targetNode.id || l.target.id === targetNode.id)));

    focusRing
      .style('display', 'block')
      .attr('r', targetNode.radius + 9)
      .attr('cx', targetNode.x)
      .attr('cy', targetNode.y)
      .attr('stroke', targetNode.color);

    guideLine
      .style('display', 'block')
      .attr('x1', targetNode.x)
      .attr('y1', targetNode.y - 18)
      .attr('x2', targetNode.x)
      .attr('y2', 115);

    ttTitle.textContent = targetNode.name;
    ttMeta.textContent = `${targetNode.category} · ${targetNode.tool.toUpperCase()} · ${crossCount} cross links`;
    ttTags.textContent = connectedCategories.size > 0
      ? Array.from(connectedCategories).join(' / ')
      : 'Internal cluster';
    tooltip.classList.remove('hidden');
  }

  function renderPositions() {
    const useCurves = document.getElementById('toggle-curves').checked;

    linkElements.attr('d', d => {
      if (d.cross && useCurves) {
        const dx = d.target.x - d.source.x;
        const dy = d.target.y - d.source.y;
        const dr = Math.hypot(dx, dy) * 1.65;
        const sweep = d.source.x > d.target.x ? 1 : 0;
        return `M${d.source.x},${d.source.y}A${dr},${dr} 0 0,${sweep} ${d.target.x},${d.target.y}`;
      }
      return `M${d.source.x},${d.source.y}L${d.target.x},${d.target.y}`;
    });

    nodeElements
      .attr('cx', d => d.x)
      .attr('cy', d => d.y);

    crossHighlightRings
      .attr('cx', d => d.x)
      .attr('cy', d => d.y);

    catLabels.attr('transform', d => `translate(${d.x}, ${d.y})`);

    skillLabels
      .attr('x', d => d.x + d.labelOffset[0])
      .attr('y', d => d.y + d.labelOffset[1]);

    const tracked = draggingNode || pinnedSelectionNode;
    if (tracked && focusRing.style('display') !== 'none') {
      focusRing.attr('cx', tracked.x).attr('cy', tracked.y);
      if (!tracked.isCategory) {
        guideLine.attr('x1', tracked.x).attr('y1', tracked.y - 18).attr('x2', tracked.x);
      }
    }
  }

  simulation.on('tick', renderPositions);
  renderPositions();

  nodeElements
    .on('mouseenter', (_, d) => {
      if (!draggingNode) highlightNode(d);
    })
    .on('mouseleave', () => {
      if (!draggingNode && categorySelect.value === 'all') {
        highlightNode(pinnedSelectionNode);
      }
    });

  function applyFilters() {
    const catVal = categorySelect.value;
    const toolVal = document.getElementById('filter-tool').value;
    const linkVal = document.getElementById('filter-links').value;
    const showLabels = document.getElementById('toggle-labels').checked;
    const useWeights = document.getElementById('toggle-weights').checked;

    skillLabels.style('display', showLabels ? 'block' : 'none');
    linkElements.style('stroke-width', d => useWeights ? `${weightScale(d.weight)}px` : '1px');

    dynamicConnectedLabels.selectAll('*').remove();

    if (catVal !== 'all') {
      const catColor = categoryMap.get(catVal).color;
      const connectedExternalNodeIds = new Set();

      links.forEach(l => {
        if (l.source.category === catVal && l.target.category !== catVal && !l.target.isCategory) {
          connectedExternalNodeIds.add(l.target.id);
        }
        if (l.target.category === catVal && l.source.category !== catVal && !l.source.isCategory) {
          connectedExternalNodeIds.add(l.source.id);
        }
      });

      const activeCategories = new Set([catVal]);
      nodes.forEach(n => {
        if (connectedExternalNodeIds.has(n.id)) {
          activeCategories.add(n.category);
        }
      });

      nodeElements.style('opacity', d => {
        if (d.isCategory) return activeCategories.has(d.category) ? 1 : 0.2;
        if (d.category === catVal) return (toolVal === 'all' || d.tool === toolVal) ? 1 : 0.15;
        if (connectedExternalNodeIds.has(d.id)) return 1;
        return 0.12;
      });

      crossHighlightRings
        .style('display', d => connectedExternalNodeIds.has(d.id) ? 'block' : 'none')
        .attr('stroke', d => d.color);

      if (showLabels) {
        const externalNodes = nodes.filter(d => connectedExternalNodeIds.has(d.id));
        dynamicConnectedLabels.selectAll('text')
          .data(externalNodes)
          .join('text')
          .attr('class', 'skill-sublabel')
          .attr('x', d => d.x + 8)
          .attr('y', d => d.y + 3)
          .style('font-weight', '600')
          .style('fill', '#374151')
          .text(d => d.name);
      }

      linkElements
        .classed('highlighted', false)
        .classed('category-active', l => l.source.category === catVal || l.target.category === catVal)
        .classed('dimmed', l => l.source.category !== catVal && l.target.category !== catVal)
        .style('stroke', l => (l.source.category === catVal || l.target.category === catVal) ? catColor : null);
    } else {
      crossHighlightRings.style('display', 'none');

      nodeElements.style('opacity', d => {
        if (d.isCategory) return 1;
        const matchTool = toolVal === 'all' || d.tool === toolVal;
        return matchTool ? 1 : 0.15;
      });

      linkElements
        .classed('category-active', false)
        .style('stroke', null);

      highlightNode(pinnedSelectionNode);
    }

    linkElements.style('display', l => {
      if (linkVal === 'cross' && !l.cross) return 'none';
      if (linkVal === 'internal' && l.cross) return 'none';
      return 'block';
    });
  }

  categorySelect.addEventListener('change', () => {
    syncSectorChips();
    applyFilters();
  });
  document.getElementById('filter-tool').addEventListener('change', applyFilters);
  document.getElementById('filter-links').addEventListener('change', applyFilters);
  document.getElementById('toggle-labels').addEventListener('change', applyFilters);
  document.getElementById('toggle-weights').addEventListener('change', applyFilters);
  document.getElementById('toggle-curves').addEventListener('change', renderPositions);

  skillSelect.addEventListener('change', () => {
    const selected = nodes.find(n => n.id === skillSelect.value);
    pinnedSelectionNode = selected || null;
    highlightNode(pinnedSelectionNode);
  });

  document.getElementById('reset-all-btn').addEventListener('click', () => {
    categorySelect.value = 'all';
    document.getElementById('filter-tool').value = 'all';
    document.getElementById('filter-links').value = 'all';
    skillSelect.value = '';
    pinnedSelectionNode = null;
    document.getElementById('toggle-labels').checked = true;
    document.getElementById('toggle-curves').checked = true;
    document.getElementById('toggle-weights').checked = true;
    syncSectorChips();
    svg.transition().duration(350).call(zoom.transform, d3.zoomIdentity);
    applyFilters();
  });

  showIdlePrompt();
}

initSkillsMap();