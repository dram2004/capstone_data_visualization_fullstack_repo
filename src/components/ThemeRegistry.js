// src/components/ThemeRegistry.js
'use client';
import * as React from 'react';
import { createTheme, ThemeProvider } from '@mui/material/styles';
import CssBaseline from '@mui/material/CssBaseline';

// Create a dark theme using the Montserrat font
const darkTheme = createTheme({
  palette: {
    mode: 'dark',
    // Optional: Customize colors (e.g., A&M maroon)
    primary: {
      main: '#500000', // Texas A&M Maroon
    },
    secondary: {
      main: '#FFFFFF', // White
    },
    background: {
      default: '#121212', // Dark background
      paper: 'rgba(40, 40, 40, 0.85)', // Slightly transparent paper background
    },
  },
  // Apply the Montserrat font globally
  typography: {
    fontFamily: 'var(--font-montserrat), sans-serif', // Use CSS variable
    h1: { fontWeight: 700 },
    h2: { fontWeight: 700 },
    h3: { fontWeight: 500 },
    h4: { fontWeight: 500 },
    h5: { fontWeight: 500 },
    h6: { fontWeight: 500 },
  },
  components: {
    // Make cards slightly transparent to see background
    MuiCard: {
      styleOverrides: {
        root: {
          backgroundColor: 'rgba(40, 40, 40, 0.85)',
        },
      },
    },
    MuiAppBar: {
       styleOverrides: {
         root: {
           backgroundColor: 'rgba(50, 0, 0, 0.8)', // Maroonish app bar
         },
       },
    }
  }
});

export default function ThemeRegistry({ children }) {
  return (
    <ThemeProvider theme={darkTheme}>
      <CssBaseline />
      {children}
    </ThemeProvider>
  );
}
