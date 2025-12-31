import { useState, useEffect } from 'react';
import { v4 as uuidv4 } from 'uuid';

const USER_ID_KEY = 'offlineRecorderUserId';

export const useUserId = () => {
  const [userId, setUserId] = useState(() => {
    try {
      const storedId = window.localStorage.getItem(USER_ID_KEY);
      return storedId || null;
    } catch (error) {
      console.error("Could not access localStorage:", error);
      return null;
    }
  });

  useEffect(() => {
    if (!userId) {
      const newUserId = uuidv4();
      try {
        window.localStorage.setItem(USER_ID_KEY, newUserId);
        setUserId(newUserId);
        console.log("Generated new user ID:", newUserId);
      } catch (error) {
        console.error("Could not save user ID to localStorage:", error);
      }
    }
  }, [userId]);

  return userId;
};
