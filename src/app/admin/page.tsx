"use client";

import React from "react";
import dynamic from "next/dynamic";

const AdminDashboard = dynamic(
  () => import("@/components/admin/AdminDashboard").then((m) => m.AdminDashboard),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-[#050507] flex items-center justify-center p-6">
        <div className="w-full max-w-5xl space-y-6 animate-pulse">
          <div className="h-14 rounded-2xl bg-white/[0.04] border border-white/[0.06]" />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="h-28 rounded-2xl bg-white/[0.03] border border-white/[0.06]" />
            <div className="h-28 rounded-2xl bg-white/[0.03] border border-white/[0.06]" />
            <div className="h-28 rounded-2xl bg-white/[0.03] border border-white/[0.06]" />
            <div className="h-28 rounded-2xl bg-white/[0.03] border border-white/[0.06]" />
          </div>
          <div className="h-80 rounded-3xl bg-white/[0.03] border border-white/[0.06]" />
        </div>
      </div>
    ),
  }
);

export default function AdminPage() {
  return <AdminDashboard />;
}
