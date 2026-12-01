import PendingStores from "@/components/admin/dashboard/PendingStores";
import RecentOrders from "@/components/admin/dashboard/RecentOrders";
import Statistics from "@/components/admin/dashboard/Statistics";

export default function AdminDashboard() {
  return (
    <div className="space-y-6">
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-primary">
          Marketplace snapshot
        </p>
        <h1 className="text-2xl font-bold">Admin Dashboard</h1>
      </div>
      <Statistics />
      <PendingStores />
      <RecentOrders />
    </div>
  );
}
