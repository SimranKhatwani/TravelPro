/**
 * @fileoverview Root router splitting Platform Super Admin (`/sd/*`) and Tenant ERP (`/*`) route trees.
 */
import { Route, Routes } from 'react-router-dom';
import SuperAdminRoutes from './routes/SuperAdminRoutes.jsx';
import TenantRoutes from './routes/TenantRoutes.jsx';

/**
 * Top-level application router delegating to isolated Super Admin and Tenant shells.
 * @returns {JSX.Element}
 */
export default function App() {
  return (
    <Routes>
      <Route path="/sd/*" element={<SuperAdminRoutes />} />
      <Route path="/*" element={<TenantRoutes />} />
    </Routes>
  );
}
