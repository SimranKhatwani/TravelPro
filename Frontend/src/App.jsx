import { Route, Routes } from 'react-router-dom';
import SuperAdminRoutes from './routes/SuperAdminRoutes.jsx';
import TenantRoutes from './routes/TenantRoutes.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/sd/*" element={<SuperAdminRoutes />} />
      <Route path="/*" element={<TenantRoutes />} />
    </Routes>
  );
}
