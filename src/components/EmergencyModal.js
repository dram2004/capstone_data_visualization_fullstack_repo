// src/components/EmergencyModal.js
'use client';
import { useNotifications } from '@/context/NotificationContext';
import Modal from '@mui/material/Modal';
import Box from '@mui/material/Box';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import WarningAmberIcon from '@mui/icons-material/WarningAmber';

// Style for the modal box
const style = {
  position: 'absolute',
  top: '50%',
  left: '50%',
  transform: 'translate(-50%, -50%)',
  width: 400,
  bgcolor: 'background.paper',
  border: '2px solid #000',
  boxShadow: 24,
  p: 4,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  textAlign: 'center',
  outline: 'none',
  borderRadius: 2,
  borderColor: 'red'
};

export default function EmergencyModal() {
  const { notification, isModalOpen, closeAlert } = useNotifications();

  // Get the title and body from the payload
  const title = notification?.data?.title || 'Emergency!';
  const body = notification?.data?.body || 'An alert was triggered.';

  return (
    <Modal
      open={isModalOpen}
      onClose={closeAlert} // Don't allow closing by clicking outside
      aria-labelledby="emergency-alert-title"
      aria-describedby="emergency-alert-description"
    >
      <Box sx={style}>
        <WarningAmberIcon sx={{ fontSize: 60, color: 'red' }} />
        <Typography id="emergency-alert-title" variant="h4" component="h2" sx={{ mt: 2 }}>
          {title}
        </Typography>
        <Typography id="emergency-alert-description" sx={{ mt: 2 }}>
          {body}
        </Typography>
        <Button 
          variant="contained" 
          color="primary" 
          onClick={closeAlert} 
          sx={{ mt: 4, width: '100%' }}
        >
          Acknowledge
        </Button>
      </Box>
    </Modal>
  );
}