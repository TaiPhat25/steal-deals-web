"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/AuthProvider";

export default function RequireAuth({
  allowedRoles,
  children,
  loginPath = "/login",
  unauthorizedPath = "/",
}: {
  allowedRoles?: string[];
  children: React.ReactNode;
  loginPath?: string;
  unauthorizedPath?: string;
}) {
  const router = useRouter();
  const { currentUser, isAuthenticated, isInitialized } = useAuth();
  const hasRequiredRole =
    !allowedRoles?.length ||
    Boolean(
      currentUser?.roles?.some((role) =>
        allowedRoles.some((allowed) => allowed.toLowerCase() === role.toLowerCase()),
      ),
    );

  useEffect(() => {
    if (!isInitialized) return;
    if (!isAuthenticated) {
      router.replace(loginPath);
      return;
    }
    if (!hasRequiredRole) {
      router.replace(unauthorizedPath);
    }
  }, [hasRequiredRole, isAuthenticated, isInitialized, loginPath, router, unauthorizedPath]);

  if (!isInitialized || !isAuthenticated || !hasRequiredRole) {
    return null;
  }

  return children;
}
