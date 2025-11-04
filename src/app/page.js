'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
// --- IMPORT THE CORRECT AXIOS INSTANCE ---
import axiosInstance from '@/utils/axiosInstance'; 
import { getFirebaseToken } from '@/utils/firebase';

// Charting library
import { Line } from 'react-chartjs-2';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  TimeScale,
} from 'chart.js';
import 'chartjs-adapter-date-fns';

// Register Chart.js components
ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
  TimeScale
);

// Import MUI components
import AppBar from '@mui/material/AppBar';
import Toolbar from '@mui/material/Toolbar';
import Container from '@mui/material/Container';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import Paper from '@mui/material/Paper';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import Alert from '@mui/material/Alert';
import Tabs from '@mui/material/Tabs';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableContainer from '@mui/material/TableContainer';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Link from 'next/link';
import Button from '@mui/material/Button';

export default function DashboardPage() {
  const { currentUser, logout } = useAuth();
  const router = useRouter();

  // State Declarations
  const [fcmTokenStatus, setFcmTokenStatus] = useState('Initializing...');
  const [errorMsg, setErrorMsg] = useState('');
  const [summaryStats, setSummaryStats] = useState(null);
  const [fallLog, setFallLog] = useState([]);
  const [heartRateData, setHeartRateData] = useState(null);
  const [loadingStats, setLoadingStats] = useState(true);
  const [loadingFallLog, setLoadingFallLog] = useState(true);
  const [loadingHeartRate, setLoadingHeartRate] = useState(true);
  
  // --- Protection & Data Loading Effect ---
  useEffect(() => {
    if (currentUser) {
      // --- User is logged in, proceed with setup ---
      
      // 1. Initialize Notifications
      const initializeNotifications = async () => {
        setErrorMsg('');
        try {
          const token = await getFirebaseToken();
          if (token) {
            try {
              // --- USE AXIOSINSTANCE and RELATIVE PATH ---
              // user_id is now read from the token on the backend
              await axiosInstance.post(`/api/v1/register-device`, {
                device_token: token,
              });
              console.log('FCM Token registered with backend.');
              setFcmTokenStatus('Registered');
            } catch (backendError) {
              console.error('Failed to register token with backend:', backendError);
              setErrorMsg('Could not sync notification settings with server.');
              setFcmTokenStatus('Registration Error');
            }
          } else {
            console.log('Notification permission denied or token error.');
            setFcmTokenStatus('Denied/Error');
          }
        } catch (err) {
          console.error('Error during FCM initialization:', err);
          setErrorMsg('Error setting up notifications.');
          setFcmTokenStatus('Init Error');
        }
      };
      
      // 2. Fetch Dashboard Data
      const fetchData = async () => {
        setLoadingStats(true);
        try {
          // --- USE AXIOSINSTANCE and RELATIVE PATH ---
          const statsRes = await axiosInstance.get(`/api/v1/query/summary-stats`);
          setSummaryStats(statsRes.data);
        } catch (err) { console.error("Error fetching summary stats:", err); }
        finally { setLoadingStats(false); }
        
        setLoadingFallLog(true);
        try {
          // --- USE AXIOSINSTANCE and RELATIVE PATH ---
          const fallRes = await axiosInstance.get(`/api/v1/query/fall-log`);
          setFallLog(fallRes.data);
        } catch (err) { console.error("Error fetching fall log:", err); }
        finally { setLoadingFallLog(false); }
  
        setLoadingHeartRate(true);
        try {
          // --- USE AXIOSINSTANCE and RELATIVE PATH ---
          const hrRes = await axiosInstance.get(`/api/v1/query/recent-events/heart_rate`);
          const formattedData = {
            labels: hrRes.data.map(p => new Date(p.time)),
            datasets: [{
              label: 'Heart Rate (bpm)',
              data: hrRes.data.map(p => p.value),
              fill: false,
              borderColor: 'rgb(255, 99, 132)',
              tension: 0.1
            }]
          };
          setHeartRateData(formattedData);
        } catch (err) { console.error("Error fetching heart rate:", err); }
         finally { setLoadingHeartRate(false); }
      };

      initializeNotifications();
      fetchData();

    } else {
      // --- No user is logged in ---
      router.push('/login');
    }
  }, [currentUser, router]);

  // Chart.js options
  const chartOptions = {
    responsive: true,
    maintainAspectRatio: false,
    scales: {
      x: {
        type: 'time',
        time: { unit: 'minute', displayFormats: { minute: 'HH:mm' } },
        title: { display: true, text: 'Time' }
      },
      y: { title: { display: true, text: 'Value' } }
    },
     plugins: { legend: { position: 'top' }, tooltip: { mode: 'index', intersect: false } }
  };

  // --- Show a loading spinner while checking auth ---
  if (!currentUser) {
    return (
      <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '100vh' }}>
        <CircularProgress />
      </Box>
    );
  }

  // --- Render the full dashboard if user is logged in ---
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
         <Tabs value={0} textColor="inherit" indicatorColor="secondary" aria-label="navigation tabs">
            <Tab label="Dashboard" component={Link} href="/" value={0} />
            <Tab label="Point Cloud" component={Link} href="/point-cloud" value={1} />
          </Tabs>
      </AppBar>

      {/* --- Main Content Area --- */}
      <Container maxWidth="xl" component="main" sx={{ mt: 4, mb: 4, flexGrow: 1 }}>
         {errorMsg && ( <Alert severity="error" sx={{ mb: 2 }}> {errorMsg} </Alert> )}

        <Grid container spacing={3}>
          {/* --- Summary Stats Cards --- */}
          <Grid xs={12} md={4}>
             <Card>
               <CardContent>
                 <Typography sx={{ fontSize: 14 }} color="text.secondary" gutterBottom> Events (Last Hour) </Typography>
                 {loadingStats ? <CircularProgress size={24}/> :
                 <Typography variant="h4" component="div"> {summaryStats?.total_events_last_hour ?? 'N/A'} </Typography>
                 }
               </CardContent>
             </Card>
          </Grid>
          <Grid xs={12} md={4}>
             <Card>
               <CardContent>
                 <Typography sx={{ fontSize: 14 }} color="text.secondary" gutterBottom> Fall Alerts (Last Hour) </Typography>
                 {loadingStats ? <CircularProgress size={24}/> :
                 <Typography variant="h4" component="div" color={summaryStats?.fall_events_last_hour > 0 ? 'error' : 'inherit'}> {summaryStats?.fall_events_last_hour ?? 'N/A'} </Typography>
                 }
               </CardContent>
             </Card>
          </Grid>

          {/* --- Heart Rate Chart --- */}
          <Grid xs={12} md={8}>
            <Paper sx={{ p: 2, display: 'flex', flexDirection: 'column', height: 300 }}>
              <Typography variant="h6" gutterBottom>Recent Heart Rate</Typography>
              <Box sx={{ flexGrow: 1, position: 'relative' }}>
                {loadingHeartRate ? <CircularProgress sx={{ position: 'absolute', top: '50%', left: '50%', mt: -2, ml: -2 }}/> :
                  (heartRateData ? <Line options={chartOptions} data={heartRateData} /> : <Typography>No data available</Typography>)
                }
               </Box>
            </Paper>
          </Grid>

          {/* --- Fall Log Table --- */}
          <Grid xs={12} md={4}>
            <Paper sx={{ p: 2, display: 'flex', flexDirection: 'column', height: 300 }}>
               <Typography variant="h6" gutterBottom>Recent Fall Alerts</Typography>
               <TableContainer sx={{ flexGrow: 1, overflowY: 'auto' }}>
                 <Table stickyHeader size="small">
                   <TableHead>
                     <TableRow>
                       <TableCell>Time</TableCell>
                       <TableCell>Location</TableCell>
                     </TableRow>
                   </TableHead>
                   <TableBody>
                     {loadingFallLog ? (
                       <TableRow><TableCell colSpan={2} align="center"><CircularProgress size={24}/></TableCell></TableRow>
                     ) : (
                       fallLog.length > 0
                       ? fallLog.map((fall, index) => (<TableRow key={index}><TableCell>{new Date(fall.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</TableCell><TableCell>{fall.location}</TableCell></TableRow>))
                       : (
                         <TableRow><TableCell colSpan={2} align="center">No falls detected recently</TableCell></TableRow>
                       )
                     )}
                   </TableBody>
                 </Table>
               </TableContainer>
            </Paper>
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