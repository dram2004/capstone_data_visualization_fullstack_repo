'use client';

import { useEffect } from 'react';
import { useAuth } from '@/context/AuthContext'; // Import the useAuth hook
import { useRouter } from 'next/navigation'; // Import the router for redirection

import AppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Link from 'next/link';
import Button from '@mui/material/Button'; // For logout
import CircularProgress from '@mui/material/CircularProgress'; // For loading

export default function PointCloudPage() {
  // --- Auth & Router Hooks ---
  const { currentUser, logout } = useAuth(); // Get the current user
  const router = useRouter(); // Get the router

  // --- Protection Effect ---
  useEffect(() => {
    if (!currentUser) {
      // If no user, redirect to login
      router.push('/login');
    }
  }, [currentUser, router]);

  // --- Show a loading spinner while checking auth ---
  if (!currentUser) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  // --- Render the page if user is logged in ---
  return (
     <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh' }}>
      {/* --- Navigation Bar with Tabs --- */}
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

        <Paper sx={{
          p: 2,
          flexGrow: 1,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '60vh',
          backgroundColor: 'rgba(25, 25, 25, 0.8)'
        }}>
            <Typography variant="h6" color="text.secondary">
              (Point Cloud Stream Placeholder)
            </Typography>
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