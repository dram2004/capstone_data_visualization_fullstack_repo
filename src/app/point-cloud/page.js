// 'use client';
// // REACT/NEXT.JS IMPORTS:
// import { useEffect, useState, useRef, useMemo } from 'react';
// import { useAuth } from '@/context/AuthContext'; // Import the useAuth hook
// import { useRouter } from 'next/navigation'; // Import the router for redirection
// import Link from 'next/link';

// // MUI IMPORTS FOR COMPONENTS:
// import AppBar from '@mui/material/AppBar';
// import Toolbar from '@mui/material/Toolbar';
// import Container from '@mui/material/Container';
// import Typography from '@mui/material/Typography';
// import Box from '@mui/material/Box';
// import Paper from '@mui/material/Paper';
// import Tabs from '@mui/material/Tabs';
// import Tab from '@mui/material/Tab';
// import Button from '@mui/material/Button'; // For logout
// import CircularProgress from '@mui/material/CircularProgress'; // For loading

// // 3D RENDERING IMPORTS:
// import * as THREE from 'three';
// import { Canvas } from '@react-three/fiber';
// import { OrbitControls, Grid } from '@react-three/drei';

// // FOXGLOVE WEBSOCKET IMPORT
// import { FoxgloveClient } from '@foxglove/ws-protocol';


// // --- 3D Scene Component ---
// // This component handles the actual 3D rendering of the points
// function PointCloudScene({ points }) {
//   // We use useMemo to create the 3D geometry only when the points array changes.
//   // This is a major performance optimization.
//   const geometry = useMemo(() => {
//     const geom = new THREE.BufferGeometry();
    
//     // Flatten the array from [[x,y,z], [x,y,z]] to [x,y,z,x,y,z,...]
//     const vertices = new Float32Array(points.flat());
    
//     // Create a 'BufferAttribute' and attach it to the geometry
//     geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
//     geom.computeBoundingSphere(); // Helps the camera know where to look
//     return geom;
//   }, [points]); // Re-run this calculation only when 'points' changes

//   return (
//     <Canvas camera={{ position: [0, 5, 10], fov: 75 }}>
//       {/* Basic lighting */}
//       <ambientLight intensity={0.5} />
//       <pointLight position={[10, 10, 10]} intensity={1} />
      
//       {/* This renders all our points in a single, efficient draw call */}
//       <points>
//         <primitive attach="geometry" object={geometry} />
//         <pointsMaterial size={0.05} color="white" />
//       </points>

//       {/* A floor grid */}
//       <Grid infiniteGrid={true} fadeDistance={25} fadeStrength={1} />

//       {/* This lets you rotate/zoom with your mouse/touch */}
//       <OrbitControls />
//     </Canvas>
//   );
// }


// // --- Main Page Component ---
// export default function PointCloudPage() {
//   // --- Auth & Router Hooks ---
//   const { currentUser, logout } = useAuth();
//   const router = useRouter();

//   // --- NEW STATE ---
//   // This state will hold the array of [x,y,z] coordinates
//   const [points, setPoints] = useState([]);
//   const [connectionStatus, setConnectionStatus] = useState('Connecting...');
//   const clientRef = useRef(null); // Holds a reference to the WebSocket client

//   // --- Auth, Protection, & WebSocket Connection Effect ---
//   useEffect(() => {
//     // --- Auth Protection (Existing) ---
//     if (!currentUser) {
//       router.push('/login');
//       return; // Stop if not logged in
//     }

//     // --- WebSocket Connection Logic ---
//     // !! TODO: Replace with your Raspberry Pi's IP address
//     const RPI_WEBSOCKET_URL = 'ws://10.244.231.159:8765';
    
//     // We use the browser's built-in WebSocket class
//     const websocket = new WebSocket(RPI_WEBSOCKET_URL);
    
//     const client = new FoxgloveClient({
//       ws: websocket,
//     });
//     clientRef.current = client;

//     // --- PARSING LOGIC ---
//     // This is the complex but necessary function to parse the binary
//     // PointCloud2 message into a simple [[x,y,z], ...] array.
//     const parsePointCloud2 = (msg) => {
//       try {
//         const dv = new DataView(msg.data.buffer, msg.data.byteOffset, msg.data.byteLength);
//         const fields = {};
//         msg.fields.forEach(field => { fields[field.name] = field.offset; });

//         if (fields.x === undefined || fields.y === undefined || fields.z === undefined) {
//           console.warn("PointCloud2 message is missing x, y, or z fields.");
//           return [];
//         }

//         const pointStep = msg.point_step;
//         const numPoints = msg.height * msg.width;
//         const newPoints = new Array(numPoints);

//         for (let i = 0; i < numPoints; i++) {
//           const p = i * pointStep;
//           // Read the X, Y, and Z values (as 32-bit floats)
//           // The 'true' argument means "little-endian" byte order, which ROS uses.
//           const x = dv.getFloat32(p + fields.x, true);
//           const y = dv.getFloat32(p + fields.y, true);
//           const z = dv.getFloat32(p + fields.z, true);
//           newPoints[i] = [x, y, z];
//         }
//         return newPoints;
//       } catch (e) {
//         console.error("Error parsing PointCloud2:", e);
//         return [];
//       }
//     };

//     // --- WebSocket Event Handlers ---
//     client.on('open', () => {
//       setConnectionStatus('Connected. Subscribing to topic...');
      
//       // !! TODO: Replace with your actual LiDAR topic name
//       const YOUR_LIDAR_TOPIC = '/point_cloud'; 
      
//       client.subscribe({
//         topic: YOUR_LIDAR_TOPIC,
//         encoding: 'cdr', // Use ROS 2's native encoding
//         schema: 'sensor_msgs/msg/PointCloud2',
//       });
//     });

//     client.on('message', (message) => {
//       // When a new message arrives, parse it and update our 'points' state
//       const parsedPoints = parsePointCloud2(message.data);
//       setPoints(parsedPoints);
      
//       if (connectionStatus !== 'Receiving Data') {
//         setConnectionStatus('Receiving Data');
//       }
//     });

//     client.on('error', (err) => {
//       console.error('WebSocket Error:', err);
//       setConnectionStatus('Error. Check console.');
//     });

//     client.on('close', () => {
//       setConnectionStatus('Disconnected. Will try to reconnect...');
//     });

//     // Cleanup: This function runs when the component unmounts
//     return () => {
//       if (clientRef.current) {
//         clientRef.current.close();
//       }
//     };

//   }, [currentUser, router, connectionStatus]); // Rerun effect if auth or connection status changes

//   // --- Show a loading spinner while checking auth ---
//   if (!currentUser) {
//     return (
//       <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
//         <CircularProgress />
//       </Box>
//     );
//   }

//   // --- Render the page if user is logged in ---
//   return (
//      <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
//       {/* --- Navigation Bar with Tabs --- */}
//       <AppBar position="static">
//         <Toolbar>
//           <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
//             GuardianSense (Logged in as: {currentUser.email})
//           </Typography>
//           <Button color="inherit" onClick={() => logout()}>Logout</Button>
//         </Toolbar>
//          <Tabs value={1} textColor="inherit" indicatorColor="secondary" aria-label="navigation tabs">
//             <Tab label="Dashboard" component={Link} href="/" value={0} />
//             <Tab label="Point Cloud" component={Link} href="/point-cloud" value={1} />
//           </Tabs>
//       </AppBar>

//       {/* --- Main Content Area --- */}
//       <Container maxWidth="xl" component="main" sx={{ mt: 4, mb: 4, flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
//         <Typography variant="h4" component="h1" gutterBottom align="center">
//           Live Point Cloud View
//         </Typography>

//         {/* --- This is the new 3D Canvas area --- */}
//         <Paper sx={{
//           flexGrow: 1,
//           minHeight: '60vh',
//           backgroundColor: 'rgba(0, 0, 0, 1)', // Black background for a 3D scene
//           position: 'relative' // For the status overlay
//         }}>
//           {/* Status text overlay */}
//           <Typography sx={{ position: 'absolute', top: 8, left: 16, zIndex: 10, color: 'gray' }}>
//             Status: {connectionStatus}
//           </Typography>
          
//           {/* The 3D scene itself */}
//           <PointCloudScene points={points} />
//         </Paper>
//       </Container>

//        {/* --- Footer (Existing) --- */}
//        <Box component="footer" sx={{ p: 2, mt: 'auto', backgroundColor: 'rgba(30, 30, 30, 0.7)' }}>
//         <Container maxWidth="lg">
//           <Typography variant="body2" color="text.secondary" align="center">
//             GuardianSense System Status: Checking...
//           </Typography>
//         </Container>
//       </Box>
//      </Box>
//   );
// }

'use client';

// ... (Keep all imports: useState, useAuth, Link, MUI, etc.) ...
import { useState, useEffect, useRef, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import AppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import Paper from '@mui/material/Paper';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
// ... (Keep FoxgloveClient import if you have it, though it's not used in emulation) ...



// --- 3D Scene Component (THE REAL FIX) ---
// --- 3D Scene Component (THE REAL FIX) ---
function PointCloudScene({ points }) {
  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const vertices = new Float32Array(points.flat());
    geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geom.computeBoundingSphere();
    return geom;
  }, [points]);

  return (
    // --- CAMERA FIX: ---
    // Position [X, Y, Z]
    // Y=0 to be VERTICALLY CENTERED.
    // Z=40 to be back enough to see the 30-unit cube.
    <Canvas camera={{ position: [0, 0, 40], fov: 75 }}>
      {/* Add a simple background color to the scene */}
      <color attach="background" args={['#000000']} />
      
      {/* Basic lighting */}
      <ambientLight intensity={0.8} />
      <pointLight position={[20, 20, 20]} intensity={1} />
      
      <points>
        <primitive attach="geometry" object={geometry} />
        {/* Points are small but visible */}
        <pointsMaterial size={0.05} color="white" />
      </points>

      {/* --- GRID FIX: ---
          We put the grid at the BOTTOM of the cube (Y = -15)
          and make the lines bright cyan so you can see them.
      */}
      <Grid 
        args={[30, 30]} // A 30x30 grid to match the data
        position={[0, -15, 0]} // Positioned at the bottom
        sectionColor="#00FFFF" // Bright cyan lines
        cellColor="#808080"    // Gray inner lines
        cellThickness={1}
        sectionThickness={1.5}
      />

      {/* Camera controls, target the center */}
      <OrbitControls makeDefault 
        target={[0, 0, 0]}
        minDistance={10}
        maxDistance={100}
      />
    </Canvas>
  );
}

// --- Main Page Component ---
export default function PointCloudPage() {
  // ... (Keep all existing code: auth, state, useEffect logic) ...
  const { currentUser, logout } = useAuth();
  const router = useRouter();

  const [points, setPoints] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('Connecting...');

  useEffect(() => {
    if (!currentUser) {
      router.push('/login');
      return;
    }

    const EMULATOR_URL = 'ws://localhost:8765';
    const websocket = new WebSocket(EMULATOR_URL);
    
    websocket.onopen = () => setConnectionStatus('Connected to Emulator');
    websocket.onmessage = (event) => {
      const parsedPoints = JSON.parse(event.data);
      setPoints(parsedPoints);
      setConnectionStatus('Receiving Fake Data');
    };
    websocket.onerror = (err) => {
      console.error('WebSocket Error:', err);
      setConnectionStatus('Error. Is the fake server running?');
    };
    websocket.onclose = () => setConnectionStatus('Disconnected');

    return () => websocket.close();
  }, [currentUser, router]);

  if (!currentUser) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  // --- Render the page (No changes to this return block) ---
  return (
     <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* --- Navigation Bar --- */}
      <AppBar position="static">
        <Toolbar>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            GuardianSense (Logged in as: {currentUser.email})
          </Typography>
          <Button color="inherit" onClick={() => logout()}>Logout</Button>
        </Toolbar>
         <Tabs value={1} textColor="inherit" indicatorColor="secondary" aria-label="navigation tabs">
            <Tab label="Dashboard" component={Link} href="/" value={0} />
            <Tab label="Point Cloud" component={Link} href="/point-cloud" value={1} />
          </Tabs>
      </AppBar>

      {/* --- Main Content Area --- */}
      <Container maxWidth="xl" component="main" sx={{ mt: 4, mb: 4, flexGrow: 1, display: 'flex', flexDirection: 'column' }}>
        <Typography variant="h4" component="h1" gutterBottom align="center">
          Live Point Cloud View (Emulated)
        </Typography>

        {/* --- 3D Canvas area --- */}
        <Paper sx={{
          flexGrow: 1,
          minHeight: '60vh',
          backgroundColor: 'rgba(0, 0, 0, 1)',
          position: 'relative'
        }}>
          <Typography sx={{ position: 'absolute', top: 8, left: 16, zIndex: 10, color: 'gray' }}>
            Status: {connectionStatus}
          </Typography>
          <PointCloudScene points={points} />
        </Paper>
      </Container>

       {/* --- Footer --- */}
       <Box component="footer" sx={{ p: 2, mt: 'auto', backgroundColor: 'rgba(30, 30, 30, 0.7)' }}>
        <Container maxWidth="lg">
          <Typography variant="body2" color="text.secondary" align="center">
            GuardianSense System Status: Checking...
          </Typography>
        </Container>
      </Box>
     </Box>
  );
}