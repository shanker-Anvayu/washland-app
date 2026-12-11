"use client"

import { ReactNode, useState, useCallback } from 'react'
import UnifiedSidebar from '@/components/UnifiedSidebar'
import { AdminDrawerBackdrop, AdminMenuButton, useAdminDrawer } from '@/components/AdminDrawer'

interface StoreAdminLayoutProps {
  children: ReactNode
  userRole: string
  userName: string
  userEmail: string
  storeName?: string
  onSignOut: () => void
}

export default function StoreAdminLayout({
  children,
  userRole,
  userName,
  userEmail,
  storeName,
  onSignOut
}: StoreAdminLayoutProps) {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const drawer = useAdminDrawer()

  const handleToggleCollapse = useCallback(() => {
    setIsCollapsed(!isCollapsed)
  }, [isCollapsed])

  return (
    // Below 1024px the sidebar is an off-canvas drawer (globals.css → .admin-shell).
    <div className="admin-shell" data-drawer-open={drawer.open} style={{ display: 'flex', minHeight: '100vh', backgroundColor: '#f8fafc' }}>
      <UnifiedSidebar
        userRole={userRole}
        userName={userName}
        userEmail={userEmail}
        storeName={storeName}
        onSignOut={onSignOut}
        isCollapsed={isCollapsed}
        onToggleCollapse={handleToggleCollapse}
      />
      <AdminDrawerBackdrop onClose={() => drawer.setOpen(false)} />

      {/* Main Content */}
      <div className="admin-main admin-main--padded" style={{
        marginLeft: isCollapsed ? '80px' : '280px',
        flex: 1,
        minWidth: 0,
        padding: '2rem',
        minHeight: '100vh',
        transition: 'margin-left 0.3s ease'
      }}>
        <AdminMenuButton open={drawer.open} onToggle={() => drawer.setOpen((v) => !v)} />
        {children}
      </div>
    </div>
  )
}
