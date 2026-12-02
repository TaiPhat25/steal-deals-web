import { NextResponse, type NextRequest } from "next/server";

export function GET(request: NextRequest) {
  const orderId = request.nextUrl.searchParams.get("order")?.trim();
  const destination = orderId
    ? `/orders/${encodeURIComponent(orderId)}`
    : "/orders";

  return NextResponse.redirect(new URL(destination, request.url), 307);
}
