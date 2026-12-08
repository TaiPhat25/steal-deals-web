import CheckoutMain from "@/components/checkout/CheckoutMain";
import RequireAuth from "@/components/auth/RequireAuth";

export default function Page() {
  return (
    <RequireAuth>
      <CheckoutMain />
    </RequireAuth>
  );
}
