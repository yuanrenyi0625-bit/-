// Only this launch's browser may open the local API.
const session = process.env.YIXU_SESSION;
if (!session || !process.env.YIXU_LAUNCH) throw Error('Desktop session missing');
function allowDesktop(req, res, server) {
  const host = '127.0.0.1:' + server.address().port;
  const headers = req.headers;
  res.setHeader('Cache-Control', 'no-store');
  if (headers.host === host && (!headers.origin || headers.origin === 'http://' + host)) {
    if (process.env.YIXU_LAUNCH && req.url === '/open/' + process.env.YIXU_LAUNCH) {
      delete process.env.YIXU_LAUNCH;
      res.writeHead(302, {
        'Set-Cookie': 'yixu=' + session + '; HttpOnly; SameSite=Strict; Path=/',
        'Referrer-Policy': 'no-referrer',
        'Location': '/yixu-offline.html#today'
      });
      res.end();
      return false;
    }
    if (headers['x-yixu-session'] === session ||
        (headers.cookie || '').split('; ').includes('yixu=' + session)) return true;
  }
  res.writeHead(403);
  res.end('Forbidden');
  return false;
}
