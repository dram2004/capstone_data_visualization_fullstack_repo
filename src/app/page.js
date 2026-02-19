// src/app/page.js
'use client';

import { useState, useEffect } from 'react';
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
  AppBar, Toolbar, Typography, Box, Paper, Card,
  CardContent, CircularProgress, Alert, Tabs, Tab, Button,
  Select, MenuItem, FormControl, InputLabel, List, ListItem, ListItemText,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Grid 
} from '@mui/material';
import Link from 'next/link';

ChartJS.register(
  CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend, TimeScale
);

// --- Helper: Posture Mapping & Solid Colors ---
const postureMap = { 0: "Laying", 1: "Sitting", 2: "Standing" };
// Solid colors for the line chart (Crimson, Yellow, Blue)
const postureColors = { 0: '#DC143C', 1: '#ffce56', 2: '#36a2eb' };

export default function DashboardPage() {
  const { currentUser, logout } = useAuth();
  const router = useRouter();

  // --- State ---
  const [errorMsg, setErrorMsg] = useState('');
  const [timeRange, setTimeRange] = useState(1); 
  
  // Data State
  const [latestPosture, setLatestPosture] = useState(null);
  const [postureTransitions, setPostureTransitions] = useState(null);
  const [posturePercentage, setPosturePercentage] = useState(null);
  const [fallLog, setFallLog] = useState([]);
  const [activityStats, setActivityStats] = useState([]);

  // UI State
  const [loading, setLoading] = useState(true);

  // --- Auth Protection ---
  useEffect(() => {
    if (!currentUser) {
      router.push('/login');
    }
  }, [currentUser, router]);

  // --- Data Fetching ---
  useEffect(() => {
    if (currentUser) {
      const initializeNotifications = async () => {
        try {
          const token = await getFirebaseToken();
          if (token) {
            await axiosInstance.post(`/api/v1/register-device`, { device_token: token });
          }
        } catch (err) { console.error('FCM registration failed:', err); }
      };
      
      const fetchData = async () => {
        setLoading(true);
        setErrorMsg('');
        try {
          const [transRes, latestRes, percentRes, fallRes, statsRes] = await Promise.all([
            axiosInstance.get(`/api/v1/query/posture-transitions?hours=${timeRange}`),
            axiosInstance.get(`/api/v1/query/latest-posture`),
            axiosInstance.get(`/api/v1/query/posture-percentage?hours=${timeRange}`),
            axiosInstance.get(`/api/v1/query/fall-log?hours=${timeRange}`),
            axiosInstance.get(`/api/v1/query/activity-stats?hours=${timeRange}`)
          ]);

          setLatestPosture(latestRes.data ? postureMap[latestRes.data.value] : "N/A");

          const sortedTransData = transRes.data.sort((a, b) => new Date(a.time) - new Date(b.time));

          setPostureTransitions({
            datasets: [{
              label: 'Posture',
              data: sortedTransData.map(p => ({
                x: new Date(p.time),
                y: p.value
              })),
              segment: {
                borderColor: (ctx) => {
                  const val = ctx.p0.parsed.y;
                  return postureColors[val] || postureColors[0];
                }
              },
              stepped: true,
              pointBackgroundColor: sortedTransData.map(p => postureColors[p.value]),
              pointBorderColor: sortedTransData.map(p => postureColors[p.value]),
              pointRadius: 4, 
              pointHoverRadius: 7,
              borderWidth: 3,
              fill: false
            }]
          });

          setPosturePercentage({
            labels: percentRes.data.map(p => p.posture),
            datasets: [{
              label: '% of Time',
              data: percentRes.data.map(p => p.percentage),
              backgroundColor: [postureColors[0], postureColors[1], postureColors[2]],
            }]
          });

          setFallLog(fallRes.data);
          setActivityStats(statsRes.data);

        } catch (err) {
          console.error("Fetch Error:", err);
          setErrorMsg('Failed to load data. Backend might be down or busy.');
        }
        setLoading(false);
      };

      initializeNotifications();
      fetchData();
    }
  }, [currentUser, timeRange]);

  // --- Chart Options ---
  const transitionChartOptions = {
    responsive: true, 
    maintainAspectRatio: false,
    animation: false,
    scales: {
      x: { 
        type: 'time', 
        time: { 
          unit: timeRange < 0.25 ? 'second' : (timeRange < 2 ? 'minute' : 'hour'),
          displayFormats: { second: 'HH:mm:ss', minute: 'HH:mm', hour: 'HH:mm' } 
        },
        grid: { display: false }
      },
      y: { 
        ticks: { stepSize: 1, callback: (value) => postureMap[value] }, 
        min: -0.5, max: 2.5 
      }
    },
    plugins: { legend: { display: false } } 
  };

  const percentageChartOptions = {
    indexAxis: 'y', responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } }
  };

  if (!currentUser || loading) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh', width: '100%' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh', width: '100%', overflow: 'hidden' }}>
      {/* --- Navigation Bar --- */}
      <AppBar position="static" sx={{ flexShrink: 0, zIndex: 1201, width: '100%' }}>
        <Toolbar>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            GuardianSense (Logged in as: {currentUser.email})
          </Typography>
          <Button color="inherit" onClick={() => logout()}>Logout</Button>
        </Toolbar>
         <Tabs value={0} textColor="inherit" indicatorColor="secondary">
            <Tab label="Dashboard" component={Link} href="/" value={0} />
            <Tab label="Point Cloud" component={Link} href="/point-cloud" value={1} />
            <Tab label="Clinical Reports" component={Link} href="/clinical-report" value={2} />
          </Tabs>
      </AppBar>

      {/* --- Main Content Area --- */}
      <Box component="main" sx={{ 
        flexGrow: 1, 
        p: 3, 
        display: 'flex', 
        flexDirection: 'column', 
        overflow: 'hidden',
        width: '100%',
        boxSizing: 'border-box'
      }}>
        {/* Inner Wrapper: Centers content and bounds max width on ultra-wides */}
        <Box sx={{ width: '100%', maxWidth: '1800px', mx: 'auto', display: 'flex', flexDirection: 'column', height: '100%' }}>
          {errorMsg && ( <Alert severity="error" sx={{ mb: 2, flexShrink: 0 }}> {errorMsg} </Alert> )}

          {/* --- Control Bar --- */}
          <Box sx={{ mb: 2, display: 'flex', justifyContent: 'flex-end', flexShrink: 0, width: '100%' }}>
            <FormControl sx={{ minWidth: 200 }} size="small">
              <InputLabel>Time Range</InputLabel>
              <Select 
                value={timeRange} 
                label="Time Range" 
                onChange={(e) => setTimeRange(parseFloat(e.target.value))}
                sx={{ bgcolor: 'background.paper' }} // Ensure dropdown background is visible
              >
                <MenuItem value={0.0833}>Last 5 Minutes</MenuItem>
                <MenuItem value={0.1666}>Last 10 Minutes</MenuItem>
                <MenuItem value={0.5}>Last 30 Minutes</MenuItem>
                <MenuItem value={1}>Last 1 Hour</MenuItem>
                <MenuItem value={6}>Last 6 Hours</MenuItem>
                <MenuItem value={12}>Last 12 Hours</MenuItem>
                <MenuItem value={24}>Last 24 Hours</MenuItem>
              </Select>
            </FormControl>
          </Box>

          {/* --- Dynamic Grid Layout --- */}
          <Grid container spacing={3} sx={{ flexGrow: 1, overflow: 'hidden', width: '100%', m: 0 }}> 
            
            {/* Left Column (Stats) - Takes 3/12 width */}
            <Grid item xs={12} md={3} sx={{ height: '100%' }}>
              {/* Inner Flex Box handles vertical stretching safely */}
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, height: '100%' }}>
                <Card sx={{ flexShrink: 0, width: '100%' }}>
                  <CardContent sx={{ pb: '16px !important' }}>
                    <Typography sx={{ fontSize: 14 }} color="text.secondary" gutterBottom>Most Recent Posture</Typography>
                    <Typography variant="h4" component="div">{latestPosture}</Typography>
                  </CardContent>
                </Card>
                
                <Paper sx={{ flexGrow: 1, p: 2, display: 'flex', flexDirection: 'column', minHeight: 0, width: '100%' }}>
                  <Typography variant="h6" gutterBottom>Posture Breakdown</Typography>
                  <Box sx={{ flexGrow: 1, minHeight: 0, width: '100%' }}>
                    {posturePercentage ? <Bar options={percentageChartOptions} data={posturePercentage} /> : <CircularProgress />}
                  </Box>
                </Paper>
                
                <Paper sx={{ flexGrow: 1, p: 2, display: 'flex', flexDirection: 'column', overflowY: 'auto', width: '100%' }}>
                  <Typography variant="h6" gutterBottom>Activity Stats</Typography>
                  <List dense sx={{ flexGrow: 1 }}>
                    {activityStats.map((stat, i) => (
                      <ListItem key={i} disableGutters>
                        <ListItemText primary={stat.description} secondary={stat.value} />
                      </ListItem>
                    ))}
                  </List>
                </Paper>
              </Box>
            </Grid>
            
            {/* Right Column (Charts) - Takes 9/12 width */}
            <Grid item xs={12} md={9} sx={{ height: '100%' }}>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 3, height: '100%' }}>
                <Paper sx={{ flexGrow: 2, p: 2, display: 'flex', flexDirection: 'column', minHeight: 0, width: '100%' }}>
                  {/* Header & Custom Legend */}
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexShrink: 0 }}>
                    <Typography variant="h6">
                      Posture Transitions ({timeRange < 1 ? `Last ${Math.round(timeRange*60)}m` : `Last ${timeRange}h`})
                    </Typography>
                    
                    {/* Custom Color Key */}
                    <Box sx={{ display: 'flex', gap: 2 }}>
                      {Object.entries(postureMap).reverse().map(([val, label]) => (
                        <Box key={val} sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                          <Box sx={{ width: 14, height: 14, bgcolor: postureColors[val], borderRadius: '50%' }} />
                          <Typography variant="body2" color="text.secondary">{label}</Typography>
                        </Box>
                      ))}
                    </Box>
                  </Box>

                  {/* Line Chart */}
                  <Box sx={{ flexGrow: 1, minHeight: 0, width: '100%' }}>
                    {postureTransitions ? <Line options={transitionChartOptions} data={postureTransitions} /> : <CircularProgress />}
                  </Box>
                </Paper>
                
                <Paper sx={{ flexGrow: 1, p: 2, display: 'flex', flexDirection: 'column', minHeight: 0, width: '100%' }}>
                  <Typography variant="h6" gutterBottom flexShrink={0}>Recent Fall Alerts</Typography>
                  <TableContainer sx={{ flexGrow: 1, overflowY: 'auto' }}>
                    <Table stickyHeader size="small" sx={{ width: '100%' }}>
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
                            <TableCell>{new Date(fall.time).toLocaleTimeString()}</TableCell>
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
              </Box>
            </Grid>

          </Grid>
        </Box>
      </Box>
      
      {/* --- Footer --- */}
      <Box component="footer" sx={{ p: 1, mt: 'auto', backgroundColor: 'rgba(30, 30, 30, 0.7)', flexShrink: 0, width: '100%' }}>
        <Typography variant="caption" color="text.secondary" align="center" display="block">
            GuardianSense System Status: Online
        </Typography>
      </Box>
    </Box>
  );
}