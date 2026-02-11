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

// Icons
import DownloadIcon from '@mui/icons-material/Download'; // Added Icon

ChartJS.register(
  CategoryScale, LinearScale, PointElement, LineElement, BarElement, Title, Tooltip, Legend, TimeScale
);

// --- Helper: Posture Mapping ---
const postureMap = { 0: "Laying", 1: "Sitting", 2: "Standing" };
const postureColors = { 0: 'rgba(75, 192, 192, 0.6)', 1: 'rgba(54, 162, 235, 0.6)', 2: 'rgba(255, 206, 86, 0.6)'};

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
  const [generatingReport, setGeneratingReport] = useState(false); // New state for button loading

  // --- Auth Protection ---
  useEffect(() => {
    if (!currentUser) {
      router.push('/login');
    }
  }, [currentUser, router]);

  // --- Report Generation Handler ---
  const handleGenerateReport = async () => {
    setGeneratingReport(true);
    setErrorMsg(''); // Clear previous errors
    
    try {
      // 1. Request blob from backend
      const response = await axiosInstance.get('/api/v1/report/generate', {
        responseType: 'blob' // Critical: Tells axios to handle binary data
      });

      // 2. Create download link
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      
      // 3. Name the file with today's date
      const dateStr = new Date().toISOString().split('T')[0];
      link.setAttribute('download', `GuardianSense_Clinical_Report_${dateStr}.pdf`);
      
      // 4. Trigger download
      document.body.appendChild(link);
      link.click();
      
      // 5. Cleanup
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
      
    } catch (err) {
      console.error("Report Generation Failed:", err);
      setErrorMsg("Failed to generate report. Please try again.");
    } finally {
      setGeneratingReport(false);
    }
  };

  // --- Data Fetching ---
  useEffect(() => {
    if (currentUser) {
      const initializeNotifications = async () => {
        try {
          const token = await getFirebaseToken();
          if (token) {
            await axiosInstance.post(`/api/v1/register-device`, { device_token: token });
            console.log('FCM Token registered.');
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

          setPostureTransitions({
            labels: transRes.data.map(p => new Date(p.time)),
            datasets: [{
              label: 'Posture',
              data: transRes.data.map(p => p.value),
              backgroundColor: transRes.data.map(p => postureColors[p.value]),
              borderColor: transRes.data.map(p => postureColors[p.value]),
              stepped: true,
              pointRadius: 0,
              pointHitRadius: 10,
              borderWidth: 2,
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
    elements: {
      line: { tension: 0, borderWidth: 2 },
      point: { radius: 0 }
    },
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
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', width: '100%' }}>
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

      {/* --- Main Content --- */}
      <Box component="main" sx={{ flexGrow: 1, p: { xs: 2, md: 4 }, width: '100%' }}>
         {errorMsg && ( <Alert severity="error" sx={{ mb: 2 }}> {errorMsg} </Alert> )}

        {/* --- Control Bar: Report Button & Time Selector --- */}
        <Box sx={{ mb: 2, display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 2 }}>
          
          {/* NEW BUTTON ADDED HERE */}
          <Button 
            variant="contained" 
            color="secondary" // Matches your theme contrast
            startIcon={generatingReport ? <CircularProgress size={20} color="inherit" /> : <DownloadIcon />}
            onClick={handleGenerateReport}
            disabled={generatingReport}
            sx={{ height: 40 }} // Align height with the input selector
          >
            {generatingReport ? 'Generating...' : 'Clinical Report'}
          </Button>

          <FormControl sx={{ minWidth: 200 }} size="small">
            <InputLabel>Time Range</InputLabel>
            <Select 
              value={timeRange} 
              label="Time Range" 
              onChange={(e) => setTimeRange(parseFloat(e.target.value))}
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

        <Grid container spacing={3} justifyContent="center"> 
          
          {/* Stats Column */}
          <Grid item xs={12} md={3} container spacing={3} direction="column">
            <Grid item>
              <Card sx={{ height: '100%' }}>
                <CardContent>
                  <Typography sx={{ fontSize: 14 }} color="text.secondary" gutterBottom>Most Recent Posture</Typography>
                  <Typography variant="h4" component="div">{latestPosture}</Typography>
                </CardContent>
              </Card>
            </Grid>
            <Grid item>
              <Paper sx={{ p: 2, height: '35vh', minHeight: 300 }}>
                <Typography variant="h6" gutterBottom>Posture Breakdown</Typography>
                <Box sx={{ height: '90%' }}>
                  {posturePercentage ? <Bar options={percentageChartOptions} data={posturePercentage} /> : <CircularProgress />}
                </Box>
              </Paper>
            </Grid>
            <Grid item>
              <Paper sx={{ p: 2, height: '100%' }}>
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
          
          {/* Charts Column */}
          <Grid item xs={12} md={9} container spacing={3} direction="column">
            <Grid item>
              <Paper sx={{ p: 2, height: '40vh', minHeight: 400 }}>
                <Typography variant="h6" gutterBottom>
                  Posture Transitions ({timeRange < 1 ? `Last ${Math.round(timeRange*60)}m` : `Last ${timeRange}h`})
                </Typography>
                <Box sx={{ height: '90%' }}>
                  {postureTransitions ? <Line options={transitionChartOptions} data={postureTransitions} /> : <CircularProgress />}
                </Box>
              </Paper>
            </Grid>
            <Grid item>
              <Paper sx={{ p: 2, height: '35vh', minHeight: 350, display: 'flex', flexDirection: 'column' }}>
                <Typography variant="h6" gutterBottom>Recent Fall Alerts</Typography>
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
            </Grid>
          </Grid>
        </Grid>
      </Box>
      
      <Box component="footer" sx={{ p: 2, mt: 'auto', backgroundColor: 'rgba(30, 30, 30, 0.7)' }}>
        <Typography variant="body2" color="text.secondary" align="center">
            GuardianSense System Status: Online
        </Typography>
      </Box>
    </Box>
  );
}