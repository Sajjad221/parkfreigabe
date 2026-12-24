const form = document.querySelector('form');
const input = document.querySelector('#plate');
const pin = document.querySelector('#pin');
const hint = document.querySelector('#hint');
const button = form.querySelector('button');
const path = location.pathname;

function show(title, info) {
  document.querySelector('#title').textContent = title;
  document.querySelector('#info').textContent = info;
  pin.value = '';
  form.hidden = true;
}

function unavailable(reason) {
  const titles = { locked: 'Code gesperrt', used: 'Code bereits eingelöst', expired: 'Code abgelaufen', invalid: 'Code ungültig' };
  if (reason === 'locked') {
    show(titles.locked, 'Dieser Code ist gesperrt. Bitte lassen Sie sich am Empfang eine neue PIN und einen neuen QR-Code geben.');
    return;
  }
  show(titles[reason] || 'Code nicht verfügbar', 'Bitte wenden Sie sich an den Empfang.');
}

async function check() {
  try {
    const response = await fetch(path.replace('/p/', '/status/'));
    if (!response.ok) throw Error();
    const { status } = await response.json();
    if (status !== 'open') return unavailable(status);
    show('Fahrzeug anmelden', 'Tragen Sie Ihr Kennzeichen und die persönlich erhaltene PIN ein. Nach fünf Fehlversuchen wird der Code gesperrt.');
    form.hidden = false;
  } catch {
    show('Verbindung fehlgeschlagen', 'Bitte laden Sie die Seite erneut.');
  }
}

form.onsubmit = async event => {
  event.preventDefault();
  button.disabled = true;
  hint.textContent = '';
  try {
    const response = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plate: input.value, pin: pin.value })
    });
    const { permit, error, remaining } = await response.json();
    if (error === 'plate') {
      hint.textContent = 'Bitte ein Kennzeichen mit 2 bis 10 Buchstaben oder Ziffern und mindestens einer Ziffer eingeben, z. B. B-AB 1234.';
      input.focus();
    } else if (error === 'pin') {
      hint.textContent = remaining === 1 ? 'PIN falsch. Ein letzter Versuch bleibt.' :
        'PIN falsch. Noch ' + remaining + ' Versuche.';
      pin.value = '';
      pin.focus();
    } else if (response.status === 410 || response.status === 423) {
      unavailable(error);
    } else if (permit) {
      show('Parken freigegeben', 'Ihre Freigabe ist jetzt 24 Stunden gültig.');
      document.querySelector('.plate').textContent = permit.plate;
      document.querySelector('#end').textContent = new Date(permit.end).toLocaleString('de-DE', {
        timeZone: 'Europe/Berlin', dateStyle: 'medium', timeStyle: 'medium'
      }) + ' Uhr (Berlin)';
      document.querySelector('#ticket').hidden = false;
    } else throw Error();
  } catch {
    hint.textContent = 'Keine Bestätigung erhalten. Bitte fragen Sie am Empfang nach.';
  } finally { button.disabled = false; }
};
check();
