import { useState } from "react";
import { Outlet } from "react-router-dom";

import Sidebar from "./Sidebar";
import Topbar from "./Topbar";

function DashboardLayout() {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const [desktopCollapsed, setDesktopCollapsed] = useState(false);

    return (
        <div className="flex h-dvh overflow-hidden bg-[#F5F7FB]">
            {/* Left Sidebar */}
            <Sidebar
                isOpen={isSidebarOpen}
                onClose={() => setIsSidebarOpen(false)}
                collapsed={desktopCollapsed}
                onToggleCollapse={() => setDesktopCollapsed((prev) => !prev)}
            />

            {/* Main Dashboard Area */}
            <div className="flex min-w-0 flex-1 flex-col">
                {/* Top Navigation */}
                <Topbar
                    isSidebarOpen={isSidebarOpen}
                    onMenuClick={() => setIsSidebarOpen(true)}
                />

                {/* Page Content */}
                <main className="flex-1 overflow-y-auto p-4 sm:p-5 md:p-6 lg:p-7">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}

export default DashboardLayout;
