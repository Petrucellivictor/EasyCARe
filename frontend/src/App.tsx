import { Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { RequireAuth } from './components/RequireAuth';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { RegisterPage } from './pages/RegisterPage';
import { VehicleDetailPage } from './pages/vehicles/VehicleDetailPage';
import { VehicleFormPage } from './pages/vehicles/VehicleFormPage';
import { VehicleListPage } from './pages/vehicles/VehicleListPage';

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<LandingPage />} />
        <Route path="/entrar" element={<LoginPage />} />
        <Route path="/cadastro" element={<RegisterPage />} />
        <Route
          path="/veiculos"
          element={
            <RequireAuth allowedRoles={['vehicle_owner']}>
              <VehicleListPage />
            </RequireAuth>
          }
        />
        <Route
          path="/veiculos/novo"
          element={
            <RequireAuth allowedRoles={['vehicle_owner']}>
              <VehicleFormPage />
            </RequireAuth>
          }
        />
        <Route
          path="/veiculos/:id"
          element={
            <RequireAuth allowedRoles={['vehicle_owner']}>
              <VehicleDetailPage />
            </RequireAuth>
          }
        />
        <Route
          path="/veiculos/:id/editar"
          element={
            <RequireAuth allowedRoles={['vehicle_owner']}>
              <VehicleFormPage />
            </RequireAuth>
          }
        />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
