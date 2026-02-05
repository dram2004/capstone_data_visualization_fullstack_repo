"use client";

import React, { useState, useEffect } from 'react';
import { getAuth, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, doc, getDoc } from 'firebase/firestore';

// Your Cloud Run Backend URL
const API_BASE_URL = "https://capstone-data-visualization-fullstack-repo-804735043069.europe-west1.run.app";

const PhoneNumberModal = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  
  const auth = getAuth();
  const db = getFirestore();

  useEffect(() => {
    // We use onAuthStateChanged to listen for the EXACT moment the user is ready.
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        // User is not logged in, do nothing
        return;
      }

      console.log("Auth State Verified. Checking Firestore for phone number...");

      try {
        const userDocRef = doc(db, 'users', user.uid);
        const userSnap = await getDoc(userDocRef);

        if (userSnap.exists()) {
          const userData = userSnap.data();
          // Debugging log to see what is currently in the DB
          console.log("Current User Data:", userData);

          // Check if phone_number is missing or empty
          if (!userData.phone_number) {
            console.log("Phone number missing. Opening Modal.");
            setIsOpen(true);
          } else {
            console.log("Phone number exists:", userData.phone_number);
          }
        }
      } catch (err) {
        console.error("Error checking user profile:", err);
      }
    });

    // Cleanup subscription on unmount
    return () => unsubscribe();
  }, [auth, db]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    // Basic Validation
    if (!phoneNumber.startsWith('+') || phoneNumber.length < 10) {
      setError('Please enter a valid number starting with + (e.g., +18326830294)');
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