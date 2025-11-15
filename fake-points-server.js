const { WebSocketServer } = require('ws');
const wss = new WebSocketServer({ port: 8765 });

console.log('--- Fake Point Cloud Server Started ---');
console.log('Listening on ws://localhost:8765');
console.log('Waiting for a client to connect...');

function generateFakePointCloud() {
  const numPoints = 15000; // More points
  const points = [];
  
  for (let i = 0; i < numPoints; i++) {
    // A 30x30x30 CUBE (from -15 to +15 on all axes)
    const x = (Math.random() - 0.5) * 30;
    const y = (Math.random() - 0.5) * 30; // <-- THIS IS THE FIX (NOW 30 high)
    const z = (Math.random() - 0.5) * 30;
    points.push([x, y, z]);
  }
  return points;
}

wss.on('connection', (ws) => {
  console.log('Client connected!');
  const interval = setInterval(() => {
    const points = generateFakePointCloud();
    ws.send(JSON.stringify(points));
    console.log(`Sent ${points.length} fake points.`);
  }, 1000); // 1 second interval

  ws.on('close', () => {
    console.log('Client disconnected.');
    clearInterval(interval);
  });

  ws.on('error', (err) => {
    console.error('Server error:', err);
    clearInterval(interval);
  });
});