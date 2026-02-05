"use client"; // Required for Next.js App Router

import React, { useState, useEffect } from 'react';
import { getAuth } from 'firebase/auth';
import { getFirestore, doc, getDoc } from 'firebase/firestore';

// Your Cloud Run Backend URL
const API_BASE_URL = "https://capstone-data-visualization-fullstack-repo-804735043069.europe-west1.run.app";

const PhoneNumberModal = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  // Get Auth/DB instances (Assumes Firebase App is already initialized in your project)
  // Note: Ensure firebase_setup.js or similar has run before this component mounts
  const auth = getAuth();
  const db = getFirestore();

  useEffect(() => {
    // 1. Check if user is logged in
    const checkUserProfile = async () => {
      // Small delay to ensure auth state is ready
      await new Promise(r => setTimeout(r, 1000));
      
      const user = auth.currentUser;
      if (!user) return; // Not logged in, don't show modal

      try {
        // 2. Check Firestore to see if phone_number exists
        const userDocRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userDocRef);

        if (userSnap.exists()) {
          const userData = userSnap.data();
          // If NO phone number, open the modal
          if (!userData.phone_number) {
            console.log("User missing phone number. Opening modal.");
            setIsOpen(true);
          }
        }
      } catch (err) {
        console.error("Error checking user profile:", err);
      }
    };

    checkUserProfile();
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    // Basic E.164 validation
    if (!phoneNumber.startsWith('+') || phoneNumber.length < 10) {
      setError('Please enter a valid number starting with + (e.g., +18326830294)');
      setLoading(false);
      return;
    }

    try {
      const user = auth.currentUser;
      if (!user) throw new Error("User not authenticated");

      // Get the ID token
      const token = await user.getIdToken();

      // 3. Call Backend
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

      // Success
      alert("Phone number saved! You will now receive emergency AI calls.");
      setIsOpen(false);
      
    } catch (err) {
      console.error(err);
      setError('Failed to save phone number. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-[9999] p-4">
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-xl max-w-md w-full p-6 border border-gray-200 dark:border-gray-700">
        <h2 className="text-xl font-bold mb-2 text-gray-900 dark:text-white">
          Emergency Contact Required 🚨
        </h2>
        <p className="text-gray-600 dark:text-gray-300 mb-6 text-sm">
          To enable the AI Voice Agent for fall alerts, we need your phone number. 
          Please enter it in international format.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-200 mb-1">
              Phone Number (+1...)
            </label>
            <input
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="+18326830294"
              className="w-full p-3 border rounded focus:ring-2 focus:ring-blue-500 bg-gray-50 dark:bg-gray-700 dark:text-white dark:border-gray-600"
              required
            />
            {error && <p className="text-red-500 text-xs mt-1">{error}</p>}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-2 px-4 rounded transition disabled:opacity-50"
          >
            {loading ? 'Saving...' : 'Save Phone Number'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default PhoneNumberModal;