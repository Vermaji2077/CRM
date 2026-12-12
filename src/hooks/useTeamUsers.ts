import { useState, useEffect } from 'react';
import { User } from '../types';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';

/**
 * Returns live organization users for owner/assignee dropdowns without falling back to demo accounts.
 * Sales and Viewer roles receive only their active session user to avoid unauthorized user-list queries.
 */
export function useTeamUsers(): User[] {
  const { currentUser, currentOrg, role } = useAuth();
  const [users, setUsers] = useState<User[]>(() => (currentUser ? [currentUser] : []));

  useEffect(() => {
    let active = true;
    const baseUsers = currentUser ? [currentUser] : [];
    setUsers(baseUsers);

    const canListUsers = role === 'Super Admin' || role === 'Admin' || role === 'Manager';
    if (!canListUsers) {
      return () => {
        active = false;
      };
    }

    authService
      .getUsers()
      .then((res) => {
        if (!active) return;
        if (res.success && Array.isArray(res.data) && res.data.length > 0) {
          setUsers(res.data);
        }
      })
      .catch(() => {
        // Keep current user as safe fallback
      });

    return () => {
      active = false;
    };
  }, [currentUser, currentOrg?.id, role]);

  return users;
}
