// imports:
'use client';

import { createContext, useContext, useState, useEffect } from 'react';
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
} from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore'; // Import Firestore functions
import { getFirebaseToken } from '@/utils/firebase'; // Your FCM token function
import { initializeApp } from 'firebase/app'; // Import initializeApp
import { getFirestore } from 'firebase/firestore'; // Import getFirestore

// firebase config object: This tells SDK which Firebase Project to connect to, this config is found in firebase console
const firebaseConfig = {
    apiKey: "AIzaSyC-0165jbjb2xEQ_6FDZ11eEwro0AeZ_SQ",
    authDomain: "emergency-notif-guardiansense.firebaseapp.com",
    projectId: "emergency-notif-guardiansense",
    storageBucket: "emergency-notif-guardiansense.firebasestorage.app",
    messagingSenderId: "678751428439",
    appId: "1:678751428439:web:496f9a7ee34b49a904a812",
    measurementId: "G-QS51SZQZ8G"
};

// Initialize Firebase App, Auth, and Firestore
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app); // Get Firestore instance

// Create the Context 
const AuthContext = createContext();

// Create a "Hook" to easily use the context 
export const useAuth = () => {
  return useContext(AuthContext);
};

// Create the AuthProvider Component 
// *** This component will wrap entire app ***
export const AuthProvider = ({ children }) => {
    const [currentUser, setCurrentUser] = useState(null);
    const [loading, setLoading] = useState(true); // To show loading state on initial load
  
    // Signup Function 
    const signup = async (email, password) => {
      // 1. Create the user in Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, email, password);
      const user = userCredential.user;
  
      // 2. Get the FCM token for this new user
      const token = await getFirebaseToken();
      if (!token) {
        console.error("Could not get FCM token for new user. Storing profile without it.");
        // You might want to try again later
      }
  
      // Create a user profile document in Firestore
      // We use the user's UID (Unique ID) from Auth as the document ID
      await setDoc(doc(db, "users", user.uid), {
        uid: user.uid,
        email: user.email,
        fcm_token: token || null, // Store the token (or null if it failed)
        createdAt: new Date(),
      });
      
      return userCredential;
    };
  
    // Login Function 
    const login = (email, password) => {
      return signInWithEmailAndPassword(auth, email, password);
    };
  
    // Logout Function 
    const logout = () => {
      return signOut(auth);
    };
  
    // Auth State Listener 
    // This is the most important part.
    // It listens to Firebase Auth for any changes (login, logout)
    // and updates the currentUser state automatically.
    useEffect(() => {
      const unsubscribe = onAuthStateChanged(auth, (user) => {
        setCurrentUser(user);
        setLoading(false);
      });
  
      // Cleanup subscription on unmount
      return unsubscribe;
    }, []);
  
    // Provide values to children 
    const value = {
      currentUser,
      signup,
      login,
      logout,
    };
  
    // We return the Context.Provider, which makes the 'value'
    // available to all components wrapped inside it.
    return (
      <AuthContext.Provider value={value}>
        {!loading && children}
      </AuthContext.Provider>
    );
  };