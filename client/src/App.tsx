import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PublicLayout } from './components/PublicLayout';
import { AdminAuthProvider, AdminLoginPage, RequireAdminAuth } from './pages/admin/AdminAuthContext';
import {
  AdminCompanyEnquiriesModule,
  AdminDomainsModule,
  AdminGenericContentModule,
  AdminProductsModule,
  AdminProjectsModule,
  AdminResearchModule,
} from './pages/admin/AdminContentModules';
import {
  AdminAuditLogModule,
  AdminRolesModule,
  AdminSettingsAndOutboxModule,
  AdminUsersModule,
} from './pages/admin/AdminGovernanceModules';
import { AdminMediaModule, AdminOverviewModule } from './pages/admin/AdminOverviewAndMedia';
import { AdminShell } from './pages/admin/AdminShell';
import { AboutPage, ContactPage } from './pages/public/AboutAndContactPages';
import { HomePage } from './pages/public/HomePage';
import { ProductListingPage, ResearchIndexPage } from './pages/public/ProductsAndResearchPages';
import { ProjectDetailPage, ProjectListingPage } from './pages/public/ProjectsPages';
import {
  AerospacePage,
  DronesPage,
  TechnologyIndexPage,
} from './pages/public/TechnologyAndDivisionPages';

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <AdminAuthProvider>
        <Routes>
          {/* Public Routes (Page 24) */}
          <Route element={<PublicLayout />}>
            <Route path="/" element={<HomePage />} />
            <Route path="/technologies" element={<TechnologyIndexPage />} />
            <Route path="/aerospace" element={<AerospacePage />} />
            <Route path="/drones" element={<DronesPage />} />
            <Route path="/projects" element={<ProjectListingPage />} />
            <Route path="/projects/:slug" element={<ProjectDetailPage />} />
            <Route path="/products" element={<ProductListingPage />} />
            <Route path="/research" element={<ResearchIndexPage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/contact" element={<ContactPage />} />
          </Route>

          {/* Admin Login */}
          <Route path="/admin/login" element={<AdminLoginPage />} />

          {/* Admin Protected Shell & 15 Modules (Page 24) */}
          <Route
            path="/admin"
            element={
              <RequireAdminAuth>
                <AdminShell />
              </RequireAdminAuth>
            }
          >
            <Route index element={<AdminOverviewModule />} />
            <Route path="media" element={<AdminMediaModule />} />
            <Route
              path="homepage"
              element={
                <AdminGenericContentModule
                  contentType="homepage"
                  heading="Homepage Modules"
                  description="Manage hero headline, telemetry metrics, and engineering pillars."
                />
              }
            />
            <Route path="domains" element={<AdminDomainsModule />} />
            <Route
              path="aerospace"
              element={
                <AdminGenericContentModule
                  contentType="aerospace"
                  heading="Aerospace Division"
                  description="Manage aerospace capabilities and environmental qualification specs."
                />
              }
            />
            <Route
              path="drones"
              element={
                <AdminGenericContentModule
                  contentType="drones"
                  heading="Drones & Configurator"
                  description="Edit drone division content and manage subsystem options & compatibility rules."
                  showConfiguratorAdmin
                />
              }
            />
            <Route path="projects" element={<AdminProjectsModule />} />
            <Route path="products" element={<AdminProductsModule />} />
            <Route path="research" element={<AdminResearchModule />} />
            <Route
              path="navigation"
              element={
                <AdminGenericContentModule
                  contentType="navigation"
                  heading="Platform Navigation"
                  description="Manage top header links and footer disclosures."
                />
              }
            />
            <Route path="company" element={<AdminCompanyEnquiriesModule />} />
            <Route path="users" element={<AdminUsersModule />} />
            <Route path="roles" element={<AdminRolesModule />} />
            <Route path="settings" element={<AdminSettingsAndOutboxModule />} />
            <Route path="audit" element={<AdminAuditLogModule />} />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AdminAuthProvider>
    </BrowserRouter>
  );
};

export default App;
