const { createApp } = require('./src/server/app');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '127.0.0.1';
const displayHost = HOST === '0.0.0.0' ? 'localhost' : HOST;

const app = createApp();

app.listen(PORT, HOST, () => {
  console.log(`Knowledge base running at http://${displayHost}:${PORT}`);
  if (HOST === '0.0.0.0') {
    console.log(`Listening on all interfaces; use http://localhost:${PORT} locally.`);
  }
});
