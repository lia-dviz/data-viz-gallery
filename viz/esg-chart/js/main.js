const SVG_NS = 'http://www.w3.org/2000/svg';

const CONFIG = {
  size: 820,
  cx: 410,
  cy: 410,
  safeRadius: 72,
  highRiskRadius: 98,
  outerBoundaryRadius: 292,
  ringInnerRadius: 292,
  ringOuterRadius: 342,
  iconRadius: 317,
  badgeRadius: 10.5
};

const state = {
  filter: 'all',
  showSubLabels: true,
  showRing: true,
  showThresholds: true
};

let tooltipEl;
let inspectorEl;
let thresholdLayerEl;
let ringLayerEl;

document.addEventListener('DOMContentLoaded', async () => {
  tooltipEl = document.getElementById('chart-tooltip');
  inspectorEl = document.getElementById('inspector-box');

  const response = await fetch('data/data.json');
  const data = await response.json();

  renderTopLegend(data.technologies);
  renderRadialChart(data);
  bindSidePanelControls();
});

function classifyStatus(statusText = '') {
  const lower = statusText.toLowerCase();
  if (lower.includes('critical') || lower.includes('high-risk')) return 'critical';
  if (lower.includes('moderate')) return 'moderate';
  return 'target';
}

function updateInspector({ title, metric, description }) {
  inspectorEl.innerHTML = `
    <p class="inspector-title">${title}</p>
    ${metric ? `<p class="inspector-metric">${metric}</p>` : ''}
    <p class="inspector-desc">${description}</p>
  `;
}

function applyFiltersAndLayers() {
  const wedges = document.querySelectorAll('.interactive-wedge');
  wedges.forEach((w) => {
    const category = w.dataset.statusCategory;
    const match = state.filter === 'all' || state.filter === category;
    w.classList.toggle('dimmed', !match);
  });

  document.querySelectorAll('.sub-label').forEach((lbl) => {
    lbl.classList.toggle('hidden-layer', !state.showSubLabels);
  });

  if (ringLayerEl) {
    ringLayerEl.classList.toggle('hidden-layer', !state.showRing);
  }

  if (thresholdLayerEl) {
    thresholdLayerEl.classList.toggle('hidden-layer', !state.showThresholds);
  }
}

function bindSidePanelControls() {
  const filterButtons = document.querySelectorAll('.filter-btn');
  filterButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      filterButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.filter = btn.dataset.filter;
      applyFiltersAndLayers();
    });
  });

  document.getElementById('toggle-sublabels').addEventListener('change', (e) => {
    state.showSubLabels = e.target.checked;
    applyFiltersAndLayers();
  });

  document.getElementById('toggle-ring').addEventListener('change', (e) => {
    state.showRing = e.target.checked;
    applyFiltersAndLayers();
  });

  document.getElementById('toggle-thresholds').addEventListener('change', (e) => {
    state.showThresholds = e.target.checked;
    applyFiltersAndLayers();
  });
}

function showTooltip(event, html) {
  tooltipEl.innerHTML = html;
  tooltipEl.classList.add('visible');
  tooltipEl.setAttribute('aria-hidden', 'false');
  moveTooltip(event);
}

function moveTooltip(event) {
  const offset = 14;
  const rect = tooltipEl.getBoundingClientRect();
  let x = event.clientX + offset;
  let y = event.clientY + offset;

  if (x + rect.width > window.innerWidth - 12) {
    x = event.clientX - rect.width - offset;
  }
  if (y + rect.height > window.innerHeight - 12) {
    y = event.clientY - rect.height - offset;
  }

  tooltipEl.style.transform = `translate3d(${Math.max(8, x)}px, ${Math.max(8, y)}px, 0)`;
}

function hideTooltip() {
  tooltipEl.classList.remove('visible');
  tooltipEl.setAttribute('aria-hidden', 'true');
}

function attachTooltip(el, html, inspectorPayload) {
  el.addEventListener('pointerenter', (e) => {
    showTooltip(e, html);
    if (inspectorPayload) updateInspector(inspectorPayload);
  });
  el.addEventListener('pointermove', moveTooltip);
  el.addEventListener('pointerleave', hideTooltip);
  el.addEventListener('click', () => {
    if (inspectorPayload) updateInspector(inspectorPayload);
  });
}

function renderTopLegend(technologies) {
  const grid = document.getElementById('tech-grid');
  technologies.forEach((tech) => {
    const item = document.createElement('div');
    item.className = 'tech-item';
    item.innerHTML = `
      <div class="tech-badge" style="background-color: ${tech.bg}; color: ${tech.color};">
        <i class="ti ${tech.icon}"></i>
      </div>
      <span>${tech.name}</span>
    `;
    grid.appendChild(item);
  });
}

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad)
  };
}

function createWedgePath(cx, cy, rInner, rOuter, startAngle, endAngle) {
  const p1 = polarToCartesian(cx, cy, rOuter, startAngle);
  const p2 = polarToCartesian(cx, cy, rOuter, endAngle);
  const p3 = polarToCartesian(cx, cy, rInner, endAngle);
  const p4 = polarToCartesian(cx, cy, rInner, startAngle);
  const largeArc = endAngle - startAngle > 180 ? 1 : 0;

  if (rInner === 0) {
    return [
      `M ${cx} ${cy}`,
      `L ${p1.x} ${p1.y}`,
      `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
      'Z'
    ].join(' ');
  }

  return [
    `M ${p1.x} ${p1.y}`,
    `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${p2.x} ${p2.y}`,
    `L ${p3.x} ${p3.y}`,
    `A ${rInner} ${rInner} 0 ${largeArc} 0 ${p4.x} ${p4.y}`,
    'Z'
  ].join(' ');
}

function createSvgElement(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, val] of Object.entries(attrs)) {
    el.setAttribute(key, val);
  }
  return el;
}

function renderRadialChart(data) {
  const container = document.getElementById('chart-container');
  const svg = createSvgElement('svg', {
    viewBox: `0 0 ${CONFIG.size} ${CONFIG.size}`
  });

  const defs = createSvgElement('defs');

  const esgRiskGrad = createSvgElement('radialGradient', {
    id: 'esg-risk-gradient',
    gradientUnits: 'userSpaceOnUse',
    cx: CONFIG.cx,
    cy: CONFIG.cy,
    r: 220
  });
  esgRiskGrad.appendChild(createSvgElement('stop', { offset: '0%', 'stop-color': '#12b862' }));
  esgRiskGrad.appendChild(createSvgElement('stop', { offset: '32%', 'stop-color': '#12b862' }));
  esgRiskGrad.appendChild(createSvgElement('stop', { offset: '33%', 'stop-color': '#f6c23b' }));
  esgRiskGrad.appendChild(createSvgElement('stop', { offset: '46%', 'stop-color': '#f29424' }));
  esgRiskGrad.appendChild(createSvgElement('stop', { offset: '59%', 'stop-color': '#dc4f1c' }));
  esgRiskGrad.appendChild(createSvgElement('stop', { offset: '76%', 'stop-color': '#9e142d' }));
  esgRiskGrad.appendChild(createSvgElement('stop', { offset: '100%', 'stop-color': '#5b1972' }));
  defs.appendChild(esgRiskGrad);

  const fadeMaskGrad = createSvgElement('radialGradient', {
    id: 'fade-mask-grad',
    gradientUnits: 'userSpaceOnUse',
    cx: CONFIG.cx,
    cy: CONFIG.cy,
    r: CONFIG.outerBoundaryRadius
  });
  fadeMaskGrad.appendChild(createSvgElement('stop', { offset: '0%', 'stop-color': 'white', 'stop-opacity': '1' }));
  fadeMaskGrad.appendChild(createSvgElement('stop', { offset: '55%', 'stop-color': 'white', 'stop-opacity': '1' }));
  fadeMaskGrad.appendChild(createSvgElement('stop', { offset: '100%', 'stop-color': 'white', 'stop-opacity': '0.16' }));
  defs.appendChild(fadeMaskGrad);

  const fadeMask = createSvgElement('mask', { id: 'fade-out-mask' });
  fadeMask.appendChild(
    createSvgElement('circle', {
      cx: CONFIG.cx,
      cy: CONFIG.cy,
      r: CONFIG.outerBoundaryRadius,
      fill: 'url(#fade-mask-grad)'
    })
  );
  defs.appendChild(fadeMask);

  const stripePattern = createSvgElement('pattern', {
    id: 'novel-stripes',
    width: '10',
    height: '6',
    patternUnits: 'userSpaceOnUse'
  });
  stripePattern.appendChild(
    createSvgElement('line', {
      x1: '0',
      y1: '3',
      x2: '10',
      y2: '3',
      stroke: 'rgba(255, 255, 255, 0.24)',
      'stroke-width': '1.4'
    })
  );
  defs.appendChild(stripePattern);

  svg.appendChild(defs);

  const techMap = new Map(data.technologies.map((t) => [t.id, t]));

  const baseLayer = createSvgElement('g');
  const dataLayer = createSvgElement('g');
  const referenceLayer = createSvgElement('g');
  const thresholdLayer = createSvgElement('g');
  const labelLayer = createSvgElement('g');
  const ringLayer = createSvgElement('g');

  thresholdLayerEl = thresholdLayer;
  ringLayerEl = ringLayer;

  ringLayer.appendChild(
    createSvgElement('path', {
      d: createWedgePath(CONFIG.cx, CONFIG.cy, CONFIG.ringInnerRadius, CONFIG.ringOuterRadius, 0, 359.99),
      fill: '#ffffff',
      stroke: '#c6cbd4',
      'stroke-width': '1'
    })
  );

  baseLayer.appendChild(
    createSvgElement('circle', {
      cx: CONFIG.cx,
      cy: CONFIG.cy,
      r: CONFIG.outerBoundaryRadius,
      fill: '#eef0f4',
      stroke: '#b6bcc8',
      'stroke-width': '1'
    })
  );

  data.boundaries.forEach((b) => {
    const pillarName = b.title.map((t) => t.text).join(' ');

    b.subWedges.forEach((sw) => {
      const pathD = createWedgePath(CONFIG.cx, CONFIG.cy, 0, sw.radius, sw.startAngle, sw.endAngle);
      const statusCategory = classifyStatus(sw.status);
      const wedgeGroup = createSvgElement('g', {
        class: 'interactive-wedge',
        'data-status-category': statusCategory
      });

      const wedge = createSvgElement('path', {
        d: pathD,
        fill: sw.fill || 'url(#esg-risk-gradient)'
      });

      if (sw.fadeOut) {
        wedge.setAttribute('mask', 'url(#fade-out-mask)');
      }
      wedgeGroup.appendChild(wedge);

      if (sw.stripes) {
        const stripeOverlay = createSvgElement('path', {
          d: pathD,
          fill: 'url(#novel-stripes)',
          mask: 'url(#fade-out-mask)'
        });
        wedgeGroup.appendChild(stripeOverlay);
      }

      const subName = sw.label ? sw.label.join(' ') : pillarName;
      const fullLabel = `${pillarName}${sw.label ? ` — ${subName}` : ''}`;
      const wedgeTooltipHtml = `
        <div class="tooltip-header">
          <span class="tooltip-dot" style="background: #f29424;"></span>
          <span>${fullLabel}</span>
        </div>
        <div class="tooltip-meta">${sw.metric || `Radius: ${sw.radius}`}</div>
        ${sw.status ? `<div class="tooltip-status">${sw.status}</div>` : ''}
      `;
      const inspectorPayload = {
        title: fullLabel,
        metric: sw.metric || `Radial level: ${sw.radius}`,
        description: `${sw.status || 'Operational indicator'} across ${b.techs.length} mapped plant technologies.`
      };
      attachTooltip(wedgeGroup, wedgeTooltipHtml, inspectorPayload);

      dataLayer.appendChild(wedgeGroup);

      if (sw.label) {
        const midAngle = (sw.startAngle + sw.endAngle) / 2;
        const pos = polarToCartesian(CONFIG.cx, CONFIG.cy, sw.labelRadius, midAngle);
        const text = createSvgElement('text', {
          x: pos.x,
          y: pos.y - ((sw.label.length - 1) * 5.5),
          class: 'sub-label',
          fill: sw.labelColor || '#374151'
        });

        sw.label.forEach((line, idx) => {
          const tspan = createSvgElement('tspan', {
            x: pos.x,
            dy: idx === 0 ? '0' : '11'
          });
          tspan.textContent = line;
          text.appendChild(tspan);
        });
        labelLayer.appendChild(text);
      }
    });

    if (b.subWedges.length === 2) {
      const splitAngle = b.subWedges[0].endAngle;
      const pStart = polarToCartesian(CONFIG.cx, CONFIG.cy, 0, splitAngle);
      const pEnd = polarToCartesian(CONFIG.cx, CONFIG.cy, CONFIG.outerBoundaryRadius, splitAngle);
      referenceLayer.appendChild(
        createSvgElement('line', {
          x1: pStart.x,
          y1: pStart.y,
          x2: pEnd.x,
          y2: pEnd.y,
          stroke: 'rgba(130, 138, 152, 0.45)',
          'stroke-width': '0.9',
          'stroke-dasharray': '2.5 2.5'
        })
      );
    }

    const pInner = polarToCartesian(CONFIG.cx, CONFIG.cy, 0, b.startAngle);
    const pOuter = polarToCartesian(CONFIG.cx, CONFIG.cy, CONFIG.outerBoundaryRadius, b.startAngle);
    referenceLayer.appendChild(
      createSvgElement('line', {
        x1: pInner.x,
        y1: pInner.y,
        x2: pOuter.x,
        y2: pOuter.y,
        stroke: '#b6bcc8',
        'stroke-width': '1'
      })
    );

    const midAngle = (b.startAngle + b.endAngle) / 2;
    const titlePos = polarToCartesian(CONFIG.cx, CONFIG.cy, b.titleRadius, midAngle);
    const titleEl = createSvgElement('text', {
      x: titlePos.x,
      y: titlePos.y - ((b.title.length - 1) * 7.5),
      class: 'wedge-title'
    });

    b.title.forEach((lineObj, idx) => {
      const tspan = createSvgElement('tspan', {
        x: titlePos.x,
        dy: idx === 0 ? '0' : '15',
        class: lineObj.bold ? '' : 'regular'
      });
      tspan.textContent = lineObj.text;
      titleEl.appendChild(tspan);
    });
    labelLayer.appendChild(titleEl);

    if (b.techs && b.techs.length > 0) {
      const count = b.techs.length;
      const paddingAngle = count >= 8 ? 2.4 : 5.0;
      const usableSpan = (b.endAngle - b.startAngle) - paddingAngle * 2;
      const step = count > 1 ? usableSpan / (count - 1) : 0;

      b.techs.forEach((techId, i) => {
        const tech = techMap.get(techId);
        if (!tech) return;

        const angle = count === 1
          ? midAngle
          : b.startAngle + paddingAngle + i * step;

        const pos = polarToCartesian(CONFIG.cx, CONFIG.cy, CONFIG.iconRadius, angle);

        const badgeGroup = createSvgElement('g', {
          class: 'interactive-badge',
          transform: `translate(${pos.x}, ${pos.y})`
        });

        badgeGroup.appendChild(
          createSvgElement('circle', {
            cx: 0,
            cy: 0,
            r: CONFIG.badgeRadius,
            fill: tech.bg
          })
        );

        const fo = createSvgElement('foreignObject', {
          x: -CONFIG.badgeRadius,
          y: -CONFIG.badgeRadius,
          width: CONFIG.badgeRadius * 2,
          height: CONFIG.badgeRadius * 2
        });

        const iconDiv = document.createElement('div');
        iconDiv.style.width = '100%';
        iconDiv.style.height = '100%';
        iconDiv.style.display = 'flex';
        iconDiv.style.alignItems = 'center';
        iconDiv.style.justifyContent = 'center';
        iconDiv.style.color = tech.color;
        iconDiv.style.fontSize = '11px';
        iconDiv.innerHTML = `<i class="ti ${tech.icon}"></i>`;

        fo.appendChild(iconDiv);
        badgeGroup.appendChild(fo);

        const badgeTooltipHtml = `
          <div class="tooltip-header">
            <span class="tooltip-dot" style="background: ${tech.color};"></span>
            <span>${tech.name}</span>
          </div>
          <div class="tooltip-meta">Linked pillar: ${pillarName}</div>
        `;
        const inspectorPayload = {
          title: tech.name,
          metric: `Pillar: ${pillarName}`,
          description: `Applied solution supporting ${pillarName.toLowerCase()} reduction and monitoring in plant operations.`
        };
        attachTooltip(badgeGroup, badgeTooltipHtml, inspectorPayload);

        ringLayer.appendChild(badgeGroup);
      });
    }
  });

  thresholdLayer.appendChild(
    createSvgElement('circle', {
      cx: CONFIG.cx,
      cy: CONFIG.cy,
      r: CONFIG.safeRadius,
      fill: 'none',
      stroke: '#169c52',
      'stroke-width': '1.6'
    })
  );

  thresholdLayer.appendChild(
    createSvgElement('circle', {
      cx: CONFIG.cx,
      cy: CONFIG.cy,
      r: CONFIG.highRiskRadius,
      fill: 'none',
      stroke: '#e09f24',
      'stroke-width': '1.5'
    })
  );

  svg.appendChild(ringLayer);
  svg.appendChild(baseLayer);
  svg.appendChild(dataLayer);
  svg.appendChild(referenceLayer);
  svg.appendChild(thresholdLayer);
  svg.appendChild(labelLayer);

  container.appendChild(svg);
}