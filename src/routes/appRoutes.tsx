import { Navigate, Route, Routes } from 'react-router-dom'
import { Protected } from '../components/Protected'
import { Layout } from '../components/Layout'
import { LoginPage } from '../pages/LoginPage'
import { ResetPasswordPage } from '../pages/ResetPasswordPage'
import { PendingPage } from '../pages/PendingPage'
import { DashboardPage } from '../pages/DashboardPage'
import { CoursesPage } from '../pages/CoursesPage'
import { CourseDetailPage } from '../pages/CourseDetailPage'
import { PeopleListPage } from '../pages/PeopleListPage'
import { PersonDetailPage } from '../pages/PersonDetailPage'
import { UsersPage } from '../pages/UsersPage'
import { TemplatesPage } from '../pages/TemplatesPage'
import { TemplateEditPage } from '../pages/TemplateEditPage'
import { RedirectToPersonale } from './RedirectToPersonale'
import { JformaImportPage } from '../pages/JformaImportPage'
import { EipassListPage } from '../pages/EipassListPage'
import { EipassDetailPage } from '../pages/EipassDetailPage'
import { InvoicesPage } from '../pages/InvoicesPage'
import { InvoiceDetailPage } from '../pages/InvoiceDetailPage'
import { PaymentsPage } from '../pages/PaymentsPage'
import { InternalBalancePage } from '../pages/InternalBalancePage'
import { MailPage } from '../pages/MailPage'
import { ProposalsPage } from '../pages/ProposalsPage'
import { TodosPage } from '../pages/TodosPage'
import { ProtocolPage } from '../pages/ProtocolPage'
import { ContractsPage } from '../pages/ContractsPage'
import { QualityPage } from '../pages/QualityPage'
import { CompanyDocumentsPage } from '../pages/CompanyDocumentsPage'
import { SurveyPage } from '../pages/SurveyPage'

function page(element: React.ReactNode, adminOnly = false) {
  return (
    <Protected adminOnly={adminOnly}>
      <Layout>{element}</Layout>
    </Protected>
  )
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/reimposta-password" element={<ResetPasswordPage />} />
      <Route path="/in-attesa" element={<PendingPage />} />
      {/* questionario di gradimento: pubblico, senza login */}
      <Route path="/questionario/:token" element={<SurveyPage />} />
      <Route path="/" element={page(<DashboardPage />)} />
      <Route path="/cose-da-fare" element={page(<TodosPage />)} />
      <Route path="/corsi" element={page(<CoursesPage />)} />
      <Route path="/corsi/:id" element={page(<CourseDetailPage />)} />
      <Route path="/import/jforma" element={page(<JformaImportPage />)} />
      <Route path="/alunni" element={page(<PeopleListPage type="student" />)} />
      <Route path="/alunni/:id" element={page(<PersonDetailPage type="student" />)} />
      <Route path="/personale" element={page(<PeopleListPage type="staff" />)} />
      <Route path="/personale/:id" element={page(<PersonDetailPage type="staff" />)} />
      <Route path="/docenti" element={<Navigate to="/personale" replace />} />
      <Route path="/docenti/:id" element={<RedirectToPersonale />} />
      <Route path="/tutor" element={<Navigate to="/personale" replace />} />
      <Route path="/tutor/:id" element={<RedirectToPersonale />} />
      <Route path="/amministrativi" element={<Navigate to="/personale" replace />} />
      <Route path="/amministrativi/:id" element={<RedirectToPersonale />} />
      <Route path="/eipass" element={page(<EipassListPage />)} />
      <Route path="/eipass/:id" element={page(<EipassDetailPage />)} />
      <Route path="/pagamenti" element={page(<PaymentsPage />)} />
      <Route path="/bilancio" element={page(<InternalBalancePage />, true)} />
      <Route path="/posta" element={page(<MailPage />)} />
      <Route path="/protocollo" element={page(<ProtocolPage />)} />
      <Route path="/contratti" element={page(<ContractsPage />)} />
      <Route path="/qualita" element={page(<QualityPage />)} />
      <Route path="/documenti-societa" element={page(<CompanyDocumentsPage />)} />
      <Route path="/proposte" element={page(<ProposalsPage />)} />
      <Route path="/fatturazione" element={page(<InvoicesPage />)} />
      <Route path="/fatturazione/:id" element={page(<InvoiceDetailPage />)} />
      <Route path="/template" element={page(<TemplatesPage />)} />
      <Route path="/template/:id" element={page(<TemplateEditPage />)} />
      <Route path="/utenti" element={page(<UsersPage />, true)} />
    </Routes>
  )
}
