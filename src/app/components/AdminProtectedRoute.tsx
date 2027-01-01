import { lazy, Suspense, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { api } from '../services/api';

const AdminDashboard = lazy(() => import('../pages/AdminDashboard'));

export function AdminProtectedRoute() {
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    let requestId = 0;

    const verifyAdmin = async () => {
      const currentRequestId = ++requestId;
      const token =
        localStorage.getItem('adminToken') ??
        localStorage.getItem('userToken');
      if (!token) {
        if (active && currentRequestId === requestId) setIsAdmin(false);
        return;
      }

      setIsAdmin(null);
      try {
        const account = await api.getCurrentAccount(token);
        if (active && currentRequestId === requestId) {
          setIsAdmin(account.role === 'ADMIN');
          if (account.role !== 'ADMIN') {
            localStorage.removeItem('adminToken');
            localStorage.removeItem('adminUser');
          }
        }
      } catch {
        if (active && currentRequestId === requestId) {
          setIsAdmin(false);
          localStorage.removeItem('adminToken');
          localStorage.removeItem('adminUser');
        }
      }
    };

    void verifyAdmin();
    window.addEventListener('storage', verifyAdmin);
    window.addEventListener('auth_changed', verifyAdmin);
    return () => {
      active = false;
      window.removeEventListener('storage', verifyAdmin);
      window.removeEventListener('auth_changed', verifyAdmin);
    };
  }, []);

  if (isAdmin === null) {
    return (
      <div className="flex min-h-screen items-center justify-center text-gray-700">
        অ্যাক্সেস যাচাই হচ্ছে...
      </div>
    );
  }
  if (!isAdmin) return <Navigate to="/login" replace />;
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-gray-700">
          অ্যাডমিন প্যানেল লোড হচ্ছে...
        </div>
      }
    >
      <AdminDashboard />
    </Suspense>
  );
}
