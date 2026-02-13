// src/app/clinical-report/page.js
'use client';

import { useState, useEffect } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useRouter } from 'next/navigation';
import axiosInstance from '@/utils/axiosInstance';
import Link from 'next/link';

// MUI Components
import {
  AppBar, Toolbar, Typography, Box, Button,
  Grid, Paper, List, ListItem, ListItemText, ListItemButton,
  Chip, Divider, CircularProgress, Alert, Tabs, Tab, Container
} from '@mui/material';

// Icons
import AddCircleOutlineIcon from '@mui/icons-material/AddCircleOutline';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import HistoryIcon from '@mui/icons-material/History';
import AssessmentIcon from '@mui/icons-material/Assessment';

export default function ClinicalReportPage() {
  const { currentUser, logout } = useAuth();
  const router = useRouter();

  // --- State ---
  const [reports, setReports] = useState([]);
  const [selectedReport, setSelectedReport] = useState(null);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  // --- Auth Check ---
  useEffect(() => {
    if (!currentUser) router.push('/login');
  }, [currentUser, router]);

  // --- Fetch History ---
  useEffect(() => {
    if (currentUser) {
      fetchHistory();
    }
  }, [currentUser]);

  const fetchHistory = async () => {
    setLoadingHistory(true);
    try {
      const res = await axiosInstance.get('/api/v1/report/history?limit=20');
      setReports(res.data);
      // Auto-select the most recent report if available
      if (res.data.length > 0) {
        setSelectedReport(res.data[0]);
      }
    } catch (err) {
      console.error("Failed to fetch history", err);
      // Don't show error to user immediately, just empty list
    } finally {
      setLoadingHistory(false);
    }
  };

  // --- Generate New Report ---
  const handleGenerate = async () => {
    setGenerating(true);
    setError('');
    try {
      const res = await axiosInstance.get('/api/v1/report/generate');
      
      const newReport = {
        id: 'new_gen_' + Date.now(), // Temp ID until refresh
        created_at: res.data.generated_at || new Date().toISOString(),
        risk_score: res.data.risk_score,
        summary: res.data.summary,
        pdf_url: res.data.report_url
      };

      // Add new report to top of list and select it
      setReports([newReport, ...reports]);
      setSelectedReport(newReport);
      
    } catch (err) {
      console.error(err);
      setError('Failed to generate report. Please try again.');
    } finally {
      setGenerating(false);
    }
  };

  // --- Helper: Format Date ---
  const formatDate = (dateString) => {
    if (!dateString) return 'Unknown Date';
    return new Date(dateString).toLocaleString('en-US', {
      month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
    });
  };

  // --- Helper: Risk Color ---
  const getRiskColor = (score) => {
    if (score >= 80) return 'success'; // Green
    if (score >= 60) return 'warning'; // Orange
    return 'error';   // Red
  };

  if (!currentUser) return <CircularProgress sx={{ mt: 4, mx: 'auto', display: 'block' }} />;

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
      
      {/* --- Navigation Bar --- */}
      <AppBar position="static">
        <Toolbar>
          <Typography variant="h6" component="div" sx={{ flexGrow: 1 }}>
            GuardianSense (Logged in as: {currentUser.email})
          </Typography>
          <Button color="inherit" onClick={() => logout()}>Logout</Button>
        </Toolbar>
         <Tabs value={2} textColor="inherit" indicatorColor="secondary">
            <Tab label="Dashboard" component={Link} href="/" value={0} />
            <Tab label="Point Cloud" component={Link} href="/point-cloud" value={1} />
            <Tab label="Clinical Reports" component={Link} href="/clinical-report" value={2} />
          </Tabs>
      </AppBar>

      {/* --- Main Layout --- */}
      <Box sx={{ flexGrow: 1, p: 3, overflow: 'hidden' }}>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        <Grid container spacing={3} sx={{ height: '100%' }}>
          
          {/* --- LEFT PANEL: History & Actions --- */}
          <Grid item xs={12} md={4} lg={3} sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
            
            {/* Generate Button */}
            <Paper elevation={3} sx={{ p: 2, mb: 2, textAlign: 'center' }}>
              <Button 
                variant="contained" 
                color="primary" 
                size="large"
                fullWidth
                startIcon={generating ? <CircularProgress size={20} color="inherit"/> : <AddCircleOutlineIcon />}
                onClick={handleGenerate}
                disabled={generating}
              >
                {generating ? 'Analyzing...' : 'Generate New Report'}
              </Button>
              <Typography variant="caption" display="block" sx={{ mt: 1, color: 'text.secondary' }}>
                Generates PDF + AI Summary
              </Typography>
            </Paper>

            {/* History List */}
            <Paper elevation={3} sx={{ flexGrow: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
              <Box sx={{ p: 2, borderBottom: 1, borderColor: 'divider', display: 'flex', alignItems: 'center' }}>
                <HistoryIcon sx={{ mr: 1, color: 'text.secondary' }} />
                <Typography variant="h6">Report History</Typography>
              </Box>
              
              <List sx={{ flexGrow: 1, overflowY: 'auto' }}>
                {loadingHistory ? (
                  <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}>
                    <CircularProgress size={30} />
                  </Box>
                ) : reports.length === 0 ? (
                  <ListItem>
                    <ListItemText primary="No reports found." secondary="Generate one above!" />
                  </ListItem>
                ) : (
                  reports.map((report) => (
                    <ListItemButton 
                      key={report.id}
                      selected={selectedReport?.id === report.id}
                      onClick={() => setSelectedReport(report)}
                      divider
                    >
                      <ListItemText 
                        primary={formatDate(report.created_at)}
                        secondary={
                          <Typography variant="body2" noWrap sx={{ maxWidth: '200px' }}>
                            {report.summary ? `AI: ${report.summary}` : "Click to view details"}
                          </Typography>
                        }
                      />
                      <Chip 
                        label={report.risk_score} 
                        color={getRiskColor(report.risk_score)} 
                        size="small" 
                        variant="outlined" 
                        sx={{ fontWeight: 'bold' }}
                      />
                    </ListItemButton>
                  ))
                )}
              </List>
            </Paper>
          </Grid>

          {/* --- RIGHT PANEL: PDF Viewer & Details --- */}
          <Grid item xs={12} md={8} lg={9} sx={{ height: '100%' }}>
            <Paper elevation={3} sx={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
              
              {selectedReport ? (
                <>
                  {/* Header: Score & Summary */}
                  <Box sx={{ p: 2, borderBottom: 1, borderColor: 'divider', bgcolor: 'rgba(0,0,0,0.02)' }}>
                    <Grid container alignItems="center" spacing={2}>
                      <Grid item>
                         <Chip 
                            icon={<AssessmentIcon />}
                            label={`Risk Score: ${selectedReport.risk_score}/100`} 
                            color={getRiskColor(selectedReport.risk_score)}
                            sx={{ fontSize: '1rem', py: 2 }} 
                          />
                      </Grid>
                      <Grid item xs>
                         {selectedReport.summary && (
                           <Alert icon={false} severity="info" sx={{ py: 0 }}>
                             <strong>AI Summary:</strong> {selectedReport.summary}
                           </Alert>
                         )}
                      </Grid>
                      <Grid item>
                        <Button 
                          variant="outlined" 
                          startIcon={<PictureAsPdfIcon />} 
                          href={selectedReport.pdf_url} 
                          target="_blank"
                          download
                        >
                          Download PDF
                        </Button>
                      </Grid>
                    </Grid>
                  </Box>

                  {/* PDF Iframe */}
                  <Box sx={{ flexGrow: 1, bgcolor: '#525659' }}>
                    <iframe 
                      src={selectedReport.pdf_url} 
                      width="100%" 
                      height="100%" 
                      style={{ border: 'none' }}
                      title="Clinical Report PDF"
                    />
                  </Box>
                </>
              ) : (
                // Empty State
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', opacity: 0.6 }}>
                  <PictureAsPdfIcon sx={{ fontSize: 80, mb: 2, color: 'text.secondary' }} />
                  <Typography variant="h5" color="text.secondary">Select a report to view</Typography>
                </Box>
              )}
            </Paper>
          </Grid>

        </Grid>
      </Box>
    </Box>
  );
}