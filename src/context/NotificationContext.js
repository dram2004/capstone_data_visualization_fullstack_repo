// src/context/NotificationContext.js
'use client';
import { createContext, useContext, useState, useEffect } from 'react';
import { onForegroundMessage } from '@/utils/firebase';
import { useAuth } from './AuthContext';

const NotificationContext = createContext();

export const useNotifications = () => {
  return useContext(NotificationContext);
};

export const NotificationProvider = ({ children }) => {
  const { currentUser } = useAuth();
  const [notification, setNotification] = useState(null); // This will hold the alert payload
  const [isModalOpen, setIsModalOpen] = useState(false);

  useEffect(() => {
    // Only listen for messages if the user is logged in
    if (currentUser) {
      onForegroundMessage((payload) => {
        console.log('Setting notification payload:', payload);
        setNotification(payload); // Store the message
        setIsModalOpen(true);     // Open the modal
      });
    }
  }, [currentUser]);

  const closeAlert = () => {
    setIsModalOpen(false);
    setNotification(null);
  };

  const value = {
    notification,
    isModalOpen,
    closeAlert,
  };

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
};