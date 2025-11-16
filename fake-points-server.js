// fake-points-server.js
const { WebSocketServer } = require('ws');
const wss = new WebSocketServer({ port: 8765 });

console.log('--- Fake *Humanoid* Point Cloud Server Started ---');
console.log('Listening on ws://localhost:8765');
console.log('Waiting for a client to connect...');

// Generates a simple humanoid point cloud
function generateFakeHumanoid() {
  const points = [];
  const numPoints = 5000;
  const bodyHeight = 1.8;
  const headSize = 0.3;
  const torsoWidth = 0.5;
  const torsoDepth = 0.3;

  for (let i = 0; i < numPoints; i++) {
    const part = Math.random();
    let x, y, z;

    if (part < 0.15) { // Head (15% of points)
      x = (Math.random() - 0.5) * headSize;
      y = (Math.random() - 0.5) * headSize + (bodyHeight - headSize / 2);
      z = (Math.random() - 0.5) * headSize;
    } else if (part < 0.6) { // Torso (45% of points)
      x = (Math.random() - 0.5) * torsoWidth;
      y = Math.random() * (bodyHeight - headSize) * 0.7 + headSize / 2;
      z = (Math.random() - 0.5) * torsoDepth;
    } else { // Legs (40% of points)
      x = (Math.random() - 0.5) * (torsoWidth * 0.7) + (Math.random() > 0.5 ? 0.15 : -0.15); // Two legs
      y = Math.random() * (bodyHeight * 0.4);
      z = (Math.random() - 0.5) * (torsoDepth * 0.7);
    }
    
    // Add some random noise to make it "cloudy"
    x += (Math.random() - 0.5) * 0.1;
    y += (Math.random() - 0.5) * 0.1;
    z += (Math.random() - 0.5) * 0.1;

    points.push([x, y, z]);
  }
  return points;
}

wss.on('connection', (ws) => {
  console.log('Client connected!');
  const interval = setInterval(() => {
    const points = generateFakeHumanoid();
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