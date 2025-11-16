// src/app/page.js
'use client';

import { useState, useEffect, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import axiosInstance from '@/utils/axiosInstance';
import { getFirebaseToken } from '@/utils/firebase';

// Charting library
import { Line, Bar } from 'react-chartjs-2';
import {
  Chart as ChartJS, CategoryScale, LinearScale, PointElement,
  LineElement, BarElement, Title, Tooltip, Legend, TimeScale
} from 'chart.js';
import 'chartjs-adapter-date-fns';

// MUI
import {
  AppBar, Toolbar, Container, Typography, Box, Grid, Paper, Card,
  CardContent, CircularProgress, Alert, Tabs, Tab, Button,
  Select, MenuItem, FormControl, InputLabel, List, ListItem, ListItemText,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow
} from '@mui/material';
import Link from 'next/link';

ChartJS.register(
  CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend, TimeScale
);

// --- Helper: Posture Mapping ---
const postureMap = { 0: "Laying", 1: "Sitting", 2: "Standing" };
const postureColors = { 0: 'rgba(75, 192, 192, 0.6)', 1: 'rgba(54, 162, 235, 0.6)', 2: 'rgba(255, 206, 86, 0.6)'};

// --- Main Page Component ---
export default function DashboardPage() {
  const { currentUser, logout } = useAuth();
  const router = useRouter();

  // --- State ---
  const [errorMsg, setErrorMsg] = useState('');
  const [timeRange, setTimeRange] = useState(24); // Default 24 hours
  
  // Data state
  const [latestPosture, setLatestPosture] = useState(null);
  const [postureTransitions, setPostureTransitions] = useState(null);
  const [posturePercentage, setPosturePercentage] = useState(null);
  const [fallLog, setFallLog] = useState([]);
  const [activityStats, setActivityStats] = useState([]);

  // Loading state
  const [loading, setLoading] = useState(true);

  // --- Auth Protection ---
  useEffect(() => {
    if (!currentUser) {
      router.push('/login');
    }
  }, [currentUser, router]);

  // --- Data Fetching Effect ---
  useEffect(() => {
    if (currentUser) {
      // 1. Initialize Notifications (no change, runs in background)
      const initializeNotifications = async () => {
        try {
          const token = await getFirebaseToken();
          if (token) {
            await axiosInstance.post(`/api/v1/register-device`, { device_token: token });
            console.log('FCM Token registered with backend.');
          }
        } catch (err) { console.error('FCM registration failed:', err); }
      };
      
      // 2. Fetch all dashboard data based on timeRange
      const fetchData = async () => {
        setLoading(true);
        setErrorMsg('');
        try {
          // Fetch all data in parallel
          const [
            transRes,
            latestRes,
            percentRes,
            fallRes,
            statsRes
          ] = await Promise.all([
            axiosInstance.get(`/api/v1/query/posture-transitions?hours=${timeRange}`),
            axiosInstance.get(`/api/v1/query/latest-posture`),
            axiosInstance.get(`/api/v1/query/posture-percentage?hours=${timeRange}`),
            axiosInstance.get(`/api/v1/query/fall-log?hours=${timeRange}`),
            axiosInstance.get(`/api/v1/query/activity-stats?hours=${timeRange}`)
          ]);

          // Set latest posture
          setLatestPosture(latestRes.data ? postureMap[latestRes.data.value] : "N/A");

          // Format data for Posture Transition chart
          setPostureTransitions({
            labels: transRes.data.map(p => new Date(p.time)),
            datasets: [{
              label: 'Posture',
              data: transRes.data.map(p => p.value), // 0, 1, or 2
              backgroundColor: transRes.data.map(p => postureColors[p.value]),
              borderColor: transRes.data.map(p => postureColors[p.value]),
              stepped: true, // This creates the blocky transition look
            }]
          });

          // Format data for Posture Percentage chart
          setPosturePercentage({
            labels: percentRes.data.map(p => p.posture),
            datasets: [{
              label: '% of Time',
              data: percentRes.data.map(p => p.percentage),
              backgroundColor: [
                postureColors[0], // Laying
                postureColors[1], // Sitting
                postureColors[2], // Standing
              ],
            }]
          });

          // Set Fall Log & Activity Stats
          setFallLog(fallRes.data);
          setActivityStats(statsRes.data);

        } catch (err) {
          console.error("Error fetching dashboard data:", err);
          setErrorMsg('Failed to load dashboard data. Please refresh.');
        }
        setLoading(false);
      };

      initializeNotifications();
      fetchData();
    }
  }, [currentUser, timeRange]); // Re-fetch data if currentUser or timeRange changes

  // --- Chart Options ---
  const transitionChartOptions = {
    responsive: true, maintainAspectRatio: false,
    scales: {
      x: { type: 'time', time: { unit: 'hour', displayFormats: { hour: 'HH:mm' } } },
      y: {
        ticks: {
          stepSize: 1,
          callback: (value) => postureMap[value] // 0 -> Laying, etc.
        },
        min: -0.5, max: 2.5 // So labels don't get cut off
      }
    },
    plugins: { legend: { display: false } }
  };

  const percentageChartOptions = {
    indexAxis: 'y', // Make it a horizontal bar chart
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } }
  };

  // --- Loading/Auth Screen ---
  if (!currentUser || loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  // --- Render Dashboard ---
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
         <Tabs value={0} textColor="inherit" indicatorColor="secondary">
            <Tab label="Dashboard" component={Link} href="/" value={0} />
            <Tab label="Point Cloud" component={Link} href="/point-cloud" value={1} />
          </Tabs>
      </AppBar>

      {/* --- Main Content Area --- */}
      <Container maxWidth="xl" component="main" sx={{ mt: 4, mb: 4, flexGrow: 1 }}>
         {errorMsg && ( <Alert severity="error" sx={{ mb: 2 }}> {errorMsg} </Alert> )}

        {/* --- Time Range Selector --- */}
        <Box sx={{ mb: 2, display: 'flex', justifyContent: 'flex-end' }}>
          <FormControl sx={{ minWidth: 200 }} size="small">
            <InputLabel>Time Range</InputLabel>
            <Select
              value={timeRange}
              label="Time Range"
              onChange={(e) => setTimeRange(e.target.value)}
            >
              <MenuItem value={1}>Last 1 Hour</MenuItem>
              <MenuItem value={3}>Last 3 Hours</MenuItem>
              <MenuItem value={6}>Last 6 Hours</MenuItem>
              <MenuItem value={12}>Last 12 Hours</MenuItem>
              <MenuItem value={24}>Last 24 Hours</MenuItem>
            </Select>
          </FormControl>
        </Box>

        {/* --- Main Grid --- */}
        <Grid container spacing={3}>
          {/* --- Left Column (Stats) --- */}
          <Grid xs={12} md={3} container spacing={3} direction="column">
            <Grid>
              <Card>
                <CardContent>
                  <Typography sx={{ fontSize: 14 }} color="text.secondary" gutterBottom>
                    Most Recent Posture
                  </Typography>
                  <Typography variant="h4" component="div">
                    {latestPosture}
                  </Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid>
              <Paper sx={{ p: 2, height: 250 }}>
                <Typography variant="h6" gutterBottom>Posture Breakdown</Typography>
                <Box sx={{ height: '200px' }}>
                  {posturePercentage ? <Bar options={percentageChartOptions} data={posturePercentage} /> : <CircularProgress />}
                </Box>
              </Paper>
            </Grid>
            <Grid>
              <Paper sx={{ p: 2 }}>
                <Typography variant="h6" gutterBottom>Activity Stats</Typography>
                <List dense>
                  {activityStats.map((stat, i) => (
                    <ListItem key={i} disableGutters>
                      <ListItemText primary={stat.description} secondary={stat.value} />
                    </ListItem>
                  ))}
                </List>
              </Paper>
            </Grid>
          </Grid>
          
          {/* --- Right Column (Charts/Logs) --- */}
          <Grid xs={12} md={9} container spacing={3} direction="column">
            <Grid>
              <Paper sx={{ p: 2, height: 300 }}>
                <Typography variant="h6" gutterBottom>Posture Transitions (Last {timeRange}h)</Typography>
                <Box sx={{ height: '250px' }}>
                  {postureTransitions ? <Line options={transitionChartOptions} data={postureTransitions} /> : <CircularProgress />}
                </Box>
              </Paper>
            </Grid>
            <Grid>
              <Paper sx={{ p: 2, height: 300, display: 'flex', flexDirection: 'column' }}>
                <Typography variant="h6" gutterBottom>Recent Fall Alerts (Last {timeRange}h)</Typography>
                <TableContainer sx={{ flexGrow: 1, overflowY: 'auto' }}>
                  <Table stickyHeader size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Time</TableCell>
                        <TableCell>Location</TableCell>
                        <TableCell>Notified?</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {fallLog.length > 0 ? fallLog.map((fall, index) => (
                        <TableRow key={index}>
                          <TableCell>{new Date(fall.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</TableCell>
                          <TableCell>{fall.location}</TableCell>
                          <TableCell>{fall.notified ? 'Yes' : 'No'}</TableCell>
                        </TableRow>
                      )) : (
                        <TableRow><TableCell colSpan={3} align="center">No falls detected</TableCell></TableRow>
                      )}
                    </TableBody>
                  </Table>
                </TableContainer>
              </Paper>
            </Grid>
          </Grid>
        </Grid>
      </Container>
      {/* --- Footer --- */}
       <Box component="footer" sx={{ p: 2, mt: 'auto', backgroundColor: 'rgba(30, 30, 30, 0.7)' }}>
        <Container maxWidth="lg">
          <Typography variant="body2" color="text.secondary" align="center"> GuardianSense System Status: Checking... </Typography>
        </Container>
      </Box>
    </Box>
  );
}