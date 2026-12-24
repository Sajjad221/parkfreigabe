const byId = id => document.getElementById(id);
let current;
let previous = '';

async function request(path, options) {
  const response = await fetch(path, options);
  if (!response.ok) throw Error();
  return response.json();
}

function countdown() {
  if (!current) return;
  const seconds = Math.max(0, Math.ceil((current.deadline - Date.now()) / 1000));
  if (!seconds) return finish('expired');
  const minutes = Math.floor(seconds / 60);
  byId('remaining').textContent = 'Noch ' + minutes + ':' + String(seconds % 60).padStart(2, '0') + ' Min. gültig';
}

function clearDisplay() {
  byId('secret').textContent = '';
  byId('handover').hidden = byId('scan').hidden = true;
  byId('qr').removeAttribute('src');
  byId('link').removeAttribute('href');
}

function finish(status) {
  clearDisplay();
  current = null;
  byId('ready').hidden = false;
  const messages = { used: 'Freigabe erteilt ✓', locked: 'Code gesperrt' };
  byId('message').textContent = messages[status] || 'Code abgelaufen';
}

async function generate() {
  byId('generate').disabled = byId('another').disabled = true;
  try {
    const { pin, ...invitation } = await request('/issue', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    clearDisplay();
    current = invitation;
    byId('ready').hidden = true;
    byId('secret').textContent = pin;
    byId('handover').hidden = false;
    byId('reveal').focus();
    byId('error').textContent = '';
  } catch {
    byId('error').textContent = 'Code konnte nicht erstellt werden. Bitte erneut versuchen.';
  } finally { byId('generate').disabled = byId('another').disabled = false; }
}

byId('reveal').onclick = () => {
  if (!current || current.deadline <= Date.now()) return finish('expired');
  clearDisplay();
  byId('qr').src = current.image;
  byId('link').href = '/p/' + current.token;
  byId('scan').hidden = false;
  countdown();
  byId('link').focus();
};

const date = new Intl.DateTimeFormat('de-DE', {
  timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'medium'
});

function render(permits) {
  const snapshot = JSON.stringify(permits);
  if (snapshot === previous) return;
  previous = snapshot;
  byId('empty').hidden = !!permits.length;
  byId('list').hidden = !permits.length;
  byId('count').textContent = permits.filter(p => p.active).length + ' aktiv';
  byId('entries').replaceChildren();
  for (const permit of permits) {
    const row = document.createElement('div');
    row.className = 'line';
    function cell(text, style) {
      const col = document.createElement('span');
      col.textContent = text;
      col.className = style;
      row.append(col);
    }
    cell(permit.plate, 'plate');
    cell(date.format(permit.start), 'start');
    cell(date.format(permit.end), 'end');
    cell(permit.active ? 'Aktiv' : 'Abgelaufen', permit.active ? 'active' : 'expired');
    byId('entries').append(row);
  }
}

async function refresh() {
  try {
    const { permits, lan } = await request('/permits');
    render(permits);
    byId('mode').textContent = lan ? 'Handytest im eigenen Netzwerk aktiv' : 'Lokaler Test · Am Rechner öffnen';
    const token = current?.token;
    if (token) {
      const { status } = await request('/status/' + token);
      if (current?.token === token && status !== 'open') {
        finish(status);
      }
    }
    byId('error').textContent = '';
  } catch {
    byId('error').textContent = 'Keine Verbindung. Die Anzeige ist eventuell veraltet.';
  } finally { setTimeout(refresh, 2500); }
}

byId('generate').onclick = byId('another').onclick = generate;
setInterval(countdown, 1000);
refresh();
