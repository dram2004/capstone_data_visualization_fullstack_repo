// imports:
'use client';

import { useState } from 'react';
import { useAuth } from '@/context/AuthContext'; // Import your auth hook
import { useRouter } from 'next/navigation'; // Import for redirection
// MUI Components
import Container from '@mui/material/Container';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import TextField from '@mui/material/TextField';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import CircularProgress from '@mui/material/CircularProgress';
import Link from 'next/link'; // Import Next.js Link

export default function SignupPage() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    
    const { signup } = useAuth(); // Get the signup function from context
    const router = useRouter(); // Get router for redirection
  
    const handleSubmit = async (e) => {
      e.preventDefault(); // Prevent default form submission
      setError('');
      setLoading(true);
  
      try {
        // Call the signup function from AuthContext
        await signup(email, password);
        // On success, redirect to the main dashboard
        router.push('/'); 
      } catch (err) {
        // Handle errors (e.g., "password too weak", "email already in use")
        setError(err.message);
        setLoading(false);
      }
    };
  
    return (
      <Container component="main" maxWidth="xs">
        <Box
          sx={{
            marginTop: 8,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            backgroundColor: 'rgba(40, 40, 40, 0.85)', // Match dashboard card style
            padding: 4,
            borderRadius: 2,
          }}
        >
          <Typography component="h1" variant="h5">
            GuardianSense Sign Up
          </Typography>
          <Box component="form" onSubmit={handleSubmit} noValidate sx={{ mt: 1 }}>
            <TextField
              margin="normal"
              required
              fullWidth
              id="email"
              label="Email Address"
              name="email"
              autoComplete="email"
              autoFocus
              onChange={(e) => setEmail(e.target.value)}
            />
            <TextField
              margin="normal"
              required
              fullWidth
              name="password"
              label="Password"
              type="password"
              id="password"
              autoComplete="new-password"
              onChange={(e) => setPassword(e.target.value)}
            />
            
            {error && (
              <Alert severity="error" sx={{ mt: 2, width: '100%' }}>
                {error}
              </Alert>
            )}
  
            <Button
              type="submit"
              fullWidth
              variant="contained"
              color="primary"
              disabled={loading}
              sx={{ mt: 3, mb: 2 }}
            >
              {loading ? <CircularProgress size={24} /> : 'Sign Up'}
            </Button>
            
            <Box sx={{ textAlign: 'center' }}>
              <Link href="/login" style={{ color: 'white' }}>
                {"Already have an account? Log In"}
              </Link>
            </Box>
          </Box>
        </Box>
      </Container>
    );
  }
