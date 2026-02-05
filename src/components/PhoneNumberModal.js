"use client";

import React, { useState, useEffect } from 'react';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, getDoc } from 'firebase/firestore';

// MUI Components (Matching EmergencyModal style)
import Modal from '@mui/material/Modal';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import TextField from '@mui/material/TextField';
import ContactPhoneIcon from '@mui/icons-material/ContactPhone';
import InputAdornment from '@mui/material/InputAdornment';

// Your Cloud Run Backend URL
const API_BASE_URL = "https://capstone-data-visualization-fullstack-repo-804735043069.europe-west1.run.app";

// Visual Style - Adapted from EmergencyModal for consistency
const style = {
  position: 'absolute',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  width: 400,
  bgcolor: 'background.paper',
  border: '2px solid', 
  borderColor: 'primary.main', // Blue/Primary instead of Red (Red is for emergencies)
  boxShadow: 24,
  p: 4,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  textAlign: 'center',
  outline: 'none',
  borderRadius: 2,
};

const PhoneNumberModal = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  const auth = getAuth();
  const db = getFirestore();

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      // 1. LOGOUT FIX: Immediately close modal if no user is found
      if (!user) {
        setIsOpen(false);
        setPhoneNumber('');
        return;
      }

      // 2. LOGIN CHECK: Check Firestore for phone number
      try {
        const userDocRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userDocRef);

        let needsPhone = false;

        if (!userSnap.exists()) {
          // Case A: New user (no doc yet) -> Needs setup
          needsPhone = true;
        } else {
          const userData = userSnap.data();
          // Case B: Existing user but missing phone number -> Needs setup
          if (!userData.phone_number) {
            needsPhone = true;
          }
        }

        if (needsPhone) {
          console.log("Profile incomplete. Requesting phone number.");
          setIsOpen(true);
        } else {
          // Ensure it's closed if they already have data
          setIsOpen(false);
        }

      } catch (err) {
        console.error("Error checking user profile:", err);
      }
    });

    return () => unsubscribe();
  }, [auth, db]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    // Validation
    if (!phoneNumber.startsWith('+') || phoneNumber.length < 10) {
      setError('Format required: +18321234567');
      setLoading(false);
      return;
    }

    try {
      const user = auth.currentUser;
      if (!user) throw new Error("User not authenticated");

      const token = await user.getIdToken();

      const response = await fetch(`${API_BASE_URL}/api/v1/update-profile`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ phone_number: phoneNumber })
      });

      if (!response.ok) {
        throw new Error('Failed to update profile');
      }

      // Success!
      setIsOpen(false);
      
    } catch (err) {
      console.error(err);
      setError('Save failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      open={isOpen}
      onClose={() => {}} // Force user to enter data (disable clicking outside)
      aria-labelledby="phone-modal-title"
      aria-describedby="phone-modal-description"
    >
      <Box sx={style}>
        <ContactPhoneIcon sx={{ fontSize: 50, color: 'primary.main', mb: 2 }} />
        
        <Typography id="phone-modal-title" variant="h5" component="h2" gutterBottom>
          Setup Voice Alerts
        </Typography>
        
        <Typography id="phone-modal-description" variant="body2" color="text.secondary" sx={{ mb: 3 }}>
          To enable the AI Voice Agent for fall detection, we need your phone number in international format.
        </Typography>

        <Box component="form" onSubmit={handleSubmit} sx={{ width: '100%' }}>
          <TextField 
            fullWidth
            label="Phone Number"
            placeholder="+18326830294"
            variant="outlined"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(e.target.value)}
            error={!!error}
            helperText={error}
            disabled={loading}
            sx={{ mb: 3 }}
            InputProps={{
              startAdornment: <InputAdornment position="start">📞</InputAdornment>,
            }}
          />

          <Button 
            type="submit"
            variant="contained" 
            color="primary" 
            fullWidth
            disabled={loading}
            size="large"
            sx={{ py: 1.5 }}
          >
            {loading ? 'Saving...' : 'Save & Enable'}
          </Button>
        </Box>
      </Box>
    </Modal>
  );
};

export default PhoneNumberModal;