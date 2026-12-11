/* SVG draws the chart. HTML controls expose its values to touch and keyboards. */
window.DashboardCharts = (function(){
  function bars(rows, format, tone='blue'){
    const max = Math.max(1, ...rows.map(row => Math.abs(Number(row.value))));
    return `<div class="home-bars" data-home-chart="bars">${rows.map(row => {
      const value = format(row.value);
      return `<button class="home-bar" type="button" data-chart-bar aria-pressed="false"
        aria-label="${esc(row.name)} · ${esc(value)}">
        <span class="home-bar-label"><span ${row.business?'data-business-text':''}>${esc(row.name)}</span><b data-i18n-format>${esc(value)}</b></span>
        <svg viewBox="0 0 100 4" preserveAspectRatio="none" aria-hidden="true">
          <rect class="home-track" width="100" height="4"/>
          <rect class="home-chart-ink ${row.tone||tone}" width="${Math.abs(Number(row.value))/max*100}" height="4"/>
        </svg>
        <span class="home-bar-tip" aria-hidden="true" ${row.business?'data-business-text':''}>${esc(row.name)} · ${esc(value)}</span>
      </button>`;
    }).join('')}</div>`;
  }

  function trend(rows, format, formatMonth, formatShortMonth, formatAxis, label, previous, next){
    const values = rows.map(row => Number(row.value));
    const low = Math.min(0, ...values);
    const high = Math.max(0, ...values);
    const span = high-low || 1;
    const x = index => 14 + index * 372/(rows.length-1);
    const y = value => 128-(value-low)/span*112;
    const grid = [high,(low+high)/2,low];
    const points = rows.map((row,index) => `${x(index)},${y(values[index])}`).join(' ');
    const last = rows.length-1;
    return `<div class="home-trend" data-home-chart="trend">
      <div class="home-chart-layout">
        <div class="home-axis" aria-hidden="true">${grid.map((value,index) =>
          `<span>${index===1 && high===low?'':esc(formatAxis(value))}</span>`).join('')}</div>
        <div class="home-plot">
          <svg viewBox="0 0 400 144" preserveAspectRatio="none" data-chart-plot aria-hidden="true">
            ${[16,72,128].map(value => `<line x1="14" x2="386" y1="${value}" y2="${value}" class="home-chart-rule"/>`).join('')}
            <polyline points="${points}" class="home-trend-line"/>
            ${rows.map((row,index) => `<rect x="${x(index)-2}" y="${y(values[index])-2}" width="4" height="4"
              data-chart-point class="home-trend-point${index===last?' selected':''}"/>`).join('')}
          </svg>
          <div class="home-months" data-i18n-format aria-hidden="true">${[0,3,7,last].map(index =>
            `<span>${esc(formatShortMonth(rows[index].month))}</span>`).join('')}</div>
        </div>
      </div>
      <div class="home-chart-controls" role="group" aria-label="${esc(label)}">
        <button type="button" class="home-chart-step" data-chart-step="-1" aria-label="${esc(previous)}">${ic('chevL')}</button>
        <output data-i18n-format data-chart-tip role="status">${esc(formatMonth(rows[last].month))}<b>${esc(format(rows[last].value))}</b></output>
        <button type="button" class="home-chart-step" data-chart-step="1" aria-label="${esc(next)}">${ic('chevR')}</button>
      </div>
    </div>`;
  }

  function wire(panel, rows, format, formatMonth){
    const chart = panel.querySelector('[data-home-chart]');
    if(!chart) return;
    if(chart.dataset.homeChart==='bars'){
      const buttons = [...chart.querySelectorAll('[data-chart-bar]')];
      buttons.forEach(button => button.addEventListener('click',()=>{
        const select = button.getAttribute('aria-pressed')!=='true';
        buttons.forEach(peer=>peer.setAttribute('aria-pressed',String(peer===button&&select)));
      }));
      return;
    }
    const plot = chart.querySelector('[data-chart-plot]');
    const points = [...plot.querySelectorAll('[data-chart-point]')];
    const tip = chart.querySelector('[data-chart-tip]');
    let active = rows.length-1;
    function show(index){
      const next = Math.max(0,Math.min(rows.length-1,index));
      if(active===next) return;
      points[active].classList.remove('selected');
      active = next;
      points[active].classList.add('selected');
      tip.innerHTML = `${esc(formatMonth(rows[active].month))}<b>${esc(format(rows[active].value))}</b>`;
    }
    function selectPoint(event){
      const box = plot.getBoundingClientRect();
      show(Math.round(((event.clientX-box.left)/box.width*400-14)/372*(rows.length-1)));
    }
    plot.addEventListener('pointermove',event=>{ if(event.pointerType==='mouse') selectPoint(event); });
    plot.addEventListener('pointerup',selectPoint);
    chart.querySelectorAll('[data-chart-step]').forEach(button=>button.addEventListener('click',()=>{
      show(active+Number(button.dataset.chartStep));
    }));
  }

  return Object.freeze({bars,trend,wire});
})();
