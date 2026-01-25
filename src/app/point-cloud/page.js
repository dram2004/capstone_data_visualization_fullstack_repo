'use client';
// REACT/NEXT.JS IMPORTS:
import { useEffect, useState, useRef, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

// MUI IMPORTS FOR COMPONENTS:
import AppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';

// 3D RENDERING IMPORTS:
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';

// --- 3D Scene Component (CALIBRATED FOR HUMANOID) ---
function PointCloudScene({ points }) {
  const geometry = useMemo(() => {
    const geom = new THREE.BufferGeometry();
    const vertices = new Float32Array(points.flat());
    geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    // Center the geometry so it rotates around its middle
    geom.center(); 
    geom.computeBoundingSphere();
    return geom;
  }, [points]);

  return (
    // Camera is positioned at [X, Y, Z]
    // Y=1 (eye level with the 1.8-unit humanoid)
    // Z=4 (close enough to see it)
    <Canvas camera={{ position: [0, 1, 4], fov: 60 }}>
      {/* Black background */}
      <color attach="background" args={['#000000']} />
      
      {/* Basic lighting */}
      <ambientLight intensity={0.8} />
      <pointLight position={[5, 5, 5]} intensity={1} />
      
      <points>
        <primitive attach="geometry" object={geometry} />
        {/* Points sized for a close-up humanoid */}
        <pointsMaterial size={0.02} color="white" />
      </points>

      {/* --- GRID FIX: ---
          Grid is at Y=0 (the "floor")
          Lines are bright cyan and visible
      */}
      <Grid 
        args={[10, 10]} // A 10x10 grid
        position={[0, 0, 0]} // Positioned at the floor
        sectionColor="#00FFFF" // Bright cyan lines
        cellColor="#808080"
        cellThickness={1}
        sectionThickness={1.5}
      />

      {/* Camera controls, target the center of the humanoid */}
      <OrbitControls makeDefault 
        target={[0, 1, 0]} // Look at Y=1 (center of body)
        minDistance={1}   // Don't let user zoom in too close
        maxDistance={10}  // Don't let user zoom out too far
      />
    </Canvas>
  );
}
// --- END OF 3D SCENE ---

// --- Main Page Component ---
export default function PointCloudPage() {
  const { currentUser, logout } = useAuth();
  const router = useRouter();

  const [points, setPoints] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('Connecting...');

  useEffect(() => {
    if (!currentUser) {
      router.push('/login');
      return;
    }

    // --- NEW DYNAMIC CONNECTION LOGIC ---
    // 1. Get the HTTP API URL (e.g., https://my-app.run.app or http://localhost:8000)
    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
    
    // 2. Convert http/https to ws/wss automatically
    // This handles both Localhost (http -> ws) and Cloud Run (https -> wss)
    const wsUrl = apiUrl.replace(/^http/, 'ws');
    
    // 3. Connect to the specific 'viewer' endpoint
    // We will implement '/ws/viewer' on the backend next!
    const FINAL_URL = `${wsUrl}/ws/viewer`;

    console.log(`Attempting WebSocket connection to: ${FINAL_URL}`);
    const websocket = new WebSocket(FINAL_URL);
    
    websocket.onopen = () => setConnectionStatus('Connected to Cloud Relay');
    
    websocket.onmessage = (event) => {
      try {
        // We expect binary or JSON data. For now, assuming JSON array of points.
        const parsedPoints = JSON.parse(event.data);
        setPoints(parsedPoints);
        setConnectionStatus('Receiving Live Data');
      } catch (e) {
        console.error("Error parsing point cloud:", e);
      }
    };

    websocket.onerror = (err) => {
      console.error('WebSocket Error:', err);
      setConnectionStatus('Connection Failed (Is Backend running?)');
    };

    websocket.onclose = () => setConnectionStatus('Disconnected');

    // Cleanup
    return () => {
      websocket.close();
    };
  }, [currentUser, router]);

  // Loading spinner while checking auth
  if (!currentUser) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  // --- Render the page ---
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
          Live Point Cloud View
        </Typography>

        {/* --- 3D Canvas area --- */}
        <Paper sx={{
          flexGrow: 1,
          minHeight: '60vh',
          backgroundColor: 'rgba(0, 0, 0, 1)',
          position: 'relative',
          display: 'flex',
          flexDirection: 'column'
        }}>
          <Typography sx={{ position: 'absolute', top: 8, left: 16, zIndex: 10, color: 'gray' }}>
            Status: {connectionStatus}
          </Typography>
          {/* The <Canvas> component will fill its parent <Paper> */}
          <PointCloudScene points={points} />
        </Paper>
      </Container>

       {/* --- Footer --- */}
       <Box component="footer" sx={{ p: 2, mt: 'auto', backgroundColor: 'rgba(30, 30, 30, 0.7)' }}>
        <Container maxWidth="lg">
          <Typography variant="body2" color="text.secondary" align="center">
            GuardianSense System Status: Cloud Connected
          </Typography>
        </Container>
      </Box>
     </Box>
  );
}