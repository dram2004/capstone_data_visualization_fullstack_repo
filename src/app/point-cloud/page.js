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

    // Connect to our fake server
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
          Live Point Cloud View (Emulated)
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
            GuardianSense System Status: Checking...
          </Typography>
        </Container>
      </Box>
     </Box>
  );
}