const QRCode = require('./vendor/QRCode');
const levels = require('./vendor/QRCode/QRErrorCorrectLevel');

function qrImage(url) {
  const code = new QRCode(-1, levels.M);
  code.addData(url);
  code.make();
  // Vier freie Module an jeder Seite für den Scanner.
  const width = code.getModuleCount() + 8;
  let path = '';
  for (let y = 0; y < width - 8; y++) {
    for (let x = 0; x < width - 8; x++) {
      if (code.isDark(y, x)) path += `M${x + 4} ${y + 4}h1v1h-1z`;
    }
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${width}" shape-rendering="crispEdges">
    <rect width="100%" height="100%" fill="white"/><path d="${path}" fill="#101e33"/></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

module.exports = { qrImage };
