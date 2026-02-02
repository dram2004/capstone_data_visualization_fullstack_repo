'use client';
// REACT/NEXT.JS IMPORTS:
import { useEffect, useState, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

// MUI IMPORTS:
import AppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Button from '@mui/material/Button';
import CircularProgress from '@mui/material/CircularProgress';
import CircleIcon from '@mui/icons-material/Circle';

// 3D RENDERING IMPORTS:
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid, Stars } from '@react-three/drei';

// --- 3D Scene Component ---
function PointCloudScene({ points }) {
  const geometry = useMemo(() => {
    if (!points || points.length === 0) return null;
    const geom = new THREE.BufferGeometry();
    // Flatten array if needed, though usually points comes as [x,y,z] arrays
    // If your backend sends [[x,y,z], [x,y,z]], we need to flat() it for BufferAttribute
    const flatPoints = points.flat(); 
    const vertices = new Float32Array(flatPoints);
    geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    
    // STEP 1: The "Stand Up" Move
    // This rotates -90 deg on X. It is the ONLY way to make the ROS Z-axis (Up) 
    // become the Three.js Y-axis (Up). The floor will be flat after this.
    geom.rotateX(-Math.PI / 2);

    // STEP 2: The "Spin" Move
    // Now that it's standing up, we rotate around Y (Vertical) to align the walls.
    // Try -90 degrees (Math.PI / 2) first.
    geom.rotateY(-Math.PI / 2);
    
    geom.center(); 
    return geom;
  }, [points]);

  return (
    <Canvas camera={{ position: [3, 3, 5], fov: 50 }}>
      {/* 1. Immersive Background */}
      <color attach="background" args={['#050505']} />
      <fog attach="fog" args={['#050505', 5, 20]} /> 
      
      {/* 2. Lighting */}
      <ambientLight intensity={0.5} />
      <pointLight position={[10, 10, 10]} intensity={1} color="#00ffff" />
      <pointLight position={[-10, 5, 10]} intensity={0.5} color="#ff00ff" />
      
      {/* 3. The Point Cloud */}
      {geometry && (
        <points>
          <primitive attach="geometry" object={geometry} />
          {/* Cyan points look better on dark backgrounds than white */}
          <pointsMaterial size={0.03} color="#00ffff" sizeAttenuation={true} />
        </points>
      )}

      {/* 4. Context Grid (Floor) */}
      <Grid 
        args={[20, 20]} 
        position={[0, -1, 0]} 
        cellColor="#202020" 
        sectionColor="#404040" 
        infiniteGrid 
        fadeDistance={20} 
        fadeStrength={1}
      />
      
      {/* 5. Subtle Stars for depth */}
      <Stars radius={100} depth={50} count={5000} factor={4} saturation={0} fade speed={1} />

      {/* 6. Controls */}
      <OrbitControls makeDefault autoRotate={false} minDistance={1} maxDistance={20} />
    </Canvas>
  );
}

// --- Main Page Component ---
export default function PointCloudPage() {
  const { currentUser, logout } = useAuth();
  const router = useRouter();

  const [points, setPoints] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState('Connecting...');
  const [lastPing, setLastPing] = useState(null);

  useEffect(() => {
    if (!currentUser) {
      router.push('/login');
      return;
    }

    const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';
    const wsUrl = apiUrl.replace(/^http/, 'ws');
    const FINAL_URL = `${wsUrl}/ws/viewer`;

    console.log(`Attempting WebSocket connection to: ${FINAL_URL}`);
    
    let websocket;
    try {
        websocket = new WebSocket(FINAL_URL);
        
        websocket.onopen = () => setConnectionStatus('ONLINE');
        
        websocket.onmessage = (event) => {
        try {
            const parsedPoints = JSON.parse(event.data);
            setPoints(parsedPoints);
            setLastPing(new Date().toLocaleTimeString());
        } catch (e) {
            console.error("Parse error:", e);
        }
        };

        websocket.onerror = (err) => {
        console.error('WebSocket Error:', err);
        setConnectionStatus('ERROR');
        };

        websocket.onclose = () => setConnectionStatus('OFFLINE');
    } catch (e) {
        console.error("Connection Setup Error:", e);
    }

    return () => {
      if (websocket) websocket.close();
    };
  }, [currentUser, router]);

  // Determine Status Color
  const getStatusColor = () => {
      if (connectionStatus === 'ONLINE') return '#00ff00'; // Green
      if (connectionStatus === 'ERROR') return '#ff0000'; // Red
      return '#ffff00'; // Yellow
  };

  if (!currentUser) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', bgcolor: '#000' }}>
        <CircularProgress color="secondary" />
      </Box>
    );
  }

  return (
     <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh', overflow: 'hidden', bgcolor: '#121212' }}>
      
      {/* --- 1. Navbar (Fixed Top) --- */}
      <AppBar position="static" color="default" sx={{ bgcolor: '#1a1a1a', borderBottom: '1px solid #333' }}>
        <Toolbar variant="dense">
          <Typography variant="h6" component="div" sx={{ flexGrow: 1, color: '#fff', fontFamily: 'monospace', fontWeight: 700 }}>
            GuardianSense <span style={{ color: '#666', fontSize: '0.8em' }}>// LIDAR STREAM</span>
          </Typography>
          
          <Tabs value={1} textColor="secondary" indicatorColor="secondary">
            <Tab label="Dashboard" component={Link} href="/" sx={{ color: '#aaa' }} />
            <Tab label="Live Stream" component={Link} href="/point-cloud" sx={{ color: '#fff' }} />
          </Tabs>

          <Button color="error" size="small" onClick={() => logout()} sx={{ ml: 2 }}>
            Logout
          </Button>
        </Toolbar>
      </AppBar>

      {/* --- 2. Main Content (Fills remaining height) --- */}
      <Box sx={{ flexGrow: 1, position: 'relative' }}>
        
        {/* --- HUD Overlay: Top Left (Status) --- */}
        <Box sx={{ 
            position: 'absolute', 
            top: 20, 
            left: 20, 
            zIndex: 10,
            pointerEvents: 'none' // Clicks pass through to 3D view
        }}>
            <Paper sx={{ 
                p: 2, 
                bgcolor: 'rgba(0,0,0,0.7)', 
                backdropFilter: 'blur(4px)',
                border: '1px solid #333',
                color: '#fff',
                minWidth: '200px'
            }}>
                <Box sx={{ display: 'flex', alignItems: 'center', mb: 1 }}>
                    <CircleIcon sx={{ fontSize: 12, color: getStatusColor(), mr: 1, boxShadow: `0 0 8px ${getStatusColor()}` }} />
                    <Typography variant="subtitle2" sx={{ fontFamily: 'monospace', fontWeight: 'bold', color: getStatusColor() }}>
                        SYSTEM {connectionStatus}
                    </Typography>
                </Box>
                <Typography variant="caption" display="block" sx={{ fontFamily: 'monospace', color: '#aaa' }}>
                    POINTS: {points.length.toLocaleString()}
                </Typography>
                <Typography variant="caption" display="block" sx={{ fontFamily: 'monospace', color: '#aaa' }}>
                    LAST UPDATE: {lastPing || 'Waiting...'}
                </Typography>
            </Paper>
        </Box>

        {/* --- HUD Overlay: Bottom Center (Controls Hint) --- */}
        <Box sx={{ 
            position: 'absolute', 
            bottom: 30, 
            left: '50%', 
            transform: 'translateX(-50%)',
            zIndex: 10,
            pointerEvents: 'none'
        }}>
             <Typography variant="caption" sx={{ color: 'rgba(255,255,255,0.5)', fontFamily: 'monospace' }}>
                [ LEFT CLICK: ROTATE ] • [ RIGHT CLICK: PAN ] • [ SCROLL: ZOOM ]
            </Typography>
        </Box>

        {/* --- 3D Canvas (Fills the Box) --- */}
        <Box sx={{ width: '100%', height: '100%' }}>
            <PointCloudScene points={points} />
        </Box>

      </Box>
     </Box>
  );
}