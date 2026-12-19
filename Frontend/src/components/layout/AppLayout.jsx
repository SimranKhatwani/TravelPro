/**
 * @fileoverview Main authenticated Tenant ERP shell combining Sidebar, Topbar, scrollable workspace, and Toasts.
 */
import { useState } from 'react';
import Sidebar from './Sidebar.jsx';
import Topbar from './Topbar.jsx';
import ToastContainer from '../ui/ToastContainer.jsx';

/**
 * Responsive application layout managing desktop sidebar collapse and mobile drawer visibility.
 * @param {object} props
 * @param {React.ReactNode} props.children - Active tenant route page.
 * @returns {JSX.Element}
 */
export default function AppLayout({ children }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="h-[100dvh] w-full overflow-hidden flex bg-[#F3F5F8] text-slate-900 print:h-auto print:overflow-visible">
      <Sidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
        onToggleCollapse={() => setCollapsed((c) => !c)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden print:h-auto print:overflow-visible">
        <Topbar onOpenMobile={() => setMobileOpen(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 md:p-7 print:overflow-visible print:p-0">
          <div className="max-w-[1560px] w-full mx-auto">
            {children}
          </div>
        </main>
      </div>

      <ToastContainer />
    </div>
  );
}
